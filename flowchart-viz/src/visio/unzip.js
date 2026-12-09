// Minimal ZIP reader for .vsdx packages (a .vsdx is a ZIP of XML files).
// Runs unchanged in the browser and in Node >= 18: inflating uses the
// platform's DecompressionStream, so there is no dependency.

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// Opens a ZIP held in memory. Returns { names, has(name), readText(name) };
// entries are only decompressed when read.
export function openZip(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // The end-of-central-directory record sits in the last 22..65557 bytes.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Not a .vsdx file (it is not a ZIP package).");

  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  if (p === 0xffffffff) throw new Error("ZIP64 packages are not supported.");

  const utf8 = new TextDecoder("utf-8");
  const entries = new Map();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== CENTRAL) throw new Error("Corrupt ZIP central directory.");
    const flags = view.getUint16(p + 8, true);
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = utf8.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    entries.set(name, { flags, method, size, local });
    p += 46 + nameLen + extraLen + commentLen;
  }

  async function readBytes(name) {
    const e = entries.get(name);
    if (!e) throw new Error(`Missing part in .vsdx: ${name}`);
    if (e.flags & 1) throw new Error("Encrypted .vsdx files are not supported.");
    if (view.getUint32(e.local, true) !== LOCAL) throw new Error(`Corrupt ZIP entry: ${name}`);
    const start = e.local + 30 + view.getUint16(e.local + 26, true) + view.getUint16(e.local + 28, true);
    const data = bytes.subarray(start, start + e.size);
    if (e.method === 0) return data;
    if (e.method === 8) return inflateRaw(data);
    throw new Error(`Unsupported ZIP compression (method ${e.method}) in ${name}`);
  }

  return {
    names: [...entries.keys()],
    has: (name) => entries.has(name),
    readText: async (name) => utf8.decode(await readBytes(name)),
  };
}
