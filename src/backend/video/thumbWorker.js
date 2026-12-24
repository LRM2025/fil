/* A filmstrip's frames as small JPEGs (media.js), away from the editor's
   busy main thread: each picture comes as a bitmap, and goes back as a link
   to its JPEG; the link is let go of here too. */
self.onmessage = async ({ data }) => {
  if (data.revoke) return URL.revokeObjectURL(data.revoke);
  const { id, bmp } = data;
  try {
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    c.getContext('2d').drawImage(bmp, 0, 0);
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.7 });
    self.postMessage({ id, url: URL.createObjectURL(blob) });
  } catch {
    self.postMessage({ id, url: null });
  } finally {
    bmp.close();
  }
};
