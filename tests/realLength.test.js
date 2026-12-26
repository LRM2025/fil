import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  countLength,
  isoCounts,
  lengthIn,
  lengthOfBytes,
  realMs,
  soundSeconds,
  storedFrames,
  withRealLengths,
} from '../server/realLength.js';
import { sniffMedia } from '../server/mediaFiles.js';
import { mp3Of, mp4Of, partOf, wavOf } from './mediaBytes.js';
import { HONEST, media, ODD } from './oddMedia.js';

/* What's priced by the second goes by what the file holds, whatever its
   header says. */

const about = (a, b) => assert.ok(Math.abs(a - b) < 0.5, `${a} is about ${b}`);

test('a sound is as long as what it holds, whatever its header says', () => {
  const short = mp3Of(1048, { says: 14 });
  about(sniffMedia(short).duration, 1);
  about(soundSeconds(short), 1048);
  about(soundSeconds(mp3Of(9.2)), 9.2);
  // Junk between its frames doesn't end the count: players look past it.
  about(
    soundSeconds(Buffer.concat([mp3Of(5), Buffer.alloc(300), mp3Of(60)])),
    65,
  );
  about(soundSeconds(wavOf(20, { byteRate: 8_000_000 })), 20);
  about(soundSeconds(mp4Of(1, { frames: 7813, rate: 8000 })), 1000);
  // A header that says longer is believed.
  about(soundSeconds(mp4Of(30, { frames: 10, rate: 8000 })), 30);
});

test('one that can’t be counted has no length, so it isn’t priced', () => {
  const flac = Buffer.alloc(4096);
  flac.write('fLaC', 0, 'latin1');
  flac.set([0, 0, 0, 34], 4);
  flac.set([0x0a, 0xc4, 0x42, 0xf0, 0, 0, 0xac, 0x44], 18);
  assert.equal(sniffMedia(flac).kind, 'audio');
  assert.equal(soundSeconds(flac), null);
  assert.equal(soundSeconds(Buffer.from('not a sound')), null);
  assert.equal(soundSeconds(null), null);
});

test('a video’s frames are counted, in its index and its fragments', () => {
  const [track] = isoCounts(mp4Of(1, { frames: 240000 }));
  assert.equal(track.kind, 'vide');
  assert.equal(track.count, 240000);
  assert.deepEqual(isoCounts(Buffer.from('nothing here')), []);
});

const store = (files) => {
  const was = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = files[String(url).replace('https://storage.test/', '')];
    if (!body) throw new Error('storage isn’t answering');
    return partOf(body, init);
  };
  return {
    admin: {
      storage: {
        from: () => ({
          createSignedUrl: async (p) => ({
            data: { signedUrl: `https://storage.test/${p}` },
          }),
        }),
      },
    },
    done: () => (globalThis.fetch = was),
  };
};

test('a library row’s length gives way to its file’s, and stands where they agree or storage is away', async () => {
  const s = store({
    'a/short.mp3': mp3Of(600, { says: 14 }),
    'a/true.wav': wavOf(20),
    'a/clip.mp4': mp4Of(90),
  });
  try {
    const row = (storage_path, kind, duration_ms) => ({
      id: storage_path,
      kind,
      storage_path,
      duration_ms,
    });
    const rows = [
      row('a/short.mp3', 'audio', 1),
      row('a/true.wav', 'audio', 19950),
      row('a/clip.mp4', 'video', 1000),
      row('a/away.mp3', 'audio', 5000),
      { id: 'p', kind: 'image', storage_path: 'a/p.png' },
    ];
    await withRealLengths(s.admin, rows);
    assert.deepEqual(
      rows.map((r) => r.duration_ms && Math.round(r.duration_ms / 100) / 10),
      [600, 20, 90, 5, undefined],
    );
    assert.equal(rows[1].duration_ms, 19950);
    assert.deepEqual(await withRealLengths(s.admin, null), []);
  } finally {
    s.done();
  }
});

