/**
 * Streamochi Automated Media SEO Engine:
 *  - Pure-Node real image dimension detector (`readImageDimensions`) for JPEG, PNG, and WebP.
 *  - Pure-Node Adobe XMP APP1 metadata embedder (`embedJpegXmp`) — writes Creator, Credit,
 *    Copyright, License URL, Title, Description & Keywords straight into every uploaded JPEG.
 *  - Responsive WebP `srcset` variant generator (`generateWebpVariants`: 480w, 960w, 1600w)
 *    via `scripts/lib/media_process.py` (gracefully skips when Python/Pillow isn't installed).
 *  - Video metadata probe & sharp poster extraction (`probeVideoAndPoster`) via `ffprobe` & `ffmpeg`
 *    (gracefully falls back to 15000ms default if unavailable).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const PY_WORKER = path.join(THIS_DIR, 'media_process.py');

function xmlEsc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Reads exact pixel width & height from JPEG, PNG, or WebP buffers with zero external deps.
 */
export function readImageDimensions(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return null;

  // PNG: signature + IHDR chunk
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return {
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
    };
  }

  // WebP: RIFF....WEBP
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X' && buf.length >= 30) {
      const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      return { width, height };
    }
    if (chunk === 'VP8 ' && buf.length >= 30 && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a) {
      return {
        width: buf.readUInt16LE(26) & 0x3fff,
        height: buf.readUInt16LE(28) & 0x3fff,
      };
    }
    if (chunk === 'VP8L' && buf.length >= 25 && buf[20] === 0x2f) {
      const b0 = buf[21], b1 = buf[22], b2 = buf[23], b3 = buf[24];
      return {
        width: 1 + (((b1 & 0x3f) << 8) | b0),
        height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)),
      };
    }
    return null;
  }

  // JPEG: scan markers for SOF0/SOF1/SOF2
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) {
        i += 1;
        continue;
      }
      const marker = buf[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
      const segLen = buf.readUInt16BE(i + 2);
      if (segLen < 2 || i + 2 + segLen > buf.length) break;
      if (marker >= 0xc0 && marker <= 0xc3) {
        return {
          height: buf.readUInt16BE(i + 5),
          width: buf.readUInt16BE(i + 7),
        };
      }
      i += 2 + segLen;
    }
  }
  return null;
}

const XMP_HEADER = Buffer.from('http://ns.adobe.com/xap/1.0/\0', 'ascii');

/**
 * Builds an Adobe XMP RDF/XML packet containing IPTC-compatible ownership, license,
 * title, description, and keyword tags readable directly by Google Images & Lens.
 */
