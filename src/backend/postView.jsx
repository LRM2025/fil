import {
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon, useUI } from './ui.jsx';
import { LOGO } from '../data/icons.js';
import { keepText, pageText } from './pageText.js';
import { assetLinks } from './pageAssets.js';
import { useMe } from './myProfile.js';
import { PlanBridge } from './planView.jsx';
import * as S from './posts.js';
import PostEditor, { CARD, SHOT } from './postEditor.jsx';
import {
  Act,
  Clips,
  Edit,
  Expand,
  BODIES,
  WIDTH,
  PHONE,
  Viewer,
} from './postBodies.jsx';
import { CLIPPED, clipOf, clipTime, videoSrcs } from './postClips.js';
import { describeVersion, versionWhen } from './design/DesignHistory.jsx';

/* A social post (posts.js) shown as the platform shows it: on X, in a
   timeline, a thread joined avatar to avatar; on Threads, the same in its
   column; on LinkedIn and Instagram, a feed card; on TikTok and YouTube
   Shorts, the phone's full-screen player; a YouTube video on its watch
   page and a YouTube post as its card. Where there's no thread, a
   thread's later posts are the author's comments under it. Sizes, colours and
   icons follow each site (measured on x.com and threads.com). On a canvas tile
   it's drawn at a phone's width or wider and scaled to fit, cut off with a fade
   when long; in the full view at the site's own width, in its page, with the
   platform and light or dark to switch, only looked at until something is
   edited on it: each platform's edits are its own (posts.js variants) until
   spread to the others. */

// Whether the editor shows beside a post in its full view.
const PANEL_KEY = 'fil.postEditor';
const panelOn = () => {
  try {
    return localStorage.getItem(PANEL_KEY) !== 'off';
  } catch {
    return true;
  }
};
/** Posts as their words, without the suggestions waiting on them, the
    people tagged on X or a video credited there (X's own). */
const wordsOf = (list) =>
  JSON.stringify(
    list.map(({ suggestions: _, tags: __, credit: ___, ...x }) => x),
  );
// A platform's own words kept apart with Keep separate, by what they say
// (a short hash): not offered to the other platforms again until they
// change.
const SEPARATE_KEY = 'fil.postSeparate';
const separateKey = (platform, posts) => {
  const s = platform + '\n' + wordsOf(posts);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};