test('a run billed by the second counts its sound, or says what to do', async () => {
  const s = store({
    'b/short.mp3': mp3Of(600, { says: 14 }),
    'b/odd.ogg': Buffer.from('OggS, but not really'),
  });
  try {
    const a = await countLength(s.admin, {
      kind: 'audio',
      storage_path: 'b/short.mp3',
      duration_ms: 1000,
    });
    about(a.duration_ms / 1000, 600);
    await assert.rejects(
      countLength(s.admin, {
        kind: 'audio',
        storage_path: 'b/odd.ogg',
        duration_ms: 1000,
      }),
      { status: 400, message: /Save it as an MP3, WAV or M4A/ },
    );
    await assert.rejects(
      countLength(s.admin, {
        kind: 'audio',
        storage_path: 'b/away.mp3',
        duration_ms: 1000,
      }),
      { status: 502, message: /Try again in a moment/ },
    );
  } finally {
    s.done();
  }
});

/* Files whose headers and contents say different things: what plays is what
   counts. */
const id3 = (version, size, extra = []) => {
  const b = Buffer.alloc(10 + size);
  b.write('ID3', 0, 'latin1');
  b.set(
    [
      version,
      0,
      0,
      (size >> 21) & 127,
      (size >> 14) & 127,
      (size >> 7) & 127,
      size & 127,
    ],
    3,
  );
  b.set(extra, 10);
  return b;
};
/** A WAV of `data` whose extensible kind is `kind` (and `tail`, the rest of
    its name). */
function extensible(
  kind,
  data,
  {
    rate = 48000,
    channels = 2,
    bits = 24,
    tail = '000000001000800000aa00389b71',
  } = {},
) {
  const fmt = Buffer.alloc(48);
  fmt.write('fmt ', 0, 'latin1');
  fmt.writeUInt32LE(40, 4);
  fmt.writeUInt16LE(0xfffe, 8);
  fmt.writeUInt16LE(channels, 10);
  fmt.writeUInt32LE(rate, 12);
  fmt.writeUInt32LE((rate * channels * bits) / 8, 16);
  fmt.writeUInt16LE((channels * bits) / 8, 20);
  fmt.writeUInt16LE(bits, 22);
  fmt.writeUInt16LE(22, 24);
  fmt.writeUInt16LE(bits, 26);
  fmt.writeUInt16LE(kind, 32);
  Buffer.from(tail, 'hex').copy(fmt, 34);
  const head = Buffer.alloc(8);
  head.write('data', 0, 'latin1');
  head.writeUInt32LE(data.length, 4);
  const riff = Buffer.alloc(12);
  riff.write('RIFF', 0, 'latin1');
  riff.writeUInt32LE(4 + fmt.length + 8 + data.length, 4);
  riff.write('WAVE', 8, 'latin1');
  return Buffer.concat([riff, fmt, head, data]);
}
const kid = (type, ...parts) => {
  const body = Buffer.concat(parts);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length + 8);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, body]);
};
const u32 = (...n) =>
  Buffer.from(
    n.flatMap((v) => [v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255]),
  );
/** `file` with its index changed: `change(type, body)` answers what goes in
    a box's place, or nothing to leave it. */
function reindexed(file, change) {
  const inside = (b) => {
    const out = [];
    for (let p = 0; p + 8 <= b.length; ) {
      const size = b.readUInt32BE(p),
        type = b.toString('latin1', p + 4, p + 8),
        body = b.subarray(p + 8, p + size);
      out.push(
        change(type, body) ||
          (['moov', 'trak', 'mdia', 'minf', 'stbl'].includes(type)
            ? kid(type, inside(body))
            : kid(type, body)),
      );
      p += size;
    }
    return Buffer.concat(out);
  };
  return inside(file);
}

test('a sound hidden in a tag no player knows is counted, and album art isn’t', () => {
  const real = mp3Of(600);
  // "ID3" of version 255, said to be as long as nearly the whole file.
  const tag = Buffer.concat([
    Buffer.from('ID3'),
    Buffer.from([0xff, 0xff, 0]),
    id3(4, real.length - 720).subarray(6, 10),
  ]);
  about(soundSeconds(Buffer.concat([tag, real])), 600);
  // A size no tag may write (its top bits set).
  const odd = id3(4, 0);
  odd.set([0xff, 0xff, 0xff, 0xff], 6);
  about(soundSeconds(Buffer.concat([odd, real])), 600);
  // The tags there are, with a picture in them (whose bytes can look like a
  // frame's), before the sound, one after another too.
  const art = [0xff, 0xd8, 0xff, 0xe3, 0x18, 0xc0];
  for (const v of [2, 3, 4])
    about(soundSeconds(Buffer.concat([id3(v, 90000, art), real])), 600);
  about(
    soundSeconds(Buffer.concat([id3(3, 500), id3(4, 90000, art), real])),
    600,
  );
});

