/* Where a face is in a video's frame, so what's cropped from it is framed
   round it (clipsPlayer.js): MediaPipe's face detector (BlazeFace, short
   range: faces within a couple of metres, as a webcam sees them), run in
   this browser.

   The detector loads when it's first needed: its code and WebAssembly from
   jsDelivr (pinned), its model (230 KB) from Fil. Nothing leaves the
   browser but where the faces were. */

// (Pinned: a newer MediaPipe is tried before it's moved to.)
const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1';
const MODEL = '/models/blaze_face_short_range.tflite';
// A second face this big beside the first is in the shot too (two people
// at one camera).
const PAIR = 0.6;

const r3 = (n) => Math.round(n * 1000) / 1000;
let detector = null;
/** The face detector, loaded once (Clips' previews use it too). */
export function detectorOf() {
  detector ||= (async () => {
    const { FilesetResolver, FaceDetector } = await import(
      /* @vite-ignore */ `${VISION}/vision_bundle.mjs`
    );
    const files = await FilesetResolver.forVisionTasks(`${VISION}/wasm`);
    return FaceDetector.createFromOptions(files, {
      baseOptions: {
        modelAssetPath: new URL(MODEL, location.href).href,
        delegate: 'CPU',
      },
      runningMode: 'IMAGE',
      minDetectionConfidence: 0.5,
    });
  })().catch((e) => {
    detector = null;
    throw e;
  });
  return detector;
}

/** The face a frame `w` × `h` shows (`detections`, MediaPipe's): its
    middle and height as shares of the frame, [cx, cy, h], the biggest one
    (and one nearly as big beside it), or null. */
export function faceOf(detections, w, h) {
  const boxes = (detections || [])
    .map((d) => d.boundingBox)
    .filter((b) => b && b.width > 0 && b.height > 0)
    .sort((a, b) => b.width * b.height - a.width * a.height);
  if (!boxes.length) return null;
  let [x0, y0, x1, y1] = [
    boxes[0].originX,
    boxes[0].originY,
    boxes[0].originX + boxes[0].width,
    boxes[0].originY + boxes[0].height,
  ];
  const big = boxes[0].width * boxes[0].height;
  for (const b of boxes.slice(1))
    if (b.width * b.height >= big * PAIR)
      [x0, y0, x1, y1] = [
        Math.min(x0, b.originX),
        Math.min(y0, b.originY),
        Math.max(x1, b.originX + b.width),
        Math.max(y1, b.originY + b.height),
      ];
  const clamp = (n) => Math.max(0, Math.min(1, n));
  return [
    r3(clamp((x0 + x1) / 2 / w)),
    r3(clamp((y0 + y1) / 2 / h)),
    r3(clamp((y1 - y0) / h)),
  ];
}
