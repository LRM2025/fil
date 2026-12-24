import { Icon } from '../ui.jsx';
import { Pick, Section, Toggle } from './controls.jsx';
import { PRINT_HEIGHTS, PRINTERS } from './formats.js';
import { printLines } from './printCheck.js';

/* Part › Printing (the whole model's view): is it ready to print, at the
   height and on the printer picked (printCheck.js)? What it found, a line
   each kind in its mark's colour, marked on the model while Show on the
   model is on, and an STL at that height from here. A change to the model
   since makes the check old: it says so, its marks gone (ModelEditor). */

const HEIGHTS = Object.fromEntries(
  PRINT_HEIGHTS.map((h) => [h, `${h / 10} cm tall`]),
);
const KINDS = Object.fromEntries(
  Object.entries(PRINTERS).map(([k, x]) => [
    k,
    `${x.label}, walls from ${x.wall} mm`,
  ]),
);

export default function PrintSection({ print, locked = false }) {
  const {
    height,
    setHeight,
    printer,
    setPrinter,
    busy,
    result,
    fresh,
    shown,
    setShown,
    run,
    download,
    exporting,
    reveal,
  } = print;
  const r = fresh ? result : null;
  const lines = printLines(r);
  const found = lines.filter((x) => x.count).length;
  const summary = !r
    ? 'Not checked'
    : r.empty
      ? 'Nothing to print'
      : r.ok
        ? 'Ready'
        : `${found} to fix`;
  return (
    <Section
      id="print"
      title="Printing"
      summary={busy ? 'Checking…' : summary}
      open={false}
      reveal={reveal}
    >
      <Pick
        label="Height"
        value={String(height)}
        options={HEIGHTS}
        onPick={(v) => setHeight(Number(v))}
        disabled={busy}
      />
      <Pick
        label="Printer"
        value={printer}
        options={KINDS}
        onPick={setPrinter}
        disabled={busy}
      />
      <div className="m3-acts">
        <button
          type="button"
          className="btn btn-sm"
          disabled={busy || locked}
          onClick={run}
        >
          {busy ? <span className="spin" /> : <Icon name="search" />}
          {r ? 'Check again' : 'Check for printing'}
        </button>
      </div>
      {result && !fresh && (
        <p className="m3-note">
          The model changed since it was checked: check it again.
        </p>
      )}
      {r?.empty && (
        <p className="m3-note">No part shows, so there’s nothing to print.</p>
      )}
      {r && !r.empty && (
        <>
          <dl className="m3-stats">
            <dt>Size</dt>
            <dd>
              {r.size[0]} × {r.size[1]} × {r.size[2]} mm
            </dd>
            <dt>Material</dt>
            <dd>
              {r.volume != null
                ? `About ${r.volume} cm³`
                : 'Not closed: unknown'}
            </dd>
          </dl>
          <ul className="m3-print">
            {lines.map((x) => (
              <li key={x.kind} className={x.count ? 'is-bad' : ''}>
                <i style={{ '--c': x.color }} />
                <span>
                  <b>{x.label}</b>
                  <small>{x.words}</small>
                </span>
              </li>
            ))}
          </ul>
          {found > 0 && (
            <Toggle label="Show on the model" on={shown} onFlip={setShown} />
          )}
          <p className="m3-note">
            {r.ok
              ? 'Ready to print: closed, facing out, thick enough, and every part reaches the bed.'
              : 'A slicer may still print it, guessing where it’s open or thin: fix what’s marked for a print that comes out as it looks.'}
          </p>
          <div className="m3-acts">
            <button
              type="button"
              className="btn btn-sm"
              disabled={!!exporting}
              onClick={download}
            >
              {exporting === 'print' ? (
                <span className="spin" />
              ) : (
                <Icon name="download" />
              )}
              Download STL, {height / 10} cm
            </button>
          </div>
        </>
      )}
    </Section>
  );
}
