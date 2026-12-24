import { useState } from 'react';
import { Popover, Field, Label } from './designFields.jsx';
import {
  BREAKPOINT_DEFAULTS,
  EXTRA_DEFAULTS,
  cleanBreakpoints,
} from './cssValues.js';

/* The site's breakpoints' widths (cssValues.js withBreakpoints), from the
   Design tab's View menu, as Framer's custom breakpoints: how wide Tablet
   and Phone go up to, and two more to add: Large (a wide screen's own
   changes, from its width up) and Small phone (up to its width). Applied
   to every page of the site and its design system at once (or to the
   page, on its own), each media query at the old widths moved to the new;
   one taken away takes its changes with it. */
export default function BreakpointWidths({
  anchor,
  widths,
  site = false,
  onApply,
  onClose,
}) {
  const [tablet, setTablet] = useState(String(widths.tablet));
  const [phone, setPhone] = useState(String(widths.phone));
  const [large, setLarge] = useState(
    widths.large ? String(widths.large) : null,
  );
  const [small, setSmall] = useState(
    widths.small ? String(widths.small) : null,
  );
  const [busy, setBusy] = useState(false);
  const want = {
    tablet: Number(tablet),
    phone: Number(phone),
    ...(large != null ? { large: Number(large) } : {}),
    ...(small != null ? { small: Number(small) } : {}),
  };
  const check = cleanBreakpoints(want);
  const same =
    check.widths &&
    ['tablet', 'phone', 'large', 'small'].every(
      (k) => (check.widths[k] || null) === (widths[k] || null),
    );
  // Taking one away loses its changes: said before Apply.
  const losing = [
    widths.large && large == null ? 'Large' : null,
    widths.small && small == null ? 'Small phone' : null,
  ].filter(Boolean);
  const apply = async () => {
    if (!check.widths || same) return;
    setBusy(true);
    try {
      await onApply(check.widths);
      onClose();
    } finally {
      setBusy(false);
    }
  };
  const field = (label, value, set, col, tip) => (
    <Field
      prefix={label}
      tip={tip || `${label} goes up to`}
      col={col}
      numeric
      unit=""
      strip={false}
      suffix="px"
      step={1}
      min={280}
      max={3000}
      value={value}
      onChange={(v) => set(String(v).replace(/[^\d]/g, ''))}
    />
  );
  const extra = (label, value, set, start, tip) => (
    <div className="fz-bpw-extra" style={{ gridColumn: '1 / -1' }}>
      <button
        type="button"
        role="switch"
        className="switch"
        aria-checked={value != null}
        aria-label={label}
        disabled={busy}
        onClick={() => set(value != null ? null : String(start))}
      />
      <span>{label}</span>
      {value != null &&
        field(tip, value, set, null, `${label}: ${tip.toLowerCase()}`)}
    </div>
  );
  return (
    <Popover
      anchor={anchor}
      title="Breakpoint widths"
      onClose={onClose}
      width={300}
    >
      <div className="fz-popgrid">
        <Label>Up to</Label>
        {field('Tablet', tablet, setTablet, 'a')}
        {field('Phone', phone, setPhone, 'b')}
        <p className="fz-varnote">
          Desktop is wider than Tablet.{' '}
          {site
            ? 'Every page of the site and its design system move to these widths.'
            : 'This page moves to these widths.'}{' '}
          Their changes at each size come along.
        </p>
        <Label>More</Label>
        {extra(
          'Large',
          large,
          setLarge,
          Math.max(EXTRA_DEFAULTS.large, Number(tablet) + 201 || 0),
          'From',
        )}
        {extra(
          'Small phone',
          small,
          setSmall,
          Math.min(
            EXTRA_DEFAULTS.small,
            Number(phone) - 50 || EXTRA_DEFAULTS.small,
          ),
          'Up to',
        )}
        {check.error && <p className="fz-varnote fz-bad">{check.error}</p>}
        {losing.length > 0 && (
          <p className="fz-varnote fz-bad">{`${losing.join(' and ')}’s changes go with ${losing.length > 1 ? 'them' : 'it'}.`}</p>
        )}
        <div className="fz-bpw-btns" style={{ gridColumn: '1 / -1' }}>
          <button
            type="button"
            className="btn btn-sm btn-plain"
            disabled={busy}
            onClick={() => (
              setTablet(String(BREAKPOINT_DEFAULTS.tablet)),
              setPhone(String(BREAKPOINT_DEFAULTS.phone)),
              setLarge(null),
              setSmall(null)
            )}
          >
            Defaults
          </button>
          <span className="sp" />
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={busy || !check.widths || same}
            onClick={apply}
          >
            {busy ? 'Applying…' : 'Apply'}
          </button>
        </div>
      </div>
    </Popover>
  );
}
