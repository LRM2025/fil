import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './ui.jsx';
import * as S from './posts.js';
import { clipTime } from './postClips.js';

/* A social post (posts.js) drawn as its platform draws it: X's timeline,
   Threads' column, LinkedIn's and Instagram's feed cards, TikTok's and a
   Short's phone screen, a YouTube watch page and community post. Only React and
   the post: postView.jsx draws with it. Sizes, colours and icons follow each
   site (measured on x.com and threads.com). */

// The width each site lays its posts out at, and the narrowest a tile
// draws one before scaling it down (a phone's).
export const WIDTH = {
  vimeo: 600,
  x: 598,
  threads: 640,
  linkedin: 555,
  instagram: 470,
  tiktok: 400,
  youtube: 720,
  'youtube-short': 400,
  'youtube-post': 640,
};
export const PHONE = 400;

/* In the full view a post works as it does on its site: links, mentions,
   hashtags and link cards open their pages in a new tab, a picture opens
   full screen ({ open(list, at) }). Null on a tile or in a picture of it,
   where nothing in it is a control. */
export const Act = createContext(null);
// What a YouTube time does in the full view: plays the video from there.
export const Seek = createContext(null);
/* Writing in the post where it shows (the full view, with its editor
   open): which item's words or title are being written (`draft`) and
   what to do with them. Null elsewhere. */
export const Edit = createContext(null);
// A post drawn whole, every word shown (an export's copy): no folds.
export const Expand = createContext(false);
/* The part of a video the platform shown gets (postClips.js), in the
   studio: `(m)` → its clip ({ start, end, whole, length }) or null. A
   video plays only that part and says so; elsewhere videos play whole. */
export const Clips = createContext(null);

/** Item `k`'s words (or its `field`, a title) where they show. While
    they're written in, the words as written in their own type there
    (InlineText); else `children` as they read, in an element of class
    `cls` (or as they are, `bare`, when they bring their own), marked so a
    click writes in them where it lands; nothing when there are none. */
function Ed({
  k,
  field = 'text',
  value,
  cls,
  bare,
  as: Tag = 'div',
  children,
}) {
  const ed = useContext(Edit);
  if (ed?.on(k, field))
    return <InlineText ed={ed} k={k} field={field} cls={cls} />;
  if (!value) return null;
  if (bare)
    return ed ? (
      <div className="lv-ped-at" data-ed={field}>
        {children}
      </div>
    ) : (
      children
    );
  return (
    <Tag className={cls} data-ed={ed ? field : undefined}>
      {children}
    </Tag>
  );
}
/** Words written in where they show, as a page in Notion is: in their own
    type, with no box around them, the caret where the click landed (the
    draft's `sel`), their count against the platform's limit floating
    under them; clicking away, Escape or ⌘↵ saves them. */
