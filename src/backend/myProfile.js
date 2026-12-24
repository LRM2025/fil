import { useSyncExternalStore } from 'react';
import { supabase as db, unwrap } from './supabase.js';
import { useAuth } from './authContext.js';
import { keptAnswer } from './workspaceCache.js';

/* Your own profile: name, photo and who your posts show, shared by
   everything that shows you and by Settings, which saves it. Null until it
   loads. */

let state = { profile: null };
const subs = new Set();
let pending = null;

function put(profile) {
  state = { profile };
  for (const f of subs) f();
}

const photoOf = (path) =>
  path
    ? db.storage.from('avatars').getPublicUrl(path).data?.publicUrl || null
    : null;
const FIELDS = 'id, display_name, avatar, post_as';
const read = (row) => ({
  id: row.id,
  name: row.display_name,
  photo: photoOf(row.avatar),
  // Who your posts show by default, if you chose (posts.js authorFor).
  postAs: row.post_as
    ? {
        ...row.post_as,
        ...(row.post_as.avatar ? { avatar: photoOf(row.post_as.avatar) } : {}),
      }
    : null,
});

/** Reads it once. */
export function loadMyProfile() {
  pending ||= db
    .from('profiles')
    .select(FIELDS)
    .limit(1)
    .single()
    .then((r) => put(read(unwrap(r))))
    .catch((e) => {
      pending = null;
      throw e;
    });
  return pending;
}

/** Saves what `patch` has: `name`, `avatar` (a path uploadPhoto gave, or
    null for none) and `postAs`. */
export async function saveMyProfile({ name, avatar, postAs }) {
  const { data } = await db.auth.getSession();
  const row = {
    ...(name !== undefined ? { display_name: name } : {}),
    ...(avatar !== undefined ? { avatar } : {}),
    ...(postAs !== undefined ? { post_as: postAs } : {}),
  };
  put(
    read(
      unwrap(
        await db
          .from('profiles')
          .update(row)
          .eq('id', data.session.user.id)
          .select(FIELDS)
          .single(),
      ),
    ),
  );
}

/** `photo` (squarePhoto's) kept in your folder of the avatars: its path. */
export async function uploadPhoto(photo, uid, name = '') {
  const path = `${uid}/${name}${crypto.randomUUID()}.${photo.type === 'image/webp' ? 'webp' : 'jpg'}`;
  const { error } = await db.storage.from('avatars').upload(path, photo, {
    contentType: photo.type,
    cacheControl: '31536000',
    upsert: false,
  });
  if (error)
    throw new Error(error.message || 'That photo didn’t upload. Try again.');
  return path;
}

export function useMyProfile() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => state,
  );
}

/** You as Fil shows you, for posts made as you (posts.js): your name and
    photo, as last seen while they load. */
export function useMe() {
  const { profile } = useMyProfile();
  const user = useAuth()?.user;
  const kept = user && !profile ? keptAnswer(user.id, 'profile', 'me') : null;
  return {
    name: profile?.name || kept?.name || null,
    photo: (profile ? profile.photo : kept?.photo) || null,
    postAs: profile?.postAs || null,
  };
}

const SIDE = 400;

/** A picture cropped to its centre square, 400 px, as WebP (JPEG where
    the browser can't make WebP). */
export async function squarePhoto(file) {
  if (!/^image\/(png|jpeg|webp|gif|avif|heic|heif)$/.test(file?.type || ''))
    throw new Error('Choose a JPG, PNG or WebP picture.');
  if (file.size > 20 * 1024 * 1024)
    throw new Error('Choose a picture under 20 MB.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => {
      throw new Error('That picture couldn’t be read. Try a JPG or PNG.');
    });
    const w = img.naturalWidth,
      h = img.naturalHeight,
      side = Math.min(w, h),
      size = Math.min(SIDE, side);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      img,
      (w - side) / 2,
      (h - side) / 2,
      side,
      side,
      0,
      0,
      size,
      size,
    );
    const blob = (type, q) =>
      new Promise((done) => canvas.toBlob(done, type, q));
    let out = await blob('image/webp', 0.9);
    if (out?.type !== 'image/webp') out = await blob('image/jpeg', 0.9);
    if (!out)
      throw new Error('That picture couldn’t be read. Try a JPG or PNG.');
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}
