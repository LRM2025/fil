/* The camera and microphone before they're opened, for the recorders
   (RecordKit.jsx shares these): whether they're allowed, and why one
   couldn't be opened. */

/** Whether `kind` ('camera', 'microphone') is allowed: 'granted', 'denied'
    or 'prompt' (not asked yet, or this browser doesn't say). */
export async function access(kind) {
  try {
    return (
      (await navigator.permissions?.query({ name: kind }))?.state || 'prompt'
    );
  } catch {
    return 'prompt';
  }
}

// Why the camera couldn't be opened, from getUserMedia's error.
export function trouble(err) {
  const n = err?.name;
  // Allowed here, but kept from the browser by the computer's own settings.
  if (
    n === 'NotAllowedError' ||
    n === 'SecurityError' ||
    n === 'PermissionDeniedError'
  )
    return /system/i.test(err?.message || '') ? 'system' : 'denied';
  if (
    n === 'NotFoundError' ||
    n === 'DevicesNotFoundError' ||
    n === 'OverconstrainedError'
  )
    return 'none';
  if (n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError')
    return 'busy';
  return 'error';
}
