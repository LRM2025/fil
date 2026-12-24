import { useState } from 'react';
import { plusRows, sayFirst, slashGroups } from './slashCommands.js';
import { mentionAt } from './mentions.js';
import { MentionMenu } from './MentionMenu.jsx';
import { LOGO } from '../data/icons.js';

/* What every chat box shares, so they follow one set of rules: the canvas
   chat's (ChatPanel.jsx) and the editors' agents' (Design, video, 3D and
   Slides). One + holds what goes with a message (pictures, a node to
   mention, a skill, a request's start); the pickers beside it are icons,
   their words in their tips; and the row makes room as the box narrows
   (container queries in workspace.css and design.css) instead of
   squeezing them. */

const LEVELS = ['low', 'medium', 'high'];

/** How much a reply thinks, drawn: three bars rising, as many lit as its
    level (Quick one, Balanced two, Thorough three). */
export function EffortBars({ v }) {
  const n = Math.max(0, LEVELS.indexOf(v)) + 1;
  return (
    <svg className="i lv-effort-bars" viewBox="0 0 16 16" aria-hidden="true">
      {[5, 8.5, 12].map((h, i) => (
        <rect
          key={h}
          x={1.5 + i * 5}
          y={14 - h}
          width={3}
          height={h}
          rx={1}
          fill="currentColor"
          opacity={i < n ? 1 : 0.28}
        />
      ))}
    </svg>
  );
}

/** The mark of who writes the replies, for a model chip: Claude's. */
export function ModelLogo() {
  return (
    <svg
      className="i"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d={LOGO.claude} />
    </svg>
  );
}

/** An effort menu from `efforts` ([v, label, sub] rows), each with its
    bars, `current` ticked. */
export const effortRows = (efforts, current) =>
  efforts.map(([v, label, sub]) => ({
    v,
    label,
    sub,
    on: v === current,
    icon: <EffortBars v={v} />,
  }));

/** The word for effort `v` in `efforts` ("Quick"). */
export const effortWordOf = (efforts, v) =>
  (efforts.find(([e]) => e === v) || efforts[0])[1];

/** The + menu's rows: `files` ({ label, disabled }) adds files or
    pictures, `mentions` (openMenu rows of { v: node id, … }, a heading
    left out) a node to mention, `extra` rows of the box's own, then the
    skills turned on and the requests (plusRows; `omit` the commands an
    agent can't do). Pick with plusPick. */
export function plusItems({
  files = null,
  mentions = null,
  extra = [],
  skills = [],
  omit = [],
} = {}) {
  const nodes =
    mentions && mentions.filter((x) => x.v != null && !x.h && !x.sep);
  return [
    ...(files
      ? [
          {
            v: 'files',
            label: files.label || 'Add files',
            sub: 'Or drop or paste them',
            icon: 'upload',
            disabled: !!files.disabled,
          },
        ]
      : []),
    ...(mentions
      ? [
          {
            label: 'Mention a node',
            icon: 'at',
            items: nodes.length
              ? nodes.map((x) => ({ ...x, v: 'node:' + x.v, node: x.v }))
              : [{ h: 'No nodes on this canvas yet' }],
          },
        ]
      : []),
    ...extra,
    ...plusRows({ skills, omit }),
  ];
}

/** What a pick from plusItems does: `files()` opens the picker,
    `mention(id)` mentions a node, `pick(it)` handles the box's own rows,
    and a skill or request writes its start before `text` (setText), the
    caret after it in `field`. */
export const plusPick =
  ({ files, mention, pick, text, setText, field }) =>
  (v, it) => {
    if (v === 'files') return files?.();
    if (it?.node) return mention?.(it.node);
    if (!it?.say) return pick?.(it);
    const value = sayFirst(text, it.say);
    setText(value);
    requestAnimationFrame(() => {
      const el = field?.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(value.length, value.length);
    });
  };

/** The "/" menu, as the canvas chat's and Claude Code's: typed at the start
    of a line in `field` (a textarea ref holding `text`), it lists the skills
    turned on and the requests (slashGroups; `omit` those a box can't do)
    and the acts in `can` ('model', 'effort', 'new'), done by `onAct`. Wire
    `look(el)` to the field's change and select, `close` to its blur, and
    `keyDown(e)` first in its keydown (true when it took the key); render
    `menu`. */
export function useSlash({
  field,
  text,
  setText,
  skills = [],
  can = [],
  omit = [],
  onAct = () => {},
}) {
  const [slash, setSlash] = useState(null);
  const groups = slash ? slashGroups(slash.query, { skills, can, omit }) : [];
  const items = groups.flatMap((g) => g.items);
  const look = (el) => {
    const m = mentionAt(el.value, el.selectionStart);
    const on =
      m?.trigger === '/' &&
      el.selectionStart === el.selectionEnd &&
      /(^|\n)$/.test(el.value.slice(0, m.start));
    setSlash((x) =>
      on
        ? {
            query: m.query,
            start: m.start,
            at: x?.start === m.start ? x.at : 0,
          }
        : null,
    );
  };
  const pick = (it) => {
    if (!it || !slash) return;
    const el = field.current;
    const caret = el?.selectionStart ?? text.length;
    setSlash(null);
    if (it.pick.say) {
      const value =
        text.slice(0, slash.start) + it.pick.say + text.slice(caret);
      setText(value);
      const at = slash.start + it.pick.say.length;
      requestAnimationFrame(() => field.current?.setSelectionRange(at, at));
      return;
    }
    setText(text.slice(0, slash.start) + text.slice(caret));
    onAct(it.pick.act);
  };
  const keyDown = (e) => {
    if (!slash || !items.length || e.nativeEvent?.isComposing) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = items.length;
      setSlash({
        ...slash,
        at: (slash.at + (e.key === 'ArrowDown' ? 1 : n - 1)) % n,
      });
      return true;
    }
    if (
      (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) ||
      e.key === 'Tab'
    ) {
      e.preventDefault();
      pick(items[Math.min(slash.at, items.length - 1)]);
      return true;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setSlash(null);
      return true;
    }
    return false;
  };
  const menu = slash && (
    <MentionMenu
      up
      field={field.current}
      groups={groups}
      active={Math.min(slash.at, Math.max(0, items.length - 1))}
      empty={`No skill or command called “${slash.query}”`}
      onPick={pick}
      onHover={(at) => setSlash((x) => x && { ...x, at })}
    />
  );
  return { look, keyDown, menu, close: () => setSlash(null) };
}
