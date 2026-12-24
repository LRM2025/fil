/* The AI providers Fil works with, for Settings › API keys and the server
   (server/keys.js): what a key turns on, where to get one, and the name it
   goes by in .env.local. The keys themselves are never here. */
export const KEY_PROVIDERS = [
  {
    id: 'anthropic',
    name: 'Anthropic',
    does: 'Chat, planning, prompt review, the agents, and pages with Claude',
    get: 'https://platform.claude.com/settings/keys',
    env: 'ANTHROPIC_API_KEY',
    first: true,
  },
  {
    id: 'openai',
    name: 'OpenAI',
    does: 'GPT Image, pages with GPT, and voices',
    get: 'https://platform.openai.com/api-keys',
    env: 'OPENAI_API_KEY',
    first: true,
  },
  {
    id: 'google',
    name: 'Google',
    does: 'Nano Banana images, Gemini video, pages and voices, Lyria music',
    get: 'https://aistudio.google.com/apikey',
    env: 'GEMINI_API_KEY',
    first: true,
  },
  {
    id: 'elevenlabs',
    name: 'ElevenLabs',
    does: 'Voices, sound effects, music, captions and translated video',
    get: 'https://elevenlabs.io/app/settings/api-keys',
    env: 'ELEVENLABS_API_KEY',
    first: true,
  },
  {
    id: 'fal',
    name: 'fal',
    does: 'Finer edges on a person cut out of a video',
    get: 'https://fal.ai/dashboard/keys',
    env: 'FAL_KEY',
  },
  {
    id: 'byteplus',
    name: 'BytePlus',
    does: 'Seedream images and Seedance video',
    get: 'https://console.byteplus.com/ark/apiKey',
    env: 'BYTEPLUS_API_KEY',
  },
  {
    id: 'kling',
    name: 'Kling',
    does: 'Kling 3.0 video',
    get: 'https://app.klingai.com/global/dev/api-key',
    env: 'KLING_API_KEY',
  },
  {
    id: 'higgsfield',
    name: 'Higgsfield',
    does: 'Soul, Qwen, Wan, HappyHorse, Kling 4.0 and Grok Imagine images',
    get: 'https://cloud.higgsfield.ai/api-keys',
    env: 'HF_API_KEY',
  },
  {
    id: 'xai',
    name: 'xAI',
    does: 'Grok Imagine video, Grok pages, voices and captions',
    get: 'https://console.x.ai',
    env: 'XAI_API_KEY',
  },
  {
    id: 'minimax',
    name: 'MiniMax',
    does: 'MiniMax video and pages',
    get: 'https://platform.minimax.io/user-center/basic-information/interface-key',
    env: 'MINIMAX_API_KEY',
  },
  {
    id: 'ideogram',
    name: 'Ideogram',
    does: 'Ideogram images',
    get: 'https://ideogram.ai/manage-api',
    env: 'IDEOGRAM_API_KEY',
  },
  {
    id: 'bfl',
    name: 'Black Forest Labs',
    does: 'FLUX images and video',
    get: 'https://dashboard.bfl.ai',
    env: 'BFL_API_KEY',
  },
  {
    id: 'magnific',
    name: 'Magnific',
    does: 'Image upscaling and cutouts',
    get: 'https://www.magnific.com/developers/dashboard',
    env: 'MAGNIFIC_API_KEY',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    does: 'MAI images',
    get: 'https://openrouter.ai/settings/keys',
    env: 'OPENROUTER_API_KEY',
  },
  {
    id: 'moonshot',
    name: 'Moonshot AI',
    does: 'Pages with Kimi',
    get: 'https://platform.moonshot.ai/console/api-keys',
    env: 'MOONSHOT_API_KEY',
  },
  {
    id: 'meta',
    name: 'Meta',
    does: 'Muse images, video and pages',
    get: 'https://dev.meta.ai',
    env: 'META_API_KEY',
  },
  {
    id: 'tripo',
    name: 'Tripo',
    does: '3D models, rigs, motions, parts and textures',
    get: 'https://platform.tripo3d.ai/api-keys',
    env: 'TRIPO_API_KEY',
  },
  {
    id: 'meshy',
    name: 'Meshy',
    does: '3D models and motions',
    get: 'https://www.meshy.ai/settings/api',
    env: 'MESHY_API_KEY',
  },
  {
    id: 'heygen',
    name: 'HeyGen',
    does: 'Talking photos',
    get: 'https://app.heygen.com/settings?nav=API',
    env: 'HEYGEN_API_KEY',
  },
  {
    id: 'cleanvoice',
    name: 'Cleanvoice',
    does: 'Cleaning up voice recordings',
    get: 'https://app.cleanvoice.ai/settings',
    env: 'CLEANVOICE_API_KEY',
  },
  {
    id: 'nvidia',
    name: 'NVIDIA',
    does: 'Eye contact in a video',
    get: 'https://build.nvidia.com/settings/api-keys',
    env: 'NVIDIA_API_KEY',
  },
];

export const keyProvider = (id) =>
  KEY_PROVIDERS.find((p) => p.id === id) || null;
/** A provider's name with its article: "a Kling key", "an OpenAI key". */
export const aKey = (id) => {
  const name = keyProvider(id)?.name || id;
  return `${/^(?:[AEIO]|xAI|NVIDIA)/.test(name) ? 'an' : 'a'} ${name} key`;
};
const KEYS_PLACE = 'Settings › API keys';
/** What a feature with no key says: `what` names it (“Prompt review”). */
export const needsKey = (id, what = '') =>
  `${what ? `${what} needs` : 'Needs'} ${aKey(id)}. Add it in ${KEYS_PLACE}.`;
/** Whether words `s` ask for a key (needsKey's), so they come with a way to
    add one. */
export const asksForKey = (s) =>
  typeof s === 'string' && s.includes(`Add it in ${KEYS_PLACE}`);