const keptSeparate = () => {
  try {
    const list = JSON.parse(localStorage.getItem(SEPARATE_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};
const keepSeparate = (key) => {
  try {
    localStorage.setItem(
      SEPARATE_KEY,
      JSON.stringify(
        [...keptSeparate().filter((k) => k !== key), key].slice(-200),
      ),
    );
  } catch {
    // For this visit only.
  }
};
/** `post` with what's being written in it (`draft`: { id, field, value,
    add }) and the suggestion pointed at (`peek`) in place, as the preview
    shows them. */
function withEdits(post, draft, peek) {
  if (!post || (!draft && !peek)) return post;
  let posts = post.posts;
  if (draft?.add) posts = [...posts, { id: draft.id, text: '' }];
  posts = posts.map((x) => {
    let y = x;
    if (draft && x.id === draft.id) y = { ...y, [draft.field]: draft.value };
    if (peek && x.id === peek.id)
      y =
        'quoteText' in peek
          ? { ...y, quote: { ...y.quote, text: peek.quoteText } }
          : { ...y, text: peek.text };
    return y;
  });
  return { ...post, posts };
}
const newId = (p) => p + Math.random().toString(36).slice(2, 8);
/** How far into `el`'s words, as drawn, place (`node`, `offset`) is. */
function drawnAt(el, node, offset) {
  const r = document.createRange();
  r.setStart(el, 0);
  r.setEnd(node, offset);
  return r.toString().length;
}

/** The post in `asset`, read: { post, id } or { error }. */
function usePostFile(asset) {
  const [state, setState] = useState(null);
  const { id, url } = asset;
  useEffect(() => {
    let on = true;
    setState((s) => (s?.id === id ? s : null));
    if (!url) return;
    pageText({ id, url })
      .then((t) => on && setState({ post: S.readPost(t), id }))
      .catch(
        (e) =>
          on &&
          setState({
            error: e?.plain ? e.message : 'This file couldn’t be read.',
            id,
          }),
      );
    return () => {
      on = false;
    };
    // The file, by its id, once it has a link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, !!url]);
  return state;
}

/** The post's library pictures (facet:asset/…), signed for showing here
    as a page's are: address → link. */
function usePics(post, workspaceId) {
  const [pics, setPics] = useState(() => new Map());
  const key = post ? S.postAssetIds(post).join() : '';
  useEffect(() => {
    const ids = key ? key.split(',') : [];
    if (!ids.length || !workspaceId) return;
    let on = true;
    assetLinks(workspaceId, ids).then(
      (m) =>
        on &&
        setPics(new Map([...m].map(([id, url]) => [`facet:asset/${id}`, url]))),
      () => {},
    );
    return () => {
      on = false;
    };
  }, [key, workspaceId]);
  return (src) =>
    !src ? null : src.startsWith('facet:') ? pics.get(src) || null : src;
}

/** The Library's own size, length and name of each Library video post
    file `file` shows ({ <src>: { size, length, name } }), from the
    workspace's assets `assets`, for their clips (postClips.js). */
function factsOf(file, assets) {
  if (!file || !Array.isArray(assets) || !assets.length) return null;
  const out = {};
  const by = new Map(assets.map((a) => [a.id, a]));
  for (const src of videoSrcs(file)) {
    const a = /^facet:asset\/(.+)$/.exec(src) && by.get(src.slice(12));
    if (a)
      out[src] = {
        size: Number(a.size_bytes) || null,
        length: a.duration_ms ? a.duration_ms / 1000 : null,
        name: a.name || '',
        mime: a.mime_type || null,
      };
  }
  return out;
}
/** Post `post` (one platform's) with each video that platform gets part
    of showing its clip's length, as the platform will. */
function withClipTimes(post, clipFor) {
  if (!clipFor) return post;
  let changed = false;
  const posts = post.posts.map((p) => {
    if (!p.media?.some((m) => m.type === 'video')) return p;
    const media = p.media.map((m) => {
      const c = m.type === 'video' ? clipFor(m) : null;
      if (!c || c.whole || c.end == null) return m;
      changed = true;
      return { ...m, duration: clipTime(c.end - c.start) };
    });
    return { ...p, media };
  });
  return changed ? { ...post, posts } : post;
}

/** Who a post is by: you, by your full name and photo as the studio shows
    you (the account button's), your handle on that platform from your
    profile's links, else the file's, else your username; the file adds
    whether you're verified and a LinkedIn headline. */
function useAuthor(post) {
  return S.authorFor(post, post?.platform, useMe());
}

/** The post laid out whole off screen, every word shown, at the width it
    shows at (`width`), as `net` in `look`: what an export draws. Calls
    `onReady(node)` with its column once its pictures have loaded. */
function ExportCopy({ post, author, pic, net, look, width, onReady }) {
  const ref = useRef(null);
  const Body = BODIES[net] || BODIES.x;
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    let on = true;
    const waits = [...node.querySelectorAll('img')].map((i) =>
      i.complete
        ? null
        : new Promise(
            (ok) =>
              i.addEventListener('load', ok, { once: true }) ||
              i.addEventListener('error', ok, { once: true }),
          ),
    );
    const vids = [...node.querySelectorAll('video')].map((v) =>
      v.readyState >= 2
        ? null
        : new Promise(
            (ok) =>
              v.addEventListener('loadeddata', ok, { once: true }) ||
              v.addEventListener('error', ok, { once: true }),
          ),
    );
    Promise.race([
      Promise.all([...waits, ...vids]),
      new Promise((ok) => setTimeout(ok, 8000)),
    ]).then(() => on && onReady(node));
    return () => {
      on = false;
    };
    // Once, laid out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return createPortal(
    <div
      className="lv-post live lv-post-export"
      data-net={net}
      data-look={look}
      aria-hidden="true"
    >
      <div ref={ref} className="lv-post-col" style={{ width }}>
        <Expand.Provider value={true}>
          <Body post={post} author={author} pic={pic} live={false} still />
        </Expand.Provider>
      </div>
    </div>,
    document.body,
  );
}

/** Stops a control inside a canvas tile from moving or opening the node. */
const own = {
  onPointerDown: (e) => e.stopPropagation(),
  onDoubleClick: (e) => e.stopPropagation(),
};
/** A social post Code node made (posts.js), from its `asset`;
    `interactive` in the full view. `still`: only a picture, often inside
    a button of its own (the full view's strip, the Library), so nothing
    in it is a button. */
export function PostView({
  asset,
  interactive = false,
  still = false,
  node = null,
}) {
  const state = usePostFile(asset);
  const canvas = useContext(PlanBridge);
  const bridge = still ? null : canvas;
  const { toast, openMenu } = useUI();
  const fresh = state?.post && state.id === asset.id ? state.post : null;
  // The last post read, shown while its new version loads.
  const last = useRef(null);
  if (fresh) last.current = fresh;
  const base = fresh || last.current;
  // A platform or theme switched here: looked at, and saved with the next
  // edit made on it.
  const [shown, setShown] = useState(null);
  const [saving, setSaving] = useState(false);
  // An edit made on one platform only, to spread to the others: the
  // platform and its posts before it ({ platform, before }).
  const [spread, setSpread] = useState(null);
  // Platforms' own words kept apart (separateKey).
  const [separate, setSeparate] = useState(keptSeparate);
  // The versions saved here: the same post, not another one opened.
  const saved = useRef(new Set());
  // Which post this is, for what its editor keeps while Fil is open (the
  // hashtags Claude offered, postSuggestions.js): the node it's on
  // (deckNode gives any file's), else the version it opened on; the same
  // through the versions saved here.
  const fileOf = useRef(null);
  if (fileOf.current?.at !== asset.id) {
    const mine =
      fileOf.current && saved.current.has(asset.id)
        ? fileOf.current.file
        : null;
    fileOf.current = {
      at: asset.id,
      file:
        mine ||
        (!still && interactive && bridge?.deckNode?.(asset)) ||
        asset.id,
    };
  }
  // Changes made in the editor beside it (postEditor.jsx): the post as
  // last changed, shown at once while its versions save one after another,
  // until one is read back.
  const [local, setLocal] = useState(null);
  const pending = useRef(0);
  const queue = useRef(Promise.resolve());
  // The newest version being saved: its row once saved, else null.
  const lastSave = useRef(null);
  const live = useRef({});
  live.current = { asset, base, bridge, shown, local, node };
  useEffect(() => {
    if (saved.current.has(asset.id)) return;
    setShown(null);
    setSpread(null);
  }, [asset.id]);
  // Shown as changed until the version saved is read back: not the one
  // before it for a moment while it's read.
  useEffect(() => {
    if (!pending.current && fresh) setLocal(null);
  }, [fresh]);
  /** Saves `text` as a new version of the file with `note`, after the
      saves before it. */
  const send = (text, note) => {
    pending.current++;
    setSaving(true);
    queue.current = queue.current.then(async () => {
      const { asset: a, bridge: br, node: on } = live.current;
      let out = null;
      try {
        // (On the node it's shown on: a pasted copy's own.)
        out = await br.save(a, text, note, on ? { node: on } : undefined);
      } catch {
        out = null;
      }
      // The new version reads at once, without fetching what was just sent.
      if (out?.id) {
        saved.current.add(out.id);
        keepText(out.id, text);
      } else toast('That change couldn’t be saved. Try again.', { bad: true });
      if (!--pending.current) {
        setSaving(false);
        if (!out?.id) setLocal(null);
      }
      return out;
    });
    return queue.current;
  };
  const change = (patch) => {
    // An earlier version looked at is only looked at.
    if (old) return;
    setShown((s) => ({ ...s, ...patch }));
  };
  /** The whole file changed (`next`), shown now and saved as a new
      version with `note`. */
  const commitFile = (next, note) => {
    if (!live.current.bridge?.save) return;
    const merged = { ...next };
    if (!merged.theme) delete merged.theme;
    let clean;
    try {
      clean = S.readPost(S.writePost(merged));
    } catch (e) {
      toast(e.message, { bad: true });
      return null;
    }
    setLocal(clean);
    lastSave.current = send(S.writePost(clean), note);
    return clean;
  };
  /** The post as the platform shown has it, changed in the editor or where
      it shows (`next`): saved as that platform's own, with the platform
      and theme switched here, and offered to the other platforms. */
  const commit = (next, note) => {
    const { base: b, local: l, shown: s } = live.current;
    const file = { ...(l || b), ...s };
    const was = S.forPlatform(file, next.platform).posts;
    const saved = commitFile(S.withPlatform(file, next), note);
    if (!saved) return;
    if (wordsOf(was) === wordsOf(next.posts)) return;
    // Its own words not yet kept apart go with the edit: from everyone's.
    const apart =
      !file.variants?.[next.platform] ||
      keptSeparate().includes(separateKey(next.platform, was));
    setSpread((sp) =>
      sp?.platform === next.platform
        ? sp
        : { platform: next.platform, before: apart ? was : file.posts },
    );
  };
  /** The edit made on one platform (`o`: { platform, before }, before
      being everyone's posts when left out) made on all the others too. */
  const spreadAll = (o) => {
    const { base: b, local: l, shown: s } = live.current;
    const file = { ...(l || b), ...s };
    setSpread(null);
    commitFile(
      S.spreadEdit(file, o.platform, o.before || file.posts),
      `Updated all platforms with the edit on ${S.PLATFORM_LABEL[o.platform]}`,
    );
  };
  /** The words `o.platform` has of its own kept there, not offered again. */
  const keepApart = (o) => {
    const { base: b, local: l, shown: s } = live.current;
    const own = { ...(l || b), ...s }.variants?.[o.platform]?.posts;
    setSpread(null);
    if (!own) return;
    keepSeparate(separateKey(o.platform, own));
    setSeparate((list) => [...list, separateKey(o.platform, own)]);
  };
  // In the editor: the item picked, what's being written in the post
  // and the suggestion pointed at (the full view keeps them through the
  // file's versions).
  const [selId, setSelId] = useState(null);
  const [draft, setDraftState] = useState(null);
  const draftRef = useRef(null);
  const setDraft = (d) => {
    draftRef.current = d;
    setDraftState(d);
  };
  const [peek, setPeek] = useState(null);
  // Dragging in the post: the handle by the item pointed at, and where
  // what's dragged would land ({ top, left, width, height, kind, to }).
  const [hover, setHover] = useState(null);
  const [mark, setMarkState] = useState(null);
  const markRef = useRef(null);
  const setMark = (m) => {
    if (JSON.stringify(m) === JSON.stringify(markRef.current)) return;
    markRef.current = m;
    setMarkState(m);
  };
  const postRef = useRef(null);
  // The words a press in the post landed on (wordsAt), for its click.
  const pressed = useRef(null);
  // An export being drawn: 'png', 'html' or 'pdf'.
  const [exporting, setExporting] = useState(null);
  // Its versions, newest first (the canvas's), and one of them looked at
  // in its place ({ row, post }), to restore as a new version.
  const [versions, setVersions] = useState(null);
  const [old, setOld] = useState(null);
  // Their read, for the history asked for before it's back.
  const versionsRead = useRef(null);
  const [awaiting, setAwaiting] = useState(false);
  useEffect(() => {
    if (!interactive || still || !bridge?.versions) return;
    let on = true;
    const read = Promise.resolve(bridge.versions(asset)).then(
      (r) => r || [],
      () => [],
    );
    versionsRead.current = read;
    read.then((r) => on && setVersions(r));
    return () => {
      on = false;
    };
    // Read again for each new version.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset.id, interactive, still]);
  const [panel, setPanel] = useState(panelOn);
  const togglePanel = () => {
    setPanel(!panel);
    try {
      localStorage.setItem(PANEL_KEY, panel ? 'off' : 'on');
    } catch {
      // For this visit only.
    }
  };
  const me = useMe();
  const kept = local || base;
  const now = old ? old.post : kept && shown ? { ...kept, ...shown } : kept;
  const file = now;
  const post = file && S.forPlatform(file);
  // Every platform's pictures, so switching shows them at once.
  const pic = usePics(file, asset.workspace_id);
  const picNow = useRef(pic);
  picNow.current = pic;
  // Each platform's part of each video (postClips.js), made into clips
  // in the Library from the editor.
  const library = bridge?.library?.() || null;
  const facts = useMemo(() => factsOf(file, library), [file, library]);
  const fileMax = bridge?.fileMax?.() || null;
  const clipFor = useMemo(() => {
    if (!file || !post || !CLIPPED.includes(post.platform)) return null;
    return (m, platform = post.platform) => {
      const c = clipOf(file, platform, m, {
        size: facts?.[m.src]?.size,
        length: facts?.[m.src]?.length,
        mime: facts?.[m.src]?.mime,
        fileMax,
      });
      return c.clipped ? c : null;
    };
  }, [file, post, facts, fileMax]);
  /** Clips `plan.clips` ({ platform, clips }) made and added to the
      Library, then saved on the post, from `base` (the platform's post,
      changed and not yet saved) when given; `say(text)` hears how far it's
      got. Resolves to the file saved. */
  const makeClips = async (plan, say = () => {}, base = null) => {
    const { base: b, local: l, shown: sh, bridge: br } = live.current;
    if (!br?.upload) throw new Error('Only editors can make clips.');
    const now = base
      ? S.withPlatform({ ...(l || b), ...sh }, base)
      : { ...(l || b), ...sh };
    const assets = br.library?.() || [];
    const nameOf = (src) =>
      assets.find((a) => `facet:asset/${a.id}` === src)?.name || 'Video';
    const { prepareClips } = await import('./postClipMake.js');
    const next = await prepareClips(now, plan, {
      urlOf: (src) => picNow.current(src),
      nameOf,
      upload: (f, onProgress) =>
        br
          .upload([f], {
            quiet: true,
            onProgress: (x) => onProgress?.(x?.sent || 0, x?.total || f.size),
          })
          .then((a) => a?.[0] || null),
      say,
    });
    say('Saving it on the post…');
    const saved = commitFile(
      next,
      `Made the ${S.PLATFORM_LABEL[plan.platform]} clip${plan.clips.length > 1 ? 's' : ''} of the video`,
    );
    if (!saved) throw new Error('The clip couldn’t be saved on the post.');
    const out = await lastSave.current;
    if (!out?.id)
      throw new Error('The clip couldn’t be saved on the post. Try again.');
    return saved;
  };
  const clipKit = clipFor
    ? { clipFor, facts, fileMax, make: bridge?.upload ? makeClips : null }
    : { facts, fileMax };
  const author = useAuthor(post);
  const frame = useRef(null);
  const col = useRef(null);
  const [width, setWidth] = useState(0);
  const [cut, setCut] = useState(0);
  // The picture or video open full screen: { list, at }.
  const [view, setView] = useState(null);
  // The link in a post's words being read to quote its post on X.
  const [quoting, setQuoting] = useState(null);
  const [crediting, setCrediting] = useState(false);
  // How many times the pencil on a quote has been pressed: the panel goes to it.
  const [quoteAsk, setQuoteAsk] = useState(0);
  const act = useMemo(
    () =>
      interactive && !still
        ? { open: (list, at) => setView({ list, at }) }
        : null,
    [interactive, still],
  );
  useEffect(() => setView(null), [asset.id]);
  // The frame's width, and on a tile whether the post runs past it (how
  // many posts are out of sight).
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => {
      setWidth(el.clientWidth);
      if (interactive) return;
      if (el.scrollHeight <= el.clientHeight + 2) return setCut(0);
      const bottom = el.getBoundingClientRect().bottom;
      // Out of sight: under the fade, or all but its first line.
      const hidden = [...el.querySelectorAll('[data-post]')].filter(
        (p) => p.getBoundingClientRect().top >= bottom - 48,
      ).length;
      setCut(hidden || -1);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (col.current) ro.observe(col.current);
    return () => ro.disconnect();
  }, [interactive, !!post]);
  if (!post)
    return (
      <div className={'lv-post' + (interactive ? ' live' : '')}>
        <span className={'lv-ph' + (state?.error ? ' lv-data-err' : '')}>
          {state?.error ? (
            <>
              <Icon name="warn" />
              {state.error}
            </>
          ) : (
            <span className="spin" />
          )}
        </span>
      </div>
    );
  const p = post.platform;
  // Laid out at the site's width (a phone's, at least, on a tile) and
  // scaled to the space it has.
  const max = WIDTH[p];
  const layout = interactive
    ? Math.min(max, Math.max(260, width - 32))
    : Math.min(max, Math.max(PHONE, width || PHONE));
  const zoom = interactive || !width ? 1 : width / layout;
  const Body = BODIES[p] || BODIES.x;
  const editable = !!bridge?.save;
  const editing = interactive && !still && editable && panel && !old;
  // An edit to offer to the other platforms: the one just made, else the
  // words the platform shown has of its own (edited there before), unless
  // kept apart (or only its people tagged are its own).
  const own = file.variants?.[p]?.posts;
  const offer =
    !interactive || still || !editable || old
      ? null
      : spread ||
        (own &&
        wordsOf(own) !== wordsOf(file.posts) &&
        !separate.includes(separateKey(p, own))
          ? { platform: p, before: null }
          : null);
  postRef.current = post;

  /* ---------- versions ---------- */

  /** Version `id` of the file shown in place of it; the current one again
      when it's that. */
  const pickVersion = async (id) => {
    const row = versions?.find((r) => r.assetId === id);
    if (!row || id === asset.id) return setOld(null);
    try {
      const a = await bridge.versionOf(id);
      if (!a?.url) throw new Error('That version isn’t available any more.');
      const was = S.readPost(await pageText(a));
      setDraft(null);
      setPeek(null);
      setOld({ row, post: was });
    } catch (e) {
      toast(e?.message || 'That version couldn’t be opened.', { bad: true });
    }
  };
  const showVersions = async (e) => {
    const at = e.currentTarget;
    let rows = versions;
    // Asked for while they're read: shown as soon as they are.
    if (!rows) {
      if (awaiting) return;
      setAwaiting(true);
      rows = (await versionsRead.current?.catch(() => [])) || [];
      setAwaiting(false);
      if (!at.isConnected) return;
    }
    openMenu(
      at,
      [
        { h: `${rows.length} ${rows.length === 1 ? 'version' : 'versions'}` },
        ...rows.map((r) => {
          const d = describeVersion(r);
          return {
            label: r.note || d.title,
            sub: `${versionWhen(r.at)}${r.assetId === asset.id ? ' · Current' : ''}`,
            v: r.assetId,
            icon: d.icon,
            on: old ? r.assetId === old.row.assetId : r.assetId === asset.id,
          };
        }),
      ],
      pickVersion,
    );
  };
  /* ---------- export ---------- */

  const look = post.theme || studioTheme();
  const exportMenu = (e) =>
    openMenu(
      e.currentTarget,
      [
        { h: 'Export the whole post' },
        {
          label: 'Picture',
          sub: 'PNG, as it shows here',
          v: 'png',
          icon: 'image',
        },
        {
          label: 'HTML',
          sub: 'One file that opens anywhere',
          v: 'html',
          icon: 'code',
        },
        {
          label: 'PDF',
          sub: 'One page the size of the post',
          v: 'pdf',
          icon: 'file',
        },
      ],
      (v) => !exporting && setExporting(v),
    );
  /** The copy laid out: drawn and saved as the export asked for. */
  const exportReady = async (node) => {
    const kind = exporting;
    const base =
      S.postName(S.writePost(post))
        .replace(/[\\/:*?"<>|]+/g, ' ')
        .trim()
        .slice(0, 80) || 'Post';
    const file = `${base} · ${S.PLATFORM_LABEL[p]}`;
    try {
      const X = await import('./postExport.js');
      const bg = getComputedStyle(node).backgroundColor;
      if (kind === 'html') {
        const html = await X.postHtml(node, {
          title: file,
          net: p,
          look,
          width: node.offsetWidth,
        });
        X.saveFile(new Blob([html], { type: 'text/html' }), `${file}.html`);
      } else {
        const canvas = await X.shootPost(node, { scale: 2, bg });
        if (kind === 'png') {
          const blob = await new Promise((ok) =>
            canvas.toBlob(ok, 'image/png'),
          );
          X.saveFile(blob, `${file}.png`);
        } else {
          const blob = await new Promise((ok) =>
            canvas.toBlob(ok, 'image/jpeg', 0.92),
          );
          const jpeg = new Uint8Array(await blob.arrayBuffer());
          const pdf = X.pdfOfJpeg(
            jpeg,
            canvas.width,
            canvas.height,
            Math.round(node.offsetWidth * 0.75),
            Math.round(node.offsetHeight * 0.75),
          );
          X.saveFile(
            new Blob([pdf], { type: 'application/pdf' }),
            `${file}.pdf`,
          );
        }
      }
    } catch (err) {
      toast(
        err?.message
          ? `That export didn’t work: ${err.message}`
          : 'That export didn’t work. Try again.',
        { bad: true },
      );
    } finally {
      setExporting(null);
    }
  };

  /** The version looked at, saved as the newest: nothing is lost. */
  const restore = () => {
    if (!old) return;
    const { post: was, row } = old;
    setOld(null);
    setShown(null);
    setSpread(null);
    commitFile(was, `Restored the version from ${versionWhen(row.at)}`);
  };
  const ids = post.posts.map((x) => x.id).concat(draft?.add ? [draft.id] : []);
  const selK = Math.max(0, ids.indexOf(selId));

  /* ---------- writing in the post ---------- */

  /** Writes in item `id`'s `field` where it shows, starting from `value`
      (else what's there), with `sel` ([start, end] in it) selected, else
      the caret at its end; what was being written elsewhere is kept. */
  const startEdit = (id, field = 'text', value, sel) => {
    const d = draftRef.current;
    if (d && d.id === id && d.field === field)
      return value != null && setDraft({ ...d, value });
    if (d) saveDraft();
    const item = postRef.current.posts.find((x) => x.id === id);
    if (!item) return;
    setDraft({
      id,
      field,
      value: value ?? item[field] ?? '',
      ...(sel ? { sel } : {}),
    });
    setSelId(id);
  };
  const addItem = () => {
    saveDraft();
    const id = newId('p');
    setDraft({ id, field: 'text', value: '', add: true });
    setSelId(id);
  };
  /** What's written saved: a new version. */
  function saveDraft() {
    const d = draftRef.current;
    if (!d) return;
    setDraft(null);
    const cur = postRef.current;
    const items = cur.posts;
    const k = d.add ? items.length : items.findIndex((x) => x.id === d.id);
    if (k < 0) return;
    const item = d.add ? { id: d.id } : items[k];
    const was = item[d.field] || '';
    const value =
      d.field === 'title' ? d.value.trim() : d.value.replace(/\s+$/, '');
    if (value === was || (d.add && !value.trim())) return;
    const ref = S.partRef(cur.platform, k);
    const posts = d.add ? [...items, item] : [...items];
    if (d.field === 'title') {
      const y = { ...item };
      if (value) y.title = value;
      else delete y.title;
      posts[k] = y;
      return commit({ ...cur, posts }, `Retitled ${ref}`);
    }
    if (
      !value.trim() &&
      !item.media?.length &&
      !item.title &&
      !item.link &&
      !item.poll &&
      !item.quote
    )
      return toast(`Write something for ${ref}, or remove it.`, { bad: true });
    posts[k] = { ...item, text: value };
    commit(
      { ...cur, posts },
      d.add
        ? `Added ${S.THREADED.includes(cur.platform) ? 'a reply' : 'a comment'}`
        : `Edited ${ref}`,
    );
  }

  /* ---------- quoting a post on X ---------- */

  /** Item `k` quotes the post on X its words link to (`link`, as written
      in them), as Typefully does: the post read (server/postProfile.js),
      the link taken out of the words. Its pictures stay X's own. */
  const quoteLink = async (k, link) => {
    const b = live.current.bridge;
    if (quoting || !b?.quote) return;
    setQuoting(link);
    try {
      const got = await b.quote(link);
      const cur = postRef.current;
      const posts = cur.posts.map((x) =>
        x.id === ids[k]
          ? { ...x, text: S.dropLink(x.text || '', link), quote: got }
          : x,
      );
      // Read again and just as it was: no new version.
      const plain = (x) => S.writePost(S.readPost(S.writePost(x)));
      if (plain({ ...cur, posts }) === plain(cur))
        return toast('It already matches the post on X.');
      commit({ ...cur, posts }, `Quoted @${got.handle}’s post`);
    } catch (e) {
      toast(e?.message || 'That post couldn’t be read. Try again.', {
        bad: true,
      });
    } finally {
      setQuoting(null);
    }
  };
  const unquote = (k) => {
    const cur = postRef.current;
    const item = cur.posts.find((x) => x.id === ids[k]);
    if (!item?.quote) return;
    const { quote, ...rest } = item;
    if (
      !rest.text?.trim() &&
      !rest.media?.length &&
      !rest.title &&
      !rest.link &&
      !rest.poll
    )
      return toast(
        `Write something for ${S.partRef(cur.platform, k)} first, or remove it.`,
        { bad: true },
      );
    commit(
      { ...cur, posts: cur.posts.map((x) => (x === item ? rest : x)) },
      quote.handle
        ? `Stopped quoting @${quote.handle}`
        : 'Stopped quoting the post',
    );
  };

  /* ---------- a video from someone's post on X ---------- */

  /** Item `k`'s video on X comes from the post `link` points to, which X
      names its author on: the post read (server/postProfile.js), its video
      staying X's own. */
  const creditVideo = async (k, link) => {
    const b = live.current.bridge;
    if (crediting || !b?.quote) return;
    setCrediting(true);
    try {
      const got = await b.quote(link);
      const video = got.media?.find((m) => m.type === 'video');
      if (!video) return toast('That post has no video.', { bad: true });
      const { name, handle, avatar, verified, url } = got;
      const cur = postRef.current;
      commit(
        {
          ...cur,
          posts: cur.posts.map((x) =>
            x.id === ids[k]
              ? { ...x, credit: { name, handle, avatar, verified, url, video } }
              : x,
          ),
        },
        `Used @${handle}’s video`,
      );
    } catch (e) {
      toast(e?.message || 'That post couldn’t be read. Try again.', {
        bad: true,
      });
    } finally {
      setCrediting(false);
    }
  };
  const uncredit = (k) => {
    const cur = postRef.current;
    const item = cur.posts.find((x) => x.id === ids[k]);
    if (!item?.credit) return;
    const { credit, ...rest } = item;
    if (
      !rest.text?.trim() &&
      !rest.media?.length &&
      !rest.title &&
      !rest.link &&
      !rest.poll &&
      !rest.quote
    )
      return toast(
        `Write something for ${S.partRef(cur.platform, k)} first, or remove it.`,
        { bad: true },
      );
    commit(
      { ...cur, posts: cur.posts.map((x) => (x === item ? rest : x)) },
      credit.handle
        ? `Stopped using @${credit.handle}’s video`
        : 'Stopped using the video',
    );
  };

  const edit = editing
    ? {
        platform: p,
        draft,
        quoting,
        quote: bridge?.quote ? quoteLink : null,
        unquote,
        editQuote: (k) => {
          setSelId(ids[k]);
          setQuoteAsk((n) => n + 1);
        },
        on: (k, field) =>
          !!draft && draft.id === ids[k] && draft.field === field,
        change: (value) =>
          draftRef.current && setDraft({ ...draftRef.current, value }),
        save: saveDraft,
        limitOf: (k, field) =>
          field === 'title'
            ? S.TITLE_MAX
            : k && !S.THREADED.includes(p)
              ? S.COMMENT_LIMITS[p]
              : S.LIMITS[p],
      }
    : null;

  /* ---------- picking, and dragging in the post ---------- */

  const pageBox = () => frame.current.getBoundingClientRect();
  /** `r` (a screen rect) in the page's own scrolled space. */
  const inPage = (r) => {
    const P = pageBox();
    return {
      top: r.top - P.top + frame.current.scrollTop,
      left: r.left - P.left + frame.current.scrollLeft,
      width: r.right - r.left,
      height: r.bottom - r.top,
    };
  };
  /** An item's own box: down to its first comment, when they're in it. */
  const ownBox = (el) => {
    const r = el.getBoundingClientRect();
    const inner = el.querySelector('[data-k]');
    return {
      top: r.top,
      bottom: inner
        ? Math.min(r.bottom, inner.getBoundingClientRect().top)
        : r.bottom,
      left: r.left,
      right: r.right,
    };
  };
  /** The item at height `y` on the screen, the innermost. */
  const itemAt = (y) => {
    let found = null;
    for (const el of frame.current.querySelectorAll('[data-k]')) {
      const o = ownBox(el);
      if (y >= o.top && y <= o.bottom) found = el;
    }
    return found;
  };
  /** The words pressed on (`e`, in a [data-ed] of an item) and where in
      them: { k, field, f, at } (`at`, the place in the words as drawn). */
  const wordsAt = (e) => {
    if (
      e.button ||
      e.metaKey ||
      e.ctrlKey ||
      e.target.closest?.('textarea, button, [data-media], .lv-ped, .lv-pgrip')
    )
      return null;
    const el = e.target.closest?.('[data-k]');
    const f = e.target.closest?.('[data-ed]');
    if (!el || !f || !frame.current.contains(el) || !el.contains(f))
      return null;
    const p = document.caretPositionFromPoint?.(e.clientX, e.clientY);
    const r = p ? null : document.caretRangeFromPoint?.(e.clientX, e.clientY);
    const node = p ? p.offsetNode : r?.startContainer;
    if (!node || !f.contains(node))
      return { k: Number(el.dataset.k), field: f.dataset.ed, f, at: null };
    return {
      k: Number(el.dataset.k),
      field: f.dataset.ed,
      f,
      at: drawnAt(f, node, p ? p.offset : r.startOffset),
    };
  };
  const pageActs = editing
    ? {
        // Where the press landed, before what was being written is saved
        // and the words move.
        onMouseDown: (e) => {
          pressed.current = wordsAt(e);
        },
        // A link in the words places the caret; ⌘ or Ctrl opens it.
        onClickCapture: (e) => {
          const a = e.target.closest?.('a');
          if (
            a &&
            a.closest('[data-ed]') &&
            frame.current.contains(a) &&
            !e.metaKey &&
            !e.ctrlKey
          )
            e.preventDefault();
        },
        onClick: (e) => {
          const el = e.target.closest?.('[data-k]');
          if (el && frame.current.contains(el))
            setSelId(ids[Number(el.dataset.k)]);
          const w = pressed.current;
          pressed.current = null;
          if (!w || !w.f.isConnected || !w.f.contains(e.target)) return;
          const id = ids[w.k];
          const source =
            postRef.current.posts.find((x) => x.id === id)?.[w.field] || '';
          const shown = w.f.textContent;
          // Words dragged over stay selected; else the caret goes where the click landed.
          const sel = window.getSelection();
          let ends = null;
          if (
            sel &&
            !sel.isCollapsed &&
            sel.rangeCount &&
            w.f.contains(sel.anchorNode) &&
            w.f.contains(sel.focusNode)
          ) {
            const range = sel.getRangeAt(0);
            ends = [
              drawnAt(w.f, range.startContainer, range.startOffset),
              drawnAt(w.f, range.endContainer, range.endOffset),
            ];
          } else if (w.at != null) ends = [w.at, w.at];
          sel?.removeAllRanges();
          startEdit(
            id,
            w.field,
            undefined,
            ends && ends.map((x) => S.placeIn(shown, source, x)),
          );
        },
        onMouseMove: (e) => {
          if (draft) return hover && setHover(null);
          const el = itemAt(e.clientY);
          if (!el) return hover && setHover(null);
          const k = Number(el.dataset.k);
          const top = Math.round(inPage(ownBox(el)).top) + 8;
          const c = inPage(col.current.getBoundingClientRect());
          const left = Math.max(4, Math.round(c.left) - 34);
          if (hover?.k !== k || hover.top !== top || hover.left !== left)
            setHover({ k, top, left });
        },
        onMouseLeave: () => setHover(null),
        onDragStart: (e) => {
          const m = e.target.closest?.('[data-media]');
          if (!m) return;
          const [from, at] = m.dataset.media.split(':').map(Number);
          e.dataTransfer.setData(SHOT, JSON.stringify({ from, at }));
          e.dataTransfer.effectAllowed = 'move';
        },
        onDragOver: (e) => {
          const types = [...e.dataTransfer.types];
          const post_ = types.includes(CARD);
          if (!post_ && !types.includes(SHOT)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (!post_) {
            const m = e.target.closest?.('[data-media]');
            if (m && frame.current.contains(m)) {
              const [k, j] = m.dataset.media.split(':').map(Number);
              const r = m.getBoundingClientRect();
              const after = e.clientX > r.left + r.width / 2;
              const g = inPage(r);
              return setMark({
                kind: 'v',
                top: g.top,
                height: g.height,
                left: (after ? g.left + g.width : g.left) - 2,
                width: 4,
                to: { k, j, after },
              });
            }
            const el = itemAt(e.clientY);
            if (!el) return setMark(null);
            return setMark({
              kind: 'box',
              ...inPage(ownBox(el)),
              to: { k: Number(el.dataset.k) },
            });
          }
          const el = itemAt(e.clientY);
          if (!el) return setMark(null);
          const o = ownBox(el);
          const after = e.clientY > (o.top + o.bottom) / 2;
          const g = inPage(o);
          setMark({
            kind: 'h',
            top: (after ? g.top + g.height : g.top) - 1,
            left: g.left,
            width: g.width,
            height: 2,
            to: { k: Number(el.dataset.k), after },
          });
        },
        onDragLeave: (e) =>
          !frame.current.contains(e.relatedTarget) && setMark(null),
        onDrop: (e) => {
          const to = markRef.current?.to;
          setMark(null);
          if (!to) return;
          e.preventDefault();
          const cur = postRef.current;
          const card = e.dataTransfer.getData(CARD);
          if (card !== '') {
            const from = Number(card);
            let at = to.after ? to.k + 1 : to.k;
            if (from < at) at--;
            if (from !== at)
              commit(
                S.moveItem(cur, from, at),
                `Moved ${S.partRef(cur.platform, from)} to be ${S.partRef(cur.platform, at)}`,
              );
            return;
          }
          const shot = e.dataTransfer.getData(SHOT);
          if (!shot) return;
          const { from, at } = JSON.parse(shot);
          const before = to.j == null ? null : to.after ? to.j + 1 : to.j;
          const next = S.moveMedia(cur, from, at, to.k, before);
          if (!next)
            return toast(
              `${S.partName(cur.platform, to.k).replace(/ \d+$/, '')} on ${S.PLATFORM_LABEL[cur.platform]} holds up to ${S.MEDIA_MAX[cur.platform]}.`,
              { bad: true },
            );
          if (S.writePost(next) === S.writePost(cur)) return;
          const kind =
            cur.posts[from].media[at].type === 'video' ? 'video' : 'picture';
          commit(
            next,
            to.k === from
              ? `Reordered the pictures in ${S.partRef(cur.platform, to.k)}`
              : `Moved a ${kind} to ${S.partRef(cur.platform, to.k)}`,
          );
        },
        onDragEnd: () => setMark(null),
      }
    : null;
  const page = (
    <div
      ref={frame}
      className={'lv-post-page' + (editing ? ' editing' : '')}
      {...pageActs}
    >
      <div ref={col} className="lv-post-col" style={{ width: layout, zoom }}>
        <Act.Provider value={act}>
          <Edit.Provider value={edit}>
            <Clips.Provider value={clipFor}>
              <Body
                post={withClipTimes(
                  editing ? withEdits(post, draft, peek) : post,
                  clipFor,
                )}
                author={author}
                pic={pic}
                live={interactive}
                still={still || !interactive}
              />
            </Clips.Provider>
          </Edit.Provider>
        </Act.Provider>
      </div>
      {editing && hover && !draft && (
        <span
          className="lv-pgrip"
          style={{ top: hover.top, left: hover.left }}
          draggable
          role="button"
          aria-label={`Drag ${S.partRef(p, hover.k)} to move it`}
          data-tip="Drag to move"
          onDragStart={(e) => {
            e.stopPropagation();
            e.dataTransfer.setData(CARD, String(hover.k));
            e.dataTransfer.effectAllowed = 'move';
          }}
          onDragEnd={() => setMark(null)}
        >
          <Icon name="grip" />
        </span>
      )}
      {mark && (
        <span
          className={'lv-pmark ' + mark.kind}
          style={{
            top: mark.top,
            left: mark.left,
            width: mark.width,
            height: mark.height,
          }}
        />
      )}
    </div>
  );
  return (
    <div
      className={'lv-post' + (interactive ? ' live' : '') + (cut ? ' cut' : '')}
      data-net={p}
      data-look={post.theme || undefined}
    >
      {interactive && (
        <div className="lv-plan-h lv-post-h">
          <svg
            className="i"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d={LOGO[S.NETWORK[p] || p]} />
          </svg>
          <b className="lv-ellipsis">{S.postName(S.writePost(post))}</b>
          <small
            className={
              'lv-ellipsis' + (S.overLimit(post).length ? ' lv-post-over' : '')
            }
          >
            {S.postSummary(post)}
          </small>
          {saving && <span className="spin" aria-label="Saving" />}
          <span className="lv-plan-tools">
            {!still && bridge?.versions && (
              <button
                type="button"
                className={'icon-btn lv-post-vers' + (old ? ' on' : '')}
                aria-haspopup="menu"
                aria-label="Version history"
                data-tip="Version history: every change is kept"
                aria-busy={awaiting}
                onClick={showVersions}
              >
                {awaiting ? <span className="spin" /> : <Icon name="history" />}
                {versions?.length > 1 && <small>{versions.length}</small>}
              </button>
            )}
            {editable && !still && (
              <button
                type="button"
                className={'icon-btn lv-ti-toggle' + (panel ? ' on' : '')}
                aria-label={panel ? 'Hide the editor' : 'Edit the post'}
                aria-pressed={panel}
                data-tip={panel ? 'Hide the editor' : 'Edit the post'}
                onClick={togglePanel}
              >
                <Icon name="pencil" />
              </button>
            )}
            {/* Each network by its mark, the one shown named too; YouTube's
                video, Short and post beside it. */}
            <span className="seg" role="tablist" aria-label="Platform">
              {S.NETWORKS.map((k) => {
                const on = S.NETWORK[p] === k;
                const label = k === 'youtube' ? 'YouTube' : S.PLATFORM_LABEL[k];
                // Edited there on its own.
                const mine = S.PLATFORMS.some(
                  (q) => S.NETWORK[q] === k && file.variants?.[q],
                );
                return (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    aria-pressed={on}
                    aria-label={label + (mine ? ', edited on its own' : '')}
                    data-tip={
                      editable
                        ? `Show as ${label}${mine ? ' · edited on its own' : ''}`
                        : `Preview on ${label}`
                    }
                    onClick={() => !on && change({ platform: k })}
                  >
                    <svg
                      className="i"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path d={LOGO[k]} />
                    </svg>
                    {/* X's mark is its name. */}
                    {on && k !== 'x' && label}
                    {mine && <i className="lv-post-own" aria-hidden="true" />}
                  </button>
                );
              })}
            </span>
            {S.NETWORK[p] === 'youtube' && (
              <span className="seg" role="tablist" aria-label="YouTube">
                {[
                  ['youtube', 'Video'],
                  ['youtube-short', 'Short'],
                  ['youtube-post', 'Post'],
                ].map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={p === k}
                    aria-pressed={p === k}
                    onClick={() => p !== k && change({ platform: k })}
                  >
                    {label}
                    {file.variants?.[k] && (
                      <i className="lv-post-own" aria-hidden="true" />
                    )}
                  </button>
                ))}
              </span>
            )}
            <span className="seg" role="tablist" aria-label="Theme">
              {[
                ['light', 'sun', 'Light'],
                ['dark', 'moon', 'Dark'],
              ].map(([t, icon, label]) => {
                const on = (post.theme || studioTheme()) === t;
                return (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    aria-pressed={on}
                    aria-label={label}
                    data-tip={label}
                    onClick={() => !on && change({ theme: t })}
                  >
                    <Icon name={icon} />
                  </button>
                );
              })}
            </span>
            <button
              type="button"
              className="icon-btn lv-post-export-b"
              aria-haspopup="menu"
              aria-label="Export"
              data-tip="Export the whole post: a picture, HTML or PDF"
              disabled={!!exporting}
              onClick={exportMenu}
            >
              {exporting ? <span className="spin" /> : <Icon name="download" />}
            </button>
          </span>
        </div>
      )}
      {exporting && (
        <ExportCopy
          post={post}
          author={author}
          pic={pic}
          net={p}
          look={look}
          width={Math.min(WIDTH[p], 760)}
          onReady={exportReady}
        />
      )}
      {old && (
        <div className="lv-post-old" role="status">
          <Icon name="history" />
          <span className="lv-ellipsis">
            The version from {versionWhen(old.row.at)}
            {old.row.note ? ` · ${old.row.note}` : ''}
          </span>
          {editable && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              data-tip="Saved as the newest version: nothing is lost"
              onClick={restore}
            >
              Restore
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setOld(null)}
          >
            Back to current
          </button>
        </div>
      )}
      {offer && (
        <div className="lv-post-old" role="status">
          <Icon name="layers" />
          <span className="lv-ellipsis">
            Edited on {S.PLATFORM_LABEL[offer.platform]} only
          </span>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            data-tip="The same edit on every other platform, each keeping its own words around it"
            onClick={() => spreadAll(offer)}
          >
            Update all platforms
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => keepApart(offer)}
          >
            Keep separate
          </button>
        </div>
      )}
      {interactive ? (
        <div className="lv-post-body">
          {page}
          {editing && (
            <aside
              className="lv-lb-side lv-ti lv-pe"
              aria-label="Edit the post"
            >
              <PostEditor
                post={post}
                file={fileOf.current.file}
                sel={ids[selK]}
                onSelect={setSelId}
                draft={draft}
                onEdit={startEdit}
                onAdd={addItem}
                onPeek={setPeek}
                commit={commit}
                suggest={
                  bridge?.suggest ? (body) => bridge.suggest(asset, body) : null
                }
                pic={pic}
                author={author}
                me={me}
                upload={bridge?.upload || null}
                profile={bridge?.profile || null}
                quoting={quoting}
                onQuote={bridge?.quote ? (link) => quoteLink(selK, link) : null}
                onUnquote={() => unquote(selK)}
                quoteAsk={quoteAsk}
                crediting={crediting}
                onCredit={
                  bridge?.quote ? (link) => creditVideo(selK, link) : null
                }
                onUncredit={() => uncredit(selK)}
                clips={clipKit}
              />
            </aside>
          )}
        </div>
      ) : (
        page
      )}
      {view && <Viewer view={view} pic={pic} onClose={() => setView(null)} />}
      {/* A picture of it (the Library, the strip) has its fade alone. */}
      {cut !== 0 && !interactive && !still && (
        <span className="lv-post-more">
          {cut > 0
            ? `${cut} more ${!S.THREADED.includes(p) ? (cut === 1 ? 'comment' : 'comments') : cut === 1 ? 'post' : 'posts'}`
            : 'Show all'}
          {bridge?.full && (
            <button
              type="button"
              className="lv-post-open"
              aria-label="Show it all"
              {...own}
              onClick={() => bridge.full(asset)}
            />
          )}
        </span>
      )}
    </div>
  );
}
/** The studio's own theme, which a post with none follows. */
const studioTheme = () =>
  typeof document !== 'undefined' &&
  document.documentElement.dataset.theme === 'light'
    ? 'light'
    : 'dark';