function InlineText({ ed, k, field, cls }) {
  const ref = useRef(null);
  const live = useRef(ed);
  live.current = ed;
  const value = ed.draft.value;
  useLayoutEffect(() => {
    const t = ref.current;
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = t.scrollHeight + 'px';
  }, [value]);
  useEffect(() => {
    const t = ref.current;
    if (!t) return;
    t.focus({ preventScroll: true });
    const [a, b] = live.current.draft.sel || [t.value.length, t.value.length];
    t.setSelectionRange(a, b);
    // Escape, on the window ahead of the full view (which would close).
    const key = (e) => {
      if (e.key !== 'Escape' || document.activeElement !== t) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      live.current.save();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);
  const limit = ed.limitOf(k, field);
  const used =
    field === 'title' ? [...value].length : S.postLength(value, ed.platform);
  return (
    <div className="lv-ped">
      <textarea
        ref={ref}
        className={(cls ? cls + ' ' : '') + 'lv-ped-ta'}
        rows={1}
        value={value}
        aria-label={`${field === 'title' ? 'The title' : 'The words'} of ${S.partRef(ed.platform, k)}`}
        placeholder={
          field === 'title' ? 'Title' : `Write ${S.partRef(ed.platform, k)}`
        }
        onChange={(e) => ed.change(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            ed.save();
          }
        }}
        // Clicking away saves; leaving the window doesn't.
        onBlur={() => document.hasFocus() && live.current.save()}
      />
      {limit ? (
        <span
          className={'lv-ped-n' + (used > limit ? ' over' : '')}
          aria-hidden="true"
        >
          {used.toLocaleString('en-US')} / {limit.toLocaleString('en-US')}
        </span>
      ) : null}
    </div>
  );
}

/* ---------- shared ---------- */

/** A post's words with its links, mentions and hashtags marked as the
    platform marks them; `hide` a link left out (X drops a card's link
    from the end of the text). */
function Words({ text, platform, hide }) {
  const act = useContext(Act);
  const seek = useContext(Seek);
  let parts = S.textParts(text, platform);
  // Instagram captions and TikTok show a link as plain words.
  if (platform === 'instagram' || platform === 'tiktok')
    parts = parts.map((x) =>
      x.type === 'url' ? { type: 'text', text: x.text } : x,
    );
  if (hide) {
    const at = parts.findLastIndex((x) => x.type !== 'text' || x.text.trim());
    if (at >= 0 && parts[at].type === 'url' && parts[at].href === hide) {
      parts = parts.slice(0, at);
      // With the line it was on.
      const end = parts[parts.length - 1];
      if (end?.type === 'text')
        parts[parts.length - 1] = { ...end, text: end.text.trimEnd() };
    }
  }
  return parts.map((x, i) => {
    if (x.type === 'text') return x.text;
    const shown = x.type === 'url' ? x.show : x.text;
    // In the full view each opens what it opens on the site.
    if (act && x.type === 'time' && seek)
      return (
        <button
          key={i}
          type="button"
          className="lv-post-a lv-post-time"
          onClick={() => seek(S.seconds(x.text))}
        >
          {shown}
        </button>
      );
    const href =
      act && (x.type === 'url' ? x.href : S.pageFor(platform, x.type, x.text));
    return href ? (
      <a
        key={i}
        className="lv-post-a"
        href={href}
        target="_blank"
        rel="noopener noreferrer"
      >
        {shown}
      </a>
    ) : (
      <span key={i} className="lv-post-a">
        {shown}
      </span>
    );
  });
}
/** A link card, opening its page in a new tab in the full view as on the
    site; only its look elsewhere. */
function Out({ url, className, children }) {
  const act = useContext(Act);
  const href = act ? S.urlOf(url) : '';
  return href ? (
    <a
      className={className}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
    </a>
  ) : (
    <div className={className}>{children}</div>
  );
}
/** A quote in the full view opens the post it quotes, as on the site: its
    date is the link, and a click anywhere else on it follows that one,
    but on a link, a control or a playing video, or after picking words in
    it. Null without a link, or where nothing in a post is a control. */
function useQuoteLink(url) {
  const act = useContext(Act);
  const link = useRef(null);
  const href = act ? S.urlOf(url) : '';
  if (!href) return null;
  return {
    link,
    href,
    onClick: (e) => {
      if (e.target.closest('a, button, video') || String(window.getSelection()))
        return;
      link.current?.click();
    },
  };
}
function QuoteDate({ to, className, children }) {
  return to ? (
    <a
      ref={to.link}
      className={className}
      href={to.href}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
    </a>
  ) : (
    <span className={className}>{children}</span>
  );
}
/** While a post is edited, its quote's own tools where it shows: to change
    it (in the panel beside the post) or stop quoting. */
function QuoteTools({ k }) {
  const ed = useContext(Edit);
  if (!ed || ed.on(k, 'text')) return null;
  return (
    <span className="lv-ped-qtools">
      <button
        type="button"
        className="lv-ped-unquote"
        aria-label="Edit the quote"
        data-tip="Edit quote"
        onClick={() => ed.editQuote(k)}
      >
        <Icon name="pencil" />
      </button>
      <button
        type="button"
        className="lv-ped-unquote"
        aria-label="Stop quoting"
        data-tip="Stop quoting"
        onClick={() => ed.unquote(k)}
      >
        <Icon name="x" />
      </button>
    </span>
  );
}
/** A round picture of someone, or their initial on a colour. */
/** The referrer policy for photo `src`: none to other hosts (Google's
    and X's avatars), the default to this one. */
export function photoReferrer(src) {
  try {
    return new URL(src, location.href).origin === location.origin
      ? undefined
      : 'no-referrer';
  } catch {
    return undefined;
  }
}
function Face({ src, name, size }) {
  const [broken, setBroken] = useState(null);
  return (
    <span
      className="lv-post-face"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      {src && broken !== src ? (
        <img
          src={src}
          alt=""
          draggable={false}
          decoding="async"
          referrerPolicy={photoReferrer(src)}
          onError={() => setBroken(src)}
        />
      ) : (
        (name || '·').trim()[0]?.toUpperCase()
      )}
    </span>
  );
}
/** The part of a video the platform gets, on it. */
const ClipMark = ({ part }) => (
  <span
    className="lv-post-clip"
    title={`This platform gets ${clipTime(part.start)}–${clipTime(part.end)} of ${clipTime(part.length)}`}
  >
    <Icon name="scissors" />
    {clipTime(part.start)}–{clipTime(part.end)}
  </span>
);

/** A picture or video at its own shape once it's known (`onShape`).
    `live`: a video with its controls; `play`: one playing on its own, a
    tap pausing it; `onOpen`: a picture, or a video not playing where it
    is, opens full screen. */
function Shot({
  m,
  pic,
  className,
  style,
  onShape,
  live,
  play,
  onOpen,
  videoRef,
  mk,
}) {
  // While the post is edited, item k's picture j (`mk`, "k:j") drags.
  const drag =
    useContext(Edit) && mk ? { draggable: true, 'data-media': mk } : null;
  // Only the platform's part of a video plays.
  const clipFor = useContext(Clips);
  const clip = m.type === 'video' ? clipFor?.(m) : null;
  const part = clip && !clip.whole && clip.end != null ? clip : null;
  const own = useRef(null);
  const setVideo = (el) => {
    own.current = el;
    if (typeof videoRef === 'function') videoRef(el);
    else if (videoRef) videoRef.current = el;
  };
  useEffect(() => {
    const v = own.current;
    if (
      v &&
      part &&
      v.readyState > 0 &&
      (v.currentTime < part.start || v.currentTime > part.end)
    )
      v.currentTime = part.start;
  }, [part?.start, part?.end]);
  const url = pic(m.src);
  if (!url)
    return (
      <span
        className={'lv-post-shot lv-post-blank ' + (className || '')}
        style={style}
        {...drag}
      />
    );
  const opens = onOpen && !(m.type === 'video' && (live || play));
  return (
    <span
      className={
        'lv-post-shot ' + (opens ? 'lv-post-zoom ' : '') + (className || '')
      }
      style={style}
      onClick={opens ? onOpen : undefined}
      {...drag}
    >
      {m.type === 'video' ? (
        <video
          ref={setVideo}
          src={part ? `${url}#t=${part.start},${part.end}` : url}
          poster={pic(m.poster) || undefined}
          muted
          playsInline
          preload="metadata"
          controls={live}
          autoPlay={play}
          loop={play && !part}
          onClick={
            play
              ? (e) =>
                  e.currentTarget.paused
                    ? e.currentTarget.play()
                    : e.currentTarget.pause()
              : undefined
          }
          onLoadedMetadata={(e) => {
            onShape?.(e.currentTarget.videoWidth / e.currentTarget.videoHeight);
            if (part && e.currentTarget.currentTime < part.start)
              e.currentTarget.currentTime = part.start;
          }}
          onTimeUpdate={
            part
              ? (e) => {
                  const v = e.currentTarget;
                  // Past its end it starts again, playing on only where it loops.
                  if (v.currentTime >= part.end - 0.05) {
                    v.currentTime = part.start;
                    if (!play) v.pause();
                  } else if (v.currentTime < part.start - 0.5)
                    v.currentTime = part.start;
                }
              : undefined
          }
        />
      ) : (
        <img
          src={url}
          alt={m.alt || ''}
          draggable={false}
          decoding="async"
          onLoad={(e) =>
            onShape?.(
              e.currentTarget.naturalWidth / e.currentTarget.naturalHeight,
            )
          }
        />
      )}
      {part && <ClipMark part={part} />}
    </span>
  );
}
/** The shape of the first picture once loaded. */
function useShape(fallback) {
  const [r, setR] = useState(null);
  return [r || fallback, (v) => v > 0 && Number.isFinite(v) && setR(v)];
}
const plural = (n, one, many) =>
  `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

/* ---------- X ---------- */

const XI = {
  reply:
    'M1.751 10c0-4.42 3.584-8 8.005-8h4.366c4.49 0 8.129 3.64 8.129 8.13 0 2.96-1.607 5.68-4.196 7.11l-8.054 4.46v-3.69h-.067c-4.49.1-8.183-3.51-8.183-8.01zm8.005-6c-3.317 0-6.005 2.69-6.005 6 0 3.37 2.77 6.08 6.138 6.01l.351-.01h1.761v2.3l5.087-2.81c1.951-1.08 3.163-3.13 3.163-5.36 0-3.39-2.744-6.13-6.129-6.13H9.756z',
  repost:
    'M4.5 3.88l4.432 4.14-1.364 1.46L5.5 7.55V16c0 1.1.896 2 2 2H13v2H7.5c-2.209 0-4-1.79-4-4V7.55L1.432 9.48.068 8.02 4.5 3.88zM16.5 6H11V4h5.5c2.209 0 4 1.79 4 4v8.45l2.068-1.93 1.364 1.46-4.432 4.14-4.432-4.14 1.364-1.46 2.068 1.93V8c0-1.1-.896-2-2-2z',
  like: 'M16.697 5.5c-1.222-.06-2.679.51-3.89 2.16l-.805 1.09-.806-1.09C9.984 6.01 8.526 5.44 7.304 5.5c-1.243.07-2.349.78-2.91 1.91-.552 1.12-.633 2.78.479 4.82 1.074 1.97 3.257 4.27 7.129 6.61 3.87-2.34 6.052-4.64 7.126-6.61 1.111-2.04 1.03-3.7.477-4.82-.561-1.13-1.666-1.84-2.908-1.91zm4.187 7.69c-1.351 2.48-4.001 5.12-8.379 7.67l-.503.3-.504-.3c-4.379-2.55-7.029-5.19-8.382-7.67-1.36-2.5-1.41-4.86-.514-6.67.887-1.79 2.647-2.91 4.601-3.01 1.651-.09 3.368.56 4.798 2.01 1.429-1.45 3.146-2.1 4.796-2.01 1.954.1 3.714 1.22 4.601 3.01.896 1.81.846 4.17-.514 6.67z',
  views:
    'M8.75 21V3h2v18h-2zM18 21V8.5h2V21h-2zM4 21l.004-10h2L6 21H4zm9.248 0v-7h2v7h-2z',
  bookmark:
    'M4 4.5C4 3.12 5.119 2 6.5 2h11C18.881 2 20 3.12 20 4.5v18.44l-8-5.71-8 5.71V4.5zM6.5 4c-.276 0-.5.22-.5.5v14.56l6-4.29 6 4.29V4.5c0-.28-.224-.5-.5-.5h-11z',
  share:
    'M12 2.59l5.7 5.7-1.41 1.42L13 6.41V16h-2V6.41l-3.3 3.3-1.41-1.42L12 2.59zM21 15l-.02 3.51c0 1.38-1.12 2.49-2.5 2.49H5.5C4.11 21 3 19.88 3 18.5V15h2v3.5c0 .28.22.5.5.5h12.98c.28 0 .5-.22.5-.5L19 15h2z',
  more: 'M3 12c0-1.1.9-2 2-2s2 .9 2 2-.9 2-2 2-2-.9-2-2zm9 2c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm7 0c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2z',
  person:
    'M5.651 19h12.698c-.337-1.8-1.023-3.21-1.945-4.19C15.318 13.65 13.838 13 12 13s-3.317.65-4.404 1.81c-.922.98-1.608 2.39-1.945 4.19zm.486-5.56C7.627 11.85 9.648 11 12 11s4.373.85 5.863 2.44c1.477 1.58 2.366 3.8 2.632 6.46l.11 1.1H3.395l.11-1.1c.266-2.66 1.155-4.88 2.632-6.46zM12 4c-1.105 0-2 .9-2 2s.895 2 2 2 2-.9 2-2-.895-2-2-2zM8 6c0-2.21 1.791-4 4-4s4 1.79 4 4-1.791 4-4 4-4-1.79-4-4z',
  verified:
    'M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816zM9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z',
  link: 'M11.96 14.945c-.067 0-.136-.01-.203-.027-1.13-.318-2.097-.986-2.795-1.932-.832-1.125-1.176-2.508-.968-3.893s.942-2.605 2.068-3.438l3.53-2.608c2.322-1.716 5.61-1.224 7.33 1.1.83 1.127 1.175 2.51.967 3.895s-.943 2.605-2.07 3.438l-1.48 1.094c-.333.246-.804.175-1.05-.158-.246-.334-.176-.804.158-1.05l1.48-1.095c.803-.592 1.327-1.463 1.476-2.45.148-.988-.098-1.975-.69-2.778-1.225-1.656-3.572-2.01-5.23-.784l-3.53 2.608c-.802.593-1.326 1.464-1.475 2.45-.15.99.097 1.975.69 2.778.498.675 1.187 1.15 1.992 1.377.4.114.633.528.52.928-.092.33-.394.547-.722.547z M7.27 22.054c-1.61 0-3.197-.735-4.225-2.125-.832-1.127-1.176-2.51-.968-3.894s.943-2.605 2.07-3.438l1.478-1.094c.334-.245.805-.175 1.05.158s.177.804-.157 1.05l-1.48 1.095c-.803.593-1.326 1.464-1.475 2.45-.148.99.097 1.975.69 2.778 1.225 1.657 3.57 2.01 5.23.785l3.528-2.608c1.658-1.225 2.01-3.57.785-5.23-.498-.674-1.187-1.15-1.992-1.376-.4-.113-.633-.527-.52-.927.112-.4.528-.63.926-.522 1.13.318 2.096.986 2.794 1.932 1.717 2.324 1.224 5.612-1.1 7.33l-3.53 2.608c-.933.693-2.023 1.026-3.105 1.026z',
};
const XSvg = ({ d, className = 'lv-px-i' }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);
const XBadge = ({ kind }) => (
  <svg
    className={
      'lv-px-badge' +
      (kind === 'gold' ? ' gold' : kind === 'gray' ? ' gray' : '')
    }
    viewBox="0 0 22 22"
    aria-label="Verified account"
  >
    <path d={XI.verified} />
  </svg>
);

function XPost({ post, author, pic, live, still }) {
  return (
    <div className="lv-px">
      {post.posts.map((one, i) => (
        <XOne
          key={one.id}
          k={i}
          one={one}
          author={author}
          pic={pic}
          line={i < post.posts.length - 1}
          first={i === 0}
          live={live}
          still={still}
          paid={post.paidPartnership === true}
        />
      ))}
    </div>
  );
}
function XOne({ k, one, author, pic, line, first, live, still, paid }) {
  const ed = useContext(Edit);
  const writing = ed?.on(k, 'text');
  // While it's written in, each link in its words to another post on X
  // can be made its quote, as Typefully offers one (instead of the one it
  // quotes, when it quotes one).
  const quoted = S.quotedPost(one.quote)?.id;
  const offers =
    ed?.quote && !writing
      ? S.xPostLinks(one.text || '').filter((x) => x.id !== quoted)
      : [];
  const whole = useContext(Expand);
  const [open, setOpen] = useState(whole);
  const length = S.postLength(one.text || '', 'x');
  // Past 280 (an X Premium post), the timeline shows its start and Show more.
  const long = length > S.LIMITS.x && !open;
  const text = long ? cutText(one.text, S.LIMITS.x) : one.text;
  const s = one.stats || {};
  return (
    <article
      className={'lv-px-post' + (first ? ' first' : '')}
      data-post
      data-k={k}
    >
      <div className="lv-px-side">
        <Face src={pic(author.avatar)} name={author.name} size={40} />
        {line && <i className="lv-px-line" />}
      </div>
      <div className="lv-px-main">
        <div className="lv-px-head">
          <span className="lv-px-name">{author.name}</span>
          {author.verified && <XBadge kind={author.verified} />}
          <span className="lv-px-sub lv-px-handle">@{author.handle}</span>
          <span className="lv-px-sub">·</span>
          <span className="lv-px-sub lv-px-time">{one.time || '1m'}</span>
          <XSvg d={XI.more} className="lv-px-i lv-px-more" />
        </div>
        <Ed k={k} value={text} cls="lv-px-text">
          <Words
            text={text}
            platform="x"
            hide={one.link && !one.media && !one.credit ? one.link.url : null}
          />
          {long && '…'}
        </Ed>
        {long &&
          !writing &&
          (live && !still ? (
            <button
              type="button"
              className="lv-px-show"
              onClick={() => setOpen(true)}
            >
              Show more
            </button>
          ) : (
            <span className="lv-px-show">Show more</span>
          ))}
        {(one.credit?.video || one.media) && (
          <XMedia
            media={one.credit?.video ? [one.credit.video] : one.media}
            credit={one.credit}
            pic={pic}
            live={live}
            k={one.credit?.video ? undefined : k}
          />
        )}
        {one.tags &&
          !one.credit &&
          one.media?.every((m) => m.type === 'image') && (
            <XTags tags={one.tags} />
          )}
        {one.poll && <XPoll poll={one.poll} />}
        {one.link && !one.media && !one.credit && (
          <XCard link={one.link} pic={pic} />
        )}
        {offers.map((x) => (
          <div key={x.id} className="lv-ped-quote">
            <span className="lv-ped-quote-t">
              <b>{x.handle ? `A post by @${x.handle}` : 'A post on X'}</b>
              <span>{S.shortUrl(x.link, 40)}</span>
            </span>
            <button
              type="button"
              className="lv-ped-quote-go"
              disabled={!!ed.quoting}
              aria-busy={ed.quoting === x.link}
              onClick={() => ed.quote(k, x.link)}
            >
              {ed.quoting === x.link && <span className="spin" />}
              {one.quote ? 'Quote instead' : 'Quote'}
            </button>
          </div>
        ))}
        {one.quote && <XQuote q={one.quote} pic={pic} live={live} k={k} />}
        {paid && (
          <span className="lv-px-paid">
            <svg
              className="lv-px-paid-i"
              viewBox="0 0 16 16"
              aria-hidden="true"
            >
              <rect width="16" height="16" rx="3.5" />
              <path d="M5.75 10.25l4.5-4.5M6.5 5.75h3.75v3.75" />
            </svg>
            Paid partnership
          </span>
        )}
        <div className="lv-px-acts">
          {[
            ['reply', s.replies],
            ['repost', s.reposts],
            ['like', s.likes],
            ['views', s.views],
          ].map(([k, n]) => (
            <span key={k} className="lv-px-act">
              <XSvg d={XI[k]} />
              {n ? <span className="lv-px-n">{S.compact(n)}</span> : null}
            </span>
          ))}
          <span className="lv-px-act end">
            <XSvg d={XI.bookmark} />
            <XSvg d={XI.share} />
          </span>
        </div>
      </div>
    </article>
  );
}
/** `text` cut near `n` characters, at a word. */
function cutText(text, n) {
  const s = [...text].slice(0, n).join('');
  return s.replace(/\s+\S*$/, '') || s;
}
function XMedia({ media, pic, live, k, linked, credit }) {
  const act = useContext(Act);
  const list = media.slice(0, S.MEDIA_MAX.x);
  const [shape, onShape] = useShape(16 / 9);
  // One picture keeps its shape, down to 4:5; more share a 16:9 frame.
  const ratio = list.length === 1 ? Math.max(0.8, Math.min(3, shape)) : 16 / 9;
  return (
    <div
      className={'lv-px-media n' + list.length}
      style={{ aspectRatio: ratio }}
    >
      {list.map((m, i) => (
        <span key={i} className="lv-px-cell">
          <Shot
            m={m}
            pic={pic}
            onShape={i === 0 ? onShape : undefined}
            live={live && list.length === 1}
            onOpen={act && !linked ? () => act.open(list, i) : undefined}
            mk={k != null ? `${k}:${i}` : undefined}
          />
          {m.type === 'video' && !(live && list.length === 1) && <XPlay />}
          {/* A video playing with its own controls shows its own time. */}
          {!credit &&
            m.type !== 'image' &&
            !(live && list.length === 1) &&
            (m.duration || m.type === 'gif') && (
              <span className="lv-px-dur">
                {m.type === 'gif' ? 'GIF' : m.duration}
              </span>
            )}
          {credit && !i && (
            <XCredit
              credit={credit}
              pic={pic}
              time={live && list.length === 1 ? null : m.duration}
              over={live && list.length === 1}
            />
          )}
        </span>
      ))}
    </div>
  );
}
/** Who a video from another post on X comes from, as X names them on it:
    its length, their photo and name, opening their post in the full view
    (above the video's own controls when it plays with them). */
function XCredit({ credit: c, pic, time, over }) {
  const act = useContext(Act);
  const name = c.name || (c.handle ? '@' + c.handle : 'Their post');
  const cls = 'lv-px-credit' + (over ? ' over' : '');
  const inner = (
    <>
      {time && <span className="lv-px-credit-t">{time}</span>}
      <Face src={pic(c.avatar)} name={name} size={16} />
      <span className="lv-px-credit-n">{name}</span>
      {c.verified && <XBadge kind={c.verified} />}
    </>
  );
  return act ? (
    <a className={cls} href={c.url} target="_blank" rel="noopener noreferrer">
      {inner}
    </a>
  ) : (
    <span className={cls}>{inner}</span>
  );
}
/** The people tagged in a post's pictures (X tags only photos), as X
    lists them under them: "Three.js", "Three.js and Mr.doob", "Three.js
    and 2 others"; each opening their profile in the full view. */
function XTags({ tags }) {
  const act = useContext(Act);
  const who = (t) => {
    const name = t.name || '@' + t.handle;
    return act ? (
      <a
        key={t.handle}
        className="lv-post-a"
        href={`https://x.com/${t.handle}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        {name}
      </a>
    ) : (
      name
    );
  };
  return (
    <span className="lv-px-tags">
      <XSvg d={XI.person} className="lv-px-i lv-px-tags-i" />
      <span className="lv-px-tags-t">
        {who(tags[0])}
        {tags.length === 2 ? (
          <> and {who(tags[1])}</>
        ) : tags.length > 2 ? (
          ` and ${tags.length - 1} others`
        ) : null}
      </span>
    </span>
  );
}
const XPlay = () => (
  <svg className="lv-px-play" viewBox="0 0 60 61" aria-hidden="true">
    <circle cx="30" cy="30.42" fill="#333" opacity="0.6" r="30" />
    <path
      d="M22.2275 17.1971V43.6465L43.0304 30.4218L22.2275 17.1971Z"
      fill="#fff"
    />
  </svg>
);
function XCard({ link, pic }) {
  const domain = link.domain || S.domainOf(link.url);
  const img = pic(link.image);
  if (!link.image)
    return (
      <Out url={link.url} className="lv-px-card small">
        <span className="lv-px-card-ic">
          <XSvg d={XI.link} />
        </span>
        <span className="lv-px-card-t">
          <span className="lv-px-sub">{domain}</span>
          {link.title && <span className="lv-px-card-title">{link.title}</span>}
          {link.description && (
            <span className="lv-px-sub lv-px-card-d">{link.description}</span>
          )}
        </span>
      </Out>
    );
  return (
    <>
      <Out url={link.url} className="lv-px-card">
        {img ? (
          <img src={img} alt="" draggable={false} decoding="async" />
        ) : (
          <span className="lv-post-blank" />
        )}
        {link.title && <span className="lv-px-card-pill">{link.title}</span>}
      </Out>
      <Out url={link.url} className="lv-px-from">
        From {domain}
      </Out>
    </>
  );
}
function XQuote({ q, pic, live, k }) {
  const to = useQuoteLink(q.url);
  return (
    <div className={'lv-px-quote' + (to ? ' opens' : '')} onClick={to?.onClick}>
      <QuoteTools k={k} />
      <div className="lv-px-head">
        <Face src={pic(q.avatar)} name={q.name} size={20} />
        <span className="lv-px-name">{q.name || q.handle || 'Someone'}</span>
        {q.verified && <XBadge kind={q.verified} />}
        {q.handle && (
          <span className="lv-px-sub lv-px-handle">@{q.handle}</span>
        )}
        <span className="lv-px-sub">·</span>
        <QuoteDate to={to} className="lv-px-sub">
          {q.time || '2h'}
        </QuoteDate>
      </div>
      {q.text && (
        <div className="lv-px-text">
          <Words text={q.text} platform="x" />
        </div>
      )}
      {q.media && (
        <XMedia media={q.media} pic={pic} live={live} linked={!!to} />
      )}
    </div>
  );
}
function XPoll({ poll }) {
  const total = poll.votes?.reduce((a, b) => a + b, 0) || 0;
  const best = total ? Math.max(...poll.votes) : -1;
  return (
    <div className="lv-px-poll">
      {poll.options.map((o, i) =>
        total ? (
          <div
            key={i}
            className={'lv-px-opt' + (poll.votes[i] === best ? ' best' : '')}
          >
            <i style={{ width: `${(poll.votes[i] / total) * 100}%` }} />
            <span>{o}</span>
            <b>{Math.round((poll.votes[i] / total) * 100)}%</b>
          </div>
        ) : (
          <div key={i} className="lv-px-choice">
            {o}
          </div>
        ),
      )}
      <div className="lv-px-sub lv-px-poll-f">
        {plural(total, 'vote', 'votes')} ·{' '}
        {poll.ends || (total ? 'Final results' : '1 day left')}
      </div>
    </div>
  );
}

