/* A workspace's skills (server/workspaceSkills.js, src/backend/skills.js),
   as Codex and Claude Code keep them: a folder with a SKILL.md, its
   frontmatter naming the skill and saying when to use it, and whatever
   else it brings (references/, scripts/, pictures). Fil's agents see each
   installed skill's name and description, and read its SKILL.md (and the
   files it points to) only when a request needs it.

   A skill comes from a link (a GitHub folder, a SKILL.md or a ZIP), or a folder
   or ZIP you upload. Its files are kept in the skills bucket at
   <workspace>/<folder>/ <path>; only the server reads and writes them. */

export const SKILL_MAX_FILES = 150;
export const SKILL_FILE_MAX = 2 * 1024 * 1024;
export const SKILL_MAX_BYTES = 8 * 1024 * 1024;
export const SKILL_MD_MAX = 256 * 1024;
export const WORKSPACE_SKILLS_MAX = 50;
export const WORKSPACE_SKILL_BYTES = 100 * 1024 * 1024;
// What an upload sends the server at most (a ZIP, or a folder's files),
// before it's base64-encoded.
export const SKILL_UPLOAD_MAX = 4 * 1024 * 1024;
export const NAME_MAX = 64;
export const DESCRIPTION_MAX = 1024;
// A link or a GitHub path, as typed.
export const FROM_MAX = 500;

/** `s` as a skill's name: lowercase words joined by hyphens, as Codex's. */
export const skillName = (s) =>
  String(s ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, NAME_MAX)
    .replace(/-+$/, '');
export const NAME_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** A SKILL.md's frontmatter as { fields, body }: the YAML between its
    opening `---` lines, read as Codex reads a skill's (top-level keys,
    their values plain, quoted or folded over lines). No frontmatter:
    fields {}. */
