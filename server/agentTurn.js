/* One turn of Claude working with tools, as a canvas's chat
   (server/chat.js) and the editors' agents take it. Claude reads, calls Fil's tools, sees what each one
   answered and goes on, round after round, until it answers in words, or
   the turn runs out of rounds, time or budget and is told to answer with
   what it has. What the person who asked sent while it worked comes in at
   the next round (steering), after the tools' results.

   Each caller calls Claude its own way (`call`) and runs tools its own way
   (`run`), so this keeps only the loop they share. */

/** Runs one turn: `messages` so far, then rounds of `call({ messages,
    last })` (last: no more tools, answer now), each tool use run by
    `run(use)` to a tool_result's fields. `rounds` and `until` (a time) end
    it; `full()` true once its budget is spent: tools after that aren't
    run, but those `free(use)` says spend nothing (a read the caller
    answers itself), and the round after is its last. `steered()` gives what the
    person sent since (content blocks), `after(messages)` sees each round's
    messages, and `outOfRoom` is what Claude is told when there's no more
    room. Resolves to Claude's last
    message, the conversation with it and whether it was cut short. */
export async function toolTurn({
  call,
  messages,
  rounds,
  until,
  run,
  full = () => false,
  free = () => false,
  steered = null,
  after = null,
  seen = null,
  stopped = null,
  outOfRoom,
}) {
  let message = null;
  let cut = false;
  // Rounds that only ticked its checklist (todo_list) don't count; out of
  // budget, the next round answers, with no more tools.
  let round = 0;
  let spent = false;
  // Rounds that only called again what the round before did, with the same
  // input (stalled), and what that round called.
  let stalls = 0;
  let before = null;
  // Its work done (DONE_TOOL): the next round writes the reply.
  let finished = false;
  for (;;) {
    if (stopped && (await stopped()))
      throw Object.assign(new Error('stopped'), { stopped: true });
    const last =
      finished ||
      spent ||
      round >= rounds ||
      Date.now() > until ||
      stalls >= STALLS_MOST;
    if (last && !finished && !cut && Array.isArray(messages.at(-1).content)) {
      cut = true;
      messages = [
        ...messages.slice(0, -1),
        {
          ...messages.at(-1),
          content: [
            ...messages.at(-1).content,
            { type: 'text', text: outOfRoom },
          ],
        },
      ];
    }
    message = await call({ messages, last });
    messages = [...messages, { role: 'assistant', content: message.content }];
    // What it searched and read on the web (Anthropic runs those tools).
    seen?.(message);
    // The web's tools paused a long round: it goes on from where it was,
    // with nothing added.
    if (message.stop_reason === 'pause_turn' && !last) {
      round++;
      continue;
    }
    if (message.stop_reason !== 'tool_use' || last) break;
    const uses = message.content.filter((b) => b.type === 'tool_use');
    if (!uses.every((u) => u.name === TODO_TOOL.name)) round++;
    if (uses.some((u) => u.name === DONE_TOOL.name)) finished = true;
    // A call only to pass a turn (Sonnet 5.5 makes them with a JSON reply
    // still to write: the canvas read again and again) isn't
    // run: it's told to answer, and a second such round answers.
    const keys = uses
      .filter((u) => u.name !== TODO_TOOL.name && u.name !== DONE_TOOL.name)
      .map(callKey);
    const stalled =
      keys.length > 0 &&
      !!before &&
      keys.every((k) => before.has(k)) &&
      !uses.some(waits);
    before = new Set(keys);
    if (stalled) stalls++;
    // Out of what the turn holds: it says what it has.
    const over = full();
    const results = [];
    for (const use of uses)
      results.push({
        type: 'tool_result',
        tool_use_id: use.id,
        ...(use.name === DONE_TOOL.name
          ? { content: DONE_SAID }
          : over && !free(use)
            ? {
                content:
                  'Not run: this turn is out of budget. Say what you did and what’s left.',
              }
            : stalled && use.name !== TODO_TOOL.name
              ? { content: STALLED }
              : await run(use)),
      });
    if (steered) results.push(...(await steered()));
    if (over) {
      cut = spent = true;
      results.push({ type: 'text', text: outOfRoom });
    }
    messages = [...messages, { role: 'user', content: results }];
    after?.(messages);
  }
  return { message, messages, cut };
}

// Sonnet 5.5, with a JSON reply to write, ends its work with a call that
// does nothing (the canvas read again, a web search for "noop", forget on
// a note "none") and then says so in its reply: given this to
// call instead, it finds, installs and answers with nothing else (2 of 2
// real runs, against 0 of 3). It runs nothing; the round after it writes
// the reply, with no tools.
export const DONE_TOOL = {
  name: 'done',
  description:
    'Call this once the work you can do now is done, to write your reply next: it runs nothing, and the round after it has no tools. Call it alone, and never another tool just to end a round. A request that needs no tools, or whose last tool already did the work, can be answered at once instead.',
  input_schema: { type: 'object', properties: {}, additionalProperties: false },
};
const DONE_SAID = 'Write your reply now.';
// Rounds that only repeat the round before's calls a turn takes before it
// answers with no more tools, and what such a call is told instead.
export const STALLS_MOST = 2;
export const STALLED =
  'Not run: you called this in your last round with the same input, and nothing has changed since; its answer is above. Don’t call a tool to pass a turn: write your reply’s JSON now, or call a tool that does what’s still left.';
const callKey = (u) => `${u.name}:${JSON.stringify(u.input ?? {})}`;
// Calls that wait on something going on (a run, a render) may rightly be
// the same twice in a row.
const waits = (u) =>
  u.input?.wait === true ||
  ['check_node', 'check_takes', 'look'].includes(u.name);

