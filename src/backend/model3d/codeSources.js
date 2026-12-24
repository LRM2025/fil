/* The source of Fil's 3D runtime (filScene.js and the files it imports),
   as text, for Export › Code to ship as it is (codeExport.js), and its
   types (TYPES, filScene.d.ts, as fil-scene/index.d.ts). Loaded only when code
   is exported; the list is every file filScene.js imports. */
import basisCheck from './basisCheck.js?raw';
import curves from './curves.js?raw';
import types from './filScene.d.ts?raw';
import filScene from './filScene.js?raw';
import interact from './interact.js?raw';
import layerKinds from './layerKinds.js?raw';
import layerLib from './layerLib.js?raw';
import look from './look.js?raw';
import lookFloor from './lookFloor.js?raw';
import lookRender from './lookRender.js?raw';
import lookShaders from './lookShaders.js?raw';
import motion from './motion.js?raw';
import shaderKinds from './shaderKinds.js?raw';
import shaderLib from './shaderLib.js?raw';
import shots from './shots.js?raw';
import states from './states.js?raw';
import textAnim from './textAnim.js?raw';
import textKinds from './textKinds.js?raw';
import videoKinds from './videoKinds.js?raw';
import videoPlay from './videoPlay.js?raw';
import particleKinds from './particleKinds.js?raw';
import particleSim from './particleSim.js?raw';
import particlePlay from './particlePlay.js?raw';
import physicsKinds from './physicsKinds.js?raw';
import physicsPlay from './physicsPlay.js?raw';
import webKinds from './webKinds.js?raw';
import webPlay from './webPlay.js?raw';
import timeline from './timeline.js?raw';
import logic from './logic.js?raw';
import dragPlay from './dragPlay.js?raw';
import soundPlay from './soundPlay.js?raw';
import liveText from './liveText.js?raw';
import bones from './bones.js?raw';
import swingPlay from './swingPlay.js?raw';

export const TYPES = types;

export const SOURCES = {
  'basisCheck.js': basisCheck,
  'curves.js': curves,
  'filScene.js': filScene,
  'interact.js': interact,
  'look.js': look,
  'lookFloor.js': lookFloor,
  'lookRender.js': lookRender,
  'lookShaders.js': lookShaders,
  'motion.js': motion,
  'shaderKinds.js': shaderKinds,
  'layerKinds.js': layerKinds,
  'layerLib.js': layerLib,
  'shaderLib.js': shaderLib,
  'shots.js': shots,
  'states.js': states,
  'textAnim.js': textAnim,
  'textKinds.js': textKinds,
  'videoKinds.js': videoKinds,
  'videoPlay.js': videoPlay,
  'particleKinds.js': particleKinds,
  'particleSim.js': particleSim,
  'particlePlay.js': particlePlay,
  'physicsKinds.js': physicsKinds,
  'physicsPlay.js': physicsPlay,
  'webKinds.js': webKinds,
  'webPlay.js': webPlay,
  'timeline.js': timeline,
  'logic.js': logic,
  'dragPlay.js': dragPlay,
  'soundPlay.js': soundPlay,
  'liveText.js': liveText,
  'bones.js': bones,
  'swingPlay.js': swingPlay,
};
