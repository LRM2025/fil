/* How Fil writes KTX2 textures (ktx2.js, which encodes them): which map
   goes which way (UASTC for normal maps, ETC1S for the rest), with what
   settings of Basis Universal's encoder, and how large. Pure. */

// The smallest map worth it, and the largest made: a normal map at most
// 1024 px (UASTC is 4 times a 1024 px one's file and its time at 2048,
// detail a phone's screen doesn't show).
export const KTX2_SMALLEST = 512;
export const KTX2_MOST = 2048;
export const KTX2_NORMAL_MOST = 1024;

/** How map `slots` (glTF's names for where a texture is used) is encoded:
    'normal' (UASTC), 'color' (ETC1S, sRGB) or 'data' (ETC1S, its numbers
    as they are). `srgb`: whether glTF reads it as colour. */
export function ktx2Mode(slots, srgb) {
  if (slots.some((s) => /normal/i.test(s))) return 'normal';
  return srgb ? 'color' : 'data';
}

/** The encoder's settings for `mode` (ktx2Mode's). */
export function ktx2Options(mode) {
  const mips = {
    generateMipmap: true,
    isKTX2File: true,
    isYFlip: false,
    enableDebug: false,
  };
  if (mode === 'normal')
    return {
      ...mips,
      isUASTC: true,
      uastcLDRQualityLevel: 1,
      needSupercompression: true,
      enableRDO: true,
      rdoQualityLevel: 1,
      isNormalMap: true,
      isPerceptual: false,
      isSetKTX2SRGBTransferFunc: false,
    };
  const srgb = mode === 'color';
  // (Effort 1, Basis Universal's own: 2 takes nearly twice as long for the same file.)
  return {
    ...mips,
    isUASTC: false,
    qualityLevel: 128,
    compressionLevel: 1,
    isPerceptual: srgb,
    isSetKTX2SRGBTransferFunc: srgb,
  };
}

/** The size a `w` × `h` map is made at: each side the power of two nearest
    it (by its log), at most `most` (a normal map's at most KTX2_NORMAL_MOST:
    ktx2Most). */
export const ktx2Most = (mode, most = KTX2_MOST) =>
  mode === 'normal' ? Math.min(most, KTX2_NORMAL_MOST) : most;
export function ktx2Size(w, h, most = KTX2_MOST) {
  const side = (n) =>
    Math.min(most, 2 ** Math.round(Math.log2(Math.max(4, n))));
  return [side(w), side(h)];
}