/* ---------- Threads ---------- */

const TI = {
  like: 'M16.5 2c-1.666 0-3.278.707-4.5 1.937C10.778 2.707 9.166 2 7.5 2c-4.122 0-7 3.084-7 7.5 0 4.628 4.345 9.962 10.811 13.272a1.507 1.507 0 0 0 1.378 0C19.155 19.462 23.5 14.128 23.5 9.5c0-4.416-2.878-7.5-7-7.5zM12 20.876c-5.692-2.98-9.5-7.53-9.5-11.376 0-3.341 1.963-5.5 5-5.5 2 0 3.75 1.75 4.5 3.5.75-1.75 2.5-3.5 4.5-3.5 3.038 0 5 2.159 5 5.5 0 3.847-3.808 8.396-9.5 11.376z',
  comment:
    'M12 3a9 9 0 0 0 0 18c1.414 0 2.75-.325 3.937-.904a1 1 0 0 1 .614-.086l4.206.752-.764-4.17a1 1 0 0 1 .086-.621C20.67 14.774 21 13.427 21 12a9 9 0 0 0-9-9zM1 12C1 5.925 5.925 1 12 1s11 4.925 11 11c0 1.62-.351 3.162-.982 4.549l.966 5.27a1 1 0 0 1-1.16 1.165l-5.312-.95C15.134 22.656 13.606 23 12 23 5.925 23 1 18.075 1 12z',
  repost:
    'M4.516 6.999a8.99 8.99 0 0 1 7.483-4 9.002 9.002 0 0 1 8.294 5.498 1 1 0 0 0 1.842-.78A11.002 11.002 0 0 0 11.999 1C8.278 1 4.99 2.848 3 5.674V3a1 1 0 1 0-2 0v5a1 1 0 0 0 1 1h5a1 1 0 0 0 0-2H4.517zM2.396 14.971a1 1 0 0 1 1.31.532A9.002 9.002 0 0 0 12 21 8.99 8.99 0 0 0 19.483 17h-2.484a1 1 0 1 1 0-2h5a1 1 0 0 1 1 1v5a1 1 0 1 1-2 0v-2.675A10.986 10.986 0 0 1 12 23a11.002 11.002 0 0 1-10.135-6.718 1 1 0 0 1 .532-1.31z',
  share:
    'M7.247 1.499C4.183-.187.6 2.643 1.53 6.014L3.182 12 1.53 17.986c-.93 3.37 2.653 6.201 5.717 4.515l13.578-7.468c2.39-1.315 2.39-4.75 0-6.066L7.246 1.5zM3.458 5.482c-.46-1.666 1.311-3.064 2.825-2.231L19.86 10.72c.142.077.263.172.365.28H4.98L3.458 5.482zM4.981 13l-1.523 5.518c-.46 1.665 1.311 3.064 2.825 2.231l13.577-7.468c.142-.078.263-.173.365-.281H4.98z',
  more: 'M4 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm10-2a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm8 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  verified:
    'm21.884 12 1.458-2.274a.997.997 0 0 0-.383-1.428l-2.4-1.24.126-2.698a1.001 1.001 0 0 0-.292-.754.967.967 0 0 0-.753-.292l-2.698.126-1.24-2.4a.997.997 0 0 0-1.428-.382L12 2.116 9.726.658a1 1 0 0 0-1.428.383l-1.24 2.4-2.698-.127a.968.968 0 0 0-.754.292 1 1 0 0 0-.292.754l.126 2.698-2.4 1.24a1.002 1.002 0 0 0-.382 1.428L2.116 12 .658 14.273a1.002 1.002 0 0 0 .382 1.429l2.4 1.24-.126 2.698a1 1 0 0 0 .292.753c.2.2.473.31.754.292l2.698-.125 1.24 2.399a.997.997 0 0 0 1.428.383L12 21.884l2.274 1.458a.997.997 0 0 0 1.427-.383l1.24-2.4 2.698.126a1.001 1.001 0 0 0 1.046-1.046l-.126-2.697 2.4-1.24a1.001 1.001 0 0 0 .383-1.429L21.884 12zm-4.677-2.293-6 6a.996.996 0 0 1-1.414 0l-3-3a1 1 0 1 1 1.414-1.414l2.293 2.293 5.293-5.293a1 1 0 1 1 1.414 1.414z',
};
const TSvg = ({ d, className = 'lv-pt-i', evenodd = false }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path
      d={d}
      fillRule={evenodd ? 'evenodd' : undefined}
      clipRule={evenodd ? 'evenodd' : undefined}
    />
  </svg>
);

