import { useState } from 'react';
import { Icon } from './ui.jsx';

/* An address typed in, for what it names to come onto the canvas: a website's
   page copied (WorkspaceCanvas pasteLink), from the + menu's Import › Clone a
   website. It goes as soon as it's sent; the canvas shows it coming. */
export default function ImportLink({ onImport, close }) {
  const [href, setHref] = useState('');
  const send = (e) => {
    e.preventDefault();
    const t = href.trim();
    if (!t) return;
    onImport(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : 'https://' + t);
    close();
  };
  return (
    <form className="lv-import-link" onSubmit={send}>
      <b>Clone a website</b>
      <small>
        A copy of its page in Fil: its words, pictures and layout, to change
      </small>
      <div className="lv-import-link-row">
        <input
          autoFocus
          type="url"
          className="input"
          placeholder="https://example.com"
          aria-label="The page’s address"
          value={href}
          onChange={(e) => setHref(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') close();
          }}
        />
        <button
          type="submit"
          className="btn btn-sm btn-primary"
          disabled={!href.trim()}
        >
          <Icon name="copy" />
          Clone
        </button>
      </div>
    </form>
  );
}