test('a WAV is counted when it’s plain samples, an extensible one too, and has no length when it isn’t', () => {
  about(soundSeconds(extensible(1, Buffer.alloc(48000 * 6 * 5))), 5);
  about(
    soundSeconds(extensible(3, Buffer.alloc(48000 * 8 * 5), { bits: 32 })),
    5,
  );
  // An MP3 in it (kind 0x55), or a kind that only looks plain.
  assert.equal(soundSeconds(extensible(0x55, mp3Of(600))), null);
  assert.equal(
    soundSeconds(
      extensible(1, mp3Of(600), { tail: 'ffffffffffffffffffffffffffff' }),
    ),
    null,
  );
  // Said twice what a sample is.
  const twice = wavOf(20);
  assert.equal(
    soundSeconds(
      Buffer.concat([
        twice.subarray(0, 36),
        twice.subarray(12, 36),
        twice.subarray(36),
      ]),
    ),
    null,
  );
  // (A frame said to be larger than its samples: the smaller plays longer.)
  const wide = wavOf(20);
  wide.writeUInt16LE(8000, 32);
  about(soundSeconds(wide), 20);
});

test('an MP4 is as long as the longest it says, its frames as many as it plays, and has no length when it says two things', async () => {
  const film = mp4Of(600);
  const says = (seconds) =>
    reindexed(film, (type, body) => {
      if (type !== 'mvhd') return null;
      const b = Buffer.from(body);
      b.writeUInt32BE(seconds * 1000, 16);
      return kid('mvhd', b);
    });
  const edits = (body, ...list) =>
    reindexed(
      body,
      (type, b) =>
        type === 'trak' &&
        kid(
          'trak',
          b.subarray(0, 92),
          kid('edts', kid('elst', u32(0, list.length, ...list.flat()))),
          b.subarray(92),
        ),
    );
  const s = store({
    'a/header.mp4': says(1),
    'a/tables.mp4': reindexed(
      film,
      (type, body) =>
        type === 'stsz' &&
        Buffer.concat([kid('stsz', u32(0, 100, 30)), kid('stsz', body)]),
    ),
    'a/again.mp4': edits(
      mp4Of(1),
      ...Array.from({ length: 600 }, () => [1000, 0, 0x10000]),
    ),
    // As phones and editors write them: from a moment in, and after a wait.
    'a/phone.mp4': edits(mp4Of(20), [20000, 33, 0x10000]),
    'a/wait.mp4': edits(mp4Of(20), [100, -1, 0x10000], [20000, 0, 0x10000]),
  });
  const ms = (p) => realMs(s.admin, { storage_path: p, kind: 'video' });
  try {
    assert.equal(await ms('a/header.mp4'), 600000);
    assert.equal(await storedFrames(s.admin, 'a/header.mp4'), 18000);
    assert.equal(await ms('a/tables.mp4'), null);
    assert.equal(await storedFrames(s.admin, 'a/tables.mp4'), null);
    assert.equal(await ms('a/again.mp4'), 600000);
    assert.equal(await storedFrames(s.admin, 'a/again.mp4'), 18000);
    assert.equal(await ms('a/phone.mp4'), 20000);
    assert.equal(await storedFrames(s.admin, 'a/phone.mp4'), 600);
    assert.equal(await ms('a/wait.mp4'), 20100);
    assert.equal(await storedFrames(s.admin, 'a/wait.mp4'), 600);
    // For a price, what its row says doesn't stand in for what can't be told.
    const [row] = await withRealLengths(s.admin, [
      { kind: 'video', storage_path: 'a/tables.mp4', duration_ms: 1000 },
    ]);
    assert.equal(row.duration_ms, null);
  } finally {
    s.done();
  }
});

