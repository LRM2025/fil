import { useEffect, useRef, useState } from 'react';
import { Icon, useUI } from './ui.jsx';
import * as S from './posts.js';
import { LOGO } from '../data/icons.js';
import { useAuth } from './authContext.js';
import {
  saveMyProfile,
  squarePhoto,
  uploadPhoto as keepPhoto,
} from './myProfile.js';
import { photoReferrer } from './postBodies.jsx';
import {
  EDITS,
  TAGS,
  keep,
  editsKey,
  tagsKey,
  askFor,
} from './postSuggestions.js';
import { PostClip, PostMedia } from './postMediaEditor.jsx';

/* The panel beside a social post in its full view (postView.jsx), in the
   inspector's place: the post is written in, and its pictures and posts
   dragged, where it shows. Three tabs: Edit, Ask Claude about the item
   picked in the post (`sel`, its id) for hashtags (`onEdit(id, field,
   value)` writes one in, where it shows) or three rewrites, each with its
   own correction, and the suggestions on it, shown as what each changes,
   to accept or dismiss, and seen in the post while pointed at (`onPeek`);
   Thread, every item as a card to reorder from the keyboard and to drag
   pictures between, which an Instagram carousel needs, and one more to
   add (`onAdd`); Settings, who it's posted as and whether it's a paid
   partnership. The Edit tab has the item's pictures and video, and the part of
   it the platform shown gets (postMediaEditor.jsx, `clips` the full view's kit
   for them). On X the Edit tab also tags people in the item picked (by their
   handles, their names read by `profile`); an item that quotes a post has its
   quote there too (QuotedPost). Each change is a new version of the file
   (`commit(next, note)`); `suggest(body)` asks Claude (server/postSuggest.js),
   and what it offers is kept by post (`file`) while Fil is open
   (postSuggestions.js). */

// What a dragged item or picture carries, in the post and here alike.
export const CARD = 'application/x-fil-post';
export const SHOT = 'application/x-fil-media';

const TAB_KEY = 'fil.postEditTab';
const TABS = ['edit', 'thread', 'settings'];
const readTab = () => {
  try {
    const t = localStorage.getItem(TAB_KEY);
    return TABS.includes(t) ? t : 'edit';
  } catch {
    return 'edit';
  }
};
const newId = (p) => p + Math.random().toString(36).slice(2, 8);
// Picked and left alone this long before Claude is asked.
const SETTLE = 600;
// Where a dragged card or picture lands: before or after the one under it.
const half = (e, across) => {
  const r = e.currentTarget.getBoundingClientRect();
  return across
    ? e.clientX > r.left + r.width / 2
    : e.clientY > r.top + r.height / 2;
};

function Sec({ title, aside, children }) {
  return (
    <section className="ps">
      <div className="ps-h">
        {title}
        {aside != null && <span>{aside}</span>}
      </div>
      {children}
    </section>
  );
}

/** Who the post is posted as: the person's own name, handle and photo
    (`me`; `author` as it shows now), or, for this post only, a name and
    handle typed in and a photo uploaded (`upload(files)`: their assets)
    or taken from an X profile (`profile(handle)`, server/postProfile.js,
    its photo copied into the library). Remembered, it's who all their posts
    show (`me.postAs`, myProfile.js) unless one chooses its own. */
