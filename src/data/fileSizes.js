/* How large files may be, and how sizes read. */

const MB = 1024 * 1024,
  GB = 1024 * MB;

/** The largest file Fil takes, in bytes: a browser can hold it whole. */
export const FILE_MAX = 2 * GB;

/** Bytes as people read them: 950 KB, 12.4 MB, 2.1 GB. */
export function bytes(n) {
  const v = Math.max(0, Number(n) || 0);
  if (v >= GB)
    return `${(v / GB).toFixed(v >= 10 * GB ? 0 : 1).replace(/\.0$/, '')} GB`;
  if (v >= MB)
    return `${(v / MB).toFixed(v >= 100 * MB ? 0 : 1).replace(/\.0$/, '')} MB`;
  return `${Math.max(1, Math.round(v / 1024))} KB`;
}

/** Why file `name` of `size` bytes can't be added, or ''. */
export const fileTooBig = (name, size) =>
  size <= FILE_MAX
    ? ''
    : `${name} is ${bytes(size)}: files can be up to ${bytes(FILE_MAX)}.`;