test('a file storage doesn’t give is neither priced as made up nor refused for good', async () => {
  // (No link to it, as when storage is having a moment.)
  const admin = {
    storage: {
      from: () => ({
        createSignedUrl: async () => ({
          data: null,
          error: { message: 'timed out' },
        }),
      }),
    },
  };
  const [row] = await withRealLengths(admin, [
    { kind: 'audio', storage_path: 'a/true.wav', duration_ms: 20000 },
  ]);
  assert.equal(row.duration_ms, 20000);
  await assert.rejects(
    countLength(admin, {
      kind: 'audio',
      storage_path: 'a/true.wav',
      duration_ms: 20000,
    }),
    (e) => e.status === 502 && /Try again in a moment/.test(e.message),
  );
});

test('ordinary recordings read as long as they are', async () => {
  // Each made by a browser, a phone's or a common encoder, 1.25 to 4 s, with
  // what ffprobe says of it (a WebM as recorded says no length: what it plays).
  const LONG = {
    'clip.mov': 1.5,
    'clip.mp4': 1.5,
    'clip.webm': 1.5,
    'rec.mp4': 1.7,
    'rec.webm': 1.5,
    'talk.mp4': 4,
    'tone-plain.mp3': 1.33,
    'tone.aac': 1.34,
    'tone.flac': 1.25,
    'tone.m4a': 1.25,
    'tone.mp3': 1.25,
    'tone.ogg': 1.25,
    'tone.opus': 1.26,
    'tone.wav': 1.25,
    'tone.weba': 1.26,
  };
  const files = Object.fromEntries(
    Object.keys(LONG).map((f) => [
      `a/${f}`,
      readFileSync(new URL(`./fixtures/media/${f}`, import.meta.url)),
    ]),
  );
  const s = store(files);
  try {
    for (const [f, seconds] of Object.entries(LONG)) {
      const ms = await realMs(
        s.admin,
        { storage_path: `a/${f}`, kind: 'video' },
        { sound: true },
      );
      // Never less, and by no more than the silence an encoder adds.
      assert.ok(
        ms >= seconds * 1000 - 10 && ms <= seconds * 1000 + 130,
        `${f}: ${ms} ms of ${seconds} s`,
      );
    }
  } finally {
    s.done();
  }
});

test('another file put at the same path is measured again', async () => {
  const files = { 'a/one.wav': wavOf(2) };
  const s = store(files);
  let id = 'first';
  s.admin.storage.from = () => ({
    createSignedUrl: async (p) => ({
      data: { signedUrl: `https://storage.test/${p}` },
    }),
    list: async () => ({
      data: [{ name: 'one.wav', id, updated_at: '2026-12-26T00:00:00Z' }],
    }),
  });
  try {
    const ms = () =>
      realMs(s.admin, { storage_path: 'a/one.wav', kind: 'audio' });
    assert.equal(await ms(), 2000);
    // (Kept while it's the same object: its bytes aren't read again.)
    files['a/one.wav'] = wavOf(900);
    assert.equal(await ms(), 2000);
    id = 'second';
    assert.equal(await ms(), 900000);
  } finally {
    s.done();
  }
});

/** An MP4 of `n` Opus packets, each said to play for `units` of 48,000 a
    second and starting with `first` (what says how long it plays). */
function opusMp4(n, units, first) {
  const index = (at) => {
    const entry = kid(
      'Opus',
      u32(0, 1, 0, 0),
      Buffer.from([0, 2, 0, 16, 0, 0, 0, 0]),
      u32(48000 * 65536),
      kid('dOps', Buffer.from([0, 2, 1, 56, 0, 0, 187, 128, 0, 0, 0])),
    );
    const table = kid(
      'stbl',
      kid('stsd', u32(0, 1), entry),
      kid('stts', u32(0, 1, n, units)),
      kid('stsc', u32(0, 1, 1, n, 1)),
      kid('stsz', u32(0, 4, n)),
      kid('stco', u32(0, 1, at)),
    );
    const media = kid(
      'mdia',
      kid('mdhd', u32(0, 0, 0, 48000, n * units, 0)),
      kid('hdlr', u32(0, 0), Buffer.from('soun'), Buffer.alloc(13)),
      kid('minf', table),
    );
    return kid(
      'moov',
      kid(
        'mvhd',
        u32(0, 0, 0, 1000, Math.round((n * units) / 48)),
        Buffer.alloc(80),
      ),
      kid('trak', kid('tkhd', u32(0, 0, 0, 1), Buffer.alloc(68)), media),
    );
  };
  const top = kid('ftyp', Buffer.from('M4A '), u32(0));
  const packets = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) packets[i * 4] = first;
  return Buffer.concat([
    top,
    index(top.length + index(0).length + 8),
    kid('mdat', packets),
  ]);
}

