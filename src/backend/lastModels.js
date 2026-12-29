import { useEffect, useState } from 'react';
import {
  currentModel,
  defaultModel,
  imageTool,
  modelsFor,
} from '../../server/models.js';

/* The model last used for each medium (image, video, 3d, code, audio) on this
   device: picked or run on a canvas, or picked in a medium's composer. New
   canvas nodes and each composer start on it, so the model you used last is
   the one you get next, wherever you are. */

const KEY = 'facet.models';
const EVENT = 'facet:models';

export function readLastModels() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch {
    return {};
  }
}

/** Remembers `seen` ({ medium: model id }) and tells every open view. */
export function saveLastModels(seen) {
  const next = { ...readLastModels(), ...seen };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode: the choice isn't kept */
  }
  window.dispatchEvent(new Event(EVENT));
  return next;
}

/** The last models, kept current as any view (or another tab) saves one. */
export function useLastModels() {
  const [models, setModels] = useState(readLastModels);
  useEffect(() => {
    const sync = () => setModels(readLastModels());
    const other = (e) => e.key === KEY && sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', other);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', other);
    };
  }, []);
  return models;
}

/** The model a new `medium` run starts on, everywhere: the one last used for
    it here (`last`, else the remembered one), else the medium's default
    (Nano Banana 3.0 for images), else the first generator `ready` allows;
    each only when it takes `images` reference images and `can` it. Null
    when none does. */
export function startModelFor(
  medium,
  {
    last = readLastModels()[medium],
    ready = () => true,
    images = 0,
    can = () => true,
  } = {},
) {
  const fits = (m) =>
    m &&
    !imageTool(m) &&
    !m.post &&
    !m.retired &&
    ready(m) &&
    (m.images || 0) >= images &&
    can(m);
  // (One used last before a newer model followed it starts on that one.)
  return (
    [
      modelsFor(medium).find((m) => m.id === currentModel(last)),
      defaultModel(medium),
      ...modelsFor(medium),
    ].find(fits) || null
  );
}
