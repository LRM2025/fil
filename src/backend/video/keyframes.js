/* Videos whose key frames can't be found. NVIDIA's eye contact (server/
   eyeContact.js) sends a fragmented MP4, a fragment a frame, with a key
   frame about every third of a second; a <video> plays it, but Mediabunny
   (1.61.3), which the editor's filmstrips (media.js) and its export
   (render.js) read frames with, finds no key frame past the start in it,
   so those came out empty. Such a file is copied into a plain MP4 here,
   its packets as they are, each H.264 frame key when it's marked so or
   holds an IDR picture: on the server as it's made, and in the browser
   for files made before. Shared by both (`mb`: the mediabunny module). */

/** Whether H.264 packet `data` (length-prefixed NAL units, `size` bytes
    each length, as an MP4 keeps them) holds an IDR picture (NAL type 5). */
export function idrIn(data, size = 4) {
  for (let i = 0; i + size < data.length; ) {
    let n = 0;
    for (let k = 0; k < size; k++) n = n * 256 + data[i + k];
    if (((data[i + size] || 0) & 0x1f) === 5) return true;
    if (n <= 0) return false;
    i += size + n;
  }
  return false;
}

/** How long each NAL unit's length is in H.264 decoder config `cfg` (its
    avcC's lengthSizeMinusOne + 1), 4 when it can't be told. */
export function nalSize(cfg) {
  const d = cfg?.description;
  const b =
    d instanceof ArrayBuffer
      ? new Uint8Array(d)
      : ArrayBuffer.isView(d)
        ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength)
        : null;
  return b && b.length > 4 ? (b[4] & 3) + 1 : 4;
}

/** MP4 or MOV bytes `bytes` (an ArrayBuffer) with their H.264 key frames
    marked (idrIn) in a plain MP4, the sound copied as it is: the new
    bytes, or null when it isn't needed (or can't be done). */
export async function withKeys(mb, bytes) {
  const input = new mb.Input({
    source: new mb.BufferSource(bytes),
    formats: mb.ALL_FORMATS,
  });
  try {
    const vt = await input.getPrimaryVideoTrack();
    if (!vt || vt.codec !== 'avc') return null;
    const sink = new mb.EncodedPacketSink(vt);
    const len = await vt.computeDuration();
    // Needed only when a seek a second or more in finds no key frame past
    // the start though there is one: marked, or an IDR picture.
    if (!(len > 2)) return null;
    const t = Math.min(len - 0.5, Math.max(1.5, len / 2));
    const key = await sink.getKeyPacket(t, { metadataOnly: true });
    if (key && key.timestamp > 0) return null;
    const vcfg = await vt.getDecoderConfig();
    const size = nalSize(vcfg);
    let lost = false;
    for await (const p of sink.packets()) {
      if (
        p.timestamp > 0 &&
        p.timestamp <= t &&
        (p.type === 'key' || idrIn(p.data, size))
      ) {
        lost = true;
        break;
      }
      if (p.timestamp > t) break;
    }
    if (!lost) return null;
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
    const vi = sink.packets();
    const ai = at ? new mb.EncodedPacketSink(at).packets() : null;
    let v = await vi.next();
    let s = ai ? await ai.next() : { done: true };
    const first = { v: true, s: true };
    while (!v.done || !s.done) {
      if (!v.done && (s.done || v.value.timestamp <= s.value.timestamp)) {
        const p = v.value;
        const key = first.v || p.type === 'key' || idrIn(p.data, size);
        await vs.add(
          key === (p.type === 'key')
            ? p
            : p.clone({ type: key ? 'key' : 'delta' }),
          first.v ? { decoderConfig: vcfg } : undefined,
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
