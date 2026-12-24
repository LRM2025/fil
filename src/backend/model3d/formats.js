/* The files the 3D editor exports (exports.js makes them), as plain data
   the server checks the agent's export command with. */

export const EXPORTS = {
  glb: { label: 'GLB', note: 'As it is, for any 3D tool', ext: 'glb' },
  web: {
    label: 'For the web',
    note: 'Compressed, WebP textures up to 2048 px',
    ext: 'glb',
    suffix: 'web',
  },
  game: {
    label: 'For a game engine',
    note: 'Unity, Unreal, Godot: plain GLB, textures up to 2048 px',
    ext: 'glb',
    suffix: 'game',
  },
  ar: {
    label: 'For AR on iPhone and iPad',
    note: 'USDZ for AR Quick Look',
    ext: 'usdz',
  },
  print: {
    label: 'For 3D printing',
    note: 'STL, in millimetres',
    ext: 'stl',
    suffix: 'print',
  },
  obj: {
    label: 'OBJ',
    note: 'With its materials and textures, zipped',
    ext: 'zip',
    suffix: 'obj',
  },
  fbx: {
    label: 'FBX',
    note: 'Skeleton and motions too, for Blender, Maya, Unity or Unreal',
    ext: 'fbx',
  },
  vrm: {
    label: 'VRM',
    note: 'A rigged character as an avatar, for VTuber apps and avatar worlds',
    ext: 'vrm',
  },
};
export const PRINT_HEIGHTS = [50, 100, 150, 200, 300];
/* What a print can be made with (printCheck.js): the thinnest wall each
   makes well, in millimetres. */
export const PRINTERS = {
  filament: { label: 'Filament', wall: 0.8 },
  resin: { label: 'Resin', wall: 0.4 },
};