export function frontMatter(text) {
  const src = String(text ?? '').replace(/^﻿/, '');
  const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(src);
  if (!m) return { fields: {}, body: src };
  const fields = {};
  const lines = m[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(lines[i]);
    if (!kv) continue;
    let value = kv[2].trim();
    // A block over the indented lines that follow (`>` folds, `|` keeps).
    if (/^[>|][+-]?$/.test(value)) {
      const keep = value[0] === '|';
      const block = [];
      while (
        i + 1 < lines.length &&
        (/^\s+\S/.test(lines[i + 1]) || !lines[i + 1].trim())
      )
        block.push(lines[++i].trim());
      value = keep
        ? block.join('\n').trim()
        : block.join(' ').replace(/\s+/g, ' ').trim();
    } else if (/^"/.test(value)) {
      try {
        value = JSON.parse(value.replace(/\s+#.*$/, ''));
      } catch {
        value = value.replace(/^"|"$/g, '');
      }
    } else if (/^'/.test(value))
      value = value.replace(/^'|'$/g, '').replace(/''/g, "'");
    else {
      // Plain, maybe carried on over indented lines.
      value = value.replace(/\s+#.*$/, '');
      while (
        i + 1 < lines.length &&
        /^\s+\S/.test(lines[i + 1]) &&
        !/^\s+[\w-]+\s*:/.test(lines[i + 1])
      )
        value += ' ' + lines[++i].trim();
    }
    if (typeof value === 'string') fields[kv[1]] = value;
  }
  return { fields, body: src.slice(m[0].length) };
}

/** A path inside a skill as it's kept: forward slashes, no `.` or `..`
    parts, no dotfiles (a .env, .git) or packages, characters storage
    takes; null for one that isn't kept. */
export function skillPath(p) {
  const parts = String(p ?? '')
    .replace(/\\/g, '/')
    .split('/')
    .filter((x) => x && x !== '.');
  if (
    !parts.length ||
    parts.some(
      (x) =>
        x === '..' ||
        x.startsWith('.') ||
        x === 'node_modules' ||
        x === '__MACOSX',
    )
  )
    return null;
  const path = parts.join('/');
  if (
    path.length > 240 ||
    !/^[\w !()+,=@&'.-]+(\/[\w !()+,=@&'.-]+)*$/.test(path)
  )
    return null;
  return path;
}

/** The skill in `files` ([path, bytes]): the SKILL.md nearest the top,
    its folder the skill's (`pick`: the folder of the one to take when
    there are several). { skill: { name, description, files, skipped } },
    or { choose: [{ path, name, description }] } when several sit as near
    the top, or { error }. `name` (kebab-case) and `description` come from
    its frontmatter; a missing name is its folder's. */
export function skillFrom(files, { pick = null, fallbackName = '' } = {}) {
  const kept = [];
  let skipped = 0;
  for (const [p, body] of files) {
    const path = skillPath(p);
    if (path) kept.push([path, body]);
    else skipped++;
  }
  const isMd = (p) => /(^|\/)SKILL\.md$/i.test(p);
  const depth = (p) => p.split('/').length;
  const mds = kept.filter(([p]) => isMd(p));
  if (!mds.length)
    return {
      error:
        'That has no SKILL.md, so it isn’t a skill. A skill is a folder with a SKILL.md at its top.',
    };
  const dirOf = (p) => p.split('/').slice(0, -1).join('/');
  let md;
  if (pick != null) {
    const want = String(pick).replace(/^\/+|\/+$/g, '');
    md = mds.find(([p]) => dirOf(p) === want);
    if (!md) return { error: 'That folder has no SKILL.md.' };
  } else {
    const top = Math.min(...mds.map(([p]) => depth(p)));
    const near = mds.filter(([p]) => depth(p) === top);
    if (near.length > 1)
      return {
        choose: near.slice(0, 40).map(([p, body]) => {
          const { fields } = frontMatter(decodeText(body));
          const dir = dirOf(p);
          return {
            path: dir,
            name: skillName(fields.name || dir.split('/').pop()),
            description: clip(fields.description, 300),
          };
        }),
      };
    md = near[0];
  }
  const dir = dirOf(md[0]);
  if (md[1].length > SKILL_MD_MAX)
    return { error: `Its SKILL.md is over ${SKILL_MD_MAX / 1024} KB.` };
  const text = decodeText(md[1]);
  const { fields } = frontMatter(text);
  const name = skillName(fields.name || dir.split('/').pop() || fallbackName);
  if (!NAME_RE.test(name))
    return {
      error: 'Its SKILL.md needs a name in its frontmatter (name: my-skill).',
    };
  const description = String(fields.description || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!description)
    return {
      error:
        'Its SKILL.md needs a description in its frontmatter: what the skill does and when to use it.',
    };
  const inside = kept
    .filter(([p]) => !dir || p.startsWith(dir + '/'))
    .map(([p, body]) => [dir ? p.slice(dir.length + 1) : p, body])
    // SKILL.md first, then the rest in order.
    .sort(([a], [b]) =>
      a === 'SKILL.md' ? -1 : b === 'SKILL.md' ? 1 : a.localeCompare(b),
    );
  const top = inside.findIndex(([p]) => /^SKILL\.md$/i.test(p));
  if (top >= 0) inside[top] = ['SKILL.md', inside[top][1]];
  // A file over SKILL_FILE_MAX (a preview GIF, a demo video) is left out:
  // the skill is its words, and the rest is installed without it.
  const left = inside
    .filter(([p, body]) => p !== 'SKILL.md' && body.length > SKILL_FILE_MAX)
    .map(([p]) => p);
  const taken = left.length
    ? inside.filter(([p]) => !left.includes(p))
    : inside;
  if (taken.length > SKILL_MAX_FILES)
    return {
      error: `That skill has ${taken.length} files: a skill can have ${SKILL_MAX_FILES}.`,
    };
  const size = taken.reduce((n, [, body]) => n + body.length, 0);
  if (size > SKILL_MAX_BYTES)
    return { error: `That skill is over ${SKILL_MAX_BYTES / 1024 / 1024} MB.` };
  return {
    skill: {
      name,
      description: description.slice(0, DESCRIPTION_MAX),
      files: taken,
      size,
      skipped: skipped + left.length,
      ...(left.length ? { left } : {}),
    },
  };
}

const clip = (s, n) => {
  const t = String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};
const decoder =
  typeof TextDecoder !== 'undefined'
    ? new TextDecoder('utf-8', { fatal: false })
    : null;
/** Bytes as UTF-8 text. */
export const decodeText = (body) =>
  typeof body === 'string' ? body : decoder.decode(body);
/** Whether `body` reads as text: no NUL bytes in its first 8 KB. */
export const isText = (body) => {
  const head = body.subarray ? body.subarray(0, 8192) : body;
  for (const b of head) if (b === 0) return false;
  return true;
};

const GH_NAME = /^[A-Za-z0-9_.-]+$/;
/** Where `from` (as typed: a link, or a GitHub owner/repo/path) says a
    skill comes from: { kind: 'github', owner, repo, ref, path } (ref null for its default
    branch), { kind: 'url', url }, or null. */
export function sourceOf(from) {
  const s = String(from ?? '').trim();
  if (!s || s.length > FROM_MAX || /\s/.test(s)) return null;
  let url = null;
  try {
    url = new URL(
      /^[a-z][a-z0-9+.-]*:\/\//i.test(s)
        ? s
        : /^(www\.)?github\.com\//i.test(s)
          ? `https://${s}`
          : 'x:',
    );
  } catch {
    url = null;
  }
  if (url && /^https?:$/.test(url.protocol)) {
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    const parts = url.pathname
      .split('/')
      .filter(Boolean)
      .map((p) => decodeURIComponent(p));
    if (
      host === 'github.com' &&
      parts.length >= 2 &&
      GH_NAME.test(parts[0]) &&
      GH_NAME.test(parts[1])
    ) {
      const repo = parts[1].replace(/\.git$/, '');
      if (parts.length === 2)
        return { kind: 'github', owner: parts[0], repo, ref: null, path: '' };
      if ((parts[2] === 'tree' || parts[2] === 'blob') && parts[3]) {
        let path = parts.slice(4).join('/');
        // A link to a SKILL.md is its folder.
        if (parts[2] === 'blob') {
          if (!/(^|\/)SKILL\.md$/i.test(path))
            return { kind: 'url', url: url.href };
          path = path.split('/').slice(0, -1).join('/');
        }
        return { kind: 'github', owner: parts[0], repo, ref: parts[3], path };
      }
      return null;
    }
    if (
      host === 'raw.githubusercontent.com' &&
      parts.length >= 4 &&
      /(^|\/)SKILL\.md$/i.test(parts.slice(3).join('/'))
    )
      return {
        kind: 'github',
        owner: parts[0],
        repo: parts[1],
        ref: parts[2] === 'HEAD' ? null : parts[2],
        path: parts.slice(3, -1).join('/'),
      };
    return { kind: 'url', url: url.href };
  }
  // owner/repo/path, as degit takes it.
  const parts = s.replace(/^\/+|\/+$/g, '').split('/');
  if (
    parts.length >= 2 &&
    !/[:@?#]/.test(s) &&
    parts.every((p) => GH_NAME.test(p)) &&
    !parts.includes('..')
  )
    return {
      kind: 'github',
      owner: parts[0],
      repo: parts[1].replace(/\.git$/, ''),
      ref: null,
      path: parts.slice(2).join('/'),
    };
  return null;
}

/** A source as a person reads it: "github.com/o/r/path" or the link. */
export function sourceWords(source) {
  if (!source) return '';
  if (source.kind === 'github')
    return `github.com/${source.owner}/${source.repo}${source.path ? '/' + source.path : ''}`;
  if (source.kind === 'url')
    return String(source.url || '').replace(/^https?:\/\//, '');
  return source.name ? `Uploaded: ${source.name}` : 'Uploaded';
}
/** Where a source can be opened in a browser, or ''. */
export function sourceLink(source) {
  if (!source) return '';
  if (source.kind === 'github')
    return `https://github.com/${source.owner}/${source.repo}${source.path || source.ref ? `/tree/${source.ref || 'HEAD'}/${source.path}` : ''}`.replace(
      /\/$/,
      '',
    );
  if (source.kind === 'url') return source.url || '';
  return '';
}
/** What to install `source` from again (an update), or '' for an upload. */
export const sourceFrom = (source) =>
  source?.kind === 'github' || source?.kind === 'url' ? sourceLink(source) : '';
/** Whether two sources are the same place. */
export const sameSource = (a, b) =>
  !!a &&
  !!b &&
  a.kind === b.kind &&
  (a.kind === 'github'
    ? a.owner.toLowerCase() === b.owner.toLowerCase() &&
      a.repo.toLowerCase() === b.repo.toLowerCase() &&
      (a.path || '') === (b.path || '')
    : a.kind === 'url' && a.url === b.url);
