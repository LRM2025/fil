import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

/* A link pasted on the canvas brings what it points to. The browser fetches
   it itself when the site allows that; otherwise the studio asks the server
   to, here. Only public web addresses are fetched: every address a host
   resolves to is checked as the connection is made, and again after each
   redirect, so a link can't reach this server's own network. */

// The most a linked file may be.
export const LINK_MAX = 4 * 1024 * 1024;
const HOPS = 5;
const TIMEOUT = 15000;

const private4 = new net.BlockList();
for (const [a, p] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
])
  private4.addSubnet(a, p, 'ipv4');
// IPv6 global unicast, less documentation and the ranges that carry an
// IPv4 address inside them (Teredo, 6to4).
const global6 = new net.BlockList();
global6.addSubnet('2000::', 3, 'ipv6');
const tunnel6 = new net.BlockList();
for (const [a, p] of [
  ['2001::', 32],
  ['2001:db8::', 32],
  ['2002::', 16],
])
  tunnel6.addSubnet(a, p, 'ipv6');

/** Whether `ip` is a public address on the internet. */
export function publicIp(ip) {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) ip = mapped[1];
  const v = net.isIP(ip);
  if (v === 4) return !private4.check(ip, 'ipv4');
  if (v === 6) return global6.check(ip, 'ipv6') && !tunnel6.check(ip, 'ipv6');
  return false;
}

const refuse = (message) => Object.assign(new Error(message), { safe: true });

/** `value` as a URL the server may fetch: http or https, no login, the
    usual port, and not an address on a private network. */
export function linkUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw refuse('That isn’t a web address.');
  }
  if (!['http:', 'https:'].includes(url.protocol))
    throw refuse('Only http and https links can be added.');
  if (url.username || url.password || url.port)
    throw refuse('That link can’t be added.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) ? !publicIp(host) : !host.includes('.'))
    throw refuse('That link points to a private address.');
  return url;
}

// Resolves a host only to public addresses, as each connection is made.
function lookup(hostname, options, done) {
  dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return done(error);
    if (!addresses.length || !addresses.every((a) => publicIp(a.address)))
      return done(refuse('That link points to a private address.'));
    if (options.all) done(null, addresses);
    else done(null, addresses[0].address, addresses[0].family);
  });
}

function request(url, signal, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = (url.protocol === 'https:' ? https : http).get(
      url,
      {
        lookup,
        signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; Fil/1.0)',
          Accept: '*/*',
          ...headers,
        },
      },
      resolve,
    );
    req.on('error', reject);
  });
}

/** Link `value` opened to read as it comes (a video too large to hold),
    after its redirects, every hop held to public addresses as fetchLink's
    are: the response stream, with its `statusCode`, `headers` and the
    `url` it ended at. `range`: the bytes to ask for ('bytes=0-0'); `hops`:
    the most redirects. */
export async function openLink(value, { signal, range, hops = HOPS } = {}) {
  let url = linkUrl(value);
  for (let hop = 0; ; hop++) {
    const res = await request(url, signal, range ? { Range: range } : {});
    if ([301, 302, 303, 307, 308].includes(res.statusCode)) {
      res.resume();
      if (hop >= hops || !res.headers.location)
        throw refuse('That link redirects too many times.');
      url = linkUrl(new URL(res.headers.location, url).href);
      continue;
    }
    return Object.assign(res, { url: url.href });
  }
}

/** The file name a response's Content-Disposition gives, if any. */
export function dispositionName(header = '') {
  const star = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(header);
  if (star)
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ''));
    } catch {
      /* Falls back to the plain name. */
    }
  const plain = /filename\s*=\s*("([^"]*)"|[^;]+)/i.exec(header);
  return plain ? (plain[2] ?? plain[1]).trim() : '';
}

/** Whether a page with these response headers lets other sites show it in
    a frame: no X-Frame-Options, and no frame-ancestors but `*`. */
