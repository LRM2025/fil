import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  DepthTexture,
  Fog,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  ShaderChunk,
  ShaderLib,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/* The floor of a look (look.js reflection, fog), drawn by lookRender.js:
   what stands on it mirrored in it, and fog low over it. Nothing here is
   made, and three is left as it was, until one of them is first turned on.

   The reflection is a real one: the scene drawn again from under the floor,
   before the picture and its effects, rigged characters in the pose they're
   in. A plane over the floor then lays it on whatever's there (a ground, a
   sweep's floor, or nothing but the background), blurring it by how high
   above the floor each reflected thing is: crisp where a foot meets the
   floor, softer and fainter going up, as a polished floor does.

   The fog is worked out along each view ray, from the camera to the surface,
   in the materials' own program (three's fog chunk), so parts wearing a
   shader (onBeforeCompile), videos and the backdrop are all in it, and
   particles and other ShaderMaterials aren't. A last layer lays it over the
   background, for the rays that hit nothing. */

/* The fog's numbers, one set for every material (each program's uniforms
   hold these very arrays, UniformsUtils.clone keeps a typed array as it is),
   filled in as each look draws: thickness, top and floor in the scene's
   units, how far it reaches from the middle; that middle's x and z, on, the
   time (it drifts). */
const FOG_A = new Float32Array(4);
const FOG_B = new Float32Array(4);

/* How much fog lies between `c` and `p`, 0 to 1. Its density falls from the
   floor to none at its top as (1 − y/top)², which a straight ray integrates
   exactly. A ray counts only inside a circle round the scene's middle, and
   for much less the further out it runs (by the middle of what it crosses),
   so the fog lies round what's there and melts away outward, rather than
   ending in a line against the background. From under the floor (the
   reflection's camera, under it by as much as the eye is over it), only the
   part above the floor. */
const FOG_GLSL = /* glsl */ `
uniform vec4 filFogA;
uniform vec4 filFogB;
float filFogH(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float filFogN(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(filFogH(i), filFogH(i + vec2(1.0, 0.0)), f.x), mix(filFogH(i + vec2(0.0, 1.0)), filFogH(i + vec2(1.0, 1.0)), f.x), f.y);
}
float filFogOf(vec3 c, vec3 p) {
  vec3 d = p - c;
  float end = length(d);
  if (end < 1e-5) return 0.0;
  d /= end;
  float top = filFogA.y;
  float reach = filFogA.w;
  float y = c.y - filFogA.z;
  float start = 0.0;
  // Under the floor: from where it comes up through it.
  if (y < 0.0) {
    if (d.y <= 1e-5) return 0.0;
    start = -y / d.y;
  }
  // Inside the circle.
  vec2 o = c.xz - filFogB.xy;
  float a = dot(d.xz, d.xz);
  float q = dot(o, o) - reach * reach;
  if (a > 1e-6) {
    float b = dot(o, d.xz);
    float disc = b * b - a * q;
    if (disc <= 0.0) return 0.0;
    float s = sqrt(disc);
    start = max(start, (-b - s) / a);
    end = min(end, (-b + s) / a);
  } else if (q >= 0.0) return 0.0;
  // Under its top.
  if (abs(d.y) > 1e-5) {
    float t = (top - y) / d.y;
    if (d.y > 0.0) end = min(end, t);
    else start = max(start, t);
  } else if (y >= top) return 0.0;
  float len = end - start;
  if (len <= 0.0) return 0.0;
  vec2 mid = o + d.xz * (start + end) * 0.5;
  float thin = exp(-6.0 * dot(mid, mid) / (reach * reach));
  // Not even: it lies in soft banks, drifting, evening out over a long way
  // through it.
  vec2 at = mid * 9.0 / reach + filFogB.w * vec2(0.035, 0.02);
  float banks = filFogN(at) * 0.65 + filFogN(at * 2.3 - filFogB.w * vec2(0.02, 0.05)) * 0.35;
  thin *= mix(1.0, 0.3 + 1.5 * banks * banks + 0.5 * banks, 1.0 / (1.0 + 2.5 * len / reach));
  float u0 = clamp(1.0 - (y + d.y * start) / top, 0.0, 1.0);
  float u1 = clamp(1.0 - (y + d.y * end) / top, 0.0, 1.0);
  float dy = d.y * len;
  float mean = abs(dy) < top * 1e-3 ? u0 * u0 : top * (u0 * u0 * u0 - u1 * u1 * u1) / (3.0 * dy);
  return 1.0 - exp(-filFogA.x * mean * len * thin);
}`;

