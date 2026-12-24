/** `body` (a File or Blob) uploaded to `path` in storage bucket `bucket`
    by the database client `db` (its key `key`) as the client's own upload sends
    it, telling `onProgress(sent, total)` as its bytes go: { data, error } as
    that upload answers. If this one doesn't store it (or there's no way to hear
    it go: a stand-in client), the client's own upload does, `onProgress(null,
    null)` saying how far is no longer known, and its answer stands. */
export async function uploadWith(
  db,
  key,
  bucket,
  path,
  body,
  options,
  onProgress,
) {
  const files = db.storage.from(bucket);
  const plain = () => files.upload(path, body, options);
  if (
    !files.url ||
    typeof XMLHttpRequest === 'undefined' ||
    typeof Blob === 'undefined' ||
    !(body instanceof Blob)
  )
    return plain();
  const {
    data: { session },
  } = await db.auth.getSession();
  // As storage-js sends a Blob: a form, the file under no name.
  const form = new FormData();
  form.append('cacheControl', '3600');
  form.append('', body);
  const sent = await new Promise((done) => {
    const x = new XMLHttpRequest();
    x.open('POST', `${files.url}/object/${bucket}/${path}`);
    // Its own headers (lower-cased), then the ones its fetch adds: a name
    // set twice would be sent as both.
    const headers = {};
    for (const [k, v] of Object.entries({
      ...files.headers,
      apikey: key,
      authorization: `Bearer ${session?.access_token || key}`,
      'x-upsert': 'false',
    }))
      headers[k.toLowerCase()] = v;
    for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) =>
      e.lengthComputable && onProgress?.(e.loaded, e.total);
    x.onload = () => {
      if (x.status < 200 || x.status >= 300) return done(null);
      let out = null;
      try {
        out = JSON.parse(x.responseText);
      } catch {
        /* stored all the same */
      }
      done({ data: { path, id: out?.Id, fullPath: out?.Key }, error: null });
    };
    x.onerror = x.onabort = x.ontimeout = () => done(null);
    x.send(form);
  });
  if (sent) return sent;
  onProgress?.(null, null);
  return plain();
}
