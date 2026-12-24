import { useEffect, useRef, useState } from 'react';
import { Icon, useUI } from './ui.jsx';
import * as S from './posts.js';
import {
  CLIPPED,
  VIDEO_LIMITS,
  clipOf,
  clipTime,
  kindWords,
  kindsWords,
  limitWords,
  readTime,
  sizeWords,
  withClip,
} from './postClips.js';

/* The editor's pictures and video for the item picked (postEditor.jsx's
   Edit tab), and the part of its video the platform shown gets:

   - Pictures and video: what the item shows, each with where it is; Upload
     adds files to the Library.
   - Clip for X, Threads or LinkedIn: a start and end in the video (the
     first part that fits, until set), the platform's limit, a warning when
     the video is longer, how the clip is made (copied as it is, or made
     smaller when a copy's too large) and whether it's made yet; Make clip
     now makes it and keeps it in the Library.

   `kit` is the full view's (postView.jsx): `clipFor(m, platform)`, the
   Library's `facts` ({ <src>: { size, length, name } }), `fileMax` and
   `make(plan, say)`. */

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

/** A picture or video of the item: its picture, what it is and where. */
function MediaRow({ m, pic, kit, onRemove }) {
  const fact = kit?.facts?.[m.src];
  const length = m.length || fact?.length || null;
  const name =
    fact?.name ||
    (m.type === 'video' ? 'Video' : m.type === 'gif' ? 'GIF' : 'Picture');
  const where = /^https:/.test(m.src) ? 'Linked' : 'Library';
  const meta = [
    where,
    length ? clipTime(length) : m.duration,
    fact?.size ? sizeWords(fact.size) : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const thumb = m.type === 'video' ? pic(m.poster) : pic(m.src);
  return (
    <div className="lv-pe-media" role="listitem">
      <span className="lv-pe-media-pic">
        {thumb ? (
          <img src={thumb} alt="" draggable={false} />
        ) : m.type === 'video' && pic(m.src) ? (
          <video src={pic(m.src)} muted preload="metadata" />
        ) : (
          <Icon name={m.type === 'video' ? 'video' : 'image'} />
        )}
      </span>
      <span className="lv-pe-media-txt">
        <b>{name}</b>
        <small>{meta}</small>
      </span>
      <span className="lv-pe-media-acts">
        <button
          type="button"
          className="lv-pe-b"
          aria-label={`Remove this ${m.type === 'video' ? 'video' : 'picture'}`}
          data-tip="Remove"
          onClick={onRemove}
        >
          <Icon name="x" />
        </button>
      </span>
    </div>
  );
}

/** Pictures and video: the item's, and Upload. */
export function PostMedia({ post, i, commit, upload, pic, kit }) {
  const { toast } = useUI();
  const p = post.platform;
  const item = post.posts[i];
  const ref = S.partRef(p, i);
  const media = item.media || [];
  const max = S.MEDIA_MAX[p] || 4;
  const files = useRef(null);
  const [busy, setBusy] = useState('');
  const put = (list, note) =>
    commit(
      {
        ...post,
        posts: post.posts.map((x, j) => (j === i ? { ...x, media: list } : x)),
      },
      note,
    );
  const room = () => {
    if (media.length < max) return true;
    toast(
      `${S.partName(p, i).replace(/ \d+$/, '')} on ${S.PLATFORM_LABEL[p]} holds up to ${max}.`,
      { bad: true },
    );
    return false;
  };
  const add = async (list) => {
    if (!list.length || !upload || !room()) return;
    setBusy('upload');
    try {
      const got = await upload(list.slice(0, max - media.length));
      const more = (got || [])
        .filter((a) => a && ['image', 'video'].includes(a.kind))
        .map((a) => ({
          src: `facet:asset/${a.id}`,
          type:
            a.kind === 'video'
              ? 'video'
              : /gif/.test(a.mime_type || '')
                ? 'gif'
                : 'image',
          ...(a.kind === 'video' && a.duration_ms
            ? {
                length: a.duration_ms / 1000,
                duration: clipTime(a.duration_ms / 1000),
              }
            : {}),
        }));
      if (more.length)
        put(
          [...media, ...more],
          `Added ${more.length === 1 ? `a ${more[0].type === 'video' ? 'video' : 'picture'}` : `${more.length} pictures`} to ${ref}`,
        );
    } catch (e) {
      toast(e?.message || 'That didn’t upload. Try again.', { bad: true });
    } finally {
      setBusy('');
    }
  };
  return (
    <Sec
      title="Pictures and video"
      aside={media.length ? `${media.length} of ${max}` : null}
    >
      {media.length > 0 && (
        <div className="lv-pe-medias" role="list" aria-label={`In ${ref}`}>
          {media.map((m, j) => (
            <MediaRow
              key={m.src + j}
              m={m}
              pic={pic}
              kit={kit}
              onRemove={() =>
                put(
                  media.filter((_, k) => k !== j),
                  `Removed a ${m.type === 'video' ? 'video' : 'picture'} from ${ref}`,
                )
              }
            />
          ))}
        </div>
      )}
      <div className="ps-row">
        <button
          type="button"
          className="btn"
          disabled={!upload || !!busy}
          aria-busy={busy === 'upload'}
          onClick={() => files.current?.click()}
        >
          {busy === 'upload' ? (
            <span className="spin" />
          ) : (
            <Icon name="upload" />
          )}
          Upload
        </button>
      </div>
      <input
        ref={files}
        type="file"
        hidden
        multiple
        accept="image/*,video/mp4,video/quicktime,video/webm"
        onChange={(e) => {
          const list = [...(e.target.files || [])];
          e.target.value = '';
          add(list);
        }}
      />
    </Sec>
  );
}

const step = (len) => (len > 600 ? 1 : 0.1);
const round = (n, s) => Math.round(n / s) * s;

/** One video's clip for the platform shown. */
function ClipOf({ post, m, label, commit, kit }) {
  const p = post.platform;
  const c = kit.clipFor(m);
  const [range, setRange] = useState(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  // While it's changed here, the range as changed; else the file's.
  useEffect(() => setRange(null), [c?.start, c?.end, m.src, p]);
  if (!c) return null;
  const len = c.length;
  const name = S.PLATFORM_LABEL[p];
  const shown = range
    ? clipOf(withClip(post, p, m.src, range), p, m, {
        size: c.size,
        length: len,
        mime: c.mime,
        fileMax: kit.fileMax,
      })
    : c;
  const start = range?.start ?? c.start;
  const end = range?.end ?? c.end;
  const save = (r, note) => {
    clearTimeout(timer.current);
    commit(withClip(post, p, m.src, r), note);
  };
  const change = (s, e) => {
    const k = step(len);
    s = Math.max(0, Math.min(round(s, k), len - k));
    e = Math.max(s + k, Math.min(round(e, k), len));
    if (e - s > c.seconds) e = s + c.seconds;
    const r = { start: s, end: e };
    setRange(r);
    clearTimeout(timer.current);
    timer.current = setTimeout(
      () =>
        save(
          r,
          `Set the ${name} clip of ${label}’s video to ${clipTime(s)}–${clipTime(e)}`,
        ),
      500,
    );
  };
  const moveEnd = (e) => {
    const k = step(len);
    e = Math.max(k, Math.min(round(e, k), len));
    let s = Math.min(start, e - k);
    if (e - s > c.seconds) s = e - c.seconds;
    change(s, e);
  };
  if (len == null)
    return (
      <p className="ps-sub">
        {label === 'the video' ? 'The video’s' : `The video in ${label} has no`}{' '}
        length known yet: it goes whole. Open it once so Fil can read it.
      </p>
    );
  const span = end - start;
  const copyBytes = c.size && len ? (c.size * span) / len : null;
  const how =
    shown.how === 'convert'
      ? `${shown.wrong ? `It’s a ${kindWords(shown.mime)}, and ${name} takes ${kindsWords(p)}: m` : 'M'}ade again as an MP4 at its own size and frame rate.`
      : shown.how === 'smaller'
        ? `Made again at 1080p${shown.estimate ? `, about ${sizeWords(shown.estimate)}` : ''}: a copy would be ${copyBytes ? `about ${sizeWords(copyBytes)}, ` : ''}over the ${sizeWords(shown.bytes)} ${name} can get here.`
        : `Copied as it is, nothing re-encoded${shown.estimate ? `, about ${sizeWords(shown.estimate)}` : ''}.`;
  const tooBig = shown.need && shown.estimate > shown.bytes;
  const fitting = clipOf(null, p, m, {
    size: c.size,
    length: len,
    mime: c.mime,
    fileMax: kit.fileMax,
  });
  const atFit = !c.set;
  const makeNow = async () => {
    setErr('');
    setBusy('…');
    try {
      clearTimeout(timer.current);
      const now = range ? withClip(post, p, m.src, range) : post;
      const x = clipOf(now, p, m, {
        size: c.size,
        length: len,
        mime: c.mime,
        fileMax: kit.fileMax,
      });
      if (!x.need || x.made) return;
      if (x.estimate > x.bytes)
        throw new Error(
          `This clip would be about ${sizeWords(x.estimate)}: it can be up to ${sizeWords(x.bytes)}. Shorten it.`,
        );
      // A range still being changed is saved with its clip.
      await kit.make(
        {
          platform: p,
          clips: [
            {
              src: m.src,
              start: x.start,
              end: x.end,
              whole: x.whole,
              length: x.length,
              how: x.how,
              bytes: x.bytes,
            },
          ],
        },
        (text) => setBusy(text),
        range ? now : null,
      );
      setRange(null);
    } catch (e) {
      setErr(e?.message || 'The clip couldn’t be made.');
    } finally {
      setBusy('');
    }
  };
  const pct = (t) => `${(100 * t) / len}%`;
  return (
    <div className="lv-pe-clip">
      <div
        className="lv-pe-clip-bar"
        style={{ '--a': pct(start), '--b': pct(end) }}
      >
        <span className="lv-pe-clip-sel" />
        <input
          type="range"
          min={0}
          max={len}
          step={step(len)}
          value={start}
          aria-label={`Start of the ${name} clip`}
          aria-valuetext={clipTime(start, { tenths: true })}
          onChange={(e) =>
            change(
              Number(e.target.value),
              Math.max(end, Number(e.target.value) + step(len)),
            )
          }
        />
        <input
          type="range"
          min={0}
          max={len}
          step={step(len)}
          value={end}
          aria-label={`End of the ${name} clip`}
          aria-valuetext={clipTime(end, { tenths: true })}
          onChange={(e) => moveEnd(Number(e.target.value))}
        />
      </div>
      <div className="lv-pe-clip-times">
        <TimeField
          label="Start"
          value={start}
          onSet={(v) => change(v, Math.max(end, v + step(len)))}
        />
        <TimeField label="End" value={end} onSet={moveEnd} />
        <span className="lv-pe-clip-len">
          {clipTime(span)} of {clipTime(len)}
        </span>
      </div>
      <div className="ps-row">
        <button
          type="button"
          className="btn btn-sm"
          disabled={atFit && !range}
          onClick={() => (
            setRange(null),
            save(
              null,
              `Set the ${name} clip of ${label}’s video to its first ${clipTime(fitting.end)}`,
            )
          )}
        >
          First {clipTime(fitting.end)}
        </button>
        {!c.over && fitting.how === 'copy' && (start > 0 || end < len) && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => (
              setRange(null),
              save(
                { start: 0, end: len },
                `Set the ${name} clip of ${label}’s video to the whole video`,
              )
            )}
          >
            Whole video
          </button>
        )}
      </div>
      {c.over && (
        <p className="lv-issue" role="note">
          <Icon name="warn" />
          The video is {clipTime(len)}: {name} takes up to{' '}
          {limitWords(c.seconds)}
          {p === 'x' ? ' with X Premium' : ''}, so it gets {clipTime(start)}–
          {clipTime(end)}.
        </p>
      )}
      {p === 'x' && span > c.strict && (
        <p className="ps-sub">
          Videos longer than {limitWords(c.strict)} go only from X Premium
          accounts.
        </p>
      )}
      {tooBig ? (
        <p className="lv-issue" role="alert">
          <Icon name="warn" />
          About {sizeWords(shown.estimate)}
          {shown.how === 'smaller' ? ' even at 1080p' : ''}: {name} can get up
          to {sizeWords(shown.bytes)} here. Shorten it.
        </p>
      ) : (
        shown.need && <p className="ps-sub">{how}</p>
      )}
      <p
        className={
          'ps-sub lv-pe-clip-state' + (c.made && !range ? ' made' : '')
        }
        role="status"
      >
        {busy ? (
          <>
            <span className="spin" />
            {busy}
          </>
        ) : c.made && !range ? (
          <>
            <Icon name="check" />
            Made: in your Library
            {c.made.size ? `, ${sizeWords(c.made.size)}` : ''}
            {c.made.how === 'smaller'
              ? ', made smaller'
              : c.made.how === 'convert'
                ? ', made as an MP4'
                : ', copied'}
            {c.made.from != null && c.made.from < c.made.start - 0.05
              ? `, from the key frame at ${clipTime(c.made.from, { tenths: true })}`
              : ''}
            .
          </>
        ) : !shown.need ? (
          `Goes as it is: the whole video fits ${name}.`
        ) : (
          `${c.stale && !range ? `The clip made before is ${clipTime(c.stale.start)}–${clipTime(c.stale.end)}. ` : ''}Not made yet.`
        )}
      </p>
      {shown.need && !(c.made && !range) && !tooBig && !busy && kit.make && (
        <div className="ps-row">
          <button type="button" className="btn btn-sm" onClick={makeNow}>
            <Icon name="scissors" />
            Make clip now
          </button>
        </div>
      )}
      {err && (
        <p className="lv-issue" role="alert">
          <Icon name="warn" />
          {err}
        </p>
      )}
    </div>
  );
}