let fogPut = false;
/* three's own fog, given a new way to work it out, for the look's alone:
   with it off (another scene's on the page, with a fog of its own), three's
   own sums. Only materials drawn while a scene has a fog ever run this. */
function putFogIn() {
  if (fogPut) return;
  fogPut = true;
  ShaderChunk.fog_pars_vertex +=
    '\n#ifdef USE_FOG\nvarying vec3 vFilFog;\n#endif\n';
  ShaderChunk.fog_vertex +=
    '\n#ifdef USE_FOG\nvFilFog = mvPosition.xyz;\n#endif\n';
  ShaderChunk.fog_pars_fragment += `\n#ifdef USE_FOG\nvarying vec3 vFilFog;\n${FOG_GLSL}\n#endif\n`;
  const three = 'float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );';
  ShaderChunk.fog_fragment = ShaderChunk.fog_fragment.replace(
    three,
    'float fogFactor = filFogB.z > 0.5 ? filFogOf( cameraPosition, cameraPosition + transpose( mat3( viewMatrix ) ) * vFilFog ) : smoothstep( fogNear, fogFar, vFogDepth );',
  );
  for (const lib of Object.values(ShaderLib)) {
    if (!lib.uniforms?.fogColor) continue;
    lib.uniforms.filFogA = { value: FOG_A };
    lib.uniforms.filFogB = { value: FOG_B };
  }
}

/** One triangle over the whole view. */
function wholeView() {
  const g = new BufferGeometry();
  g.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
  );
  return g;
}

/* How much of a thickness of 1 builds up over one of the model's radii of it. */
const FOG_THICK = 2.2;

/** The look's fog in `scene`. `layer`: the mesh laying it over what's behind
    everything, a part of the scene. */
export function createFog(scene) {
  putFogIn();
  const fog = new Fog(0xffffff, 1, 2);
  const layer = new Mesh(
    wholeView(),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        uColor: { value: new Color() },
        filFogA: { value: FOG_A },
        filFogB: { value: FOG_B },
      },
      // At the far plane: only where nothing's been drawn.
      vertexShader: /* glsl */ `
varying vec3 vRay;
void main() {
  vec4 v = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
  vRay = transpose(mat3(viewMatrix)) * (v.xyz / v.w);
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`,
      fragmentShader: /* glsl */ `
uniform vec3 uColor;
varying vec3 vRay;
${FOG_GLSL}
void main() {
  vec3 d = normalize(vRay);
  // Down to the floor, wherever there's no floor drawn; up, out of it.
  float far = d.y < -1e-5 ? (filFogA.z - cameraPosition.y) / d.y : filFogA.w * 4.0 + distance(cameraPosition.xz, filFogB.xy);
  gl_FragColor = vec4(uColor, far > 0.0 ? filFogOf(cameraPosition, cameraPosition + d * far) : 0.0);
  #include <colorspace_fragment>
}`,
    }),
  );
  layer.frustumCulled = false;
  layer.name = 'Fog';
  layer.visible = false;
  scene.add(layer);
  const made = { color: '' };
  return {
    layer,
    /** Its numbers for this frame, `on` its look's fog `f` if it has one, at
        the middle `c`, radius `r`, floor `floor` and reach `reach` (in radii),
        that middle moved by `moved`, `time` seconds in. */
    frame(on, f, { c, r, floor }, reach, moved, time) {
      layer.visible = on;
      scene.fog = on ? fog : null;
      FOG_B[2] = on ? 1 : 0;
      if (!on) return;
      if (f.color !== made.color) {
        made.color = f.color;
        fog.color.set(f.color);
        layer.material.uniforms.uColor.value.set(f.color);
      }
      FOG_A[0] = (f.thickness * FOG_THICK) / r;
      FOG_A[1] = f.height * r;
      FOG_A[2] = floor;
      FOG_A[3] = reach * r;
      FOG_B[0] = c.x + moved.x;
      FOG_B[1] = c.z + moved.z;
      FOG_B[3] = time;
    },
    /** Off, as it's left between frames (three's sums for any other's). */
    done() {
      scene.fog = null;
      FOG_B[2] = 0;
    },
    dispose() {
      scene.remove(layer);
      if (scene.fog === fog) scene.fog = null;
      FOG_B[2] = 0;
      layer.geometry.dispose();
      layer.material.dispose();
    },
  };
}
/** Whether the look's fog draws anything (with no thickness, it's as if off). */
export const fogShows = (f) => f.on && f.thickness > 0;