/** A round's usage `u` (a message's), added to the turn's `used`: input,
    cached reads, cache writes (an hour's apart: they cost more), output,
    and web searches (each paid apart, WEB_SEARCH_USD). */
export function addUsage(used, u = {}) {
  const long = u.cache_creation?.ephemeral_1h_input_tokens || 0;
  used.searches =
    (used.searches || 0) + (u.server_tool_use?.web_search_requests || 0);
  used.input += u.input_tokens || 0;
  used.cached += u.cache_read_input_tokens || 0;
  used.cacheWrite += Math.max(0, (u.cache_creation_input_tokens || 0) - long);
  used.cacheWrite1h += long;
  used.output += u.output_tokens || 0;
  return used;
}

/** A turn's tokens `used` (addUsage's) as they count towards what the turn
    may spend: its cache writes for an hour are only the prefix every turn
    shares (Fil's tools, the chat's rules and the agent's brief), so they
    count as read from the cache, as every turn in the hour after reads
    them. The first turn after an hour without one writes them, about
    118,000 tokens, and would run no tools at all if they counted whole. What
    the turn really cost, those writes too, is what's kept as its cost. */
export const chargedTokens = (used) => ({
  ...used,
  cached: (used.cached || 0) + (used.cacheWrite1h || 0),
  cacheWrite1h: 0,
});

// The web, as Claude reads it: Anthropic's own search and
// fetch, run on its side. A search costs this much on top of its tokens; a
// fetch, only its tokens. A fetch reads only links already in the
// conversation (people's, a search's, a page's). The plain versions, not
// the ones that filter results with code: those run a loop on Anthropic's
// side that reads the whole request again at each step, and with Fil's
// tools that came to 660,000 tokens for one answer, against
// 220,000, nearly all from the cache, for the same answer here.
export const WEB_SEARCH_USD = 0.01;
export const SEARCH_TOOLS = [
  { type: 'web_search_20250305', name: 'web_search', max_uses: 3 },
  {
    type: 'web_fetch_20250910',
    name: 'web_fetch',
    max_uses: 3,
    max_content_tokens: 20000,
  },
];

/** Message `m`'s searches and pages read on the web, as steps: { tool,
    what }. */
export function webSteps(m) {
  return (
    (m?.content || [])
      .filter(
        (b) =>
          b.type === 'server_tool_use' &&
          (b.name === 'web_search' || b.name === 'web_fetch'),
      )
      // (A search only to pass a turn, as Sonnet 5.5 makes with a JSON reply
      // to write, isn't a step: "noop".)
      .filter(
        (b) =>
          !(
            b.name === 'web_search' &&
            PASS_SEARCH.test(String(b.input?.query || '').trim())
          ),
      )
      .map((b) => ({ tool: b.name, what: webWords(b.name, b.input || {}) }))
  );
}
/** What the web's tools answered in `messages` (a search's results, a
    page), for the links in it (agentReads.js see). */
export const webFound = (messages) =>
  messages.flatMap((m) =>
    Array.isArray(m?.content)
      ? m.content
          .filter(
            (b) =>
              b.type === 'web_search_tool_result' ||
              b.type === 'web_fetch_tool_result',
          )
          .map((b) => b.content)
      : [],
  );
const PASS_SEARCH =
  /^(?:no-?op|none|null|nothing|n\/a|test|pass|skip|done|ok|x|\.+|-+|)$/i;
/** What a web tool's doing, in a few words. */
export function webWords(name, a = {}) {
  if (name === 'web_search')
    return `Searching the web for “${String(a.query || '').slice(0, 60)}”`;
  let host = '';
  try {
    host = new URL(a.url).hostname.replace(/^www\./, '');
  } catch {
    host = 'a page';
  }
  return `Reading ${host}`;
}

/** The words of message `m` after its last web results: what it says once
    it has searched and read (its words before them were on the way). */
export function wordsAfterWeb(m) {
  const content = m?.content || [];
  let from = 0;
  content.forEach((b, k) => {
    if (
      b.type === 'web_search_tool_result' ||
      b.type === 'web_fetch_tool_result'
    )
      from = k + 1;
  });
  return content
    .slice(from)
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
}

// The steps of a request, as Claude plans and ticks them (Claude Code's
// to-do list): shown above its reply while it works and after
// (AgentTrail.jsx AgentTodo). Free, and nothing outside the chat changes.
export const TODO_MOST = 12;
export const TODO_TOOL = {
  name: 'todo_list',
  description:
    'Your plan for a request that takes several steps, as a checklist the person sees above your reply and watches you tick. Call it once you know the steps (each a few words, in order, at most 12), then again as one is done and the next starts, with the whole list each time: state "todo", "doing" (one at a time) or "done". Call it alongside the step\'s own tool in the same turn when you can. Skip it for a request of one or two steps.',
  input_schema: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        maxItems: TODO_MOST,
        items: {
          type: 'object',
          properties: {
            text: { type: 'string', maxLength: 100 },
            state: { type: 'string', enum: ['todo', 'doing', 'done'] },
          },
          required: ['text', 'state'],
        },
      },
    },
    required: ['items'],
  },
};
/** A to-do list as todo_list gave it, kept to what it allows; null when
    it isn't one. */
export function todoOf(input) {
  const list = Array.isArray(input?.items) ? input.items : null;
  if (!list) return null;
  return list
    .slice(0, TODO_MOST)
    .map((x) => ({
      text: String(x?.text || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 100),
      state: ['todo', 'doing', 'done'].includes(x?.state) ? x.state : 'todo',
    }))
    .filter((x) => x.text);
}
