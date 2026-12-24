/* Idle, Walk, Run and Jump made by code (proc.js, procWorker.js's animate),
   free, for any character with a skeleton: what the Motion tab's "Make by
   code" adds, and what the agent starts from (server/model3dChat.js shows
   it Walk). Each is the body of a function returning (t, s) => pose, in
   the kit's terms: wave(t, period, phase) is a sine over a period, H the
   character's height, T the clip's length; s.swing / s.lift / s.twist turn
   a bone (far end forward, out, about itself) and s.move moves one, in the
   world. Arms come down from a rig's A or T pose a little. */

export const MOTION_CODE = {
  Idle: {
    seconds: 4,
    code: `const arms = -12;
return (t, s) => {
  const b = wave(t, T);
  s.swing('chest', 1.6 * b).swing('neck', -1 * b).swing('head', 1.2 * wave(t, T, 0.2));
  s.move('hips', 0.004 * H * wave(t, T, 0.25), -0.003 * H * (1 + b) / 2, 0);
  s.lift('leftUpperArm', arms + 1.5 * b).lift('rightUpperArm', arms + 1.5 * b);
  s.swing('leftForearm', 8).swing('rightForearm', 8);
};`,
  },
  Walk: {
    seconds: 1.1,
    code: `return (t, s) => {
  const w = wave(t, T), c = wave(t, T, 0.25);
  s.swing('leftThigh', 24 * w).swing('rightThigh', -24 * w);
  s.swing('leftShin', -(6 + 36 * Math.max(0, c))).swing('rightShin', -(6 + 36 * Math.max(0, -c)));
  s.swing('leftFoot', 10 * Math.max(0, c)).swing('rightFoot', 10 * Math.max(0, -c));
  s.lift('leftUpperArm', -12).lift('rightUpperArm', -12);
  s.swing('leftUpperArm', -16 * w).swing('rightUpperArm', 16 * w);
  s.swing('leftForearm', 12 + 8 * Math.max(0, -w)).swing('rightForearm', 12 + 8 * Math.max(0, w));
  s.twist('hips', 5 * w).twist('chest', -6 * w).swing('chest', 2);
  s.move('hips', 0, -0.012 * H * wave(t, T / 2, 0.25), 0);
};`,
  },
  Run: {
    seconds: 0.7,
    code: `return (t, s) => {
  const w = wave(t, T), c = wave(t, T, 0.25);
  s.swing('leftThigh', 42 * w).swing('rightThigh', -42 * w);
  s.swing('leftShin', -(14 + 72 * Math.max(0, c))).swing('rightShin', -(14 + 72 * Math.max(0, -c)));
  s.swing('leftFoot', 14 * Math.max(0, c)).swing('rightFoot', 14 * Math.max(0, -c));
  s.lift('leftUpperArm', -8).lift('rightUpperArm', -8);
  s.swing('leftUpperArm', -34 * w).swing('rightUpperArm', 34 * w);
  s.swing('leftForearm', 75).swing('rightForearm', 75);
  s.swing('spine', 8).swing('chest', 4).twist('chest', -9 * w).twist('hips', 7 * w);
  s.move('hips', 0, 0.03 * H * Math.abs(w) - 0.02 * H, 0);
};`,
  },
  Jump: {
    seconds: 1.1,
    once: true,
    code: `// Crouch, spring up with the arms, tuck in the air, land and stand.
const key = (t, frames) => {
  for (let i = 1; i < frames.length; i++) if (t <= frames[i][0]) {
    const [t0, a] = frames[i - 1], [t1, b] = frames[i];
    const k = smooth(0, 1, (t - t0) / (t1 - t0));
    return a + (b - a) * k;
  }
  return frames[frames.length - 1][1];
};
return (t, s) => {
  const crouch = key(t, [[0, 0], [0.22, 1], [0.34, -0.2], [0.55, 0.35], [0.82, 0.2], [0.92, 0.8], [1.1, 0]]);
  const arms = key(t, [[0, 0], [0.22, -1], [0.4, 1], [0.7, 0.6], [0.92, -0.4], [1.1, 0]]);
  for (const side of ['left', 'right']) {
    s.swing(side + 'Thigh', 50 * crouch).swing(side + 'Shin', -95 * Math.max(0, crouch)).swing(side + 'Foot', 30 * Math.max(0, crouch));
    s.lift(side + 'UpperArm', -10).swing(side + 'UpperArm', 70 * arms).swing(side + 'Forearm', 20 + 20 * Math.max(0, arms));
  }
  s.swing('spine', 18 * Math.max(0, crouch)).swing('head', -8 * Math.max(0, crouch));
  s.move('hips', 0, -0.13 * H * Math.max(0, crouch) + 0.1 * H * key(t, [[0, 0], [0.3, 0], [0.55, 1], [0.82, 0], [1.1, 0]]), 0);
};`,
  },
};
