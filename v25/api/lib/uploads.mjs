const jpeg = /^data:image\/jpeg;base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const sof = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

export function validJpeg(value, maxLength) {
  if (typeof value !== 'string' || value.length > maxLength || !jpeg.test(value)) return false;
  const bytes = Buffer.from(value.slice(23), 'base64');
  if (bytes.length < 14 || bytes[0] !== 255 || bytes[1] !== 216 || bytes.at(-2) !== 255 || bytes.at(-1) !== 217) return false;
  let dimensions = false;
  for (let cursor = 2; cursor + 4 < bytes.length;) {
    if (bytes[cursor++] !== 255) return false;
    while (bytes[cursor] === 255) cursor++;
    const marker = bytes[cursor++];
    if (cursor + 2 > bytes.length) return false;
    const length = bytes.readUInt16BE(cursor);
    if (length < 2 || cursor + length > bytes.length - 2) return false;
    if (sof.has(marker)) {
      if (dimensions || length < 8) return false;
      const height = bytes.readUInt16BE(cursor + 3);
      const width = bytes.readUInt16BE(cursor + 5);
      if (!width || !height || width > 2048 || height > 2048) return false;
      dimensions = true;
    }
    if (marker === 218) return dimensions && cursor + length < bytes.length - 2;
    cursor += length;
  }
  return false;
}
