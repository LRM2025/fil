import { useEffect, useRef, useState } from 'react';
import { Icon, useUI } from './ui.jsx';
import { ProviderMark } from './media.jsx';
import { KEY_PROVIDERS } from '../data/providerKeys.js';
import { readKeys, removeKey, saveKey, testKey } from './filKeys.js';

/* Settings › API keys: a row for each provider Fil works with, saying what
   its key turns on. A key is added in place, checked with its provider as
   it's saved where that's free, and from then on shows only its last four
   characters. Test, Replace and Remove sit beside it. A key kept in
   .env.local shows too, and one added here is used before it. */

const site = (url) => new URL(url).hostname.replace(/^www\./, '');

/** How a provider's key is doing, in a word or two. */
function stateOf(k, busy) {
  if (busy === 'test') return { says: 'Checking…' };
  if (k.ok === false) return { says: 'Not accepted', bad: true };
  if (k.ok) return { says: 'Works', good: true };
  return { says: k.from === 'env' ? 'From .env.local' : 'Saved' };
}

export default function KeySettings({ Group }) {
  const { toast, ask } = useUI();
  // Each provider's state, once read; null if it couldn't be.
  const [keys, setKeys] = useState(undefined);
  // The provider a key is being typed for, and what's going on at each.
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState({});
  // What a check said that isn't a yes or a no (the provider was down).
  const [said, setSaid] = useState({});
  const doing = (id, what) => setBusy((b) => ({ ...b, [id]: what }));
  useEffect(() => {
    let on = true;
    readKeys().then(
      (k) => on && setKeys(k),
      () => on && setKeys(null),
    );
    return () => {
      on = false;
    };
  }, []);

  const test = async (id) => {
    doing(id, 'test');
    setSaid((s) => ({ ...s, [id]: '' }));
    try {
      const r = await testKey(id);
      setKeys(r.keys);
      if (r.test.ok !== true) setSaid((s) => ({ ...s, [id]: r.test.says }));
    } catch (e) {
      toast(e.message, { bad: true });
    } finally {
      doing(id, null);
    }
  };
  /** Saves `key`, then checks it, where the provider has a free way to. */
  const save = async (p, key) => {
    const next = await saveKey(p.id, key);
    setKeys(next);
    setSaid((s) => ({ ...s, [p.id]: '' }));
    setOpen(null);
    if (next.find((k) => k.id === p.id)?.testable) test(p.id);
  };
  const remove = async (p, k) => {
    if (
      !(await ask({
        title: `Remove the ${p.name} key?`,
        text: `What it turns on stops until you add one again: ${p.does}. The key itself still works at ${p.name} until you delete it there.`,
        confirm: 'Remove key',
        danger: true,
      }))
    )
      return;
    doing(p.id, 'remove');
    try {
      setKeys(await removeKey(p.id));
      setSaid((s) => ({ ...s, [p.id]: '' }));
      toast(`${p.name} key ending in ${k.last4} removed`);
    } catch (e) {
      toast(e.message, { bad: true });
    } finally {
      doing(p.id, null);
    }
  };

  if (keys === null)
    return (
      <p className="lv-setx-note" role="alert">
        Your keys couldn’t be read. Check that Fil is still running, then open
        Settings again.
      </p>
    );
  const rows = (list) =>
    list.map((p) => {
      const k = keys?.find((x) => x.id === p.id);
      return (
        <KeyRow
          key={p.id}
          p={p}
          k={k}
          busy={busy[p.id]}
          said={said[p.id]}
          open={open === p.id}
          onOpen={() => setOpen(p.id)}
          onClose={() => setOpen(null)}
          onSave={(key) => save(p, key)}
          onTest={() => test(p.id)}
          onRemove={() => remove(p, k)}
        />
      );
    });
  return (
    <>
      <p className="lv-setx-note">
        <Icon name="lock" />
        <span>
          Keys stay on this computer, encrypted. Each is sent only to its own
          provider, who bills you directly.
        </span>
      </p>
      <Group title="Start with these">
        {rows(KEY_PROVIDERS.filter((p) => p.first))}
      </Group>
      <Group title="More providers">
        {rows(KEY_PROVIDERS.filter((p) => !p.first))}
      </Group>
    </>
  );
}

