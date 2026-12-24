/* 3D templates to start from: open-source rigged characters, each a GLB in
   public/templates/3d/ with a picture beside it. The 3D editor's Add menu
   puts one in the scene, the canvas's + menu makes a 3D model of one, and
   the agent adds them by name. They're in metres, standing on their base
   at the origin facing +z, in their idle's first pose, with every motion
   they came with. Their makers and licences are in licenses/. */

const t = (id, name, note) => ({
  id,
  name,
  note,
  file: `/templates/3d/${id}.glb`,
  thumb: `/templates/3d/${id}.webp`,
});

export const TEMPLATES_3D = [
  t(
    'char-knight',
    'Knight',
    'Sword and spiked shield, 76 motions, by Kay Lousberg (KayKit)',
  ),
  t(
    'char-robot',
    'Robot',
    'Walk, run, wave, dance and 3 faces, by Tomás Laulhé (Quaternius)',
  ),
  t(
    'char-fox',
    'Fox',
    'Walk, run and look around. Model by PixelMannen; rig and motions by tomkranis, CC BY 4.0',
  ),
];

/** The template called `name` (its id or name, any case), or null. */
export function templateNamed(name) {
  const s = String(name || '')
    .trim()
    .toLowerCase();
  if (!s) return null;
  return (
    TEMPLATES_3D.find((x) => x.id === s || x.name.toLowerCase() === s) ||
    TEMPLATES_3D.find((x) => x.name.toLowerCase().includes(s)) ||
    null
  );
}