/* How wide the reflection's blur grows, by its setting: the tangent of the
   half-angle a rough floor scatters a ray over (a mirror: 0). Squared, so the
   slider's low end is the fine one. */
const blurAngle = (blur) => blur * blur * 0.85;
// How far up (in radii) a reflection lasts, its fade 0 to 1.
const fadeReach = (fade) => 6 * Math.pow(0.05, fade);

const up = new Vector3();
const aim = new Vector3();
const plane = new Plane();
const flat = new Vector4();
const q4 = new Vector4();
const onFloor = new Vector3();
const NORMAL = new Vector3(0, 1, 0);
/** Where the camera `eye`'s mirror image stands under a floor at height
    `floor`, as `mirror` (a PerspectiveCamera), with its near plane on the
    floor, so nothing under the floor is in its picture (the near plane
    tilted, Lengyel's: no material has to be made again, as clip planes would
    have them). */
export function mirrorCamera(eye, floor, mirror) {
  const e = eye.matrixWorld.elements;
  mirror.position.set(e[12], 2 * floor - e[13], e[14]);
  // Looking at the mirror image of where it looks, with its up reflected.
  aim.set(e[12] - e[8], 2 * floor - (e[13] - e[9]), e[14] - e[10]);
  mirror.up.copy(up.set(e[4], -e[5], e[6]));
  mirror.lookAt(aim);
  mirror.near = eye.near;
  mirror.far = eye.far;
  mirror.updateMatrixWorld();
  mirror.projectionMatrix.copy(eye.projectionMatrix);
  plane
    .setFromNormalAndCoplanarPoint(NORMAL, onFloor.set(0, floor, 0))
    .applyMatrix4(mirror.matrixWorldInverse);
  flat.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
  const m = mirror.projectionMatrix.elements;
  q4.set(
    (Math.sign(flat.x) + m[8]) / m[0],
    (Math.sign(flat.y) + m[9]) / m[5],
    -1,
    (1 + m[10]) / m[14],
  );
  flat.multiplyScalar(2 / flat.dot(q4));
  m[2] = flat.x;
  m[6] = flat.y;
  m[10] = flat.z + 1;
  m[14] = flat.w;
  mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
  return mirror;
}

/* The picture's alpha says what's there (premultiplied, as blending leaves
   it). This reads out how high above the floor it is, for the plane: r the
   height (in radii) times s, g s (whether it has a depth: particles have
   none), b how much is there. Averaged in its mips, r / g is the height of
   what's near. */
