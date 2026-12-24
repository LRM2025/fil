import { encodeToKTX2 } from 'ktx2-encoder';

/* Basis Universal's encoder (ktx2-encoder's WebAssembly), off the page:
   a map's RGBA pixels in, its KTX2 file out (ktx2.js). (It logs every
   slice it encodes: not here.) */
console.log = () => {};
self.onmessage = async ({
  data: { id, wasmUrl, width, height, data, options },
}) => {
  try {
    const bytes = await encodeToKTX2(data, {
      ...options,
      wasmUrl,
      imageDecoder: async () => ({ width, height, data }),
    });
    self.postMessage({ id, ok: true, bytes }, [bytes.buffer]);
  } catch (e) {
    self.postMessage({ id, ok: false, error: String(e?.message || e) });
  }
};