function KeyRow({
  p,
  k,
  busy,
  said,
  open,
  onOpen,
  onClose,
  onSave,
  onTest,
  onRemove,
}) {
  const s = k?.set ? stateOf(k, busy) : null;
  return (
    <div className="lv-apikey">
      <div className="lv-apikey-row">
        <span className="lv-apikey-mark" aria-hidden="true">
          <ProviderMark id={p.id} name={p.name} />
        </span>
        <span className="lv-apikey-what">
          <b>{p.name}</b>
          <small>{p.does}</small>
        </span>
        {s && (
          <span className="lv-apikey-is">
            <code
              aria-label={k.last4 ? `Key ending in ${k.last4}` : 'Key saved'}
            >
              ••••{k.last4 && ` ${k.last4}`}
            </code>
            <small
              className={s.bad ? 'is-bad' : s.good ? 'is-good' : ''}
              role="status"
            >
              {s.says}
            </small>
          </span>
        )}
        {k && !open && (
          <span className="lv-apikey-acts">
            {!k.set ? (
              <button
                type="button"
                className="btn btn-sm"
                aria-label={`Add ${p.name} key`}
                onClick={onOpen}
              >
                Add key
              </button>
            ) : (
              <>
                {k.testable && (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Test ${p.name} key`}
                    data-tip="Test"
                    disabled={!!busy}
                    onClick={onTest}
                  >
                    {busy === 'test' ? (
                      <span className="spin" />
                    ) : (
                      <Icon name="refresh" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Replace ${p.name} key`}
                  data-tip="Replace"
                  disabled={!!busy}
                  onClick={onOpen}
                >
                  <Icon name="pencil" />
                </button>
                {k.from === 'settings' && (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Remove ${p.name} key`}
                    data-tip="Remove"
                    disabled={!!busy}
                    onClick={onRemove}
                  >
                    <Icon name="trash" />
                  </button>
                )}
              </>
            )}
          </span>
        )}
      </div>
      {open && <KeyForm p={p} has={k?.set} save={onSave} cancel={onClose} />}
      {!open && k?.set && (k.ok === false || said) && (
        <p className="lv-apikey-said" role="status">
          {said || `${p.name} didn’t accept this key.`}{' '}
          {k.ok === false && `Copy it again from ${site(p.get)}, then Replace.`}
        </p>
      )}
    </div>
  );
}

/** A key typed or pasted for provider `p`, hidden as it's typed. It's read
    from the field only to be sent, and kept nowhere in the page. */
function KeyForm({ p, has, save, cancel }) {
  const field = useRef(null);
  const [any, setAny] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    const key = field.current.value.trim();
    if (!key || busy) return;
    setBusy(true);
    setError('');
    try {
      await save(key);
    } catch (err) {
      setError(err.message);
      setBusy(false);
      field.current?.focus();
    }
  };
  return (
    <form className="lv-apikey-form" onSubmit={submit} autoComplete="off">
      <div className="lv-apikey-field">
        <input
          ref={field}
          className="input"
          type="password"
          name="fil-provider-key"
          autoComplete="new-password"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          data-1p-ignore
          data-lpignore="true"
          data-bwignore
          aria-label={`${p.name} API key`}
          aria-describedby={`key-${p.id}`}
          aria-invalid={!!error}
          placeholder={has ? 'Paste the new key' : 'Paste your key'}
          autoFocus
          onChange={(e) => {
            setAny(!!e.target.value.trim());
            setError('');
          }}
          onKeyDown={(e) => {
            // Esc puts the field away, not the window.
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            e.nativeEvent.stopImmediatePropagation?.();
            cancel();
          }}
        />
        <button
          type="button"
          className="btn btn-sm"
          disabled={busy}
          onClick={cancel}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="btn btn-sm btn-primary"
          disabled={busy || !any}
        >
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
      <p
        className={'lv-apikey-said' + (error ? ' is-bad' : '')}
        id={`key-${p.id}`}
        role={error ? 'alert' : undefined}
      >
        {error || (
          <>
            Get one at{' '}
            <a href={p.get} target="_blank" rel="noreferrer noopener">
              {site(p.get)}
              <Icon name="external" />
            </a>
          </>
        )}
      </p>
    </form>
  );
}