const HEIGHTS = {
  vertexShader:
    'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */ `
uniform sampler2D tDepth;
uniform sampler2D tColor;
uniform mat4 uBack;
uniform float uFloor;
uniform float uR;
varying vec2 vUv;
void main() {
  float z = texture2D(tDepth, vUv).r;
  float s = z < 1.0 ? 1.0 : 0.0;
  vec4 w = uBack * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
  float h = max(0.0, w.y / w.w - uFloor) / uR;
  gl_FragColor = vec4(h * s, s, textureLod(tColor, vUv, 1.0).a, 1.0);
}`,
};

// A disc of points for the blur: a sunflower's, evenly spread.
const disc = (n) =>
  Array.from({ length: n }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / n);
    const a = i * 2.39996;
    return `vec2(${(r * Math.cos(a)).toFixed(4)}, ${(r * Math.sin(a)).toFixed(4)})`;
  }).join(', ');

// (Fewer points, each from a blurrier mip, or they'd show as copies of it.)
const planeFragment = (taps, wider) => /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tHeight;
uniform mat4 uToImage;
uniform vec2 uImage;
uniform float uLods;
uniform float uWide;
uniform float uStrength;
uniform float uTan;
uniform float uUp;
uniform float uFocal;
uniform float uAspect;
uniform float uR;
uniform vec3 uEdge;
varying vec3 vW;
varying vec2 vL;
const vec2 DISC[${taps}] = vec2[${taps}](${disc(taps)});
${FOG_GLSL}
void main() {
  // Its own edge: a disc's melting away, a sweep's floor ending before the bend.
  float edge = uEdge.x < 0.5
    ? 1.0 - smoothstep(1.0 - uEdge.y, 1.0, length(vL))
    : smoothstep(uEdge.z, uEdge.z + 0.1, vL.y) * (1.0 - smoothstep(0.9, 1.0, abs(vL.x))) * (1.0 - smoothstep(0.9, 1.0, vL.y));
  if (edge <= 0.0) discard;
  vec4 at = uToImage * vec4(vW, 1.0);
  vec2 uv = at.xy / at.w;
  vec4 wide = textureLod(tHeight, uv, uWide);
  if (wide.b < 0.0005) discard;
  vec4 near = textureLod(tHeight, uv, 1.0);
  // How high what's reflected here is: its own where it's there, what's
  // around it just outside (so the blur doesn't stop dead at its outline).
  float hWide = wide.g > 0.001 ? wide.r / wide.g : 0.3;
  float h = mix(hWide, near.g > 0.001 ? near.r / near.g : hWide, smoothstep(0.35, 1.0, near.g));
  vec3 eye = cameraPosition - vW;
  float dist = length(eye);
  float ndv = clamp(eye.y / dist, 0.0, 1.0);
  // The blur's radius as a share of the image's height: a floor scatters
  // over an angle, so it widens with the way up to what's reflected and looks
  // smaller from further; longer toward the eye, as a floor seen low streaks.
  float ry = uTan * (h * uR) * uFocal / (dist + h * uR);
  float lod = clamp(log2(max(ry * uImage.y, 1.0)) + ${wider.toFixed(1)}, 0.0, uLods);
  vec2 rr = vec2(ry / uAspect, ry * min(2.5, 1.0 / max(ndv + 0.25, 0.01)));
  vec4 sum = vec4(0.0);
  for (int i = 0; i < ${taps}; i++) sum += textureLod(tColor, uv + DISC[i] * rr, lod);
  sum /= float(${taps});
  float a = min(sum.a, 1.0);
  if (a < 0.001) discard;
  // More at a low angle, as a polished floor does; less going up; none
  // through the fog between the eye and the floor.
  float up = clamp(h / uUp, 0.0, 1.0);
  float k = uStrength * mix(0.42, 1.0, pow(1.0 - ndv, 2.5)) * (1.0 - up) * (1.0 - up) * edge;
  if (filFogB.z > 0.5) k *= 1.0 - filFogOf(cameraPosition, vW);
  gl_FragColor = vec4(sum.rgb / max(sum.a, 0.001), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a * k, a * k);
}`;

const LIFT = 0.0006;
/* A power of two about `n`, more often over it. Its mips then halve exactly:
   an odd mip size is made by skipping rows and columns, and at 504 wide its
   small mips lost the characters altogether. Stretched to the picture, as all
   of this is read by where in it. */
const wholeHalves = (n) =>
  Math.max(16, 2 ** Math.ceil(Math.log2(Math.max(n, 1)) - 0.35));

/** The look's floor reflection in `scene` seen by `camera`, drawn by
    `renderer`, in less detail when `small` (a phone). */
export function createReflection(
  renderer,
  scene,
  camera,
  { small = false } = {},
) {
  const image = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    depthBuffer: true,
    depthTexture: new DepthTexture(1, 1),
  });
  const heights = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
  });
  const heightMaterial = new ShaderMaterial({
    ...HEIGHTS,
    uniforms: {
      tDepth: { value: image.depthTexture },
      tColor: { value: image.texture },
      uBack: { value: new Matrix4() },
      uFloor: { value: 0 },
      uR: { value: 1 },
    },
    depthTest: false,
    depthWrite: false,
  });
  const heightQuad = new FullScreenQuad(heightMaterial);
  const mirror = new PerspectiveCamera();
  mirror.layers.set(0);
  const uniforms = {
    tColor: { value: image.texture },
    tHeight: { value: heights.texture },
    uToImage: { value: new Matrix4() },
    uImage: { value: new Vector2(1, 1) },
    uLods: { value: 0 },
    uWide: { value: 4 },
    uStrength: { value: 0.6 },
    uTan: { value: 0.1 },
    uUp: { value: 1 },
    uFocal: { value: 1 },
    uAspect: { value: 1 },
    uR: { value: 1 },
    uEdge: { value: new Vector3(0, 0.5, -1) },
    filFogA: { value: FOG_A },
    filFogB: { value: FOG_B },
  };
  const mesh = new Mesh(
    new PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      // What it lays over stays, by how much of it is there.
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: OneFactor,
      blendDstAlpha: OneMinusSrcAlphaFactor,
      vertexShader:
        'varying vec3 vW; varying vec2 vL; void main() { vL = position.xz; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: small ? planeFragment(5, 0.6) : planeFragment(8, -0.5),
    }),
  );
  mesh.name = 'Floor reflection';
  mesh.visible = false;
  scene.add(mesh);

  const clear = new Color();
  const toImage = new Matrix4();
  const back = new Matrix4();
  const view = { w: 1, h: 1 };
  // A share of the view's pixels (blurred, it needs few), but enough for the
  // crisp part where things meet the floor, and at most this large.
  const SHARE = small ? 0.33 : 0.5;
  const ENOUGH = small ? 0 : 1100;
  const MOST = small ? 720 : 2048;
  function size() {
    const long = Math.max(view.w, view.h, 1);
    const k = Math.min(1, MOST / long, Math.max(SHARE, ENOUGH / long));
    const w = wholeHalves(view.w * k);
    const h = wholeHalves(view.h * k);
    if (image.width !== w || image.height !== h) {
      image.setSize(w, h);
      heights.setSize(Math.max(8, w >> 1), Math.max(8, h >> 1));
    }
    uniforms.uImage.value.set(w, h);
    uniforms.uLods.value = Math.floor(Math.log2(Math.max(w, h)));
    wide();
  }
  // What's "around" a point in the heights' mips: as far as the blur can
  // bring anything to it (what's there as high as its radius, seen from about
  // two radii off), else its reach would end in a line.
  function wide() {
    const reach = uniforms.uTan.value * 2 * uniforms.uFocal.value * 2.5 * 0.5;
    uniforms.uWide.value = Math.min(
      uniforms.uLods.value - 1,
      Math.max(2, Math.log2(Math.max(1, reach * heights.height)) + 1),
    );
  }

  const place = { floor: 0, r: 1 };
  return {
    mesh,
    /** Its settings `s` (look.js), on a floor `shape`: { c, r, floor, turn,
        size (its half-width, in radii), fade, back (a sweep's floor ends
        there, a share of its half-width from its middle, else none) }. */
    set(s, shape) {
      uniforms.uStrength.value = s.strength;
      uniforms.uTan.value = blurAngle(s.blur);
      uniforms.uUp.value = fadeReach(s.fade);
      uniforms.uR.value = shape.r;
      uniforms.uEdge.value.set(
        shape.back == null ? 0 : 1,
        shape.fade,
        shape.back ?? 0,
      );
      place.floor = shape.floor;
      place.r = shape.r;
      mesh.position.set(shape.c.x, shape.floor + shape.r * LIFT, shape.c.z);
      mesh.rotation.set(0, (shape.turn * Math.PI) / 180, 0);
      mesh.scale.setScalar(shape.size * shape.r);
    },
    /** The picture's size in pixels. */
    setSize(w, h) {
      view.w = w;
      view.h = h;
      size();
    },
    /** Draws the scene from under the floor, leaving out `hidden` and any
        background, for the plane (`mesh`) to show. False, and the plane off,
        when the camera's under the floor. */
    draw(hidden) {
      camera.updateMatrixWorld();
      if (camera.matrixWorld.elements[13] <= place.floor) {
        mesh.visible = false;
        return false;
      }
      mesh.visible = true;
      mirrorCamera(camera, place.floor, mirror);
      back.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
      toImage
        .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
        .multiply(back);
      uniforms.uToImage.value.copy(toImage);
      uniforms.uFocal.value = 0.5 * camera.projectionMatrix.elements[5];
      uniforms.uAspect.value =
        camera.projectionMatrix.elements[5] /
        camera.projectionMatrix.elements[0];
      wide();
      const was = hidden.map((o) => o.visible);
      for (const o of hidden) o.visible = false;
      mesh.visible = false;
      const bg = scene.background;
      const target = renderer.getRenderTarget();
      const alpha = renderer.getClearAlpha();
      renderer.getClearColor(clear);
      const auto = renderer.autoClear;
      scene.background = null;
      renderer.autoClear = true;
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(image);
      renderer.render(scene, mirror);
      const hm = heightMaterial.uniforms;
      hm.uBack.value.copy(back).invert();
      hm.uFloor.value = place.floor;
      hm.uR.value = place.r;
      renderer.setRenderTarget(heights);
      heightQuad.render(renderer);
      renderer.setRenderTarget(target);
      renderer.setClearColor(clear, alpha);
      renderer.autoClear = auto;
      scene.background = bg;
      hidden.forEach((o, i) => (o.visible = was[i]));
      mesh.visible = true;
      return true;
    },
    dispose() {
      scene.remove(mesh);
      image.depthTexture?.dispose();
      image.dispose();
      heights.dispose();
      heightMaterial.dispose();
      heightQuad.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}
