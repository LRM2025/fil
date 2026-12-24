/* The MCP transport: JSON-RPC 2.0 over Streamable HTTP, stateless. Each POST
   carries one message and gets one JSON answer (a notification gets 202),
   so it runs in a plain function with no stream to keep open. The session
   id only remembers which client connected (Claude Code, Codex…), so what
   it makes on a canvas can say who made it. */
import { redactError } from './keys.js';
import { toolMeta } from './mcpUi.js';

export const PROTOCOLS = [
  '2025-11-25',
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
];
export const SERVER = {
  name: 'fil',
  title: 'Fil',
  version: '1.0.0',
};

const CLIENT_NAMES = [
  [/claude[-\s]?code/i, 'Claude Code'],
  [/claude/i, 'Claude'],
  [/codex/i, 'Codex'],
  [/chatgpt|openai/i, 'ChatGPT'],
  [/cursor/i, 'Cursor'],
  [/windsurf|codeium/i, 'Windsurf'],
  [/vscode|visual studio code|copilot/i, 'VS Code'],
  [/gemini/i, 'Gemini CLI'],
];
/** A client's display name from its `clientInfo.name`. */
export function clientLabel(name) {
  const s = String(name || '').slice(0, 60);
  for (const [re, label] of CLIENT_NAMES) if (re.test(s)) return label;
  return s.replace(/[^\w .-]/g, '').trim() || 'Agent';
}
/** A session id that carries the client's name; nothing secret is in it. */
export const sessionFor = (clientInfo) =>
  Buffer.from(
    JSON.stringify({
      c: clientLabel(clientInfo?.name),
      n: crypto.randomUUID().slice(0, 8),
    }),
  ).toString('base64url');
export function clientOf(session) {
  try {
    const c = JSON.parse(Buffer.from(session, 'base64url').toString()).c;
    return typeof c === 'string' && c.length <= 60 ? c : 'Agent';
  } catch {
    return 'Agent';
  }
}

export const rpcResult = (id, result) => ({ jsonrpc: '2.0', id, result });
export const rpcError = (id, code, message, data) => ({
  jsonrpc: '2.0',
  id: id ?? null,
  error: { code, message, ...(data ? { data } : {}) },
});

/** A tool error the agent reads and can act on, rather than a protocol one. */
export class ToolError extends Error {
  constructor(message, extra) {
    super(message);
    this.toolError = true;
    this.extra = extra;
  }
}

/** A tool's result: the text the agent reads, with every id it needs, and
    any pictures it should see. Clients differ in which of text and
    structured content they hand the model, so only text is sent; `data`
    stays on the object (not serialised) for tests. */
export function toolResult(text, data, images = []) {
  const result = {
    content: [
      { type: 'text', text },
      ...images.map((img) => ({
        type: 'image',
        data: img.data,
        mimeType: img.mimeType,
      })),
    ],
  };
  if (data) Object.defineProperty(result, 'data', { value: data });
  return result;
}

/** The JSON Schema a tool's inputs are checked against, kept small: types,
    required keys, enums, string lengths and number ranges. */
export function checkArgs(schema, args) {
  if (args == null) args = {};
  if (typeof args !== 'object' || Array.isArray(args))
    throw new ToolError('Arguments must be an object.');
  for (const key of schema.required || [])
    if (args[key] == null || args[key] === '')
      throw new ToolError(`“${key}” is required.`);
  for (const [key, value] of Object.entries(args)) {
    const rule = schema.properties?.[key];
    if (!rule) throw new ToolError(`Unknown argument “${key}”.`);
    if (value == null) continue;
    checkValue(rule, value, key);
  }
  return args;
}
function checkValue(rule, value, key) {
  const types = [].concat(rule.type || []);
  const is = {
    string: typeof value === 'string',
    integer: Number.isInteger(value),
    number: typeof value === 'number' && Number.isFinite(value),
    boolean: typeof value === 'boolean',
    array: Array.isArray(value),
    object: typeof value === 'object' && !Array.isArray(value),
  };
  if (types.length && !types.some((t) => is[t]))
    throw new ToolError(`“${key}” must be ${types.join(' or ')}.`);
  if (rule.enum && !rule.enum.includes(value))
    throw new ToolError(`“${key}” must be one of: ${rule.enum.join(', ')}.`);
  if (typeof value === 'string') {
    if (rule.maxLength && value.length > rule.maxLength)
      throw new ToolError(
        `“${key}” is longer than ${rule.maxLength} characters.`,
      );
    if (rule.pattern && !new RegExp(rule.pattern).test(value))
      throw new ToolError(`“${key}” isn’t valid.`);
  }
  if (typeof value === 'number') {
    if (rule.minimum != null && value < rule.minimum)
      throw new ToolError(`“${key}” must be at least ${rule.minimum}.`);
    if (rule.maximum != null && value > rule.maximum)
      throw new ToolError(`“${key}” must be at most ${rule.maximum}.`);
  }
  if (Array.isArray(value)) {
    if (rule.maxItems != null && value.length > rule.maxItems)
      throw new ToolError(`“${key}” takes at most ${rule.maxItems} items.`);
    if (rule.minItems != null && value.length < rule.minItems)
      throw new ToolError(`“${key}” needs at least ${rule.minItems} items.`);
    if (rule.items)
      value.forEach((v, i) => checkValue(rule.items, v, `${key}[${i}]`));
  }
  // An object's own fields: each one it needs there (null is a value), of
  // its type, and none it doesn't take.
  if (
    is.object &&
    (rule.properties ||
      rule.required ||
      typeof rule.additionalProperties === 'object')
  ) {
    for (const k of rule.required || [])
      if (!(k in value)) throw new ToolError(`“${key}.${k}” is required.`);
    for (const [k, v] of Object.entries(value)) {
      const sub =
        rule.properties?.[k] ??
        (typeof rule.additionalProperties === 'object'
          ? rule.additionalProperties
          : null);
      if (!sub) {
        if (rule.additionalProperties === false)
          throw new ToolError(`Unknown field “${key}.${k}”.`);
        continue;
      }
      if (v != null) checkValue(sub, v, `${key}.${k}`);
    }
  }
}

