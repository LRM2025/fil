import { Icon } from '../ui.jsx';
import { Section, Toggle } from './controls.jsx';
import { VIEW_LABELS } from './concept.js';

/* Part › Concept (the whole model's view): the picture the model should
   look like (concept.js). Pinned here or by the agent, it's kept with the
   model; its views are found in it, the agent sees the model beside each
   at every check, the view's corner shows it from the side they look from,
   and Compare shows the model beside it here with how alike they are. */

export default function ConceptSection({ concept, locked = false }) {
  const { now, choose, compare, comparing, remove, corner, setCorner, fresh } =
    concept;
  const r = now?.review;
  const alike = r?.views?.filter((v) => v.alike != null) || [];
  const mean = alike.length
    ? Math.round((alike.reduce((s, v) => s + v.alike, 0) / alike.length) * 100)
    : null;
  const summary = !now
    ? 'None'
    : now.loading
      ? 'Reading…'
      : now.error
        ? 'Couldn’t read it'
        : r && fresh && mean != null
          ? `${mean}% alike`
          : `${now.views.length} ${now.views.length === 1 ? 'view' : 'views'}`;
  return (
    <Section id="concept" title="Concept" summary={summary} open={!!now}>
      {!now ? (
        <>
          <p className="m3-note">
            Pin a picture of what it should look like, best a turnaround (front,
            side and back on a plain background). The agent checks the model
            against it from each side at every step, and the view’s corner shows
            it.
          </p>
          <div className="m3-acts">
            <button
              type="button"
              className="btn btn-sm"
              disabled={locked}
              onClick={(e) => choose(e.currentTarget)}
            >
              <Icon name="image" />
              Choose a picture…
            </button>
          </div>
        </>
      ) : (
        <>
          <dl className="m3-stats">
            <dt>Picture</dt>
            <dd title={now.name}>{now.name}</dd>
            <dt>Views</dt>
            <dd>
              {now.loading
                ? 'Finding them…'
                : now.error
                  ? '–'
                  : now.plain === false
                    ? 'One, no plain background'
                    : now.views.map((v) => VIEW_LABELS[v] || v).join(', ')}
            </dd>
          </dl>
          {now.error && <p className="m3-note">{now.error}</p>}
          {!now.loading && !now.error && (
            <>
              <Toggle
                label="Show in the view’s corner"
                on={corner}
                onFlip={setCorner}
                disabled={locked}
              />
              <div className="m3-acts">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={comparing}
                  onClick={compare}
                >
                  {comparing ? (
                    <span className="spin" />
                  ) : (
                    <Icon name="scan-eye" />
                  )}
                  {r ? 'Compare again' : 'Compare'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={locked}
                  onClick={(e) => choose(e.currentTarget)}
                >
                  Change…
                </button>
                <button
                  type="button"
                  className="fz-ib"
                  aria-label="Remove"
                  data-tip="Remove"
                  disabled={locked}
                  onClick={remove}
                >
                  <Icon name="trash" />
                </button>
              </div>
            </>
          )}
          {r && (
            <>
              {!fresh && (
                <p className="m3-note">
                  The model changed since: compare again.
                </p>
              )}
              <a
                className="m3-concept-review"
                href={r.url}
                target="_blank"
                rel="noreferrer"
                aria-label="Open the comparison"
              >
                <img
                  src={r.url}
                  alt="The concept’s views over the model’s, from the same sides"
                />
              </a>
              <ul className="m3-concept-lines">
                {r.views.map((v) => (
                  <li key={v.name}>
                    <b>
                      {VIEW_LABELS[v.name]}
                      {v.alike != null
                        ? ` · ${Math.round(v.alike * 100)}% alike`
                        : ' · by eye'}
                    </b>
                    {v.words.length > 0 && <small>{v.words.join('; ')}</small>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </Section>
  );
}
