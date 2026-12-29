import sharp from 'sharp';
import { keyFor } from './keys.js';

/* OpenAI-compatible chat completions on the page models' own APIs: Grok on
   xAI, MiniMax M4 and M3.1 Flash on MiniMax, Kimi K3.1 Pro and K3.2 Flash on Moonshot AI and
   Muse Wonder and Spark on Meta's Model API (server/code.js chatHtml writes the
   pages). The keys never leave the server (server/providers.js says which
   are set). */
export const CHAT_APIS = {
  xai: {
    name: 'xAI',
    url: 'https://api.x.ai/v1/chat/completions',
  },
  minimax: {
    name: 'MiniMax',
    url: 'https://api.minimax.io/v1/chat/completions',
  },
  moonshot: {
    name: 'Moonshot AI',
    url: 'https://api.moonshot.ai/v1/chat/completions',
  },
  meta: {
    name: 'Meta',
    url: 'https://api.meta.ai/v1/chat/completions',
  },
};

// MiniMax can answer 200 with an error in `base_resp`: its codes for a bad
// key, too many requests and an empty balance, as HTTP statuses.
const MINIMAX_STATUS = { 1004: 401, 1002: 429, 1039: 429, 1008: 402 };
/** The error a MiniMax `base_resp` reports, or null when it's fine. */
export function minimaxFailure(base) {
  const code = Number(base?.status_code);
  if (!code) return null;
  const msg =
    typeof base.status_msg === 'string' ? base.status_msg.slice(0, 160) : '';
  const e = new Error(
    `MiniMax rejected the request (${code})` + (msg ? `: ${msg}` : '.'),
  );
  // Its safety checks (1026 the input, 1027 the output) decline the page.
  if (code === 1026 || code === 1027)
    Object.assign(e, {
      message: 'MiniMax’s safety check declined this request.',
      safe: true,
    });
  e.status = MINIMAX_STATUS[code] || 400;
  return e;
}

/** Starts a streamed chat completion on `provider`'s API (CHAT_APIS) and
    returns the response once the API accepts it. */
export async function chatStream(provider, body, timeout = 14 * 60 * 1000) {
  const api = CHAT_APIS[provider];
  const response = await fetch(api.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${keyFor(provider)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
    redirect: 'error',
  });
  const type = response.headers.get('content-type') || '';
  if (response.ok && !/json/.test(type)) return response;
  const data = await response.json().catch(() => ({}));
  if (response.ok) {
    // A JSON answer to a stream is an error (MiniMax's base_resp).
    throw (
      minimaxFailure(data.base_resp) ||
      Object.assign(new Error(`${api.name} didn’t stream the page.`), {
        status: 502,
      })
    );
  }
  const raw = data.error?.message ?? data.error ?? data.message;
  const detail = typeof raw === 'string' ? raw.slice(0, 160) : '';
  const e = new Error(
    `${api.name} rejected the request (${response.status})` +
      (detail ? `: ${detail}` : '.'),
  );
  e.status = response.status;
  throw e;
}

// The longest side a reference image is sent at.
const IMAGE_SIDE = 2048;
/** A reference image as a data URL every chat API takes (Kimi takes no
    links, xAI only PNG and JPEG): a PNG when it has transparency, else a
    JPEG, at most IMAGE_SIDE px on its long side. */
export async function chatImage(url) {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(20000),
      redirect: 'error',
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const source = sharp(Buffer.from(await response.arrayBuffer()));
    const { hasAlpha } = await source.metadata();
    const fitted = source.rotate().resize({
      width: IMAGE_SIDE,
      height: IMAGE_SIDE,
      fit: 'inside',
      withoutEnlargement: true,
    });
    const bytes = hasAlpha
      ? await fitted.png().toBuffer()
      : await fitted.jpeg({ quality: 88 }).toBuffer();
    return `data:image/${hasAlpha ? 'png' : 'jpeg'};base64,${bytes.toString('base64')}`;
  } catch {
    throw Object.assign(new Error('A reference image couldn’t be read.'), {
      safe: true,
    });
  }
}

/** Server-sent events from a streaming response, parsed. */
export async function* sseEvents(body) {
  const decoder = new TextDecoder();
  let buf = '';
  for await (const chunk of body) {
    buf = (buf + decoder.decode(chunk, { stream: true })).replace(
      /\r\n?/g,
      '\n',
    );
    let end;
    while ((end = buf.indexOf('\n\n')) >= 0) {
      const data = buf
        .slice(0, end)
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n');
      buf = buf.slice(end + 2);
      if (!data || data === '[DONE]') continue;
      try {
        yield JSON.parse(data);
      } catch {
        /* not JSON: skip it */
      }
    }
  }
}