test('Opus in an MP4 is as long as its packets play, whatever its index says of them', async () => {
  const s = store({
    // 20 ms packets (what browsers and Fil's own exports write), said so.
    'a/true.m4a': opusMp4(1500, 960, 0xf8),
    // 120 ms ones (two of 60 ms in each), said to be 2.5 ms.
    'a/short.m4a': opusMp4(5000, 120, 0x19),
  });
  try {
    const ms = (p) =>
      realMs(s.admin, { storage_path: p, kind: 'audio' }, { counted: true });
    assert.equal(await ms('a/true.m4a'), 30000);
    assert.equal(await ms('a/short.m4a'), 600000);
  } finally {
    s.done();
  }
});

// (Within half a second, or one in fifty.)
const near = (a, b, what) =>
  assert.ok(
    typeof a === 'number' && Math.abs(a - b) <= Math.max(0.5, b / 40),
    `${what}: ${a} is about ${b}`,
  );

test('a file built to play longer than it looks is counted in full, or has no length', async (t) => {
  for (const { name, make, plays, says } of ODD)
    await t.test(name, async () => {
      const b = make();
      const { seconds = null } = (await lengthOfBytes(b)) || {};
      if (says === null) assert.equal(seconds, null);
      else near(seconds, says, name);
      // Never less than ffmpeg plays, read whole or in parts as it's priced.
      if (seconds !== null)
        assert.ok(seconds >= plays * 0.97 - 0.1, `${seconds} of ${plays}`);
      const quick = await lengthIn(
        { total: b.length, read: async (from, to) => b.subarray(from, to + 1) },
        { sound: true },
      );
      assert.equal(quick?.seconds ?? null, seconds);
    });
});

test('files that only look odd read as long as they are', async (t) => {
  for (const { name, make, plays } of HONEST)
    await t.test(name, async () => {
      const b = make();
      near((await lengthOfBytes(b))?.seconds, plays, name);
    });
});

/* Made by each browser's own recorder, three seconds or so of a moving square
   and a tone, and kept as they came: Chrome (H.264 in what it calls Matroska;
   plain samples, its first 60 KB, as a crash leaves one), an Electron app on
   a Mac, a Mac's WebKit (Safari's engine) and an iPhone's. `plays`: what
   ffmpeg plays; the cut one, what its head says. */
const RECORDED = {
  'chrome-h264.webm': ['video', 3],
  'chrome-pcm-cut.webm': ['audio', 2.99],
  'mac-app.mp4': ['video', 3.01],
  'mac-app.webm': ['video', 2.97],
  'safari.mp4': ['video', 3.05],
  'safari.webm': ['video', 2.97],
  'safari.m4a': ['audio', 3.01],
  'iphone.mp4': ['video', 3.05],
  'iphone.webm': ['video', 2.4],
  'iphone.m4a': ['audio', 3.03],
};
test('what Chrome, Safari, an iPhone and an Electron app record has a length', async (t) => {
  for (const [f, [kind, plays]] of Object.entries(RECORDED))
    await t.test(f, async () => {
      const b = media(f);
      const got = await lengthOfBytes(b);
      assert.equal(got.kind, kind);
      assert.ok(
        got.seconds >= plays - 0.01 && got.seconds <= plays + 0.13,
        `${got.seconds} of ${plays}`,
      );
      // Cut off anywhere past its start, as when a tab closes: a length still,
      // never more than the whole's.
      if (!/cut/.test(f)) {
        const part = await lengthOfBytes(
          b.subarray(0, Math.round(b.length * 0.8)),
        );
        assert.ok(
          part?.seconds > 0 && part.seconds <= got.seconds + 0.01,
          `cut: ${part?.seconds}`,
        );
      }
    });
});

test('a sound made to be slow to count isn’t', () => {
  // One letter, a megabyte of it: the start of a stream's packet at every byte.
  const b = Buffer.concat([mp3Of(5), Buffer.alloc(1024 * 1024, 0x47)]);
  const from = performance.now();
  soundSeconds(b);
  const took = performance.now() - from;
  // (It was minutes. A busy machine still does it in a second or two.)
  assert.ok(took < 15_000, `${Math.round(took)} ms`);
});