/** A time typed in: m:ss, m:ss.s or h:mm:ss, set on Enter or leaving it. */
function TimeField({ label, value, onSet }) {
  const [text, setText] = useState(null);
  const done = () => {
    if (text == null) return;
    const v = readTime(text);
    setText(null);
    if (v != null && Math.abs(v - value) > 0.01) onSet(v);
  };
  return (
    <label className="lv-pe-clip-t">
      <span>{label}</span>
      <input
        className="input"
        inputMode="decimal"
        spellCheck={false}
        value={text ?? clipTime(value, { tenths: true })}
        onChange={(e) => setText(e.target.value)}
        onBlur={done}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            done();
          } else if (e.key === 'Escape' && text != null) {
            e.stopPropagation();
            setText(null);
          }
        }}
      />
    </label>
  );
}

/** Clip for X, Threads or LinkedIn: each of the item's videos. */
export function PostClip({ post, i, commit, kit }) {
  const p = post.platform;
  if (!kit?.clipFor || !CLIPPED.includes(p)) return null;
  const item = post.posts[i];
  const videos = (item.media || []).filter((m) => m.type === 'video');
  if (!videos.length) return null;
  const L = VIDEO_LIMITS[p];
  const label = S.partRef(p, i);
  const aside =
    p === 'x'
      ? `Up to ${limitWords(L.premium)} with Premium`
      : `Up to ${limitWords(L.seconds)}`;
  return (
    <Sec title={`Clip for ${S.PLATFORM_LABEL[p]}`} aside={aside}>
      {videos.map((m) => (
        <ClipOf
          key={m.src + p}
          post={post}
          m={m}
          label={label}
          commit={commit}
          kit={kit}
        />
      ))}
    </Sec>
  );
}
