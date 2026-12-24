/* Videos with no frame rate in their H.264 headers. Fil's camera takes are
   recorded with Chrome's encoder (WebCodecs, through Mediabunny), whose
   sequence parameter set (SPS) carries no timing info; NVIDIA's eye
   contact (server/eyeContact.js) fails on such a video with "Internal
   Server Error", and makes it once the SPS says its frame rate. So the
   rate goes into the SPS here, its other fields and every frame as they
   are (no new encoding), and the video is copied into a new MP4 with it.
   `mb`: the mediabunny module. */

/* Bits. */
/** The RBSP inside NAL unit `nal` (its header byte left out): the bytes
    with H.264's emulation prevention (00 00 03) taken out. */
function rbspOf(nal) {
  const out = [];
  for (let i = 1, zeros = 0; i < nal.length; i++) {
    if (zeros >= 2 && nal[i] === 3) {
      zeros = 0;
      continue;
    }
    out.push(nal[i]);
    zeros = nal[i] === 0 ? zeros + 1 : 0;
  }
  return Uint8Array.from(out);
}

/** NAL unit with header byte `head` around RBSP `rbsp`, emulation
    prevention put back. */
function nalOf(head, rbsp) {
  const out = [head];
  let zeros = 0;
  for (const b of rbsp) {
    if (zeros >= 2 && b <= 3) {
      out.push(3);
      zeros = 0;
    }
    out.push(b);
    zeros = b === 0 ? zeros + 1 : 0;
  }
  return Uint8Array.from(out);
}

function reader(bytes) {
  let at = 0;
  const bit = () => {
    if (at >= bytes.length * 8) throw new Error('The SPS ended early.');
    const v = (bytes[at >> 3] >> (7 - (at & 7))) & 1;
    at++;
    return v;
  };
  const u = (n) => {
    let v = 0;
    for (let i = 0; i < n; i++) v = v * 2 + bit();
    return v;
  };
  const ue = () => {
    let z = 0;
    while (!bit()) if (++z > 31) throw new Error('A bad number in the SPS.');
    return 2 ** z - 1 + u(z);
  };
  const se = () => {
    const k = ue();
    return k % 2 ? (k + 1) / 2 : -k / 2;
  };
  return { bit, u, ue, se, at: () => at };
}

function writer() {
  const bits = [];
  const u = (n, v) => {
    for (let i = n - 1; i >= 0; i--) bits.push(Math.floor(v / 2 ** i) % 2);
  };
  const bytes = () => {
    const out = new Uint8Array(Math.ceil(bits.length / 8));
    bits.forEach((b, i) => (out[i >> 3] |= b << (7 - (i & 7))));
    return out;
  };
  return { bits, u, bytes };
}

// Profiles whose SPS has the chroma, bit depth and scaling fields.
const HIGH = [100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135];

/* The SPS. */
/** SPS NAL unit `nal` (its header byte first) saying `fps` frames a
    second (timing_info: fps × 2 ticks a second, its rate not fixed), the
    rest as it was: the new NAL unit, or null when it says a rate already
    (or isn't an SPS this can read). */
export function timedSps(nal, fps) {
  if (!nal?.length || (nal[0] & 0x1f) !== 7) return null;
  const rbsp = rbspOf(nal);
  // The rbsp_stop_one_bit: the last 1 bit.
  let end = rbsp.length * 8 - 1;
  while (end >= 0 && !((rbsp[end >> 3] >> (7 - (end & 7))) & 1)) end--;
  if (end < 0) return null;
  try {
    const r = reader(rbsp);
    const profile = r.u(8);
    r.u(16); // constraint flags, level
    r.ue(); // seq_parameter_set_id
    if (HIGH.includes(profile)) {
      const chroma = r.ue();
      if (chroma === 3) r.bit();
      r.ue();
      r.ue();
      r.bit();
      if (r.bit())
        for (let i = 0; i < (chroma === 3 ? 12 : 8); i++)
          if (r.bit())
            for (let j = 0, last = 8, next = 8; j < (i < 6 ? 16 : 64); j++) {
              if (next) next = (last + r.se() + 256) % 256;
              last = next || last;
            }
    }
    r.ue(); // log2_max_frame_num_minus4
    const poc = r.ue();
    if (poc === 0) r.ue();
    else if (poc === 1) {
      r.bit();
      r.se();
      r.se();
      for (let i = r.ue(); i > 0; i--) r.se();
    }
    r.ue(); // max_num_ref_frames
    r.bit();
    r.ue(); // width
    r.ue(); // height
    if (!r.bit()) r.bit();
    r.bit();
    if (r.bit()) for (let i = 0; i < 4; i++) r.ue();
    // Everything read so far is kept as it is; then the VUI up to its
    // timing info, the timing, and the VUI's rest.
    const w = writer();
    const keep = (from, to) => {
      for (let i = from; i < to; i++)
        w.bits.push((rbsp[i >> 3] >> (7 - (i & 7))) & 1);
    };
    const timing = () => {
      w.u(1, 1);
      w.u(32, 1);
      w.u(32, Math.max(2, Math.round(fps * 2)));
      w.u(1, 0);
    };
    const head = r.at();
    keep(0, head);
    if (!r.bit()) {
      // No VUI: one with only the timing.
      w.u(1, 1);
      w.u(4, 0); // aspect ratio, overscan, video signal, chroma location
      timing();
      w.u(3, 0); // NAL and VCL HRD, pic_struct
      w.u(1, 0); // bitstream_restriction
    } else {
      w.u(1, 1);
      const from = r.at();
      if (r.bit()) if (r.u(8) === 255) r.u(32);
      if (r.bit()) r.bit();
      if (r.bit()) {
        r.u(4); // video_format, video_full_range_flag
        if (r.bit()) r.u(24);
      }
      if (r.bit()) {
        r.ue();
        r.ue();
      }
      keep(from, r.at());
      if (r.bit()) return null;
      timing();
      keep(r.at(), end);
    }
    w.u(1, 1);
    while (w.bits.length % 8) w.bits.push(0);
    return nalOf(nal[0], w.bytes());
  } catch {
    return null;
  }
}

