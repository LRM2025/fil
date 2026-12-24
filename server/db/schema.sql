-- Fil's own tables, functions and access rules. Every request from the app
-- runs as `authenticated` with row level security on; only the server holds
-- `service_role`.

set check_function_bodies = off;

CREATE SCHEMA private;

CREATE FUNCTION private.assets_touch() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  new.updated_at := now();
  return new;
end $$;

CREATE FUNCTION private.assets_trashed_with() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if coalesce(current_setting('fil.node_trash', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' or new.archived is distinct from old.archived then
    new.trashed_with := null;
  end if;
  return new;
end $$;

CREATE FUNCTION private.run_member(w uuid, u uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if not exists (select 1 from public.memberships where workspace_id = w and user_id = u and role in ('owner', 'editor')) then
    raise exception 'Editor access required';
  end if;
end $$;

CREATE FUNCTION private.bootstrap_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare w uuid;
begin
 insert into public.profiles(id,display_name) values(new.id,left(coalesce(new.raw_user_meta_data->>'full_name',split_part(new.email,'@',1),'Creator'),80));
 insert into public.workspaces(name,kind,owner_id) values('My drafts','personal',new.id) returning id into w;
 insert into public.memberships values(w,new.id,'owner',now());
 return new;
end $$;

CREATE FUNCTION private.canvas_collaboration_topic(topic text, writing boolean DEFAULT false) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select (select auth.uid()) is not null
    and array_length(string_to_array(topic, '/'), 1) = 5
    and split_part(topic, '/', 5) in ('cursor', 'edit')
    and exists (
      select 1 from public.canvases c
      join public.workspaces w on w.id = c.workspace_id
      where w.id = private.storage_workspace(topic)
        and c.id = private.storage_workspace(split_part(topic, '/', 2))
        and c.deleted_at is null
        and w.collaboration_epoch::text = split_part(topic, '/', 3)
        and private.canvas_role(c.id, (select auth.uid())) is not null
        and (not writing
          or private.storage_workspace(split_part(topic, '/', 4)) = (select auth.uid()))
        and coalesce(private.canvas_role(c.id, private.storage_workspace(split_part(topic, '/', 4))), '')
          in ('owner', 'editor', case when split_part(topic, '/', 5) = 'cursor' then 'viewer' end)
    );
$$;

CREATE FUNCTION private.canvas_deleter(w uuid, creator uuid, u uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select exists (
    select 1 from public.memberships m
    where m.workspace_id = w and m.user_id = u
      and (m.role = 'owner' or (m.role = 'editor' and m.user_id = creator))
  );
$$;

CREATE FUNCTION private.canvas_items_files() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  refs text[];
  files uuid[];
begin
  if new.deleted then
    if tg_op = 'UPDATE' and not old.deleted and new.deleted_at is not null then
      select coalesce(array_agg(a.id), '{}') into files
        from public.assets a
        where a.id in (select private.item_files(new.workspace_id, private.item_refs(old.content)))
          and not a.archived;
      if cardinality(files) > 0 then
        perform set_config('fil.node_trash', 'on', true);
        update public.assets set archived = true, trashed_with = new.id
          where id = any(files)
            and not (id = any(private.files_shown(new.workspace_id, files, array[new.id])));
        perform set_config('fil.node_trash', '', true);
      end if;
    end if;
    return null;
  end if;
  refs := private.item_refs(new.content);
  -- Saves that name no new file change nothing.
  if tg_op = 'UPDATE' and not old.deleted then
    refs := array(select unnest(refs) except select unnest(private.item_refs(old.content)));
  end if;
  if cardinality(refs) = 0 and not (tg_op = 'UPDATE' and old.deleted) then
    return null;
  end if;
  perform set_config('fil.node_trash', 'on', true);
  update public.assets a set archived = false, trashed_with = null
    where a.workspace_id = new.workspace_id and a.trashed_with is not null and a.archived
      and (a.id = any(refs::uuid[]) or split_part(a.storage_path, '/', 2) = any(refs)
        or (tg_op = 'UPDATE' and old.deleted and a.trashed_with = new.id));
  perform set_config('fil.node_trash', '', true);
  return null;
end $$;

CREATE FUNCTION private.canvas_items_stamp() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  u uuid := (select auth.uid());
  agent boolean := u is null;
begin
  if new.content ? '_restore' then
    perform set_config('fil.restore', coalesce(new.content ->> '_restore', ''), true);
    new.content := new.content - '_restore';
  end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := case when agent then new.created_by else u end;
    new.created_by_agent := agent;
    new.edited_by := null;
    new.edited_at := null;
    new.edited_by_agent := false;
    return new;
  end if;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.created_by_agent := old.created_by_agent;
  if new.deleted or old.deleted
    or cardinality(private.item_changes(old.content, new.content)) = 0
  then
    new.edited_by := old.edited_by;
    new.edited_at := old.edited_at;
    new.edited_by_agent := old.edited_by_agent;
    return new;
  end if;
  -- The server names whom it acted for by setting edited_by and edited_at.
  new.edited_by := case
    when not agent then u
    when new.edited_by is distinct from old.edited_by or new.edited_at is distinct from old.edited_at then new.edited_by
  end;
  new.edited_at := now();
  new.edited_by_agent := agent;
  return new;
end $$;

CREATE FUNCTION private.canvas_items_trash() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $_$
declare
  was text;
begin
  if tg_op = 'INSERT' then
    new.deleted_at := null;
    new.deleted_by := null;
    if new.content ? '_revives' then
      was := new.content ->> '_revives';
      new.content := new.content - '_revives';
      if was ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        perform set_config('fil.node_trash', 'on', true);
        -- Of this canvas, or (for the workspace's editors) another of its.
        update public.canvas_items set deleted_at = null, deleted_by = null
          where id = was::uuid and workspace_id = new.workspace_id
            and deleted and deleted_at is not null
            and (canvas_id = new.canvas_id or private.member(new.workspace_id, true));
        if found then
          update public.assets set archived = false, trashed_with = null
            where trashed_with = was::uuid and archived;
        end if;
        perform set_config('fil.node_trash', '', true);
      end if;
    end if;
    return new;
  end if;
  -- (A change undone or redone may carry it again: it's never kept.)
  if new.content ? '_revives' then
    new.content := new.content - '_revives';
  end if;
  if new.deleted and not old.deleted then
    -- Links, notes and sections aren't listed: they come back with nodes.
    if coalesce(new.content ->> 'type', '') not in ('edge', 'annotation', 'section') then
      new.deleted_at := now();
      new.deleted_by := (select auth.uid());
    end if;
  elsif old.deleted and not new.deleted then
    new.deleted_at := null;
    new.deleted_by := null;
  end if;
  return new;
end $_$;

CREATE FUNCTION private.canvas_items_version() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $_$
declare
  restored text := nullif(current_setting('fil.restore', true), '');
  diff text[];
  how text;
  last public.canvas_item_versions;
begin
  if restored is not null then perform set_config('fil.restore', '', true); end if;
  if new.deleted or new.content ->> 'type' = 'edge' then return null; end if;
  if tg_op = 'INSERT' then
    insert into public.canvas_item_versions (item_id, canvas_id, workspace_id, kind, edited_by, edited_by_agent, content, item_version)
    values (new.id, new.canvas_id, new.workspace_id, 'create', new.created_by, new.created_by_agent, new.content, new.version);
    return null;
  end if;
  if old.deleted then return null; end if;
  diff := private.item_changes(old.content, new.content);
  if cardinality(diff) = 0 then return null; end if;
  how := case
    when restored is not null then 'restore'
    when private.json_count(new.content -> 'jobs') > private.json_count(old.content -> 'jobs') then 'run'
    else 'edit'
  end;
  select * into last from public.canvas_item_versions v
  where v.item_id = new.id order by v.seq desc limit 1;
  if last.id is null then
    -- Made before its history began: keep it as it was, to go back to.
    insert into public.canvas_item_versions (item_id, canvas_id, workspace_id, kind, edited_by, edited_by_agent, content, item_version, started_at, saved_at)
    values (new.id, new.canvas_id, new.workspace_id, 'start', old.created_by, old.created_by_agent, old.content, old.version, old.updated_at, old.updated_at);
  elsif how = 'edit'
    and last.kind in ('create', 'edit')
    and last.edited_by is not distinct from new.edited_by
    and last.edited_by_agent = new.edited_by_agent
    and last.saved_at > now() - interval '5 minutes'
    and last.started_at > now() - interval '1 hour'
  then
    update public.canvas_item_versions v set
      content = new.content,
      item_version = new.version,
      changed = array(select distinct c from unnest(v.changed || diff) c order by c),
      saves = v.saves + 1,
      saved_at = now()
    where v.id = last.id;
    return null;
  end if;
  insert into public.canvas_item_versions (item_id, canvas_id, workspace_id, kind, edited_by, edited_by_agent, changed, content, item_version, restored_from)
  values (
    new.id, new.canvas_id, new.workspace_id, how, new.edited_by, new.edited_by_agent, diff, new.content, new.version,
    case when restored ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then restored::uuid end
  );
  delete from public.canvas_item_versions
  where id in (
    select v.id from public.canvas_item_versions v
    where v.item_id = new.id order by v.seq desc offset 100
  );
  return null;
end $_$;

CREATE FUNCTION private.canvas_role(board uuid, u uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select m.role from public.canvases c
  join public.memberships m on m.workspace_id = c.workspace_id and m.user_id = u
  where c.id = board;
$$;

CREATE FUNCTION private.canvases_touch() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  new.updated_at := now();
  return new;
end $$;

CREATE FUNCTION private.chat_file_canvas(path text) RETURNS uuid
    LANGUAGE sql STABLE
    AS $$
  select case when pg_catalog.split_part(path, '/', 2) = 'chat'
    then private.storage_workspace(pg_catalog.split_part(path, '/', 3)) end;
$$;

CREATE FUNCTION private.chat_trashed(chat uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select coalesce((
    select c.deleted_at is not null from public.canvas_chats h
    join public.canvases c on c.id = h.canvas_id
    where h.id = chat
  ), false);
$$;

CREATE FUNCTION private.chat_upload_ok(path text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select private.storage_workspace(split_part(path, '/', 4)) is not null
    and split_part(path, '/', 5) <> '' and split_part(path, '/', 6) = ''
    and exists (select 1 from public.canvases c
      where c.id = private.chat_file_canvas(path) and c.workspace_id = private.storage_workspace(path)
        and c.deleted_at is null and private.canvas_role(c.id, (select auth.uid())) is not null);
$$;

CREATE FUNCTION private.file_limit(w uuid) RETURNS bigint
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$ select 2147483648::bigint; $$;

CREATE FUNCTION private.files_shown(w uuid, files uuid[], others uuid[], trashed boolean DEFAULT false) RETURNS uuid[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $_$
  with f as (
    select a.id, a.id::text k1, nullif(split_part(a.storage_path, '/', 2), '') k2
    from public.assets a where a.id = any(files)
  ),
  keys as (
    select k1 k, id from f
    union all
    select k2, id from f where k2 ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ),
  hit as (
    select distinct m[1] k
    from public.canvas_items i,
      regexp_matches(i.content::text, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', 'g') m
    where exists (select 1 from keys)
      and i.workspace_id = w
      and (not i.deleted or (trashed and i.deleted_at is not null))
      and not (i.id = any(others))
  )
  select coalesce(array_agg(distinct keys.id), '{}') from keys join hit using (k)
$_$;

CREATE FUNCTION private.finish_credits(j uuid, c integer, refund boolean) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare r public.run_costs; paid integer;
begin
  if c is not null and (c < 0 or c > 100000) then raise exception 'Invalid run cost'; end if;
  select * into r from public.run_costs where job_id = j for update;
  if not found then return 0; end if;
  if r.status = 'refunded' or (r.status = 'settled' and not refund) then return coalesce(r.charged, 0); end if;
  paid := case when refund then 0 else coalesce(c, r.maximum) end;
  update public.run_costs set status = case when refund then 'refunded' else 'settled' end, charged = paid, settled_at = now() where job_id = j;
  update public.generation_jobs set credits = paid where id = j;
  return paid;
end $$;

CREATE FUNCTION private.guard_canvas_project() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if new.project_id is distinct from old.project_id
     and (select auth.uid()) is not null
     and not private.member(new.workspace_id, true) then
    raise exception 'Only the team can move this canvas into a project';
  end if;
  return new;
end $$;

CREATE FUNCTION private.guard_running_jobs() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if exists (select 1 from public.generation_jobs where workspace_id = old.id and status in ('submitting','queued','in_progress','saving') and updated_at > now() - interval '1 hour') then
    raise exception 'Wait for the running generations to finish, then delete it';
  end if;
  return old;
end $$;

CREATE TABLE public.assets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    project_id uuid,
    name text NOT NULL,
    kind text NOT NULL,
    storage_path text NOT NULL,
    mime_type text NOT NULL,
    size_bytes bigint NOT NULL,
    prompt text,
    model text,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    archived boolean DEFAULT false NOT NULL,
    duration_ms integer,
    source jsonb,
    trashed_with uuid,
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT assets_check CHECK ((split_part(storage_path, '/'::text, 1) = (workspace_id)::text)),
    CONSTRAINT assets_duration_ms_check CHECK (((duration_ms >= 0) AND (duration_ms <= 86400000))),
    CONSTRAINT assets_kind_check CHECK ((kind = ANY (ARRAY['image'::text, 'video'::text, '3d'::text, 'code'::text, 'audio'::text, 'pdf'::text, 'file'::text]))),
    CONSTRAINT assets_name_check CHECK (((length(name) >= 1) AND (length(name) <= 200))),
    CONSTRAINT assets_size_bytes_check CHECK ((((size_bytes >= 0) AND (size_bytes <= 524288000)) OR ((source IS NOT NULL) AND (kind = 'video'::text) AND ((size_bytes >= 0) AND (size_bytes <= '5368709120'::bigint))))),
    CONSTRAINT assets_source_check CHECK (((source IS NULL) OR ((jsonb_typeof(source) = 'object'::text) AND (pg_column_size(source) <= 4096))))
);

CREATE FUNCTION private.item_changes(a jsonb, b jsonb) RETURNS text[]
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  select coalesce(array_agg(k order by k), '{}')
  from (
    select coalesce(x.key, y.key) k
    from jsonb_each(coalesce(a, '{}')) x
    full join jsonb_each(coalesce(b, '{}')) y on y.key = x.key
    where x.value is distinct from y.value
  ) d
  where not (k = any (private.item_quiet_keys()))
$$;

CREATE FUNCTION private.item_files(w uuid, refs text[]) RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  with recursive f(id) as (
    select a.id from public.assets a
    where a.workspace_id = w
      and (a.id = any(refs::uuid[]) or split_part(a.storage_path, '/', 2) = any(refs))
    union
    select a.id from f
    join public.generation_jobs j on j.workspace_id = w and j.source_asset = f.id
    join public.assets a on a.workspace_id = w and split_part(a.storage_path, '/', 2) = j.id::text
  )
  select id from f
$$;

CREATE FUNCTION private.item_quiet_keys() RETURNS text[]
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  select array[
    'x', 'y', 'w', 'h', 'z',
    'waitFor', 'waitBy', 'checkBy', 'checkAsked', 'checkResult', 'checkJobs', 'checked', 'mending',
    'agentJob', 'split', 'started', 'render', 'wfFilled', 'redoOf', 'browse', 'host', 'png', 'pngOf', 'home', '_restore'
  ]
$$;

CREATE FUNCTION private.item_refs(c jsonb) RETURNS text[]
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $_$
  select coalesce(array_agg(distinct r), '{}')
  from (
    select c ->> k as r
      from unnest(array['assetId', 'pick', 'pageId', 'pdfId', 'out', 'textId', 'jobId']) k
    union all
    select jsonb_array_elements_text(
      case when jsonb_typeof(c -> 'jobs') = 'array' then c -> 'jobs' else '[]' end)
    union all
    select f ->> 'id' from jsonb_array_elements(
      case when jsonb_typeof(c -> 'files') = 'array' then c -> 'files' else '[]' end) f
  ) x
  where r ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
$_$;

CREATE FUNCTION private.json_count(j jsonb) RETURNS integer
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  select case when jsonb_typeof(j) = 'array' then jsonb_array_length(j) else 0 end
$$;

CREATE FUNCTION private.member(w uuid, edit boolean DEFAULT false) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
 select exists(select 1 from public.memberships where workspace_id=w and user_id=(select auth.uid()) and (not edit or role in ('owner','editor')));
$$;

CREATE FUNCTION private.my_workspaces(edit boolean DEFAULT false) RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select m.workspace_id from public.memberships m
  where m.user_id = (select auth.uid()) and (not edit or m.role in ('owner', 'editor'));
$$;

CREATE FUNCTION private.note_canvas_refs() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  insert into public.canvas_refs (canvas_id, workspace_id, ref)
    select distinct new.canvas_id, new.workspace_id, m[1]::uuid
    from regexp_matches(
      new.content::text,
      '([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})',
      'g'
    ) as m
  on conflict do nothing;
  return null;
end $$;

CREATE FUNCTION private.owner(w uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
 select exists(select 1 from public.memberships where workspace_id=w and user_id=(select auth.uid()) and role='owner');
$$;

CREATE FUNCTION private.rotate_collaboration_epoch() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  update public.workspaces set collaboration_epoch = collaboration_epoch + 1
    where id = coalesce(new.workspace_id, old.workspace_id);
  return coalesce(new, old);
end $$;

CREATE FUNCTION private.storage_workspace(path text) RETURNS uuid
    LANGUAGE sql STABLE
    AS $$
  select case
    when pg_catalog.pg_input_is_valid(pg_catalog.split_part(path, '/', 1), 'pg_catalog.uuid')
    -- concat (a stable function) keeps the planner from casting a constant
    -- that isn't a uuid: it leaves the when alone but would fold the then.
    then pg_catalog.concat(pg_catalog.split_part(path, '/', 1))::pg_catalog.uuid
  end;
$$;

CREATE FUNCTION private.upload_limit(w uuid, u uuid) RETURNS bigint
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$ select 2147483648::bigint; $$;

CREATE FUNCTION private.workspace_bytes(w uuid) RETURNS bigint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select coalesce(sum(coalesce((o.metadata->>'size')::bigint, 0)), 0)::bigint
  from storage.objects o
  where o.bucket_id in ('library', 'site-files', 'published-sites')
    and o.name >= w::text || '/' and o.name < w::text || '0';
$$;

CREATE FUNCTION public.canvas_snapshots(w uuid) RETURNS TABLE(name text, created_at timestamp with time zone)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  folder text := w::text || '/canvases/';
begin
  if w is null or not private.member(w) then return; end if;
  return query
    select pg_catalog.substr(o.name, pg_catalog.length(folder) + 1), o.created_at
    from storage.objects o
    where o.bucket_id = 'library'
      -- ('0' sorts right after '/': the folder's names and nothing past it.)
      and o.name collate "C" >= folder
      and o.name collate "C" < w::text || '/canvases0';
end $$;

CREATE FUNCTION public.claim_chat_plan(msg uuid, u uuid, prompt uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare m public.canvas_chat_messages;
begin
  select * into m from public.canvas_chat_messages where id = msg for update;
  if not found or m.role <> 'assistant' or m.plan is null or m.status <> 'done' then
    raise exception 'This plan can’t be made';
  end if;
  if coalesce((
    select private.canvas_role(h.canvas_id, u) from public.canvas_chats h where h.id = m.chat_id
  ), 'viewer') not in ('owner', 'editor') then
    raise exception 'Editor access is required to make this plan';
  end if;
  if private.chat_trashed(m.chat_id) then
    raise exception 'This canvas is in the Trash. Restore it to change it.';
  end if;
  if m.applied_at is not null and (
    m.applied_at > now() - interval '2 minutes'
    or exists (
      select 1 from public.canvas_items i
      where i.id::text = m.made ->> 'prompt' and not i.deleted
    )
  ) then
    return false;
  end if;
  update public.canvas_chat_messages
    set applied_by = u, applied_at = now(),
        made = jsonb_build_object('prompt', prompt), updated_at = now()
    where id = msg;
  return true;
end $$;

CREATE FUNCTION public.claim_generation_helper(u uuid, w uuid, action_name text, board uuid DEFAULT NULL::uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
 perform private.run_member(w, u);
 perform pg_advisory_xact_lock(740411);
 if (select count(*) from public.generation_helpers where created_at>now()-interval '1 day')>=5000
 or (select count(*) from public.generation_helpers where workspace_id=w and created_at>now()-interval '1 day')>=1000
 or (select count(*) from public.generation_helpers where actor_id=u and created_at>now()-interval '1 day')>=500
 or (select count(*) from public.generation_helpers where actor_id=u and created_at>now()-interval '1 minute')>=6 then
 raise exception 'Planning allowance reached. Try again later.'; end if;
 insert into public.generation_helpers(actor_id,workspace_id,action) values(u,w,action_name);
end $$;

CREATE TABLE public.generation_jobs (
    id uuid NOT NULL,
    workspace_id uuid NOT NULL,
    project_id uuid,
    created_by uuid NOT NULL,
    medium text NOT NULL,
    model text NOT NULL,
    prompt text NOT NULL,
    status text DEFAULT 'submitting'::text NOT NULL,
    provider_request_id text,
    error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    submitted_at timestamp with time zone,
    usage jsonb,
    credits integer DEFAULT 0 NOT NULL,
    payment_source text DEFAULT 'personal'::text NOT NULL,
    billing_version integer DEFAULT 1 NOT NULL,
    source_asset uuid,
    note text,
    canvas_id uuid,
    publish boolean DEFAULT false NOT NULL,
    refs uuid[],
    failure text,
    CONSTRAINT generation_jobs_credits_check CHECK (((credits >= 0) AND (credits <= 100000))),
    CONSTRAINT generation_jobs_failure_check CHECK ((failure = ANY (ARRAY['safety'::text, 'balance'::text, 'input'::text, 'outage'::text, 'other'::text]))),
    CONSTRAINT generation_jobs_medium_check CHECK ((medium = ANY (ARRAY['image'::text, 'video'::text, '3d'::text, 'code'::text, 'audio'::text]))),
    CONSTRAINT generation_jobs_note_check CHECK (((note IS NULL) OR ((char_length(note) >= 1) AND (char_length(note) <= 200)))),
    CONSTRAINT generation_jobs_payment_source_check CHECK ((payment_source = ANY (ARRAY['personal'::text, 'team'::text]))),
    CONSTRAINT generation_jobs_prompt_check CHECK (((length(prompt) >= 1) AND (length(prompt) <= 4000))),
    CONSTRAINT generation_jobs_refs_check CHECK (((refs IS NULL) OR (cardinality(refs) <=
CASE
    WHEN ((medium = 'video'::text) AND (model = 'meta/muse-video-2.0'::text)) THEN 30
    ELSE 16
END))),
    CONSTRAINT generation_jobs_status_check CHECK ((status = ANY (ARRAY['submitting'::text, 'queued'::text, 'in_progress'::text, 'completed'::text, 'failed'::text, 'nsfw'::text, 'canceled'::text, 'unknown'::text, 'saving'::text]))),
    CONSTRAINT generation_jobs_usage_check CHECK (((usage IS NULL) OR ((jsonb_typeof(usage) = 'object'::text) AND (octet_length((usage)::text) < 1024))))
);

CREATE FUNCTION public.claim_generation_syncs(worker uuid, job_ids uuid[] DEFAULT NULL::uuid[], batch_size integer DEFAULT 1, hold_seconds integer DEFAULT 60, synced_before timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS SETOF public.generation_jobs
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO ''
    AS $$
  with candidates as (
    select j.id
    from public.generation_jobs j
    left join public.generation_syncs s on s.job_id = j.id
    where j.status in ('queued', 'in_progress', 'saving', 'unknown')
      and (job_ids is null or j.id = any (job_ids))
      and (s.held_until is null or s.held_until < now())
      and (synced_before is null or s.job_id is null or s.synced_at < synced_before)
    order by s.synced_at nulls first, j.updated_at, j.id
    limit greatest(1, least(coalesce(batch_size, 1), 100))
  ), claimed as (
    insert into public.generation_syncs as s (job_id, holder, held_until, synced_at)
    select id, worker,
      now() + make_interval(secs => greatest(1, least(coalesce(hold_seconds, 60), 900))),
      now()
    from candidates
    on conflict (job_id) do update
      set holder = excluded.holder,
        held_until = excluded.held_until,
        synced_at = excluded.synced_at
      where s.held_until is null or s.held_until < now()
    returning s.job_id
  )
  select j.* from public.generation_jobs j join claimed c on c.job_id = j.id;
$$;

CREATE FUNCTION public.delete_canvas(board uuid, u uuid) RETURNS SETOF text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare c public.canvases;
begin
  select * into c from public.canvases where id = board for update;
  if not found or not private.canvas_deleter(c.workspace_id, c.created_by, u) then
    raise exception 'Only the person who made this canvas or the workspace owner can delete it';
  end if;
  if c.deleted_at is null then
    raise exception 'Move the canvas to the Trash before deleting it forever';
  end if;
  return query
    select o.name from storage.objects o
    where o.bucket_id = 'library'
      and o.name like c.workspace_id::text || '/canvases/' || c.id::text || '.%';
  delete from public.canvases where id = board;
end $$;

CREATE FUNCTION public.delete_canvas_chat(chat uuid, u uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare h public.canvas_chats;
begin
  select * into h from public.canvas_chats where id = chat for update;
  if not found or not (
    private.canvas_deleter(h.workspace_id, h.created_by, u)
    or (h.created_by = u and coalesce(private.canvas_role(h.canvas_id, u), 'viewer') in ('owner', 'editor'))
  ) then
    raise exception 'Only the person who started this chat or the workspace owner can delete it';
  end if;
  if private.chat_trashed(chat) then
    raise exception 'This canvas is in the Trash. Restore it to change its chats.';
  end if;
  delete from public.canvas_chats where id = chat;
end $$;

CREATE FUNCTION public.delete_canvas_items(w uuid, u uuid, ids uuid[] DEFAULT NULL::uuid[]) RETURNS SETOF text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  is_owner boolean;
  gone uuid[];
  files uuid[];
begin
  if not exists (select 1 from public.memberships where workspace_id = w and user_id = u and role in ('owner', 'editor')) then
    raise exception 'Editor access is required';
  end if;
  is_owner := exists (select 1 from public.memberships where workspace_id = w and user_id = u and role = 'owner');
  select coalesce(array_agg(i.id), '{}') into gone
    from public.canvas_items i
    where i.workspace_id = w and i.deleted and i.deleted_at is not null
      and (ids is null or i.id = any(ids))
      and (is_owner or i.deleted_by = u or i.created_by = u);
  select coalesce(array_agg(a.id), '{}') into files
    from public.assets a
    where a.workspace_id = w and a.archived and a.trashed_with = any(gone);
  files := array(select unnest(files) except select unnest(private.files_shown(w, files, gone, true)));
  return query select * from public.delete_files(w, u, files);
  -- Their versions go with them.
  delete from public.canvas_items where id = any(gone);
end $$;

CREATE FUNCTION public.delete_files(w uuid, u uuid, ids uuid[]) RETURNS SETOF text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare is_owner boolean;
begin
  if not exists (select 1 from public.memberships where workspace_id = w and user_id = u and role in ('owner', 'editor')) then
    raise exception 'Editor access is required';
  end if;
  is_owner := exists (select 1 from public.memberships where workspace_id = w and user_id = u and role = 'owner');
  return query
    select o.name from public.assets g join storage.objects o on o.bucket_id = 'library' and o.name in (
      g.storage_path, g.storage_path || '.png', g.storage_path || '.jpg', g.storage_path || '.thumb.png',
      g.storage_path || '.view.glb', g.storage_path || '.page.jpg',
      g.storage_path || '.web.glb', g.storage_path || '.card.jpg', g.storage_path || '.ar.usdz', g.storage_path || '.ar.glb',
      g.storage_path || '.small.mp4', g.storage_path || '.view.mp4', g.storage_path || '.copying')
    where g.id = any(ids) and g.workspace_id = w and g.archived and (is_owner or g.created_by = u);
  delete from public.assets g
    where g.id = any(ids) and g.workspace_id = w and g.archived and (is_owner or g.created_by = u);
end $$;

CREATE TABLE public.canvas_marks (
    id uuid NOT NULL,
    canvas_id uuid NOT NULL,
    workspace_id uuid NOT NULL,
    board uuid NOT NULL,
    z double precision DEFAULT 0 NOT NULL,
    data jsonb NOT NULL,
    author_id uuid,
    edited_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT canvas_marks_data_check CHECK (((jsonb_typeof(data) = 'object'::text) AND (octet_length((data)::text) < 65536))),
    CONSTRAINT canvas_marks_z_check CHECK ((abs(z) < ('1000000000000'::numeric)::double precision))
);

CREATE FUNCTION public.draw_marks(board uuid, drawing uuid, put jsonb DEFAULT '[]'::jsonb, removed uuid[] DEFAULT '{}'::uuid[]) RETURNS SETOF public.canvas_marks
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
#variable_conflict use_variable
declare
  w uuid;
  gone timestamptz;
  me uuid := (select auth.uid());
  m jsonb;
  mid uuid;
  live integer;
  result public.canvas_marks;
begin
  select c.workspace_id, c.deleted_at into w, gone from public.canvases c where c.id = board;
  if me is null or w is null or not (private.member(w, true)) then
    raise exception 'You need edit access to this canvas to draw on it';
  end if;
  if gone is not null then
    raise exception 'This canvas is in the Trash. Restore it to change its drawings.';
  end if;
  if jsonb_typeof(coalesce(put, '[]'::jsonb)) <> 'array' then
    raise exception 'Invalid marks';
  end if;
  if jsonb_array_length(coalesce(put, '[]'::jsonb)) + coalesce(cardinality(removed), 0) > 200 then
    raise exception 'At most 200 marks a change';
  end if;
  if not exists (
    select 1 from public.canvas_items i
    where i.canvas_id = board and not i.deleted
      and i.content ->> 'type' = 'draw'
      and i.content ->> 'board' = drawing::text
  ) then
    raise exception 'That drawing isn’t on this canvas';
  end if;

  -- Removed marks: kept as rows, cleared from the drawing.
  if coalesce(cardinality(removed), 0) > 0 then
    for result in
      update public.canvas_marks k
         set deleted_at = now(), updated_at = now(), edited_by = me
       where k.id = any (removed) and k.canvas_id = board and k.board = drawing
         and k.deleted_at is null
      returning k.*
    loop
      return next result;
    end loop;
  end if;

  for m in select * from jsonb_array_elements(coalesce(put, '[]'::jsonb)) loop
    if jsonb_typeof(m) <> 'object' or jsonb_typeof(m -> 'data') <> 'object'
      or not pg_catalog.pg_input_is_valid(m ->> 'id', 'uuid')
      or (m ? 'z' and jsonb_typeof(m -> 'z') <> 'number') then
      raise exception 'Invalid mark';
    end if;
    mid := (m ->> 'id')::uuid;
    result := null;
    insert into public.canvas_marks as k (id, canvas_id, workspace_id, board, z, data, author_id, edited_by)
    values (mid, board, w, drawing, coalesce((m ->> 'z')::double precision, 0), m -> 'data', me, me)
    on conflict (id) do update
      set z = excluded.z, data = excluded.data, edited_by = me,
          updated_at = now(), deleted_at = null
      where k.canvas_id = board and k.board = drawing
    returning k.* into result;
    if result.id is not null then
      return next result;
    end if;
  end loop;

  select count(*) into live from public.canvas_marks k
   where k.canvas_id = board and k.board = drawing and k.deleted_at is null;
  if live > 10000 then
    raise exception 'A drawing holds at most 10,000 marks. Start another drawing for more.';
  end if;
  return;
end $$;

CREATE FUNCTION public.file_limit(w uuid) RETURNS bigint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select private.file_limit(w);
$$;

CREATE FUNCTION public.job_draft(job uuid, after integer DEFAULT 0) RETURNS TABLE(html text, total integer)
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select substr(d.html, greatest(after, 0) + 1), length(d.html)
  from public.job_drafts d
  where d.job_id = job;
$$;

CREATE FUNCTION public.refund_generation(job uuid) RETURNS integer
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO ''
    AS $$ select private.finish_credits(job,0,true); $$;

CREATE TABLE public.canvas_chats (
    id uuid NOT NULL,
    canvas_id uuid NOT NULL,
    workspace_id uuid NOT NULL,
    title text DEFAULT 'New chat'::text NOT NULL,
    origin text DEFAULT 'chat'::text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT canvas_chats_origin_check CHECK ((origin = ANY (ARRAY['chat'::text, 'canvas'::text]))),
    CONSTRAINT canvas_chats_title_check CHECK (((char_length(title) >= 1) AND (char_length(title) <= 80)))
);

CREATE FUNCTION public.rename_canvas_chat(chat uuid, u uuid, new_title text) RETURNS public.canvas_chats
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare h public.canvas_chats; t text := left(btrim(coalesce(new_title, '')), 80);
begin
  select * into h from public.canvas_chats where id = chat for update;
  if not found or coalesce(private.canvas_role(h.canvas_id, u), 'viewer') not in ('owner', 'editor') then
    raise exception 'Editor access is required to rename this chat';
  end if;
  if private.chat_trashed(chat) then
    raise exception 'This canvas is in the Trash. Restore it to change its chats.';
  end if;
  if t = '' then raise exception 'Give the chat a name'; end if;
  update public.canvas_chats set title = t where id = chat returning * into h;
  return h;
end $$;

CREATE FUNCTION public.reserve_generation_credits(job_id uuid, w uuid, p uuid, u uuid, medium_name text, model_name text, prompt_text text, cost integer, board uuid DEFAULT NULL::uuid) RETURNS public.generation_jobs
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO ''
    AS $$
 select public.reserve_paid_generation(job_id,w,p,u,medium_name,model_name,prompt_text,cost,'personal',md5(concat_ws('|',p,medium_name,model_name,prompt_text,cost)),board);
$$;

CREATE FUNCTION public.reserve_paid_generation(job_id uuid, w uuid, p uuid, u uuid, medium_name text, model_name text, prompt_text text, cost integer, source text, fingerprint text, board uuid DEFAULT NULL::uuid) RETURNS public.generation_jobs
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare had public.run_costs; result public.generation_jobs;
begin
  if cost is null or cost not between 0 and 100000 or fingerprint is null then raise exception 'Invalid run cost'; end if;
  perform private.run_member(w, u);
  select * into had from public.run_costs r where r.job_id = reserve_paid_generation.job_id;
  if found then
    if had.actor_id <> u or had.workspace_id <> w or had.fingerprint <> reserve_paid_generation.fingerprint or had.maximum <> cost then
      raise exception 'This run was already started with something else';
    end if;
    select * into result from public.generation_jobs where id = reserve_paid_generation.job_id;
    return result;
  end if;
  insert into public.generation_jobs(id, workspace_id, project_id, created_by, medium, model, prompt, credits, payment_source, billing_version, canvas_id)
  values (job_id, w, p, u, medium_name, model_name, prompt_text, cost, 'personal', 2, (select id from public.canvases where id = board and workspace_id = w))
  returning * into result;
  insert into public.run_costs(job_id, actor_id, workspace_id, fingerprint, maximum) values (job_id, u, w, fingerprint, cost);
  return result;
end $$;

CREATE FUNCTION public.restore_canvas_items(items uuid[]) RETURNS SETOF uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  r public.canvas_items;
  back uuid[] := '{}';
  board uuid[] := '{}';
  went timestamptz[] := '{}';
begin
  for r in
    select * from public.canvas_items
    where id = any(items) and deleted and deleted_at is not null
    order by deleted_at
    for update
  loop
    if not (private.member(r.workspace_id, true)) then
      raise exception 'Editor access required';
    end if;
    if exists (select 1 from public.canvases where id = r.canvas_id and deleted_at is not null) then
      raise exception 'This canvas is in the Trash. Restore it to change it.';
    end if;
    update public.canvas_items set deleted = false, version = version + 1, updated_at = now()
      where id = r.id;
    back := back || r.id;
    board := board || r.canvas_id;
    went := went || r.deleted_at;
  end loop;
  -- Then the links and notes deleted with them (each saved as deleted
  -- within seconds of its node), once the other end is back too.
  update public.canvas_items l set deleted = false, version = l.version + 1, updated_at = now()
    from unnest(back, board, went) n(id, canvas_id, at)
    where l.canvas_id = n.canvas_id and l.deleted and l.deleted_at is null
      and l.updated_at between n.at - interval '10 seconds' and n.at + interval '10 seconds'
      and (
        (l.content ->> 'type' = 'edge'
          and n.id::text in (l.content ->> 'from', l.content ->> 'to')
          and exists (
            select 1 from public.canvas_items o
            where o.canvas_id = l.canvas_id and not o.deleted
              and o.id::text = case when l.content ->> 'from' = n.id::text
                then l.content ->> 'to' else l.content ->> 'from' end))
        or (l.content ->> 'type' = 'annotation' and l.content ->> 'node' = n.id::text)
      );
  return query select unnest(back);
end $$;

CREATE TABLE public.canvas_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    canvas_id uuid NOT NULL,
    workspace_id uuid NOT NULL,
    content jsonb DEFAULT '{}'::jsonb NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    deleted boolean DEFAULT false NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now(),
    created_by_agent boolean DEFAULT false NOT NULL,
    edited_by uuid,
    edited_at timestamp with time zone,
    edited_by_agent boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    CONSTRAINT canvas_items_content_check CHECK (((jsonb_typeof(content) = 'object'::text) AND (octet_length((content)::text) < 16384)))
);

CREATE FUNCTION public.save_canvas_item(board uuid, item uuid, expected_version integer, payload jsonb, remove boolean DEFAULT false) RETURNS public.canvas_items
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare w uuid; gone timestamptz; result public.canvas_items;
begin
 select workspace_id, deleted_at into w, gone from public.canvases where id=board;
 if not (private.member(w,true)) then raise exception 'Editor access required'; end if;
 if gone is not null then raise exception 'This canvas is in the Trash. Restore it to change it.'; end if;
 if expected_version=0 and not private.member(w,true) and (
  exists(select 1 from public.assets where id=item) or exists(select 1 from public.generation_jobs where id=item)
 ) then raise exception 'Editor access required'; end if;
 if expected_version=0 then
  insert into public.canvas_items(id,canvas_id,workspace_id,content) values(item,board,w,payload) on conflict do nothing returning * into result;
 else
  update public.canvas_items set content=payload,version=version+1,deleted=remove,updated_at=now() where id=item and canvas_id=board and version=expected_version and not deleted returning * into result;
 end if;
 if result.id is null then raise exception 'CONFLICT: This item changed. Refresh and try again.' using errcode='PT409'; end if;
 return result;
end $$;

CREATE FUNCTION public.settle_generation(job uuid, cost integer) RETURNS integer
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO ''
    AS $$ select private.finish_credits(job, cost, false); $$;

CREATE FUNCTION public.site_folder_size(f uuid) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select jsonb_build_object('files', count(o.id), 'bytes', coalesce(sum(coalesce((o.metadata->>'size')::bigint, 0)), 0))
  from public.site_folders s
  left join storage.objects o on o.bucket_id = 'site-files'
    and o.name >= s.workspace_id::text || '/' || s.id::text || '/'
    and o.name < s.workspace_id::text || '/' || s.id::text || '0'
  where s.id = f
  group by s.id;
$$;

CREATE FUNCTION public.storage_full(w uuid) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$ select null::text; $$;

CREATE TABLE public.canvases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    name text NOT NULL,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    cover text,
    cover_at timestamp with time zone,
    project_id uuid,
    thumb_node uuid,
    settings jsonb DEFAULT '{}'::jsonb NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT canvases_cover_check CHECK (((cover IS NULL) OR ((length(cover) <= 12000) AND (cover ~ '^data:image/webp;base64,[A-Za-z0-9+/]+={0,2}$'::text)))),
    CONSTRAINT canvases_name_check CHECK (((length(name) >= 1) AND (length(name) <= 100))),
    CONSTRAINT canvases_settings_known CHECK (((jsonb_typeof(settings) = 'object'::text) AND ((settings - ARRAY['bg'::text, 'color'::text, 'links'::text, 'snap'::text]) = '{}'::jsonb) AND (COALESCE((settings ->> 'bg'::text), 'dots'::text) = ANY (ARRAY['dots'::text, 'lines'::text, 'plain'::text])) AND (COALESCE((settings ->> 'color'::text), 'none'::text) = ANY (ARRAY['none'::text, 'slate'::text, 'blue'::text, 'violet'::text, 'green'::text, 'amber'::text, 'rose'::text])) AND (COALESCE((settings ->> 'links'::text), 'curved'::text) = ANY (ARRAY['curved'::text, 'straight'::text, 'angled'::text])) AND (COALESCE(jsonb_typeof((settings -> 'snap'::text)), 'boolean'::text) = 'boolean'::text)))
);

CREATE FUNCTION public.trash_canvas(board uuid, u uuid, trash boolean DEFAULT true) RETURNS public.canvases
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare c public.canvases;
begin
  select * into c from public.canvases where id = board for update;
  if not found or not private.canvas_deleter(c.workspace_id, c.created_by, u) then
    raise exception 'Only the person who made this canvas or the workspace owner can delete it';
  end if;
  -- Already where it was asked to go: unchanged, so a second request (a
  -- double click, another window) keeps who deleted it and when.
  if trash = (c.deleted_at is not null) then
    return c;
  end if;
  update public.canvases
    set deleted_at = case when trash then now() end,
        deleted_by = case when trash then u end
    where id = board
    returning * into c;
  return c;
end $$;

CREATE FUNCTION public.upload_limit(w uuid, u uuid) RETURNS bigint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select private.upload_limit(w, u);
$$;

CREATE FUNCTION public.version_chain(head uuid, max_rows integer DEFAULT 50) RETURNS TABLE(job_id uuid, asset_id uuid, source_asset uuid, created_by uuid, created_at timestamp with time zone, prompt text, note text, model text, status text, credits integer, kind text, depth integer)
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $_$
  with recursive chain(id, src, d) as (
    select j.id, j.source_asset, 0
    from public.generation_jobs j
    where j.id = head
    union all
    select p.id, p.source_asset, chain.d + 1
    from chain
    join public.assets a on a.id = chain.src
    join public.generation_jobs p
      on p.id = case
        when split_part(a.storage_path, '/', 2) ~ '^[0-9a-f-]{36}$'
          then split_part(a.storage_path, '/', 2)::uuid
      end
    where chain.d < least(greatest(coalesce(max_rows, 50), 1), 200) - 1
  )
  select
    j.id,
    o.id,
    j.source_asset,
    j.created_by,
    j.created_at,
    j.prompt,
    j.note,
    j.model,
    j.status,
    j.credits,
    case
      when split_part(coalesce(j.provider_request_id, ''), ':', 1)
        in ('design', 'edit', 'restore', 'sync', 'create')
        then split_part(j.provider_request_id, ':', 1)
      when j.source_asset is not null then 'revision'
      else 'generated'
    end,
    chain.d
  from chain
  join public.generation_jobs j on j.id = chain.id
  left join public.assets o
    on o.storage_path = j.workspace_id::text || '/' || j.id::text || '/output-0'
  order by chain.d;
$_$;

CREATE TABLE public.agent_calls (
    id bigint NOT NULL,
    key_id uuid NOT NULL,
    user_id uuid NOT NULL,
    client text NOT NULL,
    tool text NOT NULL,
    workspace_id uuid,
    canvas_id uuid,
    job_id uuid,
    credits integer DEFAULT 0 NOT NULL,
    summary text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT agent_calls_client_check CHECK (((length(client) >= 1) AND (length(client) <= 60))),
    CONSTRAINT agent_calls_credits_check CHECK ((credits >= 0)),
    CONSTRAINT agent_calls_summary_check CHECK ((length(summary) <= 300)),
    CONSTRAINT agent_calls_tool_check CHECK (((length(tool) >= 1) AND (length(tool) <= 60)))
);

ALTER TABLE public.agent_calls ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.agent_calls_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.agent_grants (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code_hash text NOT NULL,
    user_id uuid NOT NULL,
    client_name text NOT NULL,
    client_hash text NOT NULL,
    redirect_uri text NOT NULL,
    code_challenge text NOT NULL,
    daily_credits integer,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT agent_grants_client_hash_check CHECK ((client_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT agent_grants_client_name_check CHECK (((length(client_name) >= 1) AND (length(client_name) <= 60))),
    CONSTRAINT agent_grants_code_challenge_check CHECK ((code_challenge ~ '^[A-Za-z0-9_-]{43}$'::text)),
    CONSTRAINT agent_grants_code_hash_check CHECK ((code_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT agent_grants_daily_credits_check CHECK (((daily_credits >= 1) AND (daily_credits <= 100000))),
    CONSTRAINT agent_grants_redirect_uri_check CHECK (((length(redirect_uri) >= 1) AND (length(redirect_uri) <= 500)))
);

CREATE TABLE public.agent_keys (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    hint text NOT NULL,
    token_hash text NOT NULL,
    daily_credits integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_used_at timestamp with time zone,
    revoked_at timestamp with time zone,
    source text DEFAULT 'key'::text NOT NULL,
    CONSTRAINT agent_keys_daily_credits_check CHECK (((daily_credits >= 1) AND (daily_credits <= 100000))),
    CONSTRAINT agent_keys_hint_check CHECK (((length(hint) >= 4) AND (length(hint) <= 8))),
    CONSTRAINT agent_keys_name_check CHECK (((length(name) >= 1) AND (length(name) <= 60))),
    CONSTRAINT agent_keys_source CHECK ((source = ANY (ARRAY['key'::text, 'connect'::text]))),
    CONSTRAINT agent_keys_token_hash_check CHECK ((token_hash ~ '^[0-9a-f]{64}$'::text))
);

CREATE TABLE public.agent_notes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    person uuid,
    workspace_id uuid,
    text text NOT NULL,
    written_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT agent_notes_text_check CHECK (((char_length(btrim(text)) >= 1) AND (char_length(btrim(text)) <= 300))),
    CONSTRAINT agent_notes_whose CHECK (((person IS NULL) <> (workspace_id IS NULL)))
);

CREATE TABLE public.canvas_chat_messages (
    id uuid NOT NULL,
    chat_id uuid NOT NULL,
    workspace_id uuid NOT NULL,
    author_id uuid,
    role text NOT NULL,
    status text DEFAULT 'done'::text NOT NULL,
    text text DEFAULT ''::text NOT NULL,
    attachments jsonb DEFAULT '[]'::jsonb NOT NULL,
    plan jsonb,
    made jsonb,
    applied_by uuid,
    applied_at timestamp with time zone,
    error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    browse jsonb,
    CONSTRAINT canvas_chat_messages_attachments_check CHECK (((jsonb_typeof(attachments) = 'array'::text) AND (jsonb_array_length(attachments) <= 16))),
    CONSTRAINT canvas_chat_messages_browse_check CHECK (((browse IS NULL) OR ((jsonb_typeof(browse) = 'object'::text) AND (octet_length((browse)::text) < 65536)))),
    CONSTRAINT canvas_chat_messages_error_check CHECK (((error IS NULL) OR (char_length(error) <= 500))),
    CONSTRAINT canvas_chat_messages_made_check CHECK (((made IS NULL) OR (jsonb_typeof(made) = 'object'::text))),
    CONSTRAINT canvas_chat_messages_plan_check CHECK (((plan IS NULL) OR ((jsonb_typeof(plan) = 'object'::text) AND (octet_length((plan)::text) < 131072)))),
    CONSTRAINT canvas_chat_messages_role_check CHECK ((role = ANY (ARRAY['user'::text, 'assistant'::text]))),
    CONSTRAINT canvas_chat_messages_status_check CHECK ((status = ANY (ARRAY['thinking'::text, 'writing'::text, 'done'::text, 'failed'::text]))),
    CONSTRAINT canvas_chat_messages_text_check CHECK ((char_length(text) <= 20000))
);

CREATE TABLE public.canvas_item_versions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    seq bigint NOT NULL,
    item_id uuid NOT NULL,
    canvas_id uuid NOT NULL,
    workspace_id uuid NOT NULL,
    kind text NOT NULL,
    edited_by uuid,
    edited_by_agent boolean DEFAULT false NOT NULL,
    changed text[] DEFAULT '{}'::text[] NOT NULL,
    saves integer DEFAULT 1 NOT NULL,
    content jsonb NOT NULL,
    item_version integer NOT NULL,
    restored_from uuid,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    saved_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT canvas_item_versions_kind_check CHECK ((kind = ANY (ARRAY['start'::text, 'create'::text, 'edit'::text, 'run'::text, 'restore'::text])))
);

ALTER TABLE public.canvas_item_versions ALTER COLUMN seq ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.canvas_item_versions_seq_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.canvas_refs (
    canvas_id uuid NOT NULL,
    workspace_id uuid NOT NULL,
    ref uuid NOT NULL
);

CREATE TABLE public.favorites (
    user_id uuid DEFAULT auth.uid() NOT NULL,
    asset_id uuid NOT NULL
);

CREATE TABLE public.generation_helpers (
    id bigint NOT NULL,
    actor_id uuid NOT NULL,
    workspace_id uuid NOT NULL,
    action text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.generation_helpers ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.generation_helpers_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.generation_syncs (
    job_id uuid NOT NULL,
    holder uuid,
    held_until timestamp with time zone,
    synced_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.job_drafts (
    job_id uuid NOT NULL,
    workspace_id uuid NOT NULL,
    html text DEFAULT ''::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT job_drafts_html_check CHECK ((length(html) <= 1000000))
);

CREATE TABLE public.memberships (
    workspace_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT memberships_role_check CHECK ((role = ANY (ARRAY['owner'::text, 'editor'::text, 'viewer'::text])))
);

CREATE TABLE public.person_guides (
    user_id uuid DEFAULT auth.uid() NOT NULL,
    guide text NOT NULL,
    state jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT person_guides_guide_check CHECK ((guide ~ '^[a-z][a-z0-9-]{0,39}$'::text)),
    CONSTRAINT person_guides_state_check CHECK (((jsonb_typeof(state) = 'object'::text) AND (length((state)::text) <= 2000)))
);

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    display_name text DEFAULT 'Creator'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    avatar text,
    post_as jsonb,
    CONSTRAINT profiles_avatar_check CHECK ((avatar ~ '^[0-9a-f-]{36}/[0-9a-z-]{1,64}\.(webp|jpg|png)$'::text)),
    CONSTRAINT profiles_post_as_check CHECK (((post_as IS NULL) OR ((jsonb_typeof(post_as) = 'object'::text) AND (length((post_as)::text) <= 1000))))
);

CREATE TABLE public.projects (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    name text NOT NULL,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT projects_name_check CHECK (((length(name) >= 1) AND (length(name) <= 100)))
);

CREATE TABLE public.provider_keys (
    user_id uuid NOT NULL,
    provider text NOT NULL,
    sealed text NOT NULL,
    last4 text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    tested_at timestamp with time zone,
    test_ok boolean,
    CONSTRAINT provider_keys_last4_check CHECK ((length(last4) <= 4)),
    CONSTRAINT provider_keys_provider_check CHECK ((provider ~ '^[a-z][a-z0-9-]{1,30}$'::text))
);

CREATE TABLE public.provider_outages (
    scope text NOT NULL,
    provider text NOT NULL,
    model text,
    error text,
    since timestamp with time zone DEFAULT now() NOT NULL,
    seen_at timestamp with time zone DEFAULT now() NOT NULL,
    notified_at timestamp with time zone,
    CONSTRAINT provider_outages_error_check CHECK (((error IS NULL) OR (char_length(error) <= 400))),
    CONSTRAINT provider_outages_model_check CHECK (((model IS NULL) OR (char_length(model) <= 200))),
    CONSTRAINT provider_outages_provider_check CHECK (((char_length(provider) >= 1) AND (char_length(provider) <= 60))),
    CONSTRAINT provider_outages_scope_check CHECK (((char_length(scope) >= 1) AND (char_length(scope) <= 200)))
);

CREATE TABLE public.run_costs (
    job_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    workspace_id uuid NOT NULL,
    fingerprint text NOT NULL,
    maximum integer NOT NULL,
    charged integer,
    status text DEFAULT 'reserved'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    settled_at timestamp with time zone,
    CONSTRAINT run_costs_status_check CHECK ((status = ANY (ARRAY['reserved'::text, 'settled'::text, 'refunded'::text])))
);

CREATE TABLE public.site_folders (
    id uuid NOT NULL,
    workspace_id uuid NOT NULL,
    name text NOT NULL,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT site_folders_name_check CHECK (((length(name) >= 1) AND (length(name) <= 120)))
);

CREATE TABLE public.workspace_fonts (
    id uuid NOT NULL,
    workspace_id uuid NOT NULL,
    family text NOT NULL,
    style text NOT NULL,
    weight_min smallint NOT NULL,
    weight_max smallint NOT NULL,
    italic boolean DEFAULT false NOT NULL,
    format text NOT NULL,
    storage_path text NOT NULL,
    size_bytes integer NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT workspace_fonts_check CHECK ((((weight_max >= 1) AND (weight_max <= 1000)) AND (weight_max >= weight_min))),
    CONSTRAINT workspace_fonts_check1 CHECK (((split_part(storage_path, '/'::text, 1) = (workspace_id)::text) AND (split_part(storage_path, '/'::text, 2) = (id)::text))),
    CONSTRAINT workspace_fonts_family_check CHECK (((char_length(family) >= 1) AND (char_length(family) <= 64))),
    CONSTRAINT workspace_fonts_format_check CHECK ((format = ANY (ARRAY['ttf'::text, 'otf'::text, 'woff'::text, 'woff2'::text]))),
    CONSTRAINT workspace_fonts_size_bytes_check CHECK (((size_bytes >= 1) AND (size_bytes <= 10485760))),
    CONSTRAINT workspace_fonts_style_check CHECK (((char_length(style) >= 1) AND (char_length(style) <= 64))),
    CONSTRAINT workspace_fonts_weight_min_check CHECK (((weight_min >= 1) AND (weight_min <= 1000)))
);

CREATE TABLE public.workspace_nodes (
    id uuid NOT NULL,
    workspace_id uuid NOT NULL,
    name text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    icon text DEFAULT 'sliders'::text NOT NULL,
    source jsonb NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    published_id uuid,
    CONSTRAINT workspace_nodes_description_check CHECK ((char_length(description) <= 300)),
    CONSTRAINT workspace_nodes_icon_check CHECK ((icon ~ '^[a-z0-9-]{1,32}$'::text)),
    CONSTRAINT workspace_nodes_name_check CHECK (((char_length(name) >= 1) AND (char_length(name) <= 60))),
    CONSTRAINT workspace_nodes_source_check CHECK (((jsonb_typeof(source) = 'object'::text) AND (COALESCE((source ->> 'kind'::text), ''::text) = ANY (ARRAY['catalog'::text, 'canvas'::text, 'published'::text])) AND (pg_column_size(source) <= 512) AND (((source ->> 'kind'::text) = 'published'::text) = (published_id IS NOT NULL))))
);

CREATE TABLE public.workspace_skills (
    id uuid NOT NULL,
    workspace_id uuid NOT NULL,
    name text NOT NULL,
    description text NOT NULL,
    folder uuid NOT NULL,
    files jsonb DEFAULT '[]'::jsonb NOT NULL,
    size_bytes integer NOT NULL,
    source jsonb NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT workspace_skills_description_check CHECK (((char_length(description) >= 1) AND (char_length(description) <= 1024))),
    CONSTRAINT workspace_skills_files_check CHECK (((jsonb_typeof(files) = 'array'::text) AND ((jsonb_array_length(files) >= 1) AND (jsonb_array_length(files) <= 150)) AND (pg_column_size(files) <= 65536))),
    CONSTRAINT workspace_skills_name_check CHECK ((name ~ '^[a-z0-9][a-z0-9-]{0,63}$'::text)),
    CONSTRAINT workspace_skills_size_bytes_check CHECK (((size_bytes >= 1) AND (size_bytes <= 8388608))),
    CONSTRAINT workspace_skills_source_check CHECK (((jsonb_typeof(source) = 'object'::text) AND (source ? 'kind'::text) AND (pg_column_size(source) <= 2048)))
);

CREATE TABLE public.workspaces (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    kind text NOT NULL,
    owner_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    collaboration_epoch integer DEFAULT 1 NOT NULL,
    logo_path text,
    general_icon text,
    CONSTRAINT workspace_logo_folder CHECK (((logo_path IS NULL) OR ((split_part(logo_path, '/'::text, 1) = (id)::text) AND (split_part(logo_path, '/'::text, 2) = 'team'::text)))),
    CONSTRAINT workspaces_general_icon CHECK (((general_icon IS NULL) OR (((char_length(general_icon) >= 1) AND (char_length(general_icon) <= 16)) AND (general_icon !~ '[[:space:]<>]'::text)) OR ((general_icon ~ '^[0-9a-f-]{36}/chat/[0-9a-f-]{36}/[0-9a-f-]{36}/icon\.(webp|jpg|png)$'::text) AND (split_part(general_icon, '/'::text, 1) = (id)::text) AND (split_part(general_icon, '/'::text, 3) = (id)::text)))),
    CONSTRAINT workspaces_kind_check CHECK ((kind = ANY (ARRAY['personal'::text, 'team'::text]))),
    CONSTRAINT workspaces_name_check CHECK (((length(name) >= 1) AND (length(name) <= 80)))
);

ALTER TABLE ONLY public.agent_calls
    ADD CONSTRAINT agent_calls_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.agent_grants
    ADD CONSTRAINT agent_grants_code_hash_key UNIQUE (code_hash);

ALTER TABLE ONLY public.agent_grants
    ADD CONSTRAINT agent_grants_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.agent_keys
    ADD CONSTRAINT agent_keys_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.agent_keys
    ADD CONSTRAINT agent_keys_token_hash_key UNIQUE (token_hash);

ALTER TABLE ONLY public.agent_notes
    ADD CONSTRAINT agent_notes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.assets
    ADD CONSTRAINT assets_id_workspace_id_key UNIQUE (id, workspace_id);

ALTER TABLE ONLY public.assets
    ADD CONSTRAINT assets_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.assets
    ADD CONSTRAINT assets_storage_path_key UNIQUE (storage_path);

ALTER TABLE ONLY public.canvas_chat_messages
    ADD CONSTRAINT canvas_chat_messages_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.canvas_chats
    ADD CONSTRAINT canvas_chats_id_workspace_id_key UNIQUE (id, workspace_id);

ALTER TABLE ONLY public.canvas_chats
    ADD CONSTRAINT canvas_chats_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.canvas_item_versions
    ADD CONSTRAINT canvas_item_versions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.canvas_items
    ADD CONSTRAINT canvas_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.canvas_marks
    ADD CONSTRAINT canvas_marks_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.canvas_refs
    ADD CONSTRAINT canvas_refs_pkey PRIMARY KEY (canvas_id, ref);

ALTER TABLE ONLY public.canvases
    ADD CONSTRAINT canvases_id_workspace_id_key UNIQUE (id, workspace_id);

ALTER TABLE ONLY public.canvases
    ADD CONSTRAINT canvases_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.favorites
    ADD CONSTRAINT favorites_pkey PRIMARY KEY (user_id, asset_id);

ALTER TABLE ONLY public.generation_helpers
    ADD CONSTRAINT generation_helpers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.generation_jobs
    ADD CONSTRAINT generation_jobs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.generation_jobs
    ADD CONSTRAINT generation_jobs_provider_request_id_key UNIQUE (provider_request_id);

ALTER TABLE ONLY public.generation_syncs
    ADD CONSTRAINT generation_syncs_pkey PRIMARY KEY (job_id);

ALTER TABLE ONLY public.job_drafts
    ADD CONSTRAINT job_drafts_pkey PRIMARY KEY (job_id);

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_pkey PRIMARY KEY (workspace_id, user_id);

ALTER TABLE ONLY public.person_guides
    ADD CONSTRAINT person_guides_pkey PRIMARY KEY (user_id, guide);

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_id_workspace_id_key UNIQUE (id, workspace_id);

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.provider_keys
    ADD CONSTRAINT provider_keys_pkey PRIMARY KEY (user_id, provider);

ALTER TABLE ONLY public.provider_outages
    ADD CONSTRAINT provider_outages_pkey PRIMARY KEY (scope);

ALTER TABLE ONLY public.run_costs
    ADD CONSTRAINT run_costs_pkey PRIMARY KEY (job_id);

ALTER TABLE ONLY public.site_folders
    ADD CONSTRAINT site_folders_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.workspace_fonts
    ADD CONSTRAINT workspace_fonts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.workspace_fonts
    ADD CONSTRAINT workspace_fonts_storage_path_key UNIQUE (storage_path);

ALTER TABLE ONLY public.workspace_nodes
    ADD CONSTRAINT workspace_nodes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.workspace_skills
    ADD CONSTRAINT workspace_skills_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.workspace_skills
    ADD CONSTRAINT workspace_skills_workspace_id_name_key UNIQUE (workspace_id, name);

ALTER TABLE ONLY public.workspaces
    ADD CONSTRAINT workspaces_pkey PRIMARY KEY (id);

CREATE INDEX agent_calls_key ON public.agent_calls USING btree (key_id, created_at DESC);

CREATE INDEX agent_calls_user ON public.agent_calls USING btree (user_id, created_at DESC);

CREATE INDEX agent_grants_user ON public.agent_grants USING btree (user_id, created_at DESC);

CREATE INDEX agent_keys_user ON public.agent_keys USING btree (user_id, created_at DESC);

CREATE INDEX agent_notes_person ON public.agent_notes USING btree (person, created_at) WHERE (person IS NOT NULL);

CREATE INDEX agent_notes_workspace ON public.agent_notes USING btree (workspace_id, created_at) WHERE (workspace_id IS NOT NULL);

CREATE INDEX assets_changed ON public.assets USING btree (workspace_id, updated_at);

CREATE INDEX assets_folder ON public.assets USING btree (workspace_id, split_part(storage_path, '/'::text, 2));

CREATE INDEX assets_trashed_in ON public.assets USING btree (workspace_id) WHERE (trashed_with IS NOT NULL);

CREATE INDEX assets_trashed_with ON public.assets USING btree (trashed_with) WHERE (trashed_with IS NOT NULL);

CREATE INDEX assets_workspace ON public.assets USING btree (workspace_id, created_at DESC);

CREATE INDEX canvas_chat_messages_chat ON public.canvas_chat_messages USING btree (chat_id, created_at);

CREATE INDEX canvas_chats_canvas ON public.canvas_chats USING btree (canvas_id, updated_at DESC);

CREATE INDEX canvas_chats_workspace ON public.canvas_chats USING btree (workspace_id, updated_at DESC);

CREATE INDEX canvas_item_versions_canvas ON public.canvas_item_versions USING btree (canvas_id);

CREATE INDEX canvas_item_versions_item ON public.canvas_item_versions USING btree (item_id, seq DESC);

CREATE INDEX canvas_items_canvas ON public.canvas_items USING btree (canvas_id);

CREATE INDEX canvas_items_trash ON public.canvas_items USING btree (workspace_id, deleted_at DESC) WHERE (deleted_at IS NOT NULL);

CREATE INDEX canvas_items_workspace ON public.canvas_items USING btree (workspace_id);

CREATE INDEX canvas_marks_canvas ON public.canvas_marks USING btree (canvas_id, board) WHERE (deleted_at IS NULL);

CREATE INDEX canvas_marks_workspace ON public.canvas_marks USING btree (workspace_id);

CREATE INDEX canvas_refs_ref ON public.canvas_refs USING btree (ref, workspace_id);

CREATE INDEX canvases_changed ON public.canvases USING btree (workspace_id, updated_at);

CREATE INDEX canvases_project ON public.canvases USING btree (project_id) WHERE (project_id IS NOT NULL);

CREATE INDEX canvases_trash ON public.canvases USING btree (workspace_id, deleted_at) WHERE (deleted_at IS NOT NULL);

CREATE INDEX generation_helpers_time ON public.generation_helpers USING btree (created_at);

CREATE INDEX generation_jobs_canvas ON public.generation_jobs USING btree (canvas_id) WHERE (canvas_id IS NOT NULL);

CREATE INDEX generation_jobs_failure ON public.generation_jobs USING btree (created_at) WHERE (failure IS NOT NULL);

CREATE INDEX generation_jobs_open ON public.generation_jobs USING btree (updated_at) WHERE (status = ANY (ARRAY['submitting'::text, 'queued'::text, 'in_progress'::text, 'saving'::text, 'unknown'::text]));

CREATE INDEX generation_jobs_source_asset ON public.generation_jobs USING btree (source_asset) WHERE (source_asset IS NOT NULL);

CREATE INDEX generation_jobs_updated ON public.generation_jobs USING btree (updated_at, id);

CREATE INDEX jobs_workspace ON public.generation_jobs USING btree (workspace_id, created_at DESC);

CREATE INDEX memberships_user ON public.memberships USING btree (user_id);

CREATE UNIQUE INDEX one_personal_workspace ON public.workspaces USING btree (owner_id) WHERE (kind = 'personal'::text);

CREATE INDEX site_folders_workspace ON public.site_folders USING btree (workspace_id, created_at DESC);

CREATE INDEX workspace_fonts_family ON public.workspace_fonts USING btree (workspace_id, family);

CREATE UNIQUE INDEX workspace_nodes_canvas ON public.workspace_nodes USING btree (workspace_id, ((source ->> 'asset'::text))) WHERE ((source ->> 'kind'::text) = 'canvas'::text);

CREATE UNIQUE INDEX workspace_nodes_catalog ON public.workspace_nodes USING btree (workspace_id, ((source ->> 'slug'::text))) WHERE ((source ->> 'kind'::text) = 'catalog'::text);

CREATE INDEX workspace_nodes_installs ON public.workspace_nodes USING btree (published_id) WHERE (published_id IS NOT NULL);

CREATE UNIQUE INDEX workspace_nodes_published ON public.workspace_nodes USING btree (workspace_id, published_id) WHERE (published_id IS NOT NULL);

CREATE INDEX workspace_nodes_workspace ON public.workspace_nodes USING btree (workspace_id, created_at);

CREATE TRIGGER assets_touch BEFORE UPDATE ON public.assets FOR EACH ROW EXECUTE FUNCTION private.assets_touch();

CREATE TRIGGER assets_trashed_with BEFORE INSERT OR UPDATE ON public.assets FOR EACH ROW EXECUTE FUNCTION private.assets_trashed_with();

CREATE TRIGGER canvas_item_refs AFTER INSERT OR UPDATE OF content ON public.canvas_items FOR EACH ROW EXECUTE FUNCTION private.note_canvas_refs();

CREATE TRIGGER canvas_items_files AFTER INSERT OR UPDATE ON public.canvas_items FOR EACH ROW EXECUTE FUNCTION private.canvas_items_files();

CREATE TRIGGER canvas_items_stamp BEFORE INSERT OR UPDATE ON public.canvas_items FOR EACH ROW EXECUTE FUNCTION private.canvas_items_stamp();

CREATE TRIGGER canvas_items_trash BEFORE INSERT OR UPDATE ON public.canvas_items FOR EACH ROW EXECUTE FUNCTION private.canvas_items_trash();

CREATE TRIGGER canvas_items_version AFTER INSERT OR UPDATE ON public.canvas_items FOR EACH ROW EXECUTE FUNCTION private.canvas_items_version();

CREATE TRIGGER canvases_guard_project BEFORE UPDATE OF project_id ON public.canvases FOR EACH ROW EXECUTE FUNCTION private.guard_canvas_project();

CREATE TRIGGER canvases_touch BEFORE UPDATE ON public.canvases FOR EACH ROW EXECUTE FUNCTION private.canvases_touch();

CREATE TRIGGER membership_collaboration_epoch AFTER INSERT OR DELETE OR UPDATE ON public.memberships FOR EACH ROW EXECUTE FUNCTION private.rotate_collaboration_epoch();

CREATE TRIGGER protect_team_credits BEFORE DELETE ON public.workspaces FOR EACH ROW EXECUTE FUNCTION private.guard_running_jobs();

ALTER TABLE ONLY public.agent_calls
    ADD CONSTRAINT agent_calls_key_id_fkey FOREIGN KEY (key_id) REFERENCES public.agent_keys(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.agent_calls
    ADD CONSTRAINT agent_calls_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.agent_calls
    ADD CONSTRAINT agent_calls_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.agent_grants
    ADD CONSTRAINT agent_grants_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.agent_keys
    ADD CONSTRAINT agent_keys_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.agent_notes
    ADD CONSTRAINT agent_notes_person_fkey FOREIGN KEY (person) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.agent_notes
    ADD CONSTRAINT agent_notes_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.agent_notes
    ADD CONSTRAINT agent_notes_written_by_fkey FOREIGN KEY (written_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.assets
    ADD CONSTRAINT assets_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

ALTER TABLE ONLY public.assets
    ADD CONSTRAINT assets_project_fkey FOREIGN KEY (project_id, workspace_id) REFERENCES public.projects(id, workspace_id) ON DELETE SET NULL (project_id);

ALTER TABLE ONLY public.assets
    ADD CONSTRAINT assets_trashed_with_fkey FOREIGN KEY (trashed_with) REFERENCES public.canvas_items(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.assets
    ADD CONSTRAINT assets_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.canvas_chat_messages
    ADD CONSTRAINT canvas_chat_messages_applied_by_fkey FOREIGN KEY (applied_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.canvas_chat_messages
    ADD CONSTRAINT canvas_chat_messages_author_id_fkey FOREIGN KEY (author_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.canvas_chat_messages
    ADD CONSTRAINT canvas_chat_messages_chat_id_workspace_id_fkey FOREIGN KEY (chat_id, workspace_id) REFERENCES public.canvas_chats(id, workspace_id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY public.canvas_chats
    ADD CONSTRAINT canvas_chats_canvas_id_workspace_id_fkey FOREIGN KEY (canvas_id, workspace_id) REFERENCES public.canvases(id, workspace_id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY public.canvas_chats
    ADD CONSTRAINT canvas_chats_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.canvas_item_versions
    ADD CONSTRAINT canvas_item_versions_canvas_id_workspace_id_fkey FOREIGN KEY (canvas_id, workspace_id) REFERENCES public.canvases(id, workspace_id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY public.canvas_item_versions
    ADD CONSTRAINT canvas_item_versions_edited_by_fkey FOREIGN KEY (edited_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.canvas_item_versions
    ADD CONSTRAINT canvas_item_versions_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.canvas_items(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.canvas_items
    ADD CONSTRAINT canvas_items_canvas_id_workspace_id_fkey FOREIGN KEY (canvas_id, workspace_id) REFERENCES public.canvases(id, workspace_id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY public.canvas_items
    ADD CONSTRAINT canvas_items_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.canvas_items
    ADD CONSTRAINT canvas_items_deleted_by_fkey FOREIGN KEY (deleted_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.canvas_items
    ADD CONSTRAINT canvas_items_edited_by_fkey FOREIGN KEY (edited_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.canvas_marks
    ADD CONSTRAINT canvas_marks_author_id_fkey FOREIGN KEY (author_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.canvas_marks
    ADD CONSTRAINT canvas_marks_canvas_id_workspace_id_fkey FOREIGN KEY (canvas_id, workspace_id) REFERENCES public.canvases(id, workspace_id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY public.canvas_marks
    ADD CONSTRAINT canvas_marks_edited_by_fkey FOREIGN KEY (edited_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.canvas_refs
    ADD CONSTRAINT canvas_refs_canvas_id_fkey FOREIGN KEY (canvas_id) REFERENCES public.canvases(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.canvases
    ADD CONSTRAINT canvases_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

ALTER TABLE ONLY public.canvases
    ADD CONSTRAINT canvases_deleted_by_fkey FOREIGN KEY (deleted_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.canvases
    ADD CONSTRAINT canvases_project_fkey FOREIGN KEY (project_id, workspace_id) REFERENCES public.projects(id, workspace_id) ON DELETE SET NULL (project_id);

ALTER TABLE ONLY public.canvases
    ADD CONSTRAINT canvases_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.favorites
    ADD CONSTRAINT favorites_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES public.assets(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.favorites
    ADD CONSTRAINT favorites_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.generation_jobs
    ADD CONSTRAINT generation_jobs_canvas_id_fkey FOREIGN KEY (canvas_id) REFERENCES public.canvases(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.generation_jobs
    ADD CONSTRAINT generation_jobs_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

ALTER TABLE ONLY public.generation_jobs
    ADD CONSTRAINT generation_jobs_project_fkey FOREIGN KEY (project_id, workspace_id) REFERENCES public.projects(id, workspace_id) ON DELETE SET NULL (project_id);

ALTER TABLE ONLY public.generation_jobs
    ADD CONSTRAINT generation_jobs_source_asset_fk FOREIGN KEY (source_asset, workspace_id) REFERENCES public.assets(id, workspace_id) ON DELETE SET NULL (source_asset);

ALTER TABLE ONLY public.generation_jobs
    ADD CONSTRAINT generation_jobs_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.generation_syncs
    ADD CONSTRAINT generation_syncs_job_id_fkey FOREIGN KEY (job_id) REFERENCES public.generation_jobs(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.job_drafts
    ADD CONSTRAINT job_drafts_job_id_fkey FOREIGN KEY (job_id) REFERENCES public.generation_jobs(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.job_drafts
    ADD CONSTRAINT job_drafts_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_profile FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.person_guides
    ADD CONSTRAINT person_guides_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.provider_keys
    ADD CONSTRAINT provider_keys_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.run_costs
    ADD CONSTRAINT run_costs_job_id_fkey FOREIGN KEY (job_id) REFERENCES public.generation_jobs(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.run_costs
    ADD CONSTRAINT run_costs_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.site_folders
    ADD CONSTRAINT site_folders_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

ALTER TABLE ONLY public.site_folders
    ADD CONSTRAINT site_folders_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.workspace_fonts
    ADD CONSTRAINT workspace_fonts_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.workspace_fonts
    ADD CONSTRAINT workspace_fonts_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.workspace_nodes
    ADD CONSTRAINT workspace_nodes_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.workspace_nodes
    ADD CONSTRAINT workspace_nodes_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.workspace_skills
    ADD CONSTRAINT workspace_skills_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.workspace_skills
    ADD CONSTRAINT workspace_skills_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.workspaces
    ADD CONSTRAINT workspaces_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE POLICY "Members read what runs cost" ON public.run_costs FOR SELECT TO authenticated USING (private.member(workspace_id));

ALTER TABLE public.agent_calls ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.agent_grants ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.agent_keys ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.agent_notes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.assets ENABLE ROW LEVEL SECURITY;

CREATE POLICY assets_add ON public.assets FOR INSERT TO authenticated WITH CHECK (((workspace_id = ANY (ARRAY( SELECT private.my_workspaces(true) AS my_workspaces))) AND (created_by = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM storage.objects
  WHERE ((objects.bucket_id = 'library'::text) AND (objects.name = assets.storage_path))))));

CREATE POLICY assets_edit ON public.assets FOR UPDATE TO authenticated USING ((workspace_id = ANY (ARRAY( SELECT private.my_workspaces(true) AS my_workspaces)))) WITH CHECK ((workspace_id = ANY (ARRAY( SELECT private.my_workspaces(true) AS my_workspaces))));

CREATE POLICY assets_file_size ON public.assets AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((COALESCE(( SELECT ((o.metadata ->> 'size'::text))::bigint AS int8
   FROM storage.objects o
  WHERE ((o.bucket_id = 'library'::text) AND (o.name = assets.storage_path))), (0)::bigint) <= private.upload_limit(workspace_id, ( SELECT auth.uid() AS uid))));

CREATE POLICY assets_read ON public.assets FOR SELECT TO authenticated USING ((workspace_id = ANY (ARRAY( SELECT private.my_workspaces() AS my_workspaces))));

ALTER TABLE public.canvas_chat_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY canvas_chat_messages_read ON public.canvas_chat_messages FOR SELECT TO authenticated USING ((workspace_id = ANY (ARRAY( SELECT private.my_workspaces() AS my_workspaces))));

ALTER TABLE public.canvas_chats ENABLE ROW LEVEL SECURITY;

CREATE POLICY canvas_chats_read ON public.canvas_chats FOR SELECT TO authenticated USING ((workspace_id = ANY (ARRAY( SELECT private.my_workspaces() AS my_workspaces))));

ALTER TABLE public.canvas_item_versions ENABLE ROW LEVEL SECURITY;

CREATE POLICY canvas_item_versions_read ON public.canvas_item_versions FOR SELECT TO authenticated USING ((workspace_id = ANY (ARRAY( SELECT private.my_workspaces() AS my_workspaces))));

ALTER TABLE public.canvas_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY canvas_items_read ON public.canvas_items FOR SELECT TO authenticated USING ((workspace_id = ANY (ARRAY( SELECT private.my_workspaces() AS my_workspaces))));

ALTER TABLE public.canvas_marks ENABLE ROW LEVEL SECURITY;

CREATE POLICY canvas_marks_read ON public.canvas_marks FOR SELECT TO authenticated USING ((workspace_id = ANY (ARRAY( SELECT private.my_workspaces() AS my_workspaces))));

ALTER TABLE public.canvas_refs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.canvases ENABLE ROW LEVEL SECURITY;

CREATE POLICY canvases_add ON public.canvases FOR INSERT TO authenticated WITH CHECK (((workspace_id = ANY (ARRAY( SELECT private.my_workspaces(true) AS my_workspaces))) AND (created_by = ( SELECT auth.uid() AS uid)) AND (deleted_at IS NULL) AND (deleted_by IS NULL)));

CREATE POLICY canvases_edit ON public.canvases FOR UPDATE TO authenticated USING (((workspace_id = ANY (ARRAY( SELECT private.my_workspaces(true) AS my_workspaces))) AND (deleted_at IS NULL))) WITH CHECK (((workspace_id = ANY (ARRAY( SELECT private.my_workspaces(true) AS my_workspaces))) AND (deleted_at IS NULL)));

CREATE POLICY canvases_read ON public.canvases FOR SELECT TO authenticated USING ((workspace_id = ANY (ARRAY( SELECT private.my_workspaces() AS my_workspaces))));

ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;

CREATE POLICY favorites_add ON public.favorites FOR INSERT TO authenticated WITH CHECK (((user_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM public.assets
  WHERE (assets.id = favorites.asset_id)))));

CREATE POLICY favorites_read ON public.favorites FOR SELECT TO authenticated USING ((user_id = auth.uid()));

CREATE POLICY favorites_remove ON public.favorites FOR DELETE TO authenticated USING ((user_id = auth.uid()));

ALTER TABLE public.generation_helpers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.generation_jobs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.generation_syncs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.job_drafts ENABLE ROW LEVEL SECURITY;

CREATE POLICY job_drafts_read ON public.job_drafts FOR SELECT TO authenticated USING ((workspace_id = ANY (ARRAY( SELECT private.my_workspaces() AS my_workspaces))));

CREATE POLICY jobs_read ON public.generation_jobs FOR SELECT TO authenticated USING ((workspace_id = ANY (ARRAY( SELECT private.my_workspaces() AS my_workspaces))));

CREATE POLICY members_read ON public.memberships FOR SELECT TO authenticated USING (private.member(workspace_id));

ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.person_guides ENABLE ROW LEVEL SECURITY;

CREATE POLICY person_guides_add ON public.person_guides FOR INSERT TO authenticated WITH CHECK ((user_id = auth.uid()));

CREATE POLICY person_guides_change ON public.person_guides FOR UPDATE TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));

CREATE POLICY person_guides_read ON public.person_guides FOR SELECT TO authenticated USING ((user_id = auth.uid()));

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY profiles_edit ON public.profiles FOR UPDATE TO authenticated USING ((id = auth.uid())) WITH CHECK ((id = auth.uid()));

CREATE POLICY profiles_read ON public.profiles FOR SELECT TO authenticated USING (((id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.user_id = profiles.id) AND private.member(m.workspace_id))))));

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

CREATE POLICY projects_add ON public.projects FOR INSERT TO authenticated WITH CHECK (((workspace_id = ANY (ARRAY( SELECT private.my_workspaces(true) AS my_workspaces))) AND (created_by = ( SELECT auth.uid() AS uid))));

CREATE POLICY projects_read ON public.projects FOR SELECT TO authenticated USING ((workspace_id = ANY (ARRAY( SELECT private.my_workspaces() AS my_workspaces))));

CREATE POLICY projects_remove ON public.projects FOR DELETE TO authenticated USING (((workspace_id = ANY (ARRAY( SELECT private.my_workspaces(true) AS my_workspaces))) AND ((created_by = ( SELECT auth.uid() AS uid)) OR private.owner(workspace_id))));

ALTER TABLE public.provider_keys ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.provider_outages ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.run_costs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.site_folders ENABLE ROW LEVEL SECURITY;

CREATE POLICY site_folders_add ON public.site_folders FOR INSERT TO authenticated WITH CHECK ((private.member(workspace_id, true) AND (created_by = ( SELECT auth.uid() AS uid))));

CREATE POLICY site_folders_read ON public.site_folders FOR SELECT TO authenticated USING (private.member(workspace_id));

ALTER TABLE public.workspace_fonts ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.workspace_nodes ENABLE ROW LEVEL SECURITY;

CREATE POLICY workspace_read ON public.workspaces FOR SELECT TO authenticated USING ((id = ANY (ARRAY( SELECT private.my_workspaces() AS my_workspaces))));

ALTER TABLE public.workspace_skills ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA private TO authenticated;
GRANT USAGE ON SCHEMA private TO service_role;

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO service_role;

REVOKE ALL ON FUNCTION private.bootstrap_user() FROM PUBLIC;

REVOKE ALL ON FUNCTION private.run_member(w uuid, u uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION private.canvas_collaboration_topic(topic text, writing boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION private.canvas_collaboration_topic(topic text, writing boolean) TO authenticated;

REVOKE ALL ON FUNCTION private.canvas_deleter(w uuid, creator uuid, u uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION private.canvas_items_stamp() FROM PUBLIC;

REVOKE ALL ON FUNCTION private.canvas_items_version() FROM PUBLIC;

REVOKE ALL ON FUNCTION private.canvas_role(board uuid, u uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION private.chat_file_canvas(path text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.chat_file_canvas(path text) TO authenticated;
GRANT ALL ON FUNCTION private.chat_file_canvas(path text) TO service_role;

REVOKE ALL ON FUNCTION private.chat_trashed(chat uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION private.chat_upload_ok(path text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.chat_upload_ok(path text) TO authenticated;
GRANT ALL ON FUNCTION private.chat_upload_ok(path text) TO service_role;

REVOKE ALL ON FUNCTION private.file_limit(w uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.file_limit(w uuid) TO authenticated;

REVOKE ALL ON FUNCTION private.files_shown(w uuid, files uuid[], others uuid[], trashed boolean) FROM PUBLIC;

REVOKE ALL ON FUNCTION private.finish_credits(j uuid, c integer, refund boolean) FROM PUBLIC;

REVOKE ALL ON FUNCTION private.guard_canvas_project() FROM PUBLIC;

REVOKE ALL ON FUNCTION private.guard_running_jobs() FROM PUBLIC;

GRANT SELECT,INSERT ON TABLE public.assets TO authenticated;
GRANT ALL ON TABLE public.assets TO service_role;

GRANT UPDATE(project_id) ON TABLE public.assets TO authenticated;

GRANT UPDATE(name) ON TABLE public.assets TO authenticated;

GRANT UPDATE(archived) ON TABLE public.assets TO authenticated;

REVOKE ALL ON FUNCTION private.item_changes(a jsonb, b jsonb) FROM PUBLIC;

REVOKE ALL ON FUNCTION private.item_files(w uuid, refs text[]) FROM PUBLIC;

REVOKE ALL ON FUNCTION private.item_quiet_keys() FROM PUBLIC;

REVOKE ALL ON FUNCTION private.item_refs(c jsonb) FROM PUBLIC;

REVOKE ALL ON FUNCTION private.json_count(j jsonb) FROM PUBLIC;

REVOKE ALL ON FUNCTION private.member(w uuid, edit boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION private.member(w uuid, edit boolean) TO authenticated;

REVOKE ALL ON FUNCTION private.my_workspaces(edit boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION private.my_workspaces(edit boolean) TO authenticated;
GRANT ALL ON FUNCTION private.my_workspaces(edit boolean) TO service_role;

REVOKE ALL ON FUNCTION private.note_canvas_refs() FROM PUBLIC;

REVOKE ALL ON FUNCTION private.owner(w uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.owner(w uuid) TO authenticated;

REVOKE ALL ON FUNCTION private.rotate_collaboration_epoch() FROM PUBLIC;

REVOKE ALL ON FUNCTION private.storage_workspace(path text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.storage_workspace(path text) TO authenticated;

REVOKE ALL ON FUNCTION private.upload_limit(w uuid, u uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.upload_limit(w uuid, u uuid) TO authenticated;

REVOKE ALL ON FUNCTION private.workspace_bytes(w uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION public.canvas_snapshots(w uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.canvas_snapshots(w uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.claim_chat_plan(msg uuid, u uuid, prompt uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.claim_chat_plan(msg uuid, u uuid, prompt uuid) TO service_role;

REVOKE ALL ON FUNCTION public.claim_generation_helper(u uuid, w uuid, action_name text, board uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.claim_generation_helper(u uuid, w uuid, action_name text, board uuid) TO service_role;

GRANT SELECT ON TABLE public.generation_jobs TO authenticated;
GRANT ALL ON TABLE public.generation_jobs TO service_role;

REVOKE ALL ON FUNCTION public.claim_generation_syncs(worker uuid, job_ids uuid[], batch_size integer, hold_seconds integer, synced_before timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.claim_generation_syncs(worker uuid, job_ids uuid[], batch_size integer, hold_seconds integer, synced_before timestamp with time zone) TO service_role;

REVOKE ALL ON FUNCTION public.delete_canvas(board uuid, u uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.delete_canvas(board uuid, u uuid) TO service_role;

REVOKE ALL ON FUNCTION public.delete_canvas_chat(chat uuid, u uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.delete_canvas_chat(chat uuid, u uuid) TO service_role;

REVOKE ALL ON FUNCTION public.delete_canvas_items(w uuid, u uuid, ids uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.delete_canvas_items(w uuid, u uuid, ids uuid[]) TO service_role;

REVOKE ALL ON FUNCTION public.delete_files(w uuid, u uuid, ids uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.delete_files(w uuid, u uuid, ids uuid[]) TO service_role;

GRANT SELECT ON TABLE public.canvas_marks TO authenticated;
GRANT ALL ON TABLE public.canvas_marks TO service_role;

REVOKE ALL ON FUNCTION public.draw_marks(board uuid, drawing uuid, put jsonb, removed uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.draw_marks(board uuid, drawing uuid, put jsonb, removed uuid[]) TO authenticated;

REVOKE ALL ON FUNCTION public.file_limit(w uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.file_limit(w uuid) TO service_role;

REVOKE ALL ON FUNCTION public.job_draft(job uuid, after integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.job_draft(job uuid, after integer) TO authenticated;

REVOKE ALL ON FUNCTION public.refund_generation(job uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.refund_generation(job uuid) TO service_role;

GRANT SELECT ON TABLE public.canvas_chats TO authenticated;
GRANT ALL ON TABLE public.canvas_chats TO service_role;

REVOKE ALL ON FUNCTION public.rename_canvas_chat(chat uuid, u uuid, new_title text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rename_canvas_chat(chat uuid, u uuid, new_title text) TO service_role;

REVOKE ALL ON FUNCTION public.reserve_generation_credits(job_id uuid, w uuid, p uuid, u uuid, medium_name text, model_name text, prompt_text text, cost integer, board uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reserve_generation_credits(job_id uuid, w uuid, p uuid, u uuid, medium_name text, model_name text, prompt_text text, cost integer, board uuid) TO service_role;

REVOKE ALL ON FUNCTION public.reserve_paid_generation(job_id uuid, w uuid, p uuid, u uuid, medium_name text, model_name text, prompt_text text, cost integer, source text, fingerprint text, board uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reserve_paid_generation(job_id uuid, w uuid, p uuid, u uuid, medium_name text, model_name text, prompt_text text, cost integer, source text, fingerprint text, board uuid) TO service_role;

REVOKE ALL ON FUNCTION public.restore_canvas_items(items uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.restore_canvas_items(items uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.restore_canvas_items(items uuid[]) TO service_role;

GRANT SELECT ON TABLE public.canvas_items TO authenticated;
GRANT ALL ON TABLE public.canvas_items TO service_role;

REVOKE ALL ON FUNCTION public.save_canvas_item(board uuid, item uuid, expected_version integer, payload jsonb, remove boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.save_canvas_item(board uuid, item uuid, expected_version integer, payload jsonb, remove boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.settle_generation(job uuid, cost integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.settle_generation(job uuid, cost integer) TO service_role;

REVOKE ALL ON FUNCTION public.site_folder_size(f uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.site_folder_size(f uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.storage_full(w uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.storage_full(w uuid) TO service_role;

GRANT SELECT,INSERT ON TABLE public.canvases TO authenticated;
GRANT ALL ON TABLE public.canvases TO service_role;

GRANT UPDATE(project_id) ON TABLE public.canvases TO authenticated;

GRANT UPDATE(thumb_node) ON TABLE public.canvases TO authenticated;

GRANT UPDATE(settings) ON TABLE public.canvases TO authenticated;

REVOKE ALL ON FUNCTION public.trash_canvas(board uuid, u uuid, trash boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.trash_canvas(board uuid, u uuid, trash boolean) TO service_role;

REVOKE ALL ON FUNCTION public.upload_limit(w uuid, u uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.upload_limit(w uuid, u uuid) TO service_role;

REVOKE ALL ON FUNCTION public.version_chain(head uuid, max_rows integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.version_chain(head uuid, max_rows integer) TO authenticated;
GRANT ALL ON FUNCTION public.version_chain(head uuid, max_rows integer) TO service_role;

GRANT ALL ON TABLE public.agent_notes TO service_role;

GRANT SELECT ON TABLE public.canvas_chat_messages TO authenticated;
GRANT ALL ON TABLE public.canvas_chat_messages TO service_role;

GRANT SELECT ON TABLE public.canvas_item_versions TO authenticated;
GRANT ALL ON TABLE public.canvas_item_versions TO service_role;

GRANT ALL ON TABLE public.canvas_refs TO service_role;

GRANT SELECT,INSERT,DELETE ON TABLE public.favorites TO authenticated;
GRANT ALL ON TABLE public.favorites TO service_role;

GRANT ALL ON TABLE public.generation_helpers TO service_role;

GRANT SELECT ON TABLE public.job_drafts TO authenticated;
GRANT ALL ON TABLE public.job_drafts TO service_role;

GRANT SELECT ON TABLE public.memberships TO authenticated;
GRANT ALL ON TABLE public.memberships TO service_role;

GRANT SELECT,INSERT,UPDATE ON TABLE public.person_guides TO authenticated;
GRANT ALL ON TABLE public.person_guides TO service_role;

GRANT SELECT ON TABLE public.profiles TO authenticated;
GRANT ALL ON TABLE public.profiles TO service_role;

GRANT UPDATE(display_name, avatar, post_as) ON TABLE public.profiles TO authenticated;

GRANT SELECT,INSERT,DELETE ON TABLE public.projects TO authenticated;
GRANT ALL ON TABLE public.projects TO service_role;

GRANT ALL ON TABLE public.provider_keys TO service_role;

GRANT ALL ON TABLE public.provider_outages TO service_role;

GRANT SELECT ON TABLE public.run_costs TO authenticated;
GRANT ALL ON TABLE public.run_costs TO service_role;

GRANT SELECT,INSERT ON TABLE public.site_folders TO authenticated;

GRANT SELECT ON TABLE public.workspaces TO authenticated;
GRANT ALL ON TABLE public.workspaces TO service_role;

-- Files and live messages.
insert into storage.buckets(id, name, public) values ('agent-shots', 'agent-shots', false);
insert into storage.buckets(id, name, public) values ('avatars', 'avatars', true);
insert into storage.buckets(id, name, public) values ('library', 'library', false);
insert into storage.buckets(id, name, public) values ('site-files', 'site-files', false);
insert into storage.buckets(id, name, public) values ('skills', 'skills', false);

create policy canvas_collaboration_read on realtime.messages for select to authenticated
  using (((extension = 'broadcast'::text) AND private.canvas_collaboration_topic(( SELECT realtime.topic() AS topic))));

create policy canvas_collaboration_write on realtime.messages for insert to authenticated
  with check (((extension = 'broadcast'::text) AND private.canvas_collaboration_topic(( SELECT realtime.topic() AS topic), true)));

create policy workspace_presence_read on realtime.messages for select to authenticated
  using (((extension = 'presence'::text) AND private.member(private.storage_workspace(realtime.topic()))));

create policy workspace_presence_write on realtime.messages for insert to authenticated
  with check (((extension = 'presence'::text) AND private.member(private.storage_workspace(realtime.topic()))));

create policy agent_shots_upload on storage.objects for insert to authenticated
  with check (((bucket_id = 'agent-shots'::text) AND (split_part(name, '/'::text, 1) = (( SELECT auth.uid() AS uid))::text)));

create policy avatars_upload on storage.objects for insert to authenticated
  with check (((bucket_id = 'avatars'::text) AND (split_part(name, '/'::text, 1) = (( SELECT auth.uid() AS uid))::text)));

create policy chat_files_add on storage.objects for insert to authenticated
  with check (((bucket_id = 'library'::text) AND (owner_id = (( SELECT auth.uid() AS uid))::text) AND private.chat_upload_ok(name)));

create policy chat_files_read on storage.objects for select to authenticated
  using (((bucket_id = 'library'::text) AND (private.chat_file_canvas(name) IN ( SELECT c.id
   FROM canvases c
  WHERE ((c.workspace_id = ANY (ARRAY( SELECT private.my_workspaces() AS my_workspaces))))))));

create policy chat_files_remove on storage.objects for delete to authenticated
  using (((bucket_id = 'library'::text) AND (private.chat_file_canvas(name) IS NOT NULL) AND ((owner_id = (( SELECT auth.uid() AS uid))::text) OR (private.storage_workspace(name) IN ( SELECT w.id
   FROM workspaces w
  WHERE (w.owner_id = ( SELECT auth.uid() AS uid)))))));

create policy library_cleanup on storage.objects for delete to authenticated
  using (((bucket_id = 'library'::text) AND (owner_id = (( SELECT auth.uid() AS uid))::text) AND (private.storage_workspace(name) = ANY (ARRAY( SELECT private.my_workspaces(true) AS my_workspaces))) AND (NOT (EXISTS ( SELECT 1
   FROM assets a
  WHERE (a.storage_path = objects.name)))) AND (NOT (EXISTS ( SELECT 1
   FROM workspaces w
  WHERE (w.logo_path = objects.name))))));

create policy library_read on storage.objects for select to authenticated
  using (((bucket_id = 'library'::text) AND private.member(private.storage_workspace(name))));

create policy library_upload on storage.objects for insert to authenticated
  with check (((bucket_id = 'library'::text) AND private.member(private.storage_workspace(name), true)));

create policy site_files_cleanup on storage.objects for delete to authenticated
  using (((bucket_id = 'site-files'::text) AND (private.storage_workspace(name) = ANY (ARRAY( SELECT private.my_workspaces(true) AS my_workspaces)))));

create policy site_files_folder on storage.objects for insert to authenticated
  with check (((bucket_id <> 'site-files'::text) OR (EXISTS ( SELECT 1
   FROM site_folders f
  WHERE (((f.id)::text = split_part(objects.name, '/'::text, 2)) AND (f.workspace_id = private.storage_workspace(objects.name)))))));

create policy site_files_read on storage.objects for select to authenticated
  using (((bucket_id = 'site-files'::text) AND (private.storage_workspace(name) = ANY (ARRAY( SELECT private.my_workspaces() AS my_workspaces)))));

create policy site_files_upload on storage.objects for insert to authenticated
  with check (((bucket_id = 'site-files'::text) AND private.member(private.storage_workspace(name), true) AND (split_part(name, '/'::text, 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text) AND (split_part(name, '/'::text, 3) <> ''::text)));

CREATE TRIGGER new_user AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION private.bootstrap_user();

-- Tables the canvas follows live: each change is announced by its key, and
-- the server reads the row again as the person listening.
create function private.announce() returns trigger language plpgsql security definer set search_path to '' as $$
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end); k jsonb := '{}'; c text;
begin
  foreach c in array tg_argv loop k := k || jsonb_build_object(c, r->c); end loop;
  perform pg_catalog.pg_notify('fil_changes', jsonb_build_object('t', tg_table_name, 'op', tg_op, 'k', k)::text);
  return null;
end $$;
create trigger assets_announce after insert or update or delete on public.assets for each row execute function private.announce('id', 'workspace_id', 'created_by');
create trigger canvas_items_announce after insert or update or delete on public.canvas_items for each row execute function private.announce('id', 'canvas_id', 'workspace_id', 'created_by');
create trigger canvas_marks_announce after insert or update or delete on public.canvas_marks for each row execute function private.announce('id', 'canvas_id', 'workspace_id');
create trigger canvas_chats_announce after insert or update or delete on public.canvas_chats for each row execute function private.announce('id', 'canvas_id', 'workspace_id', 'created_by');
create trigger canvas_chat_messages_announce after insert or update or delete on public.canvas_chat_messages for each row execute function private.announce('id', 'chat_id', 'workspace_id');
create trigger canvases_announce after insert or update or delete on public.canvases for each row execute function private.announce('id', 'workspace_id', 'created_by');
create trigger generation_jobs_announce after insert or update or delete on public.generation_jobs for each row execute function private.announce('id', 'workspace_id', 'created_by', 'canvas_id');
create trigger job_drafts_announce after insert or update or delete on public.job_drafts for each row execute function private.announce('job_id', 'workspace_id');
create trigger memberships_announce after insert or update or delete on public.memberships for each row execute function private.announce('workspace_id', 'user_id');
create trigger projects_announce after insert or update or delete on public.projects for each row execute function private.announce('id', 'workspace_id', 'created_by');
create trigger favorites_announce after insert or update or delete on public.favorites for each row execute function private.announce('user_id', 'asset_id');
create trigger workspaces_announce after insert or update or delete on public.workspaces for each row execute function private.announce('id');

set check_function_bodies = on;

-- What Claude's helper calls cost (server/helperRuns.js): the server's own.
CREATE TABLE public.helper_costs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    workspace_id uuid REFERENCES public.workspaces(id) ON DELETE SET NULL,
    task text NOT NULL CHECK (length(task) <= 80),
    model text CHECK (length(model) <= 120),
    usd numeric NOT NULL CHECK (usd >= 0)
);
CREATE INDEX helper_costs_by_day ON public.helper_costs (actor_id, created_at DESC);
ALTER TABLE public.helper_costs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.helper_costs FROM anon, authenticated;
GRANT ALL ON public.helper_costs TO service_role;

-- What a person's runs and Claude's helper calls cost since `since`, in
-- cents, by day where they are, kind and model (server/usage.js). A run
-- still going counts at the most it can cost; a refunded one not at all.
CREATE FUNCTION public.spending(u uuid, since timestamp with time zone, zone text) RETURNS TABLE(day date, kind text, model text, runs bigint, cents numeric)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select (c.created_at at time zone zone)::date, j.medium, j.model, count(*), sum(case when c.status = 'settled' then coalesce(c.charged, c.maximum) else c.maximum end)::numeric
    from public.run_costs c join public.generation_jobs j on j.id = c.job_id
    where c.actor_id = u and c.created_at >= since and c.status <> 'refunded'
    group by 1, 2, 3
  union all
  select (h.created_at at time zone zone)::date, 'helper', coalesce(h.model, ''), count(*), sum(h.usd) * 100
    from public.helper_costs h
    where h.actor_id = u and h.created_at >= since
    group by 1, 2, 3
$$;
REVOKE ALL ON FUNCTION public.spending(uuid, timestamp with time zone, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.spending(uuid, timestamp with time zone, text) TO service_role;

-- The server's own work reaches every table; row level security still keeps
-- everyone else to the rules above.
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;
