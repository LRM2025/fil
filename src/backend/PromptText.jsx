import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './ui.jsx';

/** A prompt's first five lines, then Show more: a long one would push the
    rest of the details out of view. */
export function Prompt({ text }) {
  const ref = useRef(null);
  const [long, setLong] = useState(false);
  const [all, setAll] = useState(false);
  // Measured clamped, and again when the details change width.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || all) return;
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, all]);
  return (
    <div className="cm-prompt">
      <p ref={ref} className={'insp-prompt' + (all ? '' : ' cm-clamp')}>
        {text}
      </p>
      {(long || all) && (
        <button
          type="button"
          className="cm-more"
          aria-expanded={all}
          onClick={() => setAll((a) => !a)}
        >
          {all ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  );
}

/** Copy prompt: its icon and words say Copied for a moment, since a toast
    would sit under the full view. */
export function CopyPrompt({ text }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <button
      type="button"
      className="btn"
      onClick={() =>
        navigator.clipboard
          .writeText(text)
          .then(() => setCopied(true))
          .catch(() => {})
      }
    >
      <Icon name={copied ? 'check' : 'copy'} />
      {copied ? 'Copied' : 'Copy prompt'}
    </button>
  );
}