function PostedAs({ post, author, me, commit, upload, profile, pic }) {
  const { toast } = useUI();
  const uid = useAuth()?.user?.id;
  const as = post.author?.as || null;
  const def = me?.postAs || null;
  const [name, setName] = useState(author.name);
  const [handle, setHandle] = useState(author.handle);
  useEffect(() => setName(author.name), [author.name]);
  useEffect(() => setHandle(author.handle), [author.handle]);
  const [busy, setBusy] = useState(null);
  const [x, setX] = useState(null);
  const file = useRef(null);
  const save = (patch, note) => commit(S.postedAs(post, patch), note);
  const keepName = () => {
    const v = name.trim();
    if (v === author.name) return setName(author.name);
    save(
      { name: v },
      v ? `Posted as ${v}` : 'Posted under your own name again',
    );
  };
  const keepHandle = () => {
    const v = handle.trim().replace(/^@+/, '');
    if (v === author.handle) return setHandle(author.handle);
    if (v && !/^[A-Za-z0-9._]{1,30}$/.test(v)) {
      toast('A handle is letters, numbers, dots and underscores, up to 30.', {
        bad: true,
      });
      return setHandle(author.handle);
    }
    save({ handle: v }, v ? `Handle @${v}` : 'Your own handle again');
  };
  /** `f` (a picture) added to the library: its address in a post. */
  const keep = async (f) => {
    const [a] = await upload([f]);
    if (!a?.id) throw new Error('That picture couldn’t be added.');
    return `facet:asset/${a.id}`;
  };
  const uploadPhoto = async (f) => {
    if (!f) return;
    if (!/^image\//.test(f.type))
      return toast('Choose a picture: PNG, JPEG, WebP or GIF.', { bad: true });
    setBusy('upload');
    try {
      save({ avatar: await keep(f) }, 'Changed the photo');
    } catch (e) {
      toast(e?.message || 'That picture couldn’t be added.', { bad: true });
    } finally {
      setBusy(null);
    }
  };
  const fromX = async (e) => {
    e.preventDefault();
    if (!x?.trim() || busy) return;
    setBusy('x');
    try {
      const got = await profile(x);
      let avatar = '';
      if (got.avatar) {
        // A copy in the library, so the post keeps it when the profile
        // changes; else X's own address.
        try {
          const r = await fetch(got.avatar);
          if (!r.ok) throw new Error();
          const blob = await r.blob();
          const ext =
            blob.type === 'image/png'
              ? 'png'
              : blob.type === 'image/webp'
                ? 'webp'
                : 'jpg';
          avatar = await keep(
            new File([blob], `${got.handle} on X.${ext}`, {
              type: blob.type || 'image/jpeg',
            }),
          );
        } catch {
          avatar = got.avatar;
        }
      }
      save(
        { name: got.name, handle: got.handle, avatar, verified: got.verified },
        `Posted as @${got.handle} from X`,
      );
      setX(null);
    } catch (err) {
      toast(err?.message || 'That profile couldn’t be read. Try again.', {
        bad: true,
      });
    } finally {
      setBusy(null);
    }
  };
  /** Who this post shows, remembered for all the person's posts: what
      differs from their own (the photo copied into their profile's folder),
      then this post follows it. */
  const remember = async () => {
    if (busy || !uid) return;
    setBusy('remember');
    try {
      const mine = S.authorFor(
        { ...post, author: { ...(post.author || {}), as: undefined } },
        post.platform,
        { ...me, postAs: null },
      );
      const keep = {};
      for (const k of ['name', 'handle'])
        if (author[k] !== mine[k]) keep[k] = author[k];
      if ((author.verified || false) !== (mine.verified || false))
        keep.verified = author.verified || false;
      if (author.avatar && author.avatar !== mine.avatar) {
        const r = await fetch(pic(author.avatar));
        if (!r.ok)
          throw new Error('That photo couldn’t be read. Upload it again.');
        const blob = await r.blob();
        const square = await squarePhoto(
          new File([blob], 'photo', { type: blob.type || 'image/jpeg' }),
        );
        keep.avatar = await keepPhoto(square, uid, 'post-as-');
      }
      await saveMyProfile({ postAs: Object.keys(keep).length ? keep : null });
      if (as)
        commit(
          S.postedAs(post, {
            name: '',
            handle: '',
            avatar: '',
            verified: null,
          }),
          'Follows who all your posts show',
        );
      toast(
        Object.keys(keep).length
          ? 'All your posts show this now.'
          : 'Your posts show you again.',
      );
    } catch (e) {
      toast(e?.message || 'That couldn’t be remembered. Try again.', {
        bad: true,
      });
    } finally {
      setBusy(null);
    }
  };
  const forget = async () => {
    if (busy) return;
    setBusy('remember');
    try {
      await saveMyProfile({ postAs: null });
      toast('Your posts show your profile again.');
    } catch (e) {
      toast(e?.message || 'That couldn’t be changed. Try again.', {
        bad: true,
      });
    } finally {
      setBusy(null);
    }
  };
  const src = pic(author.avatar);
  return (
    <Sec
      title="Posted as"
      aside={as ? 'This post only' : def ? 'All your posts' : null}
    >
      <div className="lv-pe-as">
        <button
          type="button"
          className="lv-pe-face"
          aria-label="Upload a photo"
          data-tip="Upload a photo"
          disabled={!upload || !!busy}
          onClick={() => file.current?.click()}
        >
          {src ? (
            <img
              src={src}
              alt=""
              draggable={false}
              referrerPolicy={photoReferrer(src)}
            />
          ) : (
            <b>{(author.name || '·').trim()[0]?.toUpperCase()}</b>
          )}
          {busy === 'upload' ? (
            <span className="spin" />
          ) : (
            <Icon name="image" />
          )}
        </button>
        <span className="lv-pe-as-in">
          <input
            className="input"
            aria-label="Name"
            value={name}
            maxLength={50}
            onChange={(e) => setName(e.target.value)}
            onBlur={keepName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') {
                e.stopPropagation();
                setName(author.name);
              }
            }}
          />
          <span className="lv-pe-at">
            <i aria-hidden="true">@</i>
            <input
              className="input"
              aria-label="Handle"
              value={handle}
              maxLength={31}
              spellCheck={false}
              onChange={(e) => setHandle(e.target.value)}
              onBlur={keepHandle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setHandle(author.handle);
                }
              }}
            />
          </span>
        </span>
        <input
          ref={file}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          hidden
          onChange={(e) => {
            uploadPhoto(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      {x != null ? (
        <form className="lv-pe-xform" onSubmit={fromX}>
          <input
            className="input"
            autoFocus
            aria-label="X handle or profile link"
            placeholder="@handle or x.com/handle"
            value={x}
            readOnly={busy === 'x'}
            onChange={(e) => setX(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                setX(null);
              }
            }}
          />
          <button
            type="button"
            className="btn btn-plain"
            onClick={() => setX(null)}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!x.trim() || !!busy}
            aria-busy={busy === 'x'}
          >
            {busy === 'x' ? <span className="spin" /> : null}
            Use
          </button>
        </form>
      ) : (
        <div className="ps-row">
          <button
            type="button"
            className="btn"
            disabled={!upload || !!busy}
            onClick={() => file.current?.click()}
          >
            <Icon name="upload" />
            Upload photo
          </button>
          <button
            type="button"
            className="btn"
            disabled={!profile || !upload || !!busy}
            onClick={() => setX('')}
          >
            <svg
              className="i"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d={LOGO.x} />
            </svg>
            From X
          </button>
        </div>
      )}
      <p className="ps-sub">
        {as
          ? 'Your profile stays as it is.'
          : def
            ? 'All your posts show this unless one changes it here.'
            : 'Your name, handle and photo from your profile. Change them here for this post only.'}
      </p>
      {(as || def) && (
        <div className="lv-pe-links">
          {as ? (
            <>
              <button
                type="button"
                className="lv-pe-link"
                disabled={!!busy}
                aria-busy={busy === 'remember'}
                onClick={remember}
              >
                Use for all your posts
              </button>
              <button
                type="button"
                className="lv-pe-link"
                onClick={() =>
                  save(
                    { name: '', handle: '', avatar: '', verified: null },
                    def
                      ? 'Follows who all your posts show'
                      : 'Posted as you again',
                  )
                }
              >
                {def ? 'Use your default' : 'Use your own'}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="lv-pe-link"
              disabled={!!busy}
              aria-busy={busy === 'remember'}
              onClick={forget}
            >
              Use your profile instead
            </button>
          )}
        </div>
      )}
    </Sec>
  );
}

