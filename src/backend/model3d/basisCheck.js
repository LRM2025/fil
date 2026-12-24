/* Whether a GPU draws ETC2 as it says it does, before a model's KTX2
   textures transcode (filScene.js, the R3F model, the editor). three's
   KTX2Loader turns them into a compressed format the GPU reads, ETC2 on
   a phone, but Safari in the iOS Simulator offers ETC2 and draws it black
   (it converts ETC2 for the Mac's GPU, wrongly; an iPhone's own GPU reads
   it). So one small ETC2 picture is drawn and read back first, once a
   page; drawn wrong, the textures come in another format the GPU has, or
   uncompressed, in their colours.

   The picture is 16 px, its mipmaps down to 1: the Simulator draws 8, 16
   and 2048 px ETC2 black, but 4 px and 64 to 1024 px right. */

// 4 px blocks of ETC2 (individual mode, table 0, every pixel's index 0),
// enough for 16 px: a mid grey, 138 in each channel.
const SIZE = 16;
const LEVELS = 5;
const GREY = new Uint8Array((SIZE / 4) ** 2 * 8).map((_, i) =>
  i % 8 < 3 ? 0x88 : 0,
);
const DRAWN = 138;
// A triangle over the whole of a 1 px target, the picture's middle on it.
const VERTEX = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }`;
const FRAGMENT = `#version 300 es
precision mediump float;
uniform sampler2D t;
out vec4 o;
void main() { o = textureLod(t, vec2(.5), 0.); }`;

/** Whether WebGL 2 context `gl` draws ETC2 right: true or false, null when
    it can't tell (no ETC2, a lost context, nothing drawn). Leaves nothing
    bound. */
export function etcDrawsRight(gl) {
  const etc = gl?.getExtension?.('WEBGL_compressed_texture_etc');
  if (!etc || gl.isContextLost()) return null;
  const tex = gl.createTexture();
  const rb = gl.createRenderbuffer();
  const fb = gl.createFramebuffer();
  const vao = gl.createVertexArray();
  const prog = gl.createProgram();
  const shaders = [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ].map(([kind, src]) => {
    const s = gl.createShader(kind);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(prog, s);
    return s;
  });
  try {
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    // As three uploads a KTX2 texture: its storage, then each level.
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(
      gl.TEXTURE_2D,
      LEVELS,
      etc.COMPRESSED_RGB8_ETC2,
      SIZE,
      SIZE,
    );
    for (let level = 0, size = SIZE; level < LEVELS; level++, size >>= 1)
      gl.compressedTexSubImage2D(
        gl.TEXTURE_2D,
        level,
        0,
        0,
        size,
        size,
        etc.COMPRESSED_RGB8_ETC2,
        GREY.subarray(0, Math.ceil(size / 4) ** 2 * 8),
      );
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.NEAREST_MIPMAP_NEAREST,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 1, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferRenderbuffer(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.RENDERBUFFER,
      rb,
    );
    gl.viewport(0, 0, 1, 1);
    for (const cap of [
      gl.BLEND,
      gl.CULL_FACE,
      gl.DEPTH_TEST,
      gl.SCISSOR_TEST,
      gl.STENCIL_TEST,
      gl.RASTERIZER_DISCARD,
    ])
      gl.disable(cap);
    gl.colorMask(true, true, true, true);
    gl.clearColor(0, 0, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog);
    gl.uniform1i(gl.getUniformLocation(prog, 't'), 0);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const px = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    if (gl.getError() !== gl.NO_ERROR) return null;
    // Still the clear's blue: nothing drawn, so it can't tell.
    if (px[0] === 0 && px[1] === 0 && px[2] === 255) return null;
    return [px[0], px[1], px[2]].every((v) => Math.abs(v - DRAWN) <= 24);
  } catch {
    return null;
  } finally {
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.useProgram(null);
    for (const s of shaders) gl.deleteShader(s);
    gl.deleteProgram(prog);
    gl.deleteVertexArray(vao);
    gl.deleteFramebuffer(fb);
    gl.deleteRenderbuffer(rb);
    gl.deleteTexture(tex);
  }
}

/** three's KTX2Loader `ktx2` (its detectSupport done, its workers not yet
    started) kept off ETC where `renderer`'s GPU (a three.js renderer, or
    a WebGL 2 context) draws ETC2 wrong; `ktx2`. A GPU with BC7 (a
    computer's) isn't asked: its textures come as BC7. */
export function checkBasis(ktx2, renderer) {
  const c = ktx2.workerConfig;
  if (!c || c.bptcSupported || !(c.etc2Supported || c.etc1Supported))
    return ktx2;
  const three = typeof renderer.resetState === 'function';
  const right = etcDrawsRight(three ? renderer.getContext() : renderer);
  // three's record of the context's state, as the check left it.
  if (three) renderer.resetState();
  if (right === false) c.etc2Supported = c.etc1Supported = false;
  return ktx2;
}