export function frameable(headers = {}) {
  if (String(headers['x-frame-options'] || '').trim()) return false;
  const policies = [headers['content-security-policy']].flat().join(',');
  const ancestors = [...policies.matchAll(/frame-ancestors\s+([^;,]*)/gi)];
  return ancestors.every((m) => /(^|\s)\*(\s|$)/.test(m[1].trim()));
}

/** Why a reply with `status` and `headers` from `host` can't be added: a
    site that turns apps away (Cloudflare's or Vercel's bot check, which
    no request of the server's gets past) says so and where it can be added
    from, rather than asking for a sign-in it doesn't need. */
export function refusalFor(status, headers = {}, host = '') {
  const site = String(host).replace(/^www\./, '') || 'That site';
  const checked =
    headers['cf-mitigated'] ||
    headers['x-vercel-mitigated'] ||
    ([403, 429, 503].includes(status) &&
      /cloudflare/i.test(String(headers.server || '')));
  if (checked)
    return `${site} turns away apps that read it, so it can’t be added from its link. Open it in your browser and add a picture of it instead.`;
  return status === 401 || status === 403
    ? 'That link needs a sign-in, so it can’t be added.'
    : status === 404
      ? 'Nothing was found at that link.'
      : `That link answered with an error (${status}).`;
}

/** Fetches `value`, following up to HOPS redirects, into { body, type,
    charset, name, url, attachment, frameable }: the bytes (at most `max`),
    the content type and its charset, the name the server gives the file,
    the address it ended at, whether it was sent as a download, and whether
    the page may be shown in a frame. With `cut`, a longer file is cut at
    `max` rather than refused, and with `pageOnly` only a web page's bytes
    are read (anything else comes back without them); `timeout` is in ms. */
export async function fetchLink(
  value,
  { max = LINK_MAX, cut = false, pageOnly = false, timeout = TIMEOUT } = {},
) {
  try {
    return await follow(linkUrl(value), AbortSignal.timeout(timeout), max, {
      cut,
      pageOnly,
    });
  } catch (e) {
    throw e.safe
      ? e
      : refuse(
          e.name === 'TimeoutError' || e.name === 'AbortError'
            ? 'That link took too long to answer.'
            : 'That link couldn’t be reached.',
        );
  }
}

async function follow(
  url,
  signal,
  max,
  { cut = false, pageOnly = false } = {},
) {
  for (let hop = 0; ; hop++) {
    const res = await request(url, signal);
    if ([301, 302, 303, 307, 308].includes(res.statusCode)) {
      res.resume();
      if (hop >= HOPS || !res.headers.location)
        throw refuse('That link redirects too many times.');
      url = linkUrl(new URL(res.headers.location, url).href);
      continue;
    }
    if (res.statusCode !== 200) {
      res.resume();
      throw refuse(refusalFor(res.statusCode, res.headers, url.hostname));
    }
    const tooLarge = () =>
      refuse(
        `That file is over ${max / 1048576} MB. Download it and drop it in instead.`,
      );
    const contentType = String(res.headers['content-type'] || '');
    const type = contentType.split(';')[0].trim().toLowerCase();
    const page = /^(text\/html|application\/xhtml\+xml)$/.test(type);
    if (!cut && Number(res.headers['content-length']) > max) {
      res.destroy();
      throw tooLarge();
    }
    const chunks = [];
    let size = 0;
    if (pageOnly && !page) res.destroy();
    else
      for await (const chunk of res) {
        size += chunk.length;
        if (size > max) {
          res.destroy();
          if (!cut) throw tooLarge();
          chunks.push(chunk.subarray(0, chunk.length - (size - max)));
          break;
        }
        chunks.push(chunk);
      }
    const disposition = res.headers['content-disposition'] || '';
    return {
      body: Buffer.concat(chunks),
      type,
      charset:
        (/charset\s*=\s*"?([\w-]+)/i.exec(contentType) ||
          [])[1]?.toLowerCase() || '',
      name: dispositionName(disposition),
      url: url.href,
      attachment: /^\s*attachment/i.test(disposition),
      frameable: frameable(res.headers),
    };
  }
}
