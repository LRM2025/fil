import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';

/* The picture picker Design opens for a picture's Replace (and Slides
   for its pictures, deck/DeckEditor.jsx): the library's images, an
   upload into it, or a link. */

/** Pick an image from the library, or paste a link: `onPick(src, asset)`,
    the library picture with it (none for a link). */
export function ImagePicker({ library, onPick, onClose, onUpload = null }) {
  const [link, setLink] = useState('');
  // A picture from the computer (`onUpload(file)` → its asset), on its way.
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);
  const upload = async (file) => {
    if (!file || !onUpload || uploading) return;
    setUploading(true);
    try {
      const a = await onUpload(file);
      if (a?.id) onPick(`facet:asset/${a.id}`, a);
    } finally {
      setUploading(false);
    }
  };
  const images = library
    .filter((a) => a.kind === 'image' && !a.archived && (a.thumb || a.url))
    .slice(0, 120);
  // Esc is its own, before the full view's or an editor's behind it.
  useEffect(() => {
    const key = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onClose();
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [onClose]);
  return (
    <div
      className="scrim on dz-ask"
      role="dialog"
      aria-modal="true"
      aria-label="Choose an image"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
      // A picture dropped on it is uploaded and used.
      onDragOver={onUpload ? (e) => e.preventDefault() : undefined}
      onDrop={
        onUpload
          ? (e) => {
              e.preventDefault();
              upload(e.dataTransfer?.files?.[0]);
            }
          : undefined
      }
    >
      <div className="modal dz-pickimg">
        <div className="dz-pickimg-h">
          <b>Choose an image</b>
          {onUpload && (
            <>
              <button
                type="button"
                className="btn btn-sm dz-pick-up"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                data-tip="From your computer, into your library"
              >
                {uploading ? <span className="spin" /> : <Icon name="upload" />}
                {uploading ? 'Uploading…' : 'Upload…'}
              </button>
              <input
                ref={fileRef}
                type="file"
                hidden
                accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/avif"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  upload(f);
                }}
              />
            </>
          )}
          <button
            type="button"
            className="icon-btn"
            aria-label="Close"
            onClick={onClose}
          >
            <Icon name="x" />
          </button>
        </div>
        {images.length ? (
          <div className="dz-pickimg-g">
            {images.map((a) => (
              <button
                key={a.id}
                type="button"
                data-tip={a.name}
                onClick={() => onPick(`facet:asset/${a.id}`, a)}
              >
                <img
                  src={a.thumb || a.png || a.url}
                  alt={a.name}
                  loading="lazy"
                />
              </button>
            ))}
          </div>
        ) : (
          <p className="ps-p">
            Your library has no images yet. Generate or upload one, or paste a
            link below.
          </p>
        )}
        <form
          className="dz-ask-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (/^https:\/\//.test(link.trim())) onPick(link.trim());
          }}
        >
          <input
            className="dz-text"
            placeholder="https://… image link"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
          />
          <button
            type="submit"
            className="btn btn-sm"
            disabled={!/^https:\/\//.test(link.trim())}
          >
            Use link
          </button>
        </form>
      </div>
    </div>
  );
}
