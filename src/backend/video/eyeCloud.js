/* Eye contact by NVIDIA Maxine (server/eyeContact.js), what the Edit tab
   (VideoLook.jsx) and the server share: the model a run is kept under, how
   long a video may be, what a run costs and the rate its video is made at.
   NVIDIA's model redraws the eyes looking into the lens wherever they look
   within 20° of it, and leaves looks further away as they were. */

export const EYE_MODEL = 'nvidia/maxine-eye-contact';
// What a GPU running it costs a minute of video, about (an L4 makes a
// minute in a little over one), and a credit is a cent of that.
export const EYE_USD_MINUTE = 0.07;
// 15 minutes at most: NVIDIA's ~1.1× the video's length and the file both ways:
// a video up to 10 minutes.
export const EYE_MAX_S = 10 * 60;

/** What eye contact on a video `seconds` long costs, in dollars (each minute
    begun) and cents. */
export const eyeUsd = (seconds) =>
  Math.max(1, Math.ceil(Math.max(0, seconds) / 60 - 1e-9)) * EYE_USD_MINUTE;
export const eyeCredits = (seconds) =>
  Math.max(1, Math.ceil(eyeUsd(seconds) * 100 - 1e-6));

/** The bit rate NVIDIA makes a `bytes`-long, `seconds`-long video at:
    about its own (NVIDIA's default is far higher), within 3–16 Mbit/s. */
export const eyeBitrate = (bytes, seconds) =>
  seconds > 0
    ? Math.round(Math.min(16e6, Math.max(3e6, ((bytes * 8) / seconds) * 1.1)))
    : 8e6;

/** The video eye contact makes of `name`: "Take 3 (eye contact).mp4". */
export const eyeName = (name) =>
  `${String(name || 'Video')
    .replace(/\.\w{2,5}$/, '')
    .replace(/\s*\(eye contact\)$/i, '')
    .slice(0, 180)} (eye contact).mp4`;
