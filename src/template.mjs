import { gunzipSync, deflateRawSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';

const FILE = new URL('../template.b64', import.meta.url);
let cached;

/** The starter dashboard, shipped gzipped to keep the package small. */
export async function template() {
  if (cached) return cached;
  const encoded = (await readFile(FILE, 'utf8')).replace(/\s+/g, '');
  const parsed = JSON.parse(gunzipSync(Buffer.from(encoded, 'base64')).toString('utf8'));
  if (!Array.isArray(parsed?.files) || parsed.files.length === 0
      || parsed.files.some(file => typeof file?.path !== 'string' || typeof file?.content !== 'string')) {
    throw new Error('TEMPLATE_INVALID');
  }
  cached = parsed.files;
  return cached;
}

function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Minimal ZIP writer: explicit files only, no directories, no Zip64. */
export function zip(files) {
  const local = [], central = [];
  let offset = 0, size = 0;
  for (const file of files) {
    const name = Buffer.from(file.path, 'utf8');
    const data = Buffer.from(file.content, 'utf8');
    const packed = deflateRawSync(data);
    const crc = crc32(data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x0800, 6);
    header.writeUInt16LE(8, 8);
    header.writeUInt16LE(0x0021, 12);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(packed.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(name.length, 26);
    local.push(header, name, packed);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    header.copy(entry, 6, 4, 30);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, name);
    offset += header.length + name.length + packed.length;
    size += entry.length + name.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, ...central, end]);
}

export async function templateZip() {
  return zip(await template());
}