// Every tool works as the person who connected it (server/mcpAuth.js).
const SIGNED_IN = [{ type: 'oauth2', scopes: ['fil'] }];

/** Answers one JSON-RPC message. `tools` are { name, title, description,
    inputSchema, annotations, run(ctx, args) }; `context()` is called only
    for a tool call, so listing tools needs no database. */
export async function answer(
  message,
  { tools, instructions, context, session },
) {
  const { id, method, params } = message || {};
  if (message?.jsonrpc !== '2.0' || typeof method !== 'string')
    return rpcError(id, -32600, 'Invalid Request');
  const notification = id === undefined;
  if (notification) return null;
  if (method === 'initialize') {
    const asked = params?.protocolVersion;
    return rpcResult(id, {
      protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
      capabilities: { tools: { listChanged: false }, resources: {} },
      serverInfo: SERVER,
      instructions,
    });
  }
  if (method === 'ping') return rpcResult(id, {});
  if (method === 'tools/list')
    return rpcResult(id, {
      tools: tools.map(
        ({ name, title, description, inputSchema, annotations }) => {
          const meta = toolMeta(name);
          return {
            name,
            title,
            description,
            inputSchema,
            annotations: { title, ...annotations },
            securitySchemes: SIGNED_IN,
            _meta: { ...meta, securitySchemes: SIGNED_IN },
          };
        },
      ),
    });
  if (method === 'resources/list') return rpcResult(id, { resources: [] });
  if (method === 'resources/read')
    return rpcError(id, -32002, 'Resource not found', { uri: params?.uri });
  if (method === 'resources/templates/list')
    return rpcResult(id, { resourceTemplates: [] });
  if (method === 'prompts/list') return rpcResult(id, { prompts: [] });
  if (method === 'tools/call') {
    const tool = tools.find((t) => t.name === params?.name);
    if (!tool) return rpcError(id, -32602, `Unknown tool: ${params?.name}`);
    try {
      const args = checkArgs(tool.inputSchema, params.arguments);
      const ctx = await context();
      const result = await tool.run(ctx, args, { session });
      return rpcResult(id, result);
    } catch (e) {
      if (e?.toolError)
        return rpcResult(id, {
          isError: true,
          content: [{ type: 'text', text: e.message }],
        });
      if (e?.status === 401) throw e;
      console.error('MCP tool failed', tool.name, e?.message);
      return rpcResult(id, {
        isError: true,
        content: [
          {
            type: 'text',
            text: safeMessage(e),
          },
        ],
      });
    }
  }
  return rpcError(id, -32601, `Method not found: ${method}`);
}

/** The message of an error that is safe to show (the same rule the studio
    API uses), or a generic one. */
export function safeMessage(e) {
  return e?.safe ||
    /quote|request conflict|Editor access|prompt|medium|rejected the request|Output host|output|media|download|Generated file|reference|takes up to|can't use|can’t|not available|GLB|HTML|upscale|4K|variation|planned|review|canvas|node|model/i.test(
      e?.message || '',
    )
    ? redactError(e.message)
    : 'That couldn’t be done. Please try again.';
}
