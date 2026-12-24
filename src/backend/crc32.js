/* CRC-32, as ZIP files check what they hold (designSystem.js zipFiles,
   driveZip.js), in a module of its own so a page that only zips needs
   nothing else. */

let table;
/** The CRC-32 of `bytes`, or of what came before them (`crc`) and them, so
    a file read in pieces is checked as it comes (driveZip.js). */
export function crc32(bytes, crc = 0) {
  table ||= Uint32Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  let c = (crc ^ 0xffffffff) >>> 0;
  for (let i = 0; i < bytes.length; i++)
    c = table[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