/** The post an item quotes: which it is (its link: another one pasted in
    is read from X and quoted instead with `onQuote(link)`, the same one read
    again), and the words its quote shows, seen in the post as they're
    written (`onPeek`) and saved on leaving them (`onWords`). `wordsBox` is
    where the pencil on the quote brings the person. */
function QuotedPost({
  quote,
  platform,
  quoting,
  onQuote,
  onWords,
  onStop,
  onPeek,
  wordsBox,
}) {
  const [link, setLink] = useState(quote.url || '');
  const [said, setSaid] = useState(quote.text || '');
  useEffect(() => setLink(quote.url || ''), [quote.url]);
  useEffect(() => setSaid(quote.text || ''), [quote.text]);
  const read = (e) => {
    e.preventDefault();
    if (link.trim() && !quoting) onQuote(link.trim());
  };
  const save = () => {
    onPeek(null);
    const v = said.trim();
    if (v === (quote.text || '')) return;
    // With nothing else in it, the quote would be gone: Stop quoting does that.
    if (!v && !quote.media?.length && !quote.url)
      return setSaid(quote.text || '');
    onWords(v);
  };
  const onX = !!S.quotedPost(quote);
  return (
    <Sec title="Quoted post">
      {onQuote && (
        <form className="lv-pe-tagform" onSubmit={read}>
          <input
            className="input"
            aria-label="Link to the quoted post"
            placeholder="Link to a post on X"
            spellCheck={false}
            value={link}
            readOnly={!!quoting}
            onChange={(e) => setLink(e.target.value)}
          />
          <button
            type="submit"
            className="btn"
            disabled={!link.trim() || !!quoting}
            aria-busy={!!quoting}
          >
            {quoting && <span className="spin" />}
            {quote.url && link.trim() === quote.url ? 'Refresh' : 'Quote'}
          </button>
        </form>
      )}
      <textarea
        ref={wordsBox}
        className="ps-ta lv-pe-quoted"
        rows={4}
        maxLength={4000}
        aria-label="The words of the quoted post"
        placeholder="What the quoted post says"
        value={said}
        onChange={(e) => {
          setSaid(e.target.value);
          onPeek(e.target.value);
        }}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            save();
          }
        }}
        // Clicking away saves; leaving the window doesn't.
        onBlur={() => document.hasFocus() && save()}
      />
      <div className="ps-row lv-pe-add">
        <button type="button" className="btn" onClick={onStop}>
          <Icon name="x" />
          Stop quoting
        </button>
      </div>
      <p className="ps-sub">
        {platform !== 'x'
          ? `Left out when it’s posted on ${S.PLATFORM_LABEL[platform]}: only X quotes a post from its link.`
          : onX
            ? 'X shows the real post when this is posted, so changing its words only changes this preview.'
            : 'Left out when it’s posted until it has a link to a post on X.'}
      </p>
    </Sec>
  );
}
/** The post on X an item's video comes from, which X names its author on:
    who it's from, or its link to paste in and read (`onCredit(link)`).
    `own`: the item has a video of its own, which this one stands in for. */
function VideoCredit({ credit, crediting, own, onCredit, onStop }) {
  const [link, setLink] = useState('');
  useEffect(() => setLink(''), [credit?.url]);
  const use = (e) => {
    e.preventDefault();
    if (link.trim() && !crediting) onCredit(link.trim());
  };
  return (
    <Sec title="Credit on the video">
      {credit ? (
        <div
          className="lv-pe-people"
          role="list"
          aria-label="Who the video is from"
        >
          <span role="listitem" className="lv-pe-person">
            {credit.name && <b>{credit.name}</b>}
            {credit.handle && <span>@{credit.handle}</span>}
            <button
              type="button"
              className="lv-pe-untag"
              aria-label="Remove the credit"
              data-tip="Remove"
              onClick={onStop}
            >
              <Icon name="x" />
            </button>
          </span>
        </div>
      ) : (
        <form className="lv-pe-tagform" onSubmit={use}>
          <input
            className="input"
            aria-label="Link to their post"
            placeholder="Link to their post on X"
            spellCheck={false}
            value={link}
            readOnly={crediting}
            onChange={(e) => setLink(e.target.value)}
          />
          <button
            type="submit"
            className="btn"
            disabled={!link.trim() || crediting}
            aria-busy={crediting}
          >
            {crediting && <span className="spin" />}
            Use video
          </button>
        </form>
      )}
      <p className="ps-sub">
        {credit
          ? `X shows ${credit.name || (credit.handle ? '@' + credit.handle : 'them')} on the video, which comes from their post${own ? ' in place of yours' : ''}.`
          : `X shows a name on a video only when it comes from that person’s own post. Paste their post’s link to use its video${own ? ' in place of yours' : ' here'}.`}
      </p>
    </Sec>
  );
}