export function buildXmpPacket({
  title = '',
  description = '',
  creator = 'Streamochi',
  credit = 'Streamochi',
  copyrightNotice = `© ${new Date().getUTCFullYear()} Streamochi. All rights reserved.`,
  licenseUrl = 'https://streamochi.com/license/',
  keywords = [],
} = {}) {
  const kwList = (Array.isArray(keywords) ? keywords : [])
    .map((k) => String(k || '').trim())
    .filter(Boolean)
    .slice(0, 14);
  const xmp = `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about=""
      xmlns:dc="http://purl.org/dc/elements/1.1/"
      xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"
      xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/">
      <dc:format>image/jpeg</dc:format>
      <photoshop:Credit>${xmlEsc(credit)}</photoshop:Credit>
      <photoshop:Headline>${xmlEsc(title)}</photoshop:Headline>
      <xmpRights:Marked>True</xmpRights:Marked>
      <xmpRights:WebStatement>${xmlEsc(licenseUrl)}</xmpRights:WebStatement>
      <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xmlEsc(title)}</rdf:li></rdf:Alt></dc:title>
      <dc:description><rdf:Alt><rdf:li xml:lang="x-default">${xmlEsc(description)}</rdf:li></rdf:Alt></dc:description>
      <dc:rights><rdf:Alt><rdf:li xml:lang="x-default">${xmlEsc(copyrightNotice)}</rdf:li></rdf:Alt></dc:rights>
      <dc:creator><rdf:Seq><rdf:li>${xmlEsc(creator)}</rdf:li></rdf:Seq></dc:creator>
      <dc:subject><rdf:Bag>${kwList.map((k) => `<rdf:li>${xmlEsc(k)}</rdf:li>`).join('')}</rdf:Bag></dc:subject>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
  return Buffer.from(xmp, 'utf8');
}

/**
 * Inserts (or replaces) an XMP APP1 segment inside a JPEG buffer.
 * Leaves non-JPEG buffers untouched and returns `{ buffer, embedded }`.
 */
export function embedJpegXmp(jpegBuf, meta = {}) {
  if (!Buffer.isBuffer(jpegBuf) || jpegBuf.length < 4 || jpegBuf[0] !== 0xff || jpegBuf[1] !== 0xd8) {
    return { buffer: jpegBuf, embedded: false };
  }
  const packet = buildXmpPacket(meta);
  const payload = Buffer.concat([XMP_HEADER, packet]);
  if (payload.length + 2 > 65535) {
    return { buffer: jpegBuf, embedded: false };
  }
  const app1Header = Buffer.alloc(4);
  app1Header[0] = 0xff;
  app1Header[1] = 0xe1;
  app1Header.writeUInt16BE(payload.length + 2, 2);
  const xmpSegment = Buffer.concat([app1Header, payload]);

  // Strip any existing XMP APP1 segment to prevent duplicate metadata blocks
  const out = [jpegBuf.subarray(0, 2), xmpSegment];
  let i = 2;
  let copiedRest = false;
  while (i + 3 < jpegBuf.length && jpegBuf[i] === 0xff) {
    const marker = jpegBuf[i + 1];
    if (marker === 0xda || marker === 0xd9) {
      out.push(jpegBuf.subarray(i));
      copiedRest = true;
      break;
    }
    const segLen = jpegBuf.readUInt16BE(i + 2);
    if (segLen < 2 || i + 2 + segLen > jpegBuf.length) {
      out.push(jpegBuf.subarray(i));
      copiedRest = true;
      break;
    }
    const isOldXmp =
      marker === 0xe1 &&
      segLen >= XMP_HEADER.length + 2 &&
      jpegBuf.subarray(i + 4, i + 4 + XMP_HEADER.length).equals(XMP_HEADER);
    if (!isOldXmp) {
      out.push(jpegBuf.subarray(i, i + 2 + segLen));
    }
    i += 2 + segLen;
  }
  if (!copiedRest && i < jpegBuf.length) out.push(jpegBuf.subarray(i));
  return { buffer: Buffer.concat(out), embedded: true };
}

let cachedPythonBin = null;
function findPython() {
  if (cachedPythonBin !== null) return cachedPythonBin;
  for (const bin of ['python3', 'python']) {
    try {
      execFileSync(bin, ['-c', 'import PIL'], { stdio: 'ignore', timeout: 3000 });
      cachedPythonBin = bin;
      return bin;
    } catch {
      // try next
    }
  }
  cachedPythonBin = '';
  return '';
}

/**
 * Generates crisp WebP responsive variants (`480w`, `960w`, `1600w`, never upscaling)
 * using Python Pillow (`scripts/lib/media_process.py`). Returns array of `{ w, ext, data }`.
 */
export function generateWebpVariants(imageBuf, { widths = [480, 960, 1600], quality = 82 } = {}) {
  if (!Buffer.isBuffer(imageBuf) || imageBuf.length < 32 || !fs.existsSync(PY_WORKER)) return [];
  const py = findPython();
  if (!py) return [];

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-img-'));
  try {
    const inFile = path.join(tmpDir, 'input.bin');
    fs.writeFileSync(inFile, imageBuf);
    const outRaw = execFileSync(
      py,
      [PY_WORKER, inFile, tmpDir, widths.join(','), String(quality)],
      { encoding: 'utf8', timeout: 15000 },
    );
    const meta = JSON.parse(outRaw.trim() || '{}');
    const variants = [];
    for (const v of meta.variants || []) {
      const f = path.join(tmpDir, v.filename);
      if (fs.existsSync(f)) {
        variants.push({ w: Number(v.w), ext: '.webp', data: fs.readFileSync(f) });
      }
    }
    return variants;
  } catch {
    return [];
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

let cachedHasFfprobe = null;
let cachedHasFfmpeg = null;
function hasCmd(bin) {
  try {
    execFileSync(bin, ['-version'], { stdio: 'ignore', timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Uses `ffprobe` & `ffmpeg` (when available) to extract exact duration, resolution,
 * and a crisp poster JPG frame (around 0.8s in, avoiding black fade-ins).
 */
export function probeVideoAndPoster(videoBuf, ext = '.mp4') {
  const result = { duration_ms: 15000, width: null, height: null, posterBuf: null };
  if (!Buffer.isBuffer(videoBuf) || videoBuf.length < 64) return result;
  if (cachedHasFfprobe === null) cachedHasFfprobe = hasCmd('ffprobe');
  if (cachedHasFfmpeg === null) cachedHasFfmpeg = hasCmd('ffmpeg');
  if (!cachedHasFfprobe && !cachedHasFfmpeg) return result;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-vid-'));
  try {
    const inFile = path.join(tmpDir, `clip${ext}`);
    fs.writeFileSync(inFile, videoBuf);

    if (cachedHasFfprobe) {
      try {
        const raw = execFileSync(
          'ffprobe',
          ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', inFile],
          { encoding: 'utf8', timeout: 10000 },
        );
        const info = JSON.parse(raw || '{}');
        const durSec = Number(info.format?.duration);
        if (Number.isFinite(durSec) && durSec >= 0.5) {
          result.duration_ms = Math.round(durSec * 1000);
        }
        const st = info.streams?.[0];
        if (st?.width && st?.height) {
          result.width = Number(st.width);
          result.height = Number(st.height);
        }
      } catch {
        // keep defaults
      }
    }

    if (cachedHasFfmpeg) {
      const seekSec = Math.max(0.1, Math.min(0.8, (result.duration_ms / 1000) * 0.15));
      const posterFile = path.join(tmpDir, 'poster.jpg');
      try {
        execFileSync(
          'ffmpeg',
          ['-y', '-ss', seekSec.toFixed(2), '-i', inFile, '-frames:v', '1', '-q:v', '3', posterFile],
          { stdio: 'ignore', timeout: 15000 },
        );
        if (fs.existsSync(posterFile)) {
          result.posterBuf = fs.readFileSync(posterFile);
        }
      } catch {
        // non-fatal
      }
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  return result;
}
