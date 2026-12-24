import { Icon } from './ui.jsx';
import { MakerMark } from './media.jsx';
import { openKeys } from './filKeys.js';

/* A node's failed run in plain words (server/runFailures.js failureWords:
   "Google’s safety check blocked this picture", "Kling 3.0 isn’t available
   right now") and, where another model can get past it, a button that runs
   the closest one with the same prompt, references and settings: its name
   and price on the button are the confirmation, as on Generate. A request
   to change says what to change instead. `failure` is the node's
   info.failure; `price` the Try with button's cost, as text; `error` the
   run's own words when there's no failure to read. `compact` is the line
   under earlier results. */
export default function RunFailure({
  failure,
  error,
  price,
  editable,
  onTry,
  compact = false,
}) {
  const m = failure?.instead?.model;
  const button = m && (
    <button
      type="button"
      className={'btn lv-try' + (compact || failure?.key ? '' : ' btn-primary')}
      data-nrun=""
      disabled={!editable}
      onClick={(e) => {
        e.stopPropagation();
        onTry(m.id);
      }}
    >
      <MakerMark endpoint={m.endpoint} />
      Try with {m.name}
      {price && <span className="node-cost lv-price">{price}</span>}
    </button>
  );
  if (compact)
    return (
      <div className="lv-issue lv-run-fail-row">
        <Icon name="warn" />
        <span>
          Last run:{' '}
          {failure
            ? `${failure.title}. ${failure.cause === 'input' ? failure.detail : ''}`
            : error}
        </span>
        {button}
      </div>
    );
  return (
    <div className="lv-run-fail">
      <Icon name="warn" />
      <strong>{failure?.title || error}</strong>
      {failure?.detail && <span>{failure.detail}</span>}
      {failure?.said && <small>{failure.said}</small>}
      {failure?.key && (
        <button
          type="button"
          className="btn btn-primary"
          data-nrun=""
          onClick={(e) => {
            e.stopPropagation();
            openKeys();
          }}
        >
          <Icon name="key" />
          Replace key
        </button>
      )}
      {button}
    </div>
  );
}