export default function PostEditor({
  post,
  file,
  sel,
  onSelect,
  draft,
  onEdit,
  onAdd,
  onPeek,
  commit,
  suggest,
  pic,
  author,
  me,
  upload,
  profile,
  quoting,
  onQuote,
  onUnquote,
  quoteAsk,
  crediting,
  onCredit,
  onUncredit,
  clips,
}) {
  const { toast } = useUI();
  const [tabState, setTabState] = useState(readTab);
  const tab = tabState === 'settings' && !author ? 'edit' : tabState;
  const setTab = (t) => {
    setTabState(t);
    onPeek(null);
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {
      // For this visit only.
    }
  };
  const p = post.platform;
  const items = post.posts;
  const i = Math.max(
    0,
    items.findIndex((x) => x.id === sel),
  );
  const item = items[i];
  const ref = S.partRef(p, i);
  const writing = draft?.id === item.id && draft.field === 'text';
  const text = writing ? draft.value : item.text || '';
  const thread = S.THREADED.includes(p);

  /* ---------- Claude ---------- */

  // Three edits and five hashtags for the item picked, asked for by
  // themselves once it's picked (server/postSuggest.js `auto`).
  const titled = !i && (p === 'youtube' || p === 'youtube-short');
  const title = titled ? item.title || '' : '';
  const saved = item.text || '';
  const key = editsKey(p, i, title, saved);
  // This post's own: its items' ids are every post's (p1, p2…).
  const tagKey = tagsKey(file, p, item.id);
  const [, redraw] = useState(0);
  const edits = EDITS.get(key) || null;
  const tags = TAGS.get(tagKey) || null;
  const auto = !!suggest && tab === 'edit' && !!(saved.trim() || title.trim());
  const [retry, setRetry] = useState(0);
  // The words last shown, and the words of an edit just taken: a change
  // of the person's own (a hashtag, a word) is made in the edits waiting,
  // as Update all platforms makes one; an edit taken asks for new ones.
  const last = useRef(null);
  const taken = useRef(null);
  useEffect(() => {
    const was = last.current;
    last.current = { id: item.id, p, key, saved };
    if (!auto || EDITS.has(key)) return;
    const fresh = taken.current != null && taken.current === saved;
    const prev =
      was && was.id === item.id && was.p === p && was.key !== key && !fresh
        ? EDITS.get(was.key)
        : null;
    if (prev?.options?.length) {
      taken.current = null;
      keep(EDITS, key, {
        options: prev.options
          .map((o) => ({ ...o, text: S.patchText(o.text, was.saved, saved) }))
          .filter((o) => o.text.trim() && o.text !== saved),
      });
      return redraw((n) => n + 1);
    }
    let on = true;
    const t = setTimeout(() => {
      taken.current = null;
      // One ask per item's words, however often it's picked meanwhile.
      askFor(key, tagKey, () =>
        suggest({
          mode: 'auto',
          platform: p,
          index: i,
          text: saved,
          title,
          thread: items.map((x) => x.text || ''),
          instruction: '',
        }),
      ).then(() => on && redraw((n) => n + 1));
    }, SETTLE);
    return () => {
      on = false;
      clearTimeout(t);
    };
    // The item's words, as saved, and the tab showing them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, auto, retry]);
  const again = () => {
    EDITS.delete(key);
    setRetry((n) => n + 1);
  };

  // Asked for with what should change: three more edits in their place.
  const [ask, setAsk] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => setError(''), [item.id]);
  const rewrite = async () => {
    if (busy || !suggest) return;
    setBusy(true);
    setError('');
    try {
      const out = await suggest({
        mode: 'rewrite',
        platform: p,
        index: i,
        text,
        title,
        thread: items.map((x, j) => (j === i ? text : x.text || '')),
        instruction: ask.trim(),
      });
      keep(EDITS, key, {
        options: out.options.map((o) => ({ ...o, id: newId('s') })),
      });
      setAsk('');
      redraw((n) => n + 1);
    } catch (e) {
      setError(e?.message || 'That didn’t work. Try again.');
    } finally {
      setBusy(false);
    }
  };
  // Claude's edit taken: the words it gives, written in where they're
  // being written, else saved.
  const take = (o) => {
    onPeek(null);
    taken.current = o.text;
    if (writing) return onEdit(item.id, 'text', o.text);
    commit(
      {
        ...post,
        posts: items.map((x, j) => (j === i ? { ...x, text: o.text } : x)),
      },
      `Took Claude’s edit to ${ref}${o.note ? `: ${o.note}` : ''}`,
    );
  };
  const drop = (o) => {
    onPeek(null);
    keep(EDITS, key, {
      ...edits,
      options: edits.options.filter((x) => x.id !== o.id),
    });
    redraw((n) => n + 1);
  };
  /** Hashtag `t` added: where the caret is in the words being written,
      else at the end of the item, as its platform places one. */
  const addTag = (t) => {
    const box = document.activeElement;
    if (writing && box?.matches?.('textarea.lv-ped-ta')) {
      const v = draft.value;
      const a = box.selectionStart,
        b = box.selectionEnd;
      const before = v.slice(0, a),
        after = v.slice(b);
      const add =
        (before && !/\s$/.test(before) ? ' ' : '') +
        '#' +
        t.tag +
        (after && !/^\s/.test(after) ? ' ' : '');
      onEdit(item.id, 'text', before + add + after);
      requestAnimationFrame(
        () =>
          box.isConnected &&
          box.setSelectionRange(a + add.length, a + add.length),
      );
    } else if (writing)
      onEdit(item.id, 'text', S.withTag(draft.value, t.tag, p));
    else
      commit(
        {
          ...post,
          posts: items.map((x, j) =>
            j === i ? { ...x, text: S.withTag(x.text || '', t.tag, p) } : x,
          ),
        },
        `Added #${t.tag} to ${ref}`,
      );
    keep(
      TAGS,
      tagKey,
      tags.filter((x) => x.tag !== t.tag),
    );
    redraw((n) => n + 1);
  };
  const decide = (s, take) => {
    onPeek(null);
    if (take) taken.current = s.text;
    const posts = items.map((x, j) => {
      if (j !== i) return x;
      // Claude's others from the same ask go with the one taken.
      const left = (x.suggestions || []).filter(
        (y) => y.id !== s.id && !(take && s.batch && y.batch === s.batch),
      );
      const y = { ...x, ...(take ? { text: s.text } : {}), suggestions: left };
      if (!left.length) delete y.suggestions;
      return y;
    });
    commit(
      { ...post, posts },
      take
        ? `Took ${s.ai ? 'Claude’s' : `${s.by?.name || 'a'}’s`} suggestion${s.note ? `: ${s.note}` : ''}`
        : 'Dismissed a suggestion',
    );
  };
  const sugs = item.suggestions || [];

  /* ---------- people tagged on X ---------- */

  const tagged = item.tags || [];
  const [who, setWho] = useState('');
  const [tagging, setTagging] = useState(false);
  const setTags = (next, note) =>
    commit(
      {
        ...post,
        posts: items.map((x, j) => {
          if (j !== i) return x;
          const y = { ...x, tags: next };
          if (!next.length) delete y.tags;
          return y;
        }),
      },
      note,
    );
  /** The X account typed in tagged in the item: by its handle, with its
      name as X shows it when its profile can be read. */
  const tag = async (e) => {
    e.preventDefault();
    if (tagging) return;
    const handle = S.xHandle(who);
    if (!handle)
      return toast('That isn’t an X handle. Try @name or a profile’s link.', {
        bad: true,
      });
    if (tagged.some((t) => t.handle.toLowerCase() === handle.toLowerCase()))
      return setWho('');
    setTagging(true);
    let got = null;
    try {
      got = profile ? await profile(handle) : null;
    } catch (err) {
      // One X says isn't there isn't tagged; one that can't be read just
      // now is, by its handle.
      if (/no X profile/i.test(err?.message || '')) {
        setTagging(false);
        return toast(err.message, { bad: true });
      }
    }
    setTagging(false);
    setWho('');
    const as = S.xHandle(got?.handle) || handle;
    setTags(
      [...tagged, { handle: as, ...(got?.name ? { name: got.name } : {}) }],
      `${pictured ? 'Tagged' : 'Mentioned'} @${as} in ${ref}`,
    );
  };
  // X tags people only in pictures: without, they're @mentioned instead.
  const pictured =
    !item.credit &&
    !!item.media?.length &&
    item.media.every((m) => m.type === 'image');
  // Named on the video it uses from their post, so not @mentioned too.
  const credited =
    item.credit?.handle &&
    tagged.find(
      (t) => t.handle.toLowerCase() === item.credit.handle.toLowerCase(),
    );

  /* ---------- the post it quotes ---------- */

  // The pencil on the quote, in the post: its words here, in sight.
  const quoteBox = useRef(null);
  const quoteDone = useRef(quoteAsk);
  useEffect(() => {
    if (quoteAsk === quoteDone.current) return;
    if (tab !== 'edit') return setTab('edit');
    const box = quoteBox.current;
    if (!box) return;
    quoteDone.current = quoteAsk;
    box.scrollIntoView({ block: 'center' });
    box.focus({ preventScroll: true });
    box.setSelectionRange(box.value.length, box.value.length);
    // Once it's asked for, and the tab and item it's on show.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteAsk, tab, item.id]);
  const quoteWords = (text) =>
    commit(
      {
        ...post,
        posts: items.map((x, j) =>
          j === i ? { ...x, quote: { ...x.quote, text } } : x,
        ),
      },
      `Changed the quoted words in ${ref}`,
    );

  /* ---------- the thread ---------- */

  const [drag, setDrag] = useState(null);
  const [over, setOver] = useState(null);
  const move = (from, to) => {
    if (from === to) return;
    commit(
      S.moveItem(post, from, to),
      `Moved ${S.partRef(p, from)} to be ${S.partRef(p, to)}`,
    );
  };
  const remove = (k) => {
    if (items.length < 2) return;
    const left = items.filter((_, j) => j !== k);
    commit({ ...post, posts: left }, `Removed ${S.partRef(p, k)}`);
    if (items[k].id === item.id)
      onSelect(left[Math.min(k, left.length - 1)].id);
  };
  const moveShot = (from, at, to, before) => {
    const next = S.moveMedia(post, from, at, to, before);
    if (!next)
      return toast(
        `${S.partName(p, to).replace(/ \d+$/, '')} on ${S.PLATFORM_LABEL[p]} holds up to ${S.MEDIA_MAX[p]}.`,
        { bad: true },
      );
    if (S.writePost(next) === S.writePost(post)) return;
    const kind = items[from].media[at].type === 'video' ? 'video' : 'picture';
    commit(
      next,
      to === from
        ? `Reordered the pictures in ${S.partRef(p, to)}`
        : `Moved a ${kind} to ${S.partRef(p, to)}`,
    );
  };
  const dropShot = (k, at) =>
    commit(
      S.dropMedia(post, k, at),
      `Removed a ${items[k].media[at].type === 'video' ? 'video' : 'picture'} from ${S.partRef(p, k)}`,
    );
  const onDrop = (e, k) => {
    e.preventDefault();
    const card = e.dataTransfer.getData(CARD);
    const shot = e.dataTransfer.getData(SHOT);
    setOver(null);
    setDrag(null);
    if (card !== '') {
      const from = Number(card);
      let to = half(e) ? k + 1 : k;
      if (from < to) to--;
      move(from, to);
    } else if (shot) {
      const { from, at } = JSON.parse(shot);
      moveShot(from, at, k, null);
    }
  };

  /** A suggested change to the item's words, shown as what it changes:
      Claude's (`ai`) or someone's, with what to do with it. */
  const card = (s, { onTake, onDrop }) => (
    <div
      key={s.id}
      className="lv-pe-sug"
      tabIndex={0}
      onMouseEnter={() => onPeek({ id: item.id, text: s.text })}
      onMouseLeave={() => onPeek(null)}
      onFocus={() => onPeek({ id: item.id, text: s.text })}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && onPeek(null)}
    >
      <div className="lv-pe-sug-h">
        {s.ai || !s.by ? (
          <svg
            className="i lv-pe-claude"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d={LOGO.claude} />
          </svg>
        ) : (
          <Icon name="user" />
        )}
        <b>{s.by?.name || 'Claude'}</b>
        {s.note && <span>{s.note}</span>}
      </div>
      <div className="lv-pe-diff">
        {S.diffWords(text, s.text).map((d, k) =>
          d.type === 'same' ? (
            <span key={k}>{d.text}</span>
          ) : d.type === 'add' ? (
            <ins key={k}>{d.text}</ins>
          ) : (
            <del key={k}>{d.text}</del>
          ),
        )}
      </div>
      <div className="ps-row">
        <button type="button" className="btn btn-primary" onClick={onTake}>
          <Icon name="check" />
          Accept
        </button>
        <button type="button" className="btn" onClick={onDrop}>
          Dismiss
        </button>
      </div>
    </div>
  );
  const waiting = auto && !edits;
  // Made for the words as saved: with what's being written made in them.
  const offered = (edits?.options || [])
    .map((o) =>
      writing && text !== saved
        ? { ...o, text: S.patchText(o.text, saved, text) }
        : o,
    )
    .filter((o) => o.text !== text);

  // Edit: Claude's edits and hashtags for the item picked, and the
  // suggestions saved on it.
  const editTab = (
    <>
      {suggest && (
        <Sec title="Ask Claude">
          <textarea
            className="ps-ta lv-doc-ask"
            rows={2}
            maxLength={1000}
            aria-label="What should change? (optional)"
            placeholder={`What should change in ${ref}? (optional)`}
            value={ask}
            readOnly={busy}
            onChange={(e) => setAsk(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                rewrite();
              }
            }}
          />
          <div className="ps-row lv-pe-add">
            <button
              type="button"
              className="btn"
              disabled={busy || !text.trim()}
              aria-busy={busy}
              onClick={rewrite}
            >
              {busy ? <span className="spin" /> : <Icon name="pencil" />}
              Rewrite 3 ways
            </button>
          </div>
          {error ? (
            <p className="lv-issue" role="alert">
              <Icon name="warn" />
              {error}
            </p>
          ) : (
            <p className="ps-sub">
              {busy
                ? `Claude is writing 3 versions of ${ref}, each with its own correction…`
                : 'Claude Sonnet 5.6 suggests edits to accept and hashtags to click in, below.'}
            </p>
          )}
        </Sec>
      )}

      {suggest && (
        <Sec title="Hashtags">
          {tags?.length ? (
            <div
              className="lv-pe-tags"
              role="list"
              aria-label="Hashtags to add"
            >
              {tags.map((t) => (
                <button
                  key={t.tag}
                  type="button"
                  role="listitem"
                  className="lv-pe-tag"
                  data-tip={t.why || undefined}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => addTag(t)}
                >
                  #{t.tag}
                </button>
              ))}
            </div>
          ) : waiting ? (
            <p className="lv-pe-wait" role="status">
              <span className="spin" />
              Finding hashtags…
            </p>
          ) : null}
          {!waiting || tags?.length ? (
            <p className="ps-sub">
              {tags?.length
                ? writing
                  ? 'Click one to add it where you’re writing.'
                  : `Click one to add it at the end of ${ref}.`
                : 'None left for this one.'}
            </p>
          ) : null}
        </Sec>
      )}

      <PostMedia
        key={`media-${item.id}`}
        post={post}
        i={i}
        commit={commit}
        upload={upload}
        pic={pic}
        kit={clips}
      />
      <PostClip
        key={`clip-${item.id}`}
        post={post}
        i={i}
        commit={commit}
        kit={clips}
      />

      {item.quote && (
        <QuotedPost
          key={item.id}
          quote={item.quote}
          platform={p}
          quoting={quoting}
          onQuote={onQuote}
          onWords={quoteWords}
          onStop={onUnquote}
          onPeek={(v) =>
            onPeek(v == null ? null : { id: item.id, quoteText: v })
          }
          wordsBox={quoteBox}
        />
      )}

      {p === 'x' && (
        <Sec
          title={pictured ? 'Tag people' : 'Mention people'}
          aside={tagged.length ? `${tagged.length} of ${S.TAGS_MAX}` : null}
        >
          {tagged.length > 0 && (
            <div
              className="lv-pe-people"
              role="list"
              aria-label={pictured ? 'People tagged' : 'People mentioned'}
            >
              {tagged.map((t) => (
                <span key={t.handle} role="listitem" className="lv-pe-person">
                  {t.name && <b>{t.name}</b>}
                  <span>@{t.handle}</span>
                  <button
                    type="button"
                    className="lv-pe-untag"
                    aria-label={`${pictured ? 'Untag' : 'Remove'} @${t.handle}`}
                    data-tip={pictured ? 'Untag' : 'Remove'}
                    onClick={() =>
                      setTags(
                        tagged.filter((x) => x !== t),
                        `${pictured ? 'Untagged' : 'Removed the mention of'} @${t.handle} in ${ref}`,
                      )
                    }
                  >
                    <Icon name="x" />
                  </button>
                </span>
              ))}
            </div>
          )}
          {tagged.length < S.TAGS_MAX && (
            <form className="lv-pe-tagform" onSubmit={tag}>
              <input
                className="input"
                aria-label={
                  pictured ? 'X account to tag' : 'X account to mention'
                }
                placeholder="@handle or x.com/handle"
                spellCheck={false}
                value={who}
                readOnly={tagging}
                onChange={(e) => setWho(e.target.value)}
              />
              <button
                type="submit"
                className="btn"
                disabled={!who.trim() || tagging}
                aria-busy={tagging}
              >
                {tagging ? <span className="spin" /> : <Icon name="user" />}
                {pictured ? 'Tag' : 'Mention'}
              </button>
            </form>
          )}
          <p className="ps-sub">
            {pictured
              ? `X tags them in ${ref}’s pictures when it’s posted.`
              : `X tags people only in pictures, so ${ref} @mentions them at the end of its words when it’s posted.${credited ? ` @${credited.handle} has the credit on the video, so isn’t @mentioned too.` : ''}`}
          </p>
        </Sec>
      )}

      {p === 'x' && !pictured && onCredit && (
        <VideoCredit
          key={item.id}
          credit={item.credit}
          crediting={crediting}
          own={!!item.media?.length}
          onCredit={onCredit}
          onStop={onUncredit}
        />
      )}

      {(suggest || sugs.length > 0) && (
        <Sec
          title="Suggested edits"
          aside={offered.length + sugs.length || null}
        >
          {waiting ? (
            <p className="lv-pe-wait" role="status">
              <span className="spin" />
              Claude is reading {ref}…
            </p>
          ) : edits?.error ? (
            <p className="lv-issue" role="alert">
              <Icon name="warn" />
              {edits.error}
              <button type="button" className="lv-pe-link" onClick={again}>
                Try again
              </button>
            </p>
          ) : null}
          {(offered.length > 0 || sugs.length > 0) && (
            <div className="lv-pe-sugs">
              {offered.map((o) =>
                card(
                  { ...o, ai: true },
                  { onTake: () => take(o), onDrop: () => drop(o) },
                ),
              )}
              {sugs.map((x) =>
                card(x, {
                  onTake: () => decide(x, true),
                  onDrop: () => decide(x, false),
                }),
              )}
            </div>
          )}
          {!waiting && !edits?.error && !offered.length && !sugs.length ? (
            <p className="ps-sub">
              {saved.trim()
                ? 'None left. Rewrite 3 ways asks for more.'
                : `Write ${ref} for Claude to suggest edits.`}
            </p>
          ) : offered.length + sugs.length > 0 ? (
            <p className="ps-sub">Point at one to see it in the post.</p>
          ) : null}
        </Sec>
      )}
    </>
  );

  // Thread: every item as a card.
  const threadTab = (
    <Sec title={thread ? 'Posts' : 'Post and comments'} aside={items.length}>
      <div className="lv-pe-cards" role="list">
        {items.map((x, k) => {
          const first = (x.title || x.text || '').trim().split('\n')[0];
          const n = x.suggestions?.length || 0;
          return (
            <div
              key={x.id}
              role="listitem"
              className={
                'lv-pe-card' +
                (k === i ? ' on' : '') +
                (drag === k ? ' dragging' : '') +
                (over?.k === k
                  ? over.after == null
                    ? ' drop-in'
                    : over.after
                      ? ' drop-after'
                      : ' drop-before'
                  : '')
              }
              draggable={items.length > 1}
              onDragStart={(e) => {
                e.dataTransfer.setData(CARD, String(k));
                e.dataTransfer.effectAllowed = 'move';
                setDrag(k);
              }}
              onDragEnd={() => {
                setDrag(null);
                setOver(null);
              }}
              onDragOver={(e) => {
                if (
                  ![...e.dataTransfer.types].some(
                    (t) => t === CARD || t === SHOT,
                  )
                )
                  return;
                e.preventDefault();
                const after = e.dataTransfer.types.includes(CARD)
                  ? half(e)
                  : null;
                if (over?.k !== k || over?.after !== after)
                  setOver({ k, after });
              }}
              onDragLeave={(e) =>
                !e.currentTarget.contains(e.relatedTarget) && setOver(null)
              }
              onDrop={(e) => onDrop(e, k)}
            >
              <span className="lv-pe-grip" aria-hidden="true">
                <Icon name="grip" />
              </span>
              <button
                type="button"
                className="lv-pe-pick"
                aria-pressed={k === i}
                onClick={() => onSelect(x.id)}
              >
                <span className="lv-pe-name">
                  {S.partName(p, k)}
                  {n > 0 && (
                    <i
                      className="lv-pe-n"
                      aria-label={`${n} ${n === 1 ? 'suggestion' : 'suggestions'}`}
                    >
                      {n}
                    </i>
                  )}
                </span>
                <span className="lv-pe-first">
                  {first || (x.media ? 'Pictures only' : 'No words yet')}
                </span>
              </button>
              {x.media?.length > 0 && (
                <span className="lv-pe-shots">
                  {x.media.map((m, j) => (
                    <span
                      key={m.src + j}
                      className={
                        'lv-pe-shot' +
                        (over?.shot === `${k}:${j}`
                          ? over.after
                            ? ' drop-after'
                            : ' drop-before'
                          : '')
                      }
                      draggable
                      title={
                        m.alt || (m.type === 'video' ? 'Video' : 'Picture')
                      }
                      onDragStart={(e) => {
                        e.stopPropagation();
                        e.dataTransfer.setData(
                          SHOT,
                          JSON.stringify({ from: k, at: j }),
                        );
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragOver={(e) => {
                        if (!e.dataTransfer.types.includes(SHOT)) return;
                        e.preventDefault();
                        e.stopPropagation();
                        const after = half(e, true);
                        if (over?.shot !== `${k}:${j}` || over?.after !== after)
                          setOver({ shot: `${k}:${j}`, after });
                      }}
                      onDrop={(e) => {
                        const shot = e.dataTransfer.getData(SHOT);
                        if (!shot) return;
                        e.preventDefault();
                        e.stopPropagation();
                        setOver(null);
                        const { from, at } = JSON.parse(shot);
                        moveShot(from, at, k, half(e, true) ? j + 1 : j);
                      }}
                    >
                      {m.type === 'video' ? (
                        <video
                          src={pic(m.src) || undefined}
                          muted
                          preload="metadata"
                        />
                      ) : (
                        <img
                          src={pic(m.src) || undefined}
                          alt=""
                          draggable={false}
                        />
                      )}
                      {m.type === 'video' && <Icon name="play" />}
                      <button
                        type="button"
                        className="lv-pe-x"
                        aria-label={`Remove this ${m.type === 'video' ? 'video' : 'picture'}`}
                        data-tip="Remove"
                        onClick={() => dropShot(k, j)}
                      >
                        <Icon name="x" />
                      </button>
                    </span>
                  ))}
                </span>
              )}
              <span className="lv-pe-tools">
                <button
                  type="button"
                  className="lv-pe-b"
                  aria-label="Move up"
                  data-tip="Move up"
                  disabled={!k}
                  onClick={() => move(k, k - 1)}
                >
                  <Icon name="arrow-u" />
                </button>
                <button
                  type="button"
                  className="lv-pe-b"
                  aria-label="Move down"
                  data-tip="Move down"
                  disabled={k === items.length - 1}
                  onClick={() => move(k, k + 1)}
                >
                  <Icon name="arrow-d" />
                </button>
                <button
                  type="button"
                  className="lv-pe-b"
                  aria-label={`Remove ${S.partRef(p, k)}`}
                  data-tip="Remove"
                  disabled={items.length < 2}
                  onClick={() => remove(k)}
                >
                  <Icon name="trash" />
                </button>
              </span>
            </div>
          );
        })}
      </div>
      <div className="ps-row lv-pe-add">
        <button
          type="button"
          className="btn"
          disabled={items.length >= 50}
          onClick={onAdd}
        >
          <Icon name="plus" />
          {thread ? 'Add a reply' : 'Add a comment'}
        </button>
      </div>
      <p className="ps-sub">
        Drag cards and pictures here too, or move them with the arrows.
      </p>
    </Sec>
  );

  return (
    <div className="lv-ti-in lv-pe-in">
      <div className="lv-pe-head">
        <div className="seg lv-pe-tabs" role="tablist" aria-label="Editor">
          {[
            ['edit', 'pencil', 'Edit'],
            ['thread', 'list', 'Thread'],
            author && ['settings', 'settings', 'Settings'],
          ]
            .filter(Boolean)
            .map(([t, icon, label]) => (
              <button
                key={t}
                type="button"
                role="tab"
                id={`lv-pe-tab-${t}`}
                aria-selected={tab === t}
                aria-pressed={tab === t}
                onClick={() => setTab(t)}
              >
                <Icon name={icon} />
                {label}
              </button>
            ))}
        </div>
      </div>
      <div role="tabpanel" aria-labelledby={`lv-pe-tab-${tab}`}>
        {tab === 'edit' ? (
          editTab
        ) : tab === 'thread' ? (
          threadTab
        ) : (
          <>
            <PostedAs
              post={post}
              author={author}
              me={me}
              commit={commit}
              upload={upload}
              profile={profile}
              pic={pic}
            />
            <Sec title="Disclosure">
              <div className="lv-pe-sw">
                <span>
                  <b>Paid partnership</b>
                  <small>
                    {post.paidPartnership
                      ? 'X labels it Paid partnership, and TikTok’s tab turns on Branded content'
                      : 'Off: not sponsored'}
                  </small>
                </span>
                <button
                  type="button"
                  role="switch"
                  className="switch"
                  aria-checked={!!post.paidPartnership}
                  aria-label="Paid partnership"
                  onClick={() =>
                    commit(
                      { ...post, paidPartnership: !post.paidPartnership },
                      post.paidPartnership
                        ? 'No longer a paid partnership'
                        : 'Marked as a paid partnership',
                    )
                  }
                />
              </div>
            </Sec>
          </>
        )}
      </div>
    </div>
  );
}