function ThreadsPost({ post, author, pic, live }) {
  return (
    <div className="lv-pt">
      {post.posts.map((one, i) => (
        <ThreadsOne
          key={one.id}
          k={i}
          one={one}
          author={author}
          pic={pic}
          line={i < post.posts.length - 1}
          live={live}
        />
      ))}
    </div>
  );
}
function ThreadsOne({ k, one, author, pic, line, live }) {
  const s = one.stats || {};
  return (
    <div
      className={'lv-pt-post' + (line ? ' joined' : '')}
      data-post
      data-k={k}
    >
      <div className="lv-pt-side">
        <Face src={pic(author.avatar)} name={author.handle} size={36} />
        {line && <i className="lv-pt-line" />}
      </div>
      <div className="lv-pt-main">
        <div className="lv-pt-head">
          <span className="lv-pt-name">{author.handle}</span>
          {author.verified && <TSvg d={TI.verified} className="lv-pt-badge" />}
          <span className="lv-pt-time">{one.time || '1m'}</span>
          <TSvg d={TI.more} className="lv-pt-i lv-pt-more" evenodd />
        </div>
        <Ed k={k} value={one.text} cls="lv-pt-text">
          <Words text={one.text} platform="threads" />
        </Ed>
        {one.media && (
          <ThreadsMedia media={one.media} pic={pic} live={live} k={k} />
        )}
        {one.poll && <ThreadsPoll poll={one.poll} />}
        {one.link && !one.media && <ThreadsCard link={one.link} pic={pic} />}
        {one.quote && (
          <ThreadsQuote q={one.quote} pic={pic} live={live} k={k} />
        )}
        <div className="lv-pt-acts">
          {[
            ['like', s.likes],
            ['comment', s.replies],
            ['repost', s.reposts],
            ['share', s.shares],
          ].map(([k, n]) => (
            <span key={k} className="lv-pt-act">
              <TSvg
                d={TI[k]}
                evenodd={k !== 'like' && k !== 'repost'}
                className={'lv-pt-i' + (k === 'share' ? ' small' : '')}
              />
              {n ? <span>{S.compact(n)}</span> : null}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
function ThreadsQuote({ q, pic, live, k }) {
  const to = useQuoteLink(q.url);
  return (
    <div className={'lv-pt-quote' + (to ? ' opens' : '')} onClick={to?.onClick}>
      <QuoteTools k={k} />
      <div className="lv-pt-head">
        <Face src={pic(q.avatar)} name={q.handle || q.name} size={22} />
        <span className="lv-pt-name">{q.handle || q.name || 'someone'}</span>
        {q.verified && <TSvg d={TI.verified} className="lv-pt-badge" />}
        <QuoteDate to={to} className="lv-pt-time">
          {q.time || '2h'}
        </QuoteDate>
      </div>
      {q.text && (
        <div className="lv-pt-text">
          <Words text={q.text} platform="threads" />
        </div>
      )}
      {q.media && (
        <ThreadsMedia media={q.media} pic={pic} live={live} linked={!!to} />
      )}
    </div>
  );
}
function ThreadsMedia({ media, pic, live, k, linked }) {
  const act = useContext(Act);
  const [shape, onShape] = useShape(4 / 5);
  const open =
    act && !linked ? (i) => () => act.open(media, i) : () => undefined;
  if (media.length === 1)
    return (
      <div
        className="lv-pt-media one"
        style={{ '--r': Math.max(0.5, Math.min(2.4, shape)) }}
      >
        <Shot
          m={media[0]}
          pic={pic}
          onShape={onShape}
          live={live}
          onOpen={open(0)}
          mk={k != null ? `${k}:0` : undefined}
        />
      </div>
    );
  // More than one: a row at one height, each at its own shape, running
  // off the right edge.
  return (
    <div className="lv-pt-media row">
      {media.map((m, i) => (
        <ThreadsCell
          key={i}
          m={m}
          pic={pic}
          live={live}
          onOpen={open(i)}
          mk={k != null ? `${k}:${i}` : undefined}
        />
      ))}
    </div>
  );
}
function ThreadsCell({ m, pic, live, onOpen, mk }) {
  const [shape, onShape] = useShape(4 / 5);
  return (
    <Shot
      m={m}
      pic={pic}
      onShape={onShape}
      live={live}
      onOpen={onOpen}
      mk={mk}
      style={{ '--r': Math.max(0.5, Math.min(1.91, shape)) }}
    />
  );
}
function ThreadsCard({ link, pic }) {
  const img = pic(link.image);
  return (
    <Out url={link.url} className="lv-pt-card">
      {link.image &&
        (img ? (
          <img src={img} alt="" draggable={false} decoding="async" />
        ) : (
          <span className="lv-post-blank" />
        ))}
      <span className="lv-pt-card-t">
        <span className="lv-pt-card-d">
          {link.domain || S.domainOf(link.url)}
        </span>
        {link.title && <span className="lv-pt-card-title">{link.title}</span>}
      </span>
    </Out>
  );
}
function ThreadsPoll({ poll }) {
  const total = poll.votes?.reduce((a, b) => a + b, 0) || 0;
  const best = total ? Math.max(...poll.votes) : -1;
  return (
    <div className="lv-pt-poll">
      {poll.options.map((o, i) => (
        <div
          key={i}
          className={
            'lv-pt-opt' + (total && poll.votes[i] === best ? ' best' : '')
          }
        >
          {total > 0 && (
            <i style={{ width: `${(poll.votes[i] / total) * 100}%` }} />
          )}
          <span>{o}</span>
          {total > 0 && <b>{Math.round((poll.votes[i] / total) * 100)}%</b>}
        </div>
      ))}
      <div className="lv-pt-time lv-pt-poll-f">
        {plural(total, 'vote', 'votes')} ·{' '}
        {poll.ends || (total ? 'Final results' : '24h left')}
      </div>
    </div>
  );
}

/* ---------- LinkedIn ---------- */

const LI = {
  like: 'M19.46 11l-3.91-3.91a7 7 0 01-1.69-2.74l-.49-1.47A2.76 2.76 0 0010.76 1 2.75 2.75 0 008 3.74v1.12a9.19 9.19 0 00.46 2.85L8.89 9H4.12A2.12 2.12 0 002 11.12a2.16 2.16 0 00.92 1.76A2.11 2.11 0 002 14.62a2.14 2.14 0 001.28 2 2 2 0 00-.28 1 2.12 2.12 0 002 2.12v.14A2.12 2.12 0 007.12 22h7.49a8.08 8.08 0 003.58-.84l.31-.16H21V11zM19 19h-1l-.73.37a6.14 6.14 0 01-2.69.63H7.72a1 1 0 01-1-.72l-.25-.87-.85-.41A1 1 0 015 17l.17-1-.76-.74A1 1 0 014.27 14l.66-1.09-.73-1.1a.49.49 0 01.08-.7.48.48 0 01.34-.11h7.05l-1.31-3.92A7 7 0 0110 4.86V3.75a.77.77 0 01.75-.75.75.75 0 01.71.51L12 5a9 9 0 002.13 3.5l4.5 4.5H19z',
  comment:
    'M7 9h10v1H7zm0 4h7v-1H7zm16-2a6.78 6.78 0 01-2.84 5.61L12 22v-4H8A7 7 0 018 4h8a7 7 0 017 7zm-2 0a5 5 0 00-5-5H8a5 5 0 000 10h6v2.28L19 15a4.79 4.79 0 002-4z',
  repost:
    'M13.96 5H6c-.55 0-1 .45-1 1v10H3V6c0-1.66 1.34-3 3-3h7.96L12 0h2.37L17 4l-2.63 4H12l1.96-3zm5.04 3v10c0 .55-.45 1-1 1h-7.96L12 16H9.63L7 20l2.63 4H12l-1.96-3H18c1.66 0 3-1.34 3-3V8h-2z',
  send: 'M21 3L0 10l7.66 4.26L16 8l-6.26 8.34L14 24l7-21z',
  more: 'M14 12a2 2 0 11-2-2 2 2 0 012 2zM4 10a2 2 0 102 2 2 2 0 00-2-2zm16 0a2 2 0 102 2 2 2 0 00-2-2z',
  globe:
    'M8 1a7 7 0 107 7 7 7 0 00-7-7zM3 8a5 5 0 011-3l.55.55A1.5 1.5 0 015 6.62v1.07a.75.75 0 00.22.53l.56.56a.75.75 0 00.53.22H7v.69a.75.75 0 00.22.53l.56.56a.75.75 0 01.22.53V13a5 5 0 01-5-5zm6.24 4.83l2-2.46a.75.75 0 00.09-.8l-.58-1.16A.76.76 0 0010 8H7v-.19a.51.51 0 01.28-.45l.38-.19a.74.74 0 01.68 0L9 7.5l.38-.7a1 1 0 00.12-.48v-.85a.78.78 0 01.21-.53l1.07-1.09a5 5 0 01-1.54 9z',
};
const LSvg = ({ d, className = 'lv-pl-i', box = 24 }) => (
  <svg
    className={className}
    viewBox={`0 0 ${box} ${box}`}
    fill="currentColor"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);
/* LinkedIn's reactions as the counts row shows them: like, celebrate and
   love, each a disc with its mark. */
const Reactions = () => (
  <span className="lv-pl-reacts" aria-hidden="true">
    <svg viewBox="0 0 16 16">
      <circle cx="8" cy="8" r="8" fill="#378fe9" />
      <path
        fill="#fff"
        d="M11.7 7.2c0-.5-.4-.8-.8-.8H9.1l.3-1.5c.1-.6-.3-1.2-.9-1.3-.2 0-.4.1-.5.3L6.6 6.6H5.3c-.2 0-.3.1-.3.3v4.6c0 .2.1.3.3.3h5.2c.4 0 .8-.3.8-.7l.4-2.2c.1-.3.1-.6 0-.8.2-.2.2-.6 0-.9z"
      />
    </svg>
    <svg viewBox="0 0 16 16">
      <circle cx="8" cy="8" r="8" fill="#6dae4f" />
      <path
        fill="#fff"
        d="M5.2 6.7 7.6 4.3c.3-.3.7-.3 1 0 .3.3.3.7 0 1l-.4.4 1-.9c.3-.3.7-.3 1 0s.3.7 0 1l-.5.5c.3-.2.6-.2.9.1.3.3.3.7 0 1l-.3.3c.3-.1.6 0 .8.2.3.3.3.7 0 1l-2.2 2.2c-1 1-2.6 1-3.6 0s-1-2.6 0-3.6l.3-.4-.4-.4c-.3-.3-.3-.7 0-1 .3-.2.7-.2 1 .1z"
      />
    </svg>
    <svg viewBox="0 0 16 16">
      <circle cx="8" cy="8" r="8" fill="#df704d" />
      <path
        fill="#fff"
        d="M10.2 4.6c-.9 0-1.6.5-2.2 1.3-.6-.8-1.3-1.3-2.2-1.3-1.3 0-2.2 1-2.2 2.4 0 2 2.2 3.6 4 4.6.3.2.6.2.9 0 1.8-1 4-2.6 4-4.6-.1-1.4-1-2.4-2.3-2.4z"
      />
    </svg>
  </span>
);

function LinkedInPost({ post, author, pic, live, still }) {
  const [main, ...comments] = post.posts;
  const s = main.stats || {};
  return (
    <div className="lv-pl" data-post data-k={0}>
      <div className="lv-pl-head">
        <Face src={pic(author.avatar)} name={author.name} size={48} />
        <span className="lv-pl-who">
          <span className="lv-pl-name">
            {author.name}
            <span className="lv-pl-deg"> • You</span>
          </span>
          {author.headline && (
            <span className="lv-pl-sub lv-pl-headline">{author.headline}</span>
          )}
          <span className="lv-pl-sub lv-pl-when">
            {main.time || '1m'} •{' '}
            <LSvg d={LI.globe} box={16} className="lv-pl-globe" />
          </span>
        </span>
        <LSvg d={LI.more} className="lv-pl-i lv-pl-more" />
      </div>
      <Ed k={0} value={main.text} cls="lv-pl-text" bare>
        <LinkedInText text={main.text} live={live && !still} />
      </Ed>
      {main.media && (
        <LinkedInMedia media={main.media} pic={pic} live={live} k={0} />
      )}
      {main.poll && <LinkedInPoll poll={main.poll} />}
      {main.link && !main.media && <LinkedInCard link={main.link} pic={pic} />}
      {main.quote && (
        <LinkedInQuote q={main.quote} pic={pic} live={live} still={still} />
      )}
      {(s.likes || s.replies || s.comments || s.reposts) > 0 && (
        <div className="lv-pl-counts">
          {s.likes > 0 && (
            <span className="lv-pl-likes">
              <Reactions />
              {s.likes.toLocaleString('en')}
            </span>
          )}
          <span className="lv-pl-more-counts">
            {[
              (s.comments ?? s.replies) > 0 &&
                plural(s.comments ?? s.replies, 'comment', 'comments'),
              s.reposts > 0 && plural(s.reposts, 'repost', 'reposts'),
            ]
              .filter(Boolean)
              .join(' • ')}
          </span>
        </div>
      )}
      <div className="lv-pl-acts">
        {[
          ['like', 'Like'],
          ['comment', 'Comment'],
          ['repost', 'Repost'],
          ['send', 'Send'],
        ].map(([k, label]) => (
          <span key={k} className="lv-pl-act">
            <LSvg d={LI[k]} />
            {label}
          </span>
        ))}
      </div>
      {comments.length > 0 && (
        <div className="lv-pl-comments">
          {comments.map((c, i) => (
            <div key={c.id} className="lv-pl-comment" data-post data-k={i + 1}>
              <Face src={pic(author.avatar)} name={author.name} size={32} />
              <div className="lv-pl-comment-in">
                <div className="lv-pl-bubble">
                  <span className="lv-pl-name">
                    {author.name}
                    <span className="lv-pl-author">Author</span>
                    <span className="lv-pl-sub lv-pl-ago">
                      {c.time || '1m'}
                    </span>
                  </span>
                  {author.headline && (
                    <span className="lv-pl-sub lv-pl-headline">
                      {author.headline}
                    </span>
                  )}
                  <Ed k={i + 1} value={c.text} cls="lv-pl-ctext">
                    <Words text={c.text} platform="linkedin" />
                  </Ed>
                  {c.link && !c.media && (
                    <LinkedInCard link={c.link} pic={pic} />
                  )}
                </div>
                {c.media && (
                  <LinkedInMedia
                    media={c.media}
                    pic={pic}
                    live={live}
                    k={i + 1}
                  />
                )}
                <span className="lv-pl-sub lv-pl-cacts">
                  Like <i>|</i> Reply
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
/** A LinkedIn post's words, folded after three lines behind …more, as the
    feed shows them; the full view opens the fold. */
function LinkedInText({ text, live }) {
  const ref = useRef(null);
  const [folded, setFolded] = useState(false);
  const [open, setOpen] = useState(useContext(Expand));
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && !open) setFolded(el.scrollHeight > el.clientHeight + 1);
  }, [text, open]);
  return (
    <div className={'lv-pl-text' + (open ? ' open' : '')}>
      <div ref={ref} className="lv-pl-words">
        <Words text={text} platform="linkedin" />
      </div>
      {folded &&
        !open &&
        (live ? (
          <button
            type="button"
            className="lv-pl-fold"
            onClick={() => setOpen(true)}
          >
            …more
          </button>
        ) : (
          <span className="lv-pl-fold">…more</span>
        ))}
    </div>
  );
}
function LinkedInQuote({ q, pic, live, still }) {
  const to = useQuoteLink(q.url);
  return (
    <div className={'lv-pl-quote' + (to ? ' opens' : '')} onClick={to?.onClick}>
      <QuoteTools k={0} />
      <div className="lv-pl-head">
        <Face src={pic(q.avatar)} name={q.name} size={32} />
        <span className="lv-pl-who">
          <span className="lv-pl-name">{q.name || 'Someone'}</span>
          <QuoteDate to={to} className="lv-pl-sub">
            {q.time || '2d'} •{' '}
          </QuoteDate>
        </span>
      </div>
      {q.text && <LinkedInText text={q.text} live={live && !still} />}
      {q.media && (
        <LinkedInMedia media={q.media} pic={pic} live={live} linked={!!to} />
      )}
    </div>
  );
}
function LinkedInMedia({ media, pic, live, k, linked }) {
  const act = useContext(Act);
  const list = media.slice(0, 5);
  const extra = media.length - list.length;
  const [shape, onShape] = useShape(1);
  // Every one opens, those past the fifth too.
  const open =
    act && !linked ? (i) => () => act.open(media, i) : () => undefined;
  if (list.length === 1)
    return (
      <div
        className="lv-pl-media one"
        style={{ aspectRatio: Math.max(0.8, Math.min(3, shape)) }}
      >
        <Shot
          m={list[0]}
          pic={pic}
          onShape={onShape}
          live={live}
          onOpen={open(0)}
          mk={k != null ? `${k}:0` : undefined}
        />
      </div>
    );
  return (
    <div className={'lv-pl-media n' + list.length}>
      {list.map((m, i) => (
        <span key={i} className="lv-pl-cell">
          <Shot
            m={m}
            pic={pic}
            onOpen={open(i)}
            mk={k != null ? `${k}:${i}` : undefined}
          />
          {extra > 0 && i === list.length - 1 && (
            <span className="lv-pl-plus">+{extra}</span>
          )}
        </span>
      ))}
    </div>
  );
}
function LinkedInCard({ link, pic }) {
  const img = pic(link.image);
  return (
    <Out url={link.url} className="lv-pl-card">
      {link.image &&
        (img ? (
          <img src={img} alt="" draggable={false} decoding="async" />
        ) : (
          <span className="lv-post-blank" />
        ))}
      <span className="lv-pl-card-t">
        {link.title && <span className="lv-pl-card-title">{link.title}</span>}
        <span className="lv-pl-sub">{link.domain || S.domainOf(link.url)}</span>
      </span>
    </Out>
  );
}
function LinkedInPoll({ poll }) {
  const total = poll.votes?.reduce((a, b) => a + b, 0) || 0;
  const best = total ? Math.max(...poll.votes) : -1;
  return (
    <div className="lv-pl-poll">
      <span className="lv-pl-sub">
        The author can see how you vote. Learn more
      </span>
      {poll.options.map((o, i) =>
        total ? (
          <div
            key={i}
            className={'lv-pl-opt' + (poll.votes[i] === best ? ' best' : '')}
          >
            <i style={{ width: `${(poll.votes[i] / total) * 100}%` }} />
            <span>{o}</span>
            <b>{Math.round((poll.votes[i] / total) * 100)}%</b>
          </div>
        ) : (
          <div key={i} className="lv-pl-choice">
            {o}
          </div>
        ),
      )}
      <span className="lv-pl-sub">
        {plural(total, 'vote', 'votes')} • {poll.ends || '1w left'}
      </span>
    </div>
  );
}

/* ---------- shared: folds, phones, times ---------- */

/** Words folded after `lines` lines behind `more`, as a feed shows a long
    caption; the full view opens the fold. */
function Fold({ lines, className, more = '… more', live, children }) {
  const ref = useRef(null);
  const [folded, setFolded] = useState(false);
  const [open, setOpen] = useState(useContext(Expand));
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && !open) setFolded(el.scrollHeight > el.clientHeight + 1);
  });
  return (
    <div
      className={'lv-pfold ' + (className || '') + (open ? ' open' : '')}
      style={{ '--lines': lines }}
    >
      <div ref={ref} className="lv-pfold-in">
        {folded &&
          !open &&
          (live ? (
            <button
              type="button"
              className="lv-pfold-more"
              onClick={() => setOpen(true)}
            >
              {more}
            </button>
          ) : (
            <span className="lv-pfold-more">{more}</span>
          ))}
        {children}
      </div>
    </div>
  );
}
/** "2h" as YouTube writes it: "2 hours ago". */
function ago(time, fallback = '1 minute ago') {
  const m = /^(\d+)\s*(s|m|min|h|d|w|mo|y)$/.exec(String(time || '').trim());
  if (!m) return time || fallback;
  const unit = {
    s: 'second',
    m: 'minute',
    min: 'minute',
    h: 'hour',
    d: 'day',
    w: 'week',
    mo: 'month',
    y: 'year',
  }[m[2]];
  return `${m[1]} ${unit}${m[1] === '1' ? '' : 's'} ago`;
}
/** A picture filling a phone's screen, or its video, which plays on its
    own in the full view (a tap pauses it) under the app's own buttons. */
function Screen({ m, pic, live }) {
  if (!m) return <span className="lv-post-blank lv-phone-none" />;
  return (
    <Shot m={m} pic={pic} play={live} className="lv-phone-shot" mk="0:0" />
  );
}
const Svg = ({ d, className, box = 24, ...rest }) => (
  <svg
    className={className}
    viewBox={`0 0 ${box} ${box}`}
    fill="currentColor"
    aria-hidden="true"
    {...rest}
  >
    {[].concat(d).map((x, i) => (
      <path key={i} d={x} />
    ))}
  </svg>
);

/* ---------- Instagram ---------- */

const IG = {
  back: 'M14.71 6.71a1 1 0 0 0-1.42 0L8.7 11.3a1 1 0 0 0 0 1.41l4.59 4.59a1 1 0 0 0 1.42-1.41L10.83 12l3.88-3.88a1 1 0 0 0 0-1.41z',
  next: 'M9.29 6.71a1 1 0 0 0 0 1.41L13.17 12l-3.88 3.88a1 1 0 1 0 1.42 1.41l4.59-4.59a1 1 0 0 0 0-1.41L10.71 6.7a1 1 0 0 0-1.42.01z',
  heart:
    'M16.792 3.904A4.989 4.989 0 0 1 21.5 9.122c0 3.072-2.652 4.959-5.197 7.222-2.512 2.243-3.865 3.469-4.303 3.752-.477-.309-2.143-1.823-4.303-3.752C5.141 14.072 2.5 12.167 2.5 9.122a4.989 4.989 0 0 1 4.708-5.218 4.21 4.21 0 0 1 3.675 1.941c.84 1.175.98 1.763 1.12 1.763s.278-.588 1.11-1.766a4.17 4.17 0 0 1 3.679-1.938m0-2a6.04 6.04 0 0 0-4.797 2.127 6.052 6.052 0 0 0-4.787-2.127A6.985 6.985 0 0 0 .5 9.122c0 3.61 2.55 5.827 5.015 7.97.283.246.569.494.853.747l1.027.918a44.998 44.998 0 0 0 3.518 3.018 2 2 0 0 0 2.174 0 45.263 45.263 0 0 0 3.626-3.115l.922-.824c.293-.26.59-.519.885-.774 2.334-2.025 4.98-4.32 4.98-7.94a6.985 6.985 0 0 0-6.708-7.218Z',
};
function IgIcon({ name, className = '' }) {
  const line = {
    fill: 'none',
    stroke: 'currentColor',
    strokeLinejoin: 'round',
    strokeWidth: 2,
  };
  return (
    <svg
      className={'lv-pi-i ' + className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      {name === 'heart' && <path d={IG.heart} />}
      {name === 'comment' && (
        <path
          d="M20.656 17.008a9.993 9.993 0 1 0-3.59 3.615L22 22Z"
          {...line}
        />
      )}
      {name === 'share' && (
        <>
          <line x1="22" x2="9.218" y1="3" y2="10.083" {...line} />
          <polygon
            points="11.698 20.334 22 3.001 2 3.001 9.218 10.084 11.698 20.334"
            {...line}
          />
        </>
      )}
      {name === 'save' && (
        <polygon
          points="20 21 12 13.44 4 21 4 3 20 3 20 21"
          {...line}
          strokeLinecap="round"
        />
      )}
      {name === 'more' && (
        <>
          <circle cx="12" cy="12" r="1.5" />
          <circle cx="6" cy="12" r="1.5" />
          <circle cx="18" cy="12" r="1.5" />
        </>
      )}
      {name === 'reel' && (
        <>
          <rect x="2.5" y="2.5" width="19" height="19" rx="5" {...line} />
          <path d="M2.5 8h19M9 2.5 12 8M15 2.5 18 8" {...line} />
          <path d="M10 11.5v6l5-3z" />
        </>
      )}
    </svg>
  );
}
function InstagramPost({ post, author, pic, live, still }) {
  const act = useContext(Act);
  const [main, ...comments] = post.posts;
  const s = main.stats || {};
  const media = main.media || [];
  const [shape, onShape] = useShape(1);
  // The slide shown: a carousel steps with its arrows in the full view.
  const [at, setAt] = useState(0);
  const cur = Math.min(at, Math.max(0, media.length - 1));
  const slide = media[cur];
  // Every slide takes the first one's shape, from 4:5 to 1.91:1; a
  // vertical video shows its middle 3:4, as a Reel does in the feed.
  const ratio = S.instagramFrame(shape, media[0]?.type === 'video');
  const said = s.comments ?? s.replies;
  return (
    <div className="lv-pi" data-post data-k={0}>
      <div className="lv-pi-head">
        <Face src={pic(author.avatar)} name={author.handle} size={32} />
        <span className="lv-pi-who">
          <span className="lv-pi-name">{author.handle}</span>
          {author.verified && <TSvg d={TI.verified} className="lv-pi-badge" />}
          <span className="lv-pi-sub">• {main.time || '1h'}</span>
        </span>
        <IgIcon name="more" className="lv-pi-more" />
      </div>
      <div className="lv-pi-media" style={{ aspectRatio: ratio }}>
        {slide ? (
          // A video plays on its own, as a Reel does; a tap pauses it.
          <Shot
            key={cur}
            m={slide}
            pic={pic}
            onShape={cur === 0 ? onShape : undefined}
            play={!!act && slide.type === 'video'}
            mk={`0:${cur}`}
          />
        ) : (
          <span className="lv-post-blank lv-pi-none">
            <Icon name="image" />
          </span>
        )}
        {media.length > 1 && (
          <span className="lv-pi-count">
            {cur + 1}/{media.length}
          </span>
        )}
        {slide?.type === 'video' && !live && (
          <IgIcon name="reel" className="lv-pi-reel" />
        )}
        {act && cur > 0 && (
          <button
            type="button"
            className="lv-pi-nav prev"
            aria-label="Go back"
            onClick={() => setAt(cur - 1)}
          >
            <Svg d={IG.back} />
          </button>
        )}
        {act && cur < media.length - 1 && (
          <button
            type="button"
            className="lv-pi-nav next"
            aria-label="Next"
            onClick={() => setAt(cur + 1)}
          >
            <Svg d={IG.next} />
          </button>
        )}
      </div>
      <div className="lv-pi-acts">
        <IgIcon name="heart" />
        <IgIcon name="comment" />
        <IgIcon name="share" />
        {media.length > 1 && (
          <span className="lv-pi-dots">
            {media.slice(0, 5).map((_, i) => (
              <i key={i} className={i === Math.min(cur, 4) ? 'on' : ''} />
            ))}
          </span>
        )}
        <IgIcon name="save" className="end" />
      </div>
      {s.likes > 0 && (
        <div className="lv-pi-likes">{s.likes.toLocaleString('en')} likes</div>
      )}
      <Ed k={0} value={main.text} cls="lv-pi-caption" bare>
        <Fold
          lines={2}
          className="lv-pi-caption"
          more="… more"
          live={live && !still}
        >
          <b>{author.handle}</b> <Words text={main.text} platform="instagram" />
        </Fold>
      </Ed>
      {said > 0 && (
        <div className="lv-pi-sub lv-pi-all">
          View all {said.toLocaleString('en')} comments
        </div>
      )}
      {comments.map((c, i) => (
        <div key={c.id} className="lv-pi-comment" data-post data-k={i + 1}>
          <b>{author.handle}</b>{' '}
          <Ed k={i + 1} value={c.text || ' '} cls="lv-pi-ctext" as="span">
            <Words text={c.text || ''} platform="instagram" />
          </Ed>
        </div>
      ))}
      <div className="lv-pi-sub lv-pi-add">Add a comment…</div>
    </div>
  );
}

/* ---------- TikTok ---------- */

const TK = {
  heart:
    'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
  comment:
    'M12 2.5c-5.8 0-10.5 4.03-10.5 9 0 2.45 1.15 4.68 3.02 6.3L4 21.5l4.43-1.9c1.12.3 2.32.4 3.57.4 5.8 0 10.5-4.03 10.5-9s-4.7-8.5-10.5-8.5z',
  save: 'M6.5 2.5h11a1.5 1.5 0 0 1 1.5 1.5v17.2l-7-4.2-7 4.2V4a1.5 1.5 0 0 1 1.5-1.5z',
  share:
    'M13.5 3.5v4.2C6.8 8.4 3.2 12.6 2.5 20.5c2.6-4.4 6.2-6.2 11-6.2v4.2l8.5-7.5z',
  note: 'M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z',
  search:
    'M10.5 3a7.5 7.5 0 0 1 5.94 12.08l4.74 4.74-1.41 1.41-4.74-4.74A7.5 7.5 0 1 1 10.5 3zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z',
  home: 'M12 3 2.5 10.5V21h7v-6h5v6h7V10.5z',
  friends:
    'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-3.3 0-7 1.6-7 4.5V20h14v-2.5C16 14.6 12.3 13 9 13zm8-2a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm1 2c-.5 0-1 .05-1.5.13 1.5 1.1 2.5 2.6 2.5 4.37V20h4v-2.5c0-2.7-2.7-4.5-5-4.5z',
  inbox:
    'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm1 2v.4l7 4.6 7-4.6V6H5zm14 2.8-7 4.6-7-4.6V18h14V8.8z',
  profile:
    'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm0 2c-4.4 0-8 2.2-8 5v2h16v-2c0-2.8-3.6-5-8-5z',
};
/** A phone's bottom bar: TikTok's or YouTube's, its items and the big + in
    the middle. */
function PhoneNav({ items, plus }) {
  return (
    <div className="lv-phone-nav">
      {items.map((item, i) =>
        !item ? (
          <span key="plus" className="lv-phone-plus">
            {plus}
          </span>
        ) : (
          <span
            key={item[1]}
            className={'lv-phone-tab' + (item[2] ? ' on' : '')}
          >
            <Svg d={item[0]} />
            <small>{item[1]}</small>
          </span>
        ),
      )}
    </div>
  );
}
function TikTokPost({ post, author, pic, live, still }) {
  const [main, ...comments] = post.posts;
  const s = main.stats || {};
  const n = (v) => S.compact(v || 0);
  return (
    <div className="lv-tt" data-post data-k={0}>
      <div className="lv-phone">
        <Screen m={main.media?.[0]} pic={pic} live={live} />
        <div className="lv-phone-shade" />
        <div className="lv-tt-top">
          <span className="lv-tt-live">LIVE</span>
          <span className="lv-tt-tabs">
            <span>Following</span>
            <span className="on">For You</span>
          </span>
          <Svg d={TK.search} className="lv-tt-search" />
        </div>
        <div className="lv-tt-rail">
          <span className="lv-tt-me">
            <Face src={pic(author.avatar)} name={author.handle} size={46} />
            <i>+</i>
          </span>
          {[
            ['heart', s.likes],
            ['comment', s.comments ?? s.replies],
            ['save', s.saves ?? s.bookmarks],
            ['share', s.shares],
          ].map(([k, v]) => (
            <span key={k} className={'lv-tt-act ' + k}>
              <Svg d={TK[k]} />
              {k === 'comment' && (
                <span className="lv-tt-dots">
                  <i />
                  <i />
                  <i />
                </span>
              )}
              <small>{n(v)}</small>
            </span>
          ))}
          <span className="lv-tt-disc">
            <Face src={pic(author.avatar)} name={author.handle} size={26} />
          </span>
        </div>
        <div className="lv-tt-info">
          <b>{author.handle}</b>
          <Ed k={0} value={main.text} cls="lv-tt-caption" bare>
            <Fold
              lines={2}
              className="lv-tt-caption"
              more="more"
              live={live && !still}
            >
              <Words text={main.text} platform="tiktok" />
            </Fold>
          </Ed>
          <span className="lv-tt-sound">
            <Svg d={TK.note} />
            original sound - {author.handle}
          </span>
        </div>
        <PhoneNav
          items={[
            [TK.home, 'Home', true],
            [TK.friends, 'Friends'],
            null,
            [TK.inbox, 'Inbox'],
            [TK.profile, 'Profile'],
          ]}
          plus={<span className="lv-tt-plus">+</span>}
        />
      </div>
      {live && comments.length > 0 && (
        <div className="lv-tt-sheet">
          <div className="lv-tt-sheet-h">
            {plural(
              s.comments ?? s.replies ?? comments.length,
              'comment',
              'comments',
            )}
          </div>
          {comments.map((c, i) => (
            <div key={c.id} className="lv-tt-comment" data-post data-k={i + 1}>
              <Face src={pic(author.avatar)} name={author.handle} size={32} />
              <span className="lv-tt-comment-in">
                <span className="lv-tt-who">
                  {author.handle} <em>Creator</em>
                </span>
                <Ed k={i + 1} value={c.text || ' '} as="span">
                  <Words text={c.text || ''} platform="tiktok" />
                </Ed>
                <span className="lv-tt-who">{c.time || '1m'} · Reply</span>
              </span>
              <Svg d={TK.heart} className="lv-tt-like" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- YouTube ---------- */

const YT = {
  like: 'M18.77,11h-4.23l1.52-4.94C16.38,5.03,15.54,4,14.38,4c-0.58,0-1.14,0.24-1.52,0.65L7,11H3v10h4h1h9.43c1.06,0,1.98-0.67,2.19-1.61l1.34-6C21.23,12.15,20.18,11,18.77,11z M7,20H4v-8h3V20z M19.98,13.17l-1.34,6C18.54,19.65,18.03,20,17.43,20H8v-8.61l5.6-6.06C13.79,5.12,14.08,5,14.38,5c0.26,0,0.5,0.11,0.63,0.3c0.07,0.1,0.15,0.26,0.09,0.47l-1.52,4.94L13.18,12h1.35h4.23c0.41,0,0.8,0.17,1.03,0.46C19.92,12.61,20.05,12.86,19.98,13.17z',
  dislike:
    'M17,4h-1H6.57C5.5,4,4.59,4.67,4.38,5.61l-1.34,6C2.77,12.85,3.82,14,5.23,14h4.23l-1.52,4.94C7.62,19.97,8.46,21,9.62,21c0.58,0,1.14-0.24,1.52-0.65L17,14h4V4H17z M10.4,19.67C10.21,19.88,9.92,20,9.62,20c-0.26,0-0.5-0.11-0.63-0.3c-0.07-0.1-0.15-0.26-0.09-0.47l1.52-4.94l0.4-1.29H9.46H5.23c-0.41,0-0.8-0.17-1.03-0.46c-0.12-0.15-0.25-0.4-0.18-0.72l1.34-6C5.46,5.35,5.97,5,6.57,5H16v8.61L10.4,19.67z M20,13h-3V5h3V13z',
  share:
    'M15,5.63L20.66,12L15,18.37V14h-1c-3.96,0-7.14,1-9.75,3.09c1.84-4.07,5.11-6.4,9.89-7.1L15,9.86V5.63 M14,3v6C6.22,10.13,3.11,15.33,2,21c2.78-3.97,6.44-6,12-6v6l8-9L14,3L14,3z',
  download:
    'M17 18v1H6v-1h11zm-.5-6.6-.7-.7-3.8 3.7V4h-1v10.4l-3.8-3.8-.7.7 5 5 5-4.9z',
  save: 'M22,13h-4v4h-2v-4h-4v-2h4V7h2v4h4V13z M14,7H2v1h12V7z M2,12h8v-1H2V12z M2,16h8v-1H2V16z',
  more: 'M7.5,12c0,0.83-0.67,1.5-1.5,1.5S4.5,12.83,4.5,12s0.67-1.5,1.5-1.5S7.5,11.17,7.5,12z M12,10.5c-0.83,0-1.5,0.67-1.5,1.5s0.67,1.5,1.5,1.5s1.5-0.67,1.5-1.5S12.83,10.5,12,10.5z M18,10.5c-0.83,0-1.5,0.67-1.5,1.5s0.67,1.5,1.5,1.5s1.5-0.67,1.5-1.5S18.83,10.5,18,10.5z',
  moreV:
    'M12 16.5c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5-1.5-.67-1.5-1.5.67-1.5 1.5-1.5zM10.5 12c0 .83.67 1.5 1.5 1.5s1.5-.67 1.5-1.5-.67-1.5-1.5-1.5-1.5.67-1.5 1.5zm0-6c0 .83.67 1.5 1.5 1.5s1.5-.67 1.5-1.5-.67-1.5-1.5-1.5-1.5.67-1.5 1.5z',
  pin: 'M16 11V4h1V2H7v2h1v7l-2 3v1h5v6l1 1 1-1v-6h5v-1l-2-3z',
  comment:
    'M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H6l-2 2V4h16v12z',
  likeF:
    'M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z',
  dislikeF:
    'M15 3H6c-.83 0-1.54.5-1.84 1.22l-3.02 7.05c-.09.23-.14.47-.14.73v2c0 1.1.9 2 2 2h6.31l-.95 4.57-.03.32c0 .41.17.79.44 1.06L9.83 23l6.59-6.59c.36-.36.58-.86.58-1.41V5c0-1.1-.9-2-2-2zm4 0v12h4V3h-4z',
  commentF:
    'M21.99 4c0-1.1-.89-2-1.99-2H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h14l4 4-.01-18zM18 14H6v-2h12v2zm0-3H6V9h12v2zm0-3H6V6h12v2z',
  shareF: 'M14 9V5l7 7-7 7v-4.1c-5 0-8.5 1.6-11 5.1 1-5 4-10 11-11z',
  remix:
    'M12 6v3l4-4-4-4v3c-4.42 0-8 3.58-8 8 0 1.57.46 3.03 1.24 4.26L6.7 14.8c-.45-.83-.7-1.79-.7-2.8 0-3.31 2.69-6 6-6zm6.76 1.74L17.3 9.2c.44.84.7 1.79.7 2.8 0 3.31-2.69 6-6 6v-3l-4 4 4 4v-3c4.42 0 8-3.58 8-8 0-1.57-.46-3.03-1.24-4.26z',
  play: 'M8 5v14l11-7z',
  next: 'M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z',
  volume:
    'M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z',
  gear: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z',
  full: 'M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z',
  shorts:
    'M10 14.65v-5.3L15 12l-5 2.65zm7.77-4.33c-.77-.32-1.2-.5-1.2-.5L18 9.06c1.84-.96 2.53-3.23 1.56-5.06s-3.24-2.53-5.07-1.56L6 6.94c-1.29.68-2.07 2.04-2 3.49.07 1.42.93 2.67 2.22 3.25.03.01 1.2.5 1.2.5L6 14.93c-1.83.97-2.53 3.24-1.56 5.07.97 1.83 3.24 2.53 5.07 1.56l8.5-4.5c1.29-.68 2.06-2.04 1.99-3.49-.07-1.42-.94-2.68-2.23-3.25z',
  subs: 'M10 18v-6l5 3-5 3zm7-15H7v1h10V3zm3 3H4v1h16V6zm2 3H2v12h20V9zM3 10h18v10H3V10z',
  youF: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm0 2c-4.4 0-8 2.2-8 5v2h16v-2c0-2.8-3.6-5-8-5z',
};
function YouTubeShortPost({ post, author, pic, live, still }) {
  const [main, ...comments] = post.posts;
  const s = main.stats || {};
  const title = main.title || main.text || '';
  return (
    <div className="lv-ys" data-post data-k={0}>
      <div className="lv-phone">
        <Screen m={main.media?.[0]} pic={pic} live={live} />
        <div className="lv-phone-shade" />
        <div className="lv-ys-top">
          <Svg d={TK.search} />
          <Svg d={YT.moreV} />
        </div>
        <div className="lv-ys-rail">
          {[
            [YT.likeF, s.likes ? S.compact(s.likes) : 'Like'],
            [YT.dislikeF, 'Dislike'],
            [
              YT.commentF,
              (s.comments ?? s.replies)
                ? S.compact(s.comments ?? s.replies)
                : '0',
            ],
            [YT.shareF, 'Share'],
            [YT.remix, 'Remix'],
          ].map(([d, label]) => (
            <span key={label + d.length} className="lv-ys-act">
              <span className="lv-ys-btn">
                <Svg d={d} />
              </span>
              <small>{label}</small>
            </span>
          ))}
          <span className="lv-ys-sound">
            <Face src={pic(author.avatar)} name={author.name} size={40} />
          </span>
        </div>
        <div className="lv-ys-info">
          <span className="lv-ys-who">
            <Face src={pic(author.avatar)} name={author.name} size={32} />
            <b>@{author.handle}</b>
            <span className="lv-ys-sub">Subscribe</span>
          </span>
          <Ed
            k={0}
            field={main.title ? 'title' : 'text'}
            value={title}
            cls="lv-ys-title"
            bare
          >
            <Fold lines={2} className="lv-ys-title" more="" live={false}>
              <Words text={title} platform="youtube-short" />
            </Fold>
          </Ed>
          <span className="lv-ys-sound-line">
            <Svg d={TK.note} />
            Original sound · {author.name}
          </span>
        </div>
        <PhoneNav
          items={[
            [TK.home, 'Home'],
            [YT.shorts, 'Shorts', true],
            null,
            [YT.subs, 'Subscriptions'],
            [YT.youF, 'You'],
          ]}
          plus={<span className="lv-ys-plus">+</span>}
        />
      </div>
      {live && (
        <YouTubeComments
          comments={comments}
          author={author}
          pic={pic}
          count={s.comments ?? s.replies}
        />
      )}
    </div>
  );
}
/** A YouTube video's or post's comments: the author's, pinned first. */
function YouTubeComments({ comments, author, pic, count }) {
  if (!comments.length) return null;
  return (
    <div className="lv-yt-comments">
      <div className="lv-yt-comments-h">
        {plural(count ?? comments.length, 'Comment', 'Comments')}
      </div>
      {comments.map((c, i) => (
        <div key={c.id} className="lv-yt-comment" data-post data-k={i + 1}>
          <Face src={pic(author.avatar)} name={author.name} size={40} />
          <span className="lv-yt-comment-in">
            {i === 0 && (
              <span className="lv-yt-pinned">
                <Svg d={YT.pin} />
                Pinned by @{author.handle}
              </span>
            )}
            <span className="lv-yt-who">
              <b>@{author.handle}</b> {ago(c.time)}
            </span>
            <Ed k={i + 1} value={c.text || ' '} cls="lv-yt-text" as="span">
              <Words text={c.text || ''} platform="youtube" />
            </Ed>
            <span className="lv-yt-cacts">
              <Svg d={YT.like} />
              <Svg d={YT.dislike} />
              <b>Reply</b>
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}
function YouTubeVideo({ post, author, pic, live, still }) {
  const act = useContext(Act);
  const [main, ...comments] = post.posts;
  const s = main.stats || {};
  const m = main.media?.[0];
  const player = useRef(null);
  const playing = live && m?.type === 'video';
  // A time in the description or a comment plays the video from there; a
  // thumbnail opens full screen.
  const seek =
    act && playing
      ? (t) => {
          const v = player.current;
          if (!v) return;
          v.currentTime = t;
          v.play().catch(() => {});
          v.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      : null;
  const zoom = act && m && !playing ? () => act.open([m], 0) : undefined;
  const dur = m?.duration || '';
  const tags = S.textParts(main.text || '', 'youtube')
    .filter((x) => x.type === 'tag')
    .slice(0, 3);
  // Chapters split the bar and name the one playing, as on YouTube.
  const chapters = S.chaptersOf(main.text || '');
  const total = S.seconds(dur);
  return (
    <Seek.Provider value={seek}>
      <div className="lv-yt" data-post data-k={0}>
        <div
          className={'lv-yt-player' + (zoom ? ' lv-post-zoom' : '')}
          onClick={zoom}
        >
          {m ? (
            <Shot m={m} pic={pic} live={live} videoRef={player} mk="0:0" />
          ) : (
            <span className="lv-post-blank" />
          )}
          {!(live && m?.type === 'video') && (
            <div className="lv-yt-controls">
              <span className="lv-yt-bar">
                <i />
                {total > 0 &&
                  chapters
                    .slice(1)
                    .filter((c) => c.at < total)
                    .map((c) => (
                      <b
                        key={c.at}
                        style={{ left: `${(c.at / total) * 100}%` }}
                      />
                    ))}
              </span>
              <span className="lv-yt-row">
                <Svg d={YT.play} />
                <Svg d={YT.next} />
                <Svg d={YT.volume} />
                <small>0:00 / {dur || '0:00'}</small>
                {chapters.length > 0 && (
                  <small className="lv-yt-chapter">
                    • {chapters[0].title} ›
                  </small>
                )}
                <span className="lv-yt-row-end">
                  <Svg d={YT.gear} />
                  <Svg d={YT.full} />
                </span>
              </span>
            </div>
          )}
        </div>
        <Ed
          k={0}
          field="title"
          value={main.title || 'Untitled video'}
          cls="lv-yt-title"
          as="h1"
        >
          {main.title || 'Untitled video'}
        </Ed>
        <div className="lv-yt-owner">
          <span className="lv-yt-channel">
            <Face src={pic(author.avatar)} name={author.name} size={40} />
            <span className="lv-yt-channel-in">
              <b>{author.name}</b>
              {s.subscribers > 0 && (
                <small>{S.compact(s.subscribers)} subscribers</small>
              )}
            </span>
            <span className="lv-yt-subscribe">Subscribe</span>
          </span>
          <span className="lv-yt-acts">
            <span className="lv-yt-pill lv-yt-like">
              <Svg d={YT.like} />
              {s.likes ? S.compact(s.likes) : ''}
              <i />
              <Svg d={YT.dislike} />
            </span>
            <span className="lv-yt-pill">
              <Svg d={YT.share} />
              Share
            </span>
            <span className="lv-yt-pill">
              <Svg d={YT.save} />
              Save
            </span>
            <span className="lv-yt-pill round">
              <Svg d={YT.more} />
            </span>
          </span>
        </div>
        <div className="lv-yt-desc">
          <b className="lv-yt-desc-h">
            {s.views ? `${s.views.toLocaleString('en')} views` : 'No views'}
            &nbsp;&nbsp;{ago(main.time)}
            {tags.length > 0 && (
              <span className="lv-post-a">
                &nbsp;&nbsp;{tags.map((t) => t.text).join(' ')}
              </span>
            )}
          </b>
          <Ed k={0} value={main.text} cls="lv-yt-desc-text" bare>
            <Fold
              lines={3}
              className="lv-yt-desc-text"
              more="...more"
              live={live && !still}
            >
              <Words text={main.text} platform="youtube" />
            </Fold>
          </Ed>
        </div>
        <YouTubeComments
          comments={comments}
          author={author}
          pic={pic}
          count={s.comments ?? s.replies}
        />
      </div>
    </Seek.Provider>
  );
}
function YouTubeCommunityPost({ post, author, pic, live, still }) {
  const act = useContext(Act);
  const [main, ...comments] = post.posts;
  const s = main.stats || {};
  const media = main.media || [];
  const [shape, onShape] = useShape(1);
  return (
    <div className="lv-yp" data-post data-k={0}>
      <div className="lv-yp-card">
        <div className="lv-yp-head">
          <Face src={pic(author.avatar)} name={author.name} size={40} />
          <span className="lv-yp-who">
            <b>{author.name}</b>
            <small>{ago(main.time)}</small>
          </span>
          <Svg d={YT.moreV} className="lv-yp-more" />
        </div>
        <Ed k={0} value={main.text} cls="lv-yp-text" bare>
          <Fold
            lines={6}
            className="lv-yp-text"
            more="Read more"
            live={live && !still}
          >
            <Words text={main.text} platform="youtube-post" />
          </Fold>
        </Ed>
        {media[0] && (
          <div
            className="lv-yp-media"
            style={{ aspectRatio: Math.max(0.8, Math.min(1.91, shape)) }}
          >
            <Shot
              m={media[0]}
              pic={pic}
              onShape={onShape}
              live={live && media.length === 1}
              onOpen={act ? () => act.open(media, 0) : undefined}
              mk="0:0"
            />
            {media.length > 1 && (
              <span className="lv-pi-count">1/{media.length}</span>
            )}
          </div>
        )}
        {main.poll && (
          <div className="lv-yp-poll">
            <small>
              {(
                main.poll.votes?.reduce((a, b) => a + b, 0) || 0
              ).toLocaleString('en')}{' '}
              votes
            </small>
            {main.poll.options.map((o, i) => (
              <span key={i} className="lv-yp-opt">
                {o}
              </span>
            ))}
          </div>
        )}
        <div className="lv-yp-acts">
          <Svg d={YT.like} />
          <small>{s.likes ? S.compact(s.likes) : ''}</small>
          <Svg d={YT.dislike} />
          <Svg d={YT.comment} className="lv-yp-c" />
          <small>
            {(s.comments ?? s.replies)
              ? S.compact(s.comments ?? s.replies)
              : ''}
          </small>
        </div>
      </div>
      {live && (
        <YouTubeComments
          comments={comments}
          author={author}
          pic={pic}
          count={s.comments ?? s.replies}
        />
      )}
    </div>
  );
}

/* ---------- the full view's picture viewer ---------- */

const PV = {
  close:
    'M10.59 12L4.54 5.96l1.42-1.42L12 10.59l6.04-6.05 1.42 1.42L13.41 12l6.05 6.04-1.42 1.42L12 13.41l-6.04 6.05-1.42-1.42L10.59 12z',
  prev: 'M7.414 13l5.043 5.04-1.414 1.42L3.586 12l7.457-7.46 1.414 1.42L7.414 11H21v2H7.414z',
  next: 'M12.957 4.54L20.414 12l-7.457 7.46-1.414-1.42L16.586 13H3v-2h13.586l-5.043-5.04 1.414-1.42z',
};
/** A post's pictures and videos full screen, as the sites open one: on
    black, with round buttons to close and to step (← and → too). Escape
    closes only this, not the full view under it. */
export function Viewer({ view, pic, onClose }) {
  const { list } = view;
  const n = list.length;
  const [i, setI] = useState(view.at);
  const close = useRef(null);
  const done = useRef(onClose);
  useEffect(() => {
    done.current = onClose;
  });
  useEffect(() => {
    const prev = document.activeElement;
    close.current?.focus();
    // On the window, ahead of the full view, which takes these keys too.
    const key = (e) => {
      if (e.key === 'Escape') done.current();
      else if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1));
      else if (e.key === 'ArrowRight') setI((x) => Math.min(n - 1, x + 1));
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      prev?.focus?.();
    };
  }, [n]);
  const m = list[i];
  const url = pic(m.src);
  const step = (d) => (e) => {
    e.stopPropagation();
    setI((x) => Math.min(n - 1, Math.max(0, x + d)));
  };
  return createPortal(
    <div
      className="lv-pbox"
      role="dialog"
      aria-modal="true"
      aria-label={m.type === 'video' ? 'Video' : 'Picture'}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {!url ? (
        <span className="lv-post-blank lv-pbox-none" />
      ) : m.type === 'video' ? (
        <video
          key={url}
          src={url}
          poster={pic(m.poster) || undefined}
          controls
          autoPlay
          playsInline
        />
      ) : (
        <img key={url} src={url} alt={m.alt || ''} draggable={false} />
      )}
      <button
        ref={close}
        type="button"
        className="lv-pbox-btn close"
        aria-label="Close"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
      >
        <Svg d={PV.close} />
      </button>
      {i > 0 && (
        <button
          type="button"
          className="lv-pbox-btn prev"
          aria-label="Previous"
          onClick={step(-1)}
        >
          <Svg d={PV.prev} />
        </button>
      )}
      {i < n - 1 && (
        <button
          type="button"
          className="lv-pbox-btn next"
          aria-label="Next"
          onClick={step(1)}
        >
          <Svg d={PV.next} />
        </button>
      )}
    </div>,
    document.body,
  );
}

// Vimeo's upload preview: the video and the exact metadata being sent.
function VimeoUpload({ post, pic }) {
  const main = post.posts[0];
  if (!main) return null;
  const m = main.media?.[0];
  return (
    <div className="lv-vimeo-upload">
      <div className="lv-yt-player">
        {m ? (
          <Shot m={m} pic={pic} live={false} mk="0:0" />
        ) : (
          <span className="lv-post-blank" />
        )}
      </div>
      <div className="lv-vimeo-copy">
        <h2>{main.title || 'Untitled video'}</h2>
        <p>{main.text}</p>
      </div>
    </div>
  );
}

// Each platform's post, by its id.
export const BODIES = {
  vimeo: VimeoUpload,
  x: XPost,
  threads: ThreadsPost,
  linkedin: LinkedInPost,
  instagram: InstagramPost,
  tiktok: TikTokPost,
  youtube: YouTubeVideo,
  'youtube-short': YouTubeShortPost,
  'youtube-post': YouTubeCommunityPost,
};