/** H.264 decoder config `description` (an avcC) with its SPSs timed at
    `fps` (timedSps), the rest as it was: the new bytes, or null when
    none needs it. */
export function timedAvcC(description, fps) {
  const d =
    description instanceof ArrayBuffer
      ? new Uint8Array(description)
      : ArrayBuffer.isView(description)
        ? new Uint8Array(
            description.buffer,
            description.byteOffset,
            description.byteLength,
          )
        : null;
  if (!d || d.length < 7 || d[0] !== 1) return null;
  const out = [...d.subarray(0, 5)];
  let i = 5,
    changed = false;
  const count = d[i++] & 0x1f;
  out.push(0xe0 | count);
  for (let k = 0; k < count; k++) {
    const n = (d[i] << 8) | d[i + 1];
    const sps = d.subarray(i + 2, i + 2 + n);
    if (sps.length !== n) return null;
    const timed = timedSps(sps, fps);
    if (timed) changed = true;
    const now = timed || sps;
    out.push(now.length >> 8, now.length & 255, ...now);
    i += 2 + n;
  }
  // The PPSs and any profile extension, as they were.
  out.push(...d.subarray(i));
  return changed ? Uint8Array.from(out) : null;
}

/** H.264 packet `data` (length-prefixed NAL units, `size` bytes each
    length) with any SPS in it timed at `fps`: the new data, or null when
    none was. */
export function timedPacket(data, size, fps) {
  const parts = [];
  let changed = false;
  for (let i = 0; i + size <= data.length; ) {
    let n = 0;
    for (let k = 0; k < size; k++) n = n * 256 + data[i + k];
    const nal = data.subarray(i + size, i + size + n);
    if (!n || nal.length !== n) return null;
    const timed = timedSps(nal, fps);
    if (timed) changed = true;
    parts.push(timed || nal);
    i += size + n;
  }
  if (!changed) return null;
  const out = new Uint8Array(parts.reduce((a, p) => a + size + p.length, 0));
  let at = 0;
  for (const p of parts) {
    for (let k = size - 1; k >= 0; k--)
      out[at + (size - 1 - k)] = Math.floor(p.length / 256 ** k) % 256;
    out.set(p, at + size);
    at += size + p.length;
  }
  return out;
}

/* The video. */
/** MP4 or MOV bytes `bytes` (an ArrayBuffer) with their H.264 frame rate
    in the SPS, in a plain MP4, every frame and the sound copied as they
    are: the new bytes, or null when it isn't needed (or can't be done). */
export async function withTiming(mb, bytes) {
  const input = new mb.Input({
    source: new mb.BufferSource(bytes),
    formats: mb.ALL_FORMATS,
  });
  try {
    const vt = await input.getPrimaryVideoTrack();
    if (!vt || vt.codec !== 'avc') return null;
    const stats = await vt.computePacketStats(120);
    const fps = Math.round(stats.averagePacketRate) || 30;
    const vcfg = await vt.getDecoderConfig();
    const description = timedAvcC(vcfg?.description, fps);
    if (!description) return null;
    const size = (description[4] & 3) + 1;
    const at = await input.getPrimaryAudioTrack();
    const output = new mb.Output({
      format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
      target: new mb.BufferTarget(),
    });
    const vs = new mb.EncodedVideoPacketSource('avc');
    output.addVideoTrack(vs, { rotation: vt.rotation });
    const as = at ? new mb.EncodedAudioPacketSource(at.codec) : null;
    if (as) output.addAudioTrack(as);
    await output.start();
    const acfg = at ? await at.getDecoderConfig() : null;
    // Both in time order, as an MP4 keeps them.
    const vi = new mb.EncodedPacketSink(vt).packets();
    const ai = at ? new mb.EncodedPacketSink(at).packets() : null;
    let v = await vi.next();
    let s = ai ? await ai.next() : { done: true };
    const first = { v: true, s: true };
    while (!v.done || !s.done) {
      if (!v.done && (s.done || v.value.timestamp <= s.value.timestamp)) {
        const p = v.value;
        const data = timedPacket(p.data, size, fps);
        await vs.add(
          data ? p.clone({ data }) : p,
          first.v ? { decoderConfig: { ...vcfg, description } } : undefined,
        );
        first.v = false;
        v = await vi.next();
      } else {
        await as.add(s.value, first.s ? { decoderConfig: acfg } : undefined);
        first.s = false;
        s = await ai.next();
      }
    }
    vs.close();
    as?.close();
    await output.finalize();
    return output.target.buffer;
  } catch {
    return null;
  } finally {
    input.dispose?.();
  }
}
