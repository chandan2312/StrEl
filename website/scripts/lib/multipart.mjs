/**
 * Zero-dependency binary-safe RFC 7578 multipart/form-data parser.
 * Preserves binary file uploads (JPEG/PNG/WebP/MP4/ZIP) byte-for-byte without UTF-8 corruption.
 */

const CRLF = Buffer.from('\r\n');
const HEADER_END = Buffer.from('\r\n\r\n');

function extractBoundary(contentType) {
  if (typeof contentType !== 'string') return null;
  const lower = contentType.toLowerCase();
  if (!lower.startsWith('multipart/form-data')) return null;
  const match = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  const raw = match ? match[1] || match[2] : null;
  if (!raw || raw.length > 200) return null;
  return raw;
}

function parseHeaders(headerBuf) {
  const text = headerBuf.toString('utf8');
  const headers = {};
  for (const line of text.split(/\r\n/)) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    headers[key] = val;
  }
  return headers;
}

function parseContentDisposition(value) {
  if (!value) return { name: null, filename: null };
  const nameMatch = value.match(/name="([^"]+)"/i) || value.match(/name=([^;\s]+)/i);
  const fileMatch = value.match(/filename="([^"]*)"/i) || value.match(/filename=([^;\s]+)/i);
  return {
    name: nameMatch ? nameMatch[1] : null,
    filename: fileMatch ? fileMatch[1] : null,
  };
}

export function parseMultipart(bodyBuffer, contentTypeHeader, { maxParts = 30 } = {}) {
  const boundary = extractBoundary(contentTypeHeader);
  if (!boundary) {
    throw new Error('Invalid or missing multipart/form-data boundary');
  }

  const delimiter = Buffer.from(`--${boundary}`);
  const fields = {};
  const files = [];

  let cursor = bodyBuffer.indexOf(delimiter);
  if (cursor === -1) {
    throw new Error('Malformed multipart payload: opening boundary not found');
  }

  let partCount = 0;
  while (cursor !== -1) {
    let partStart = cursor + delimiter.length;
    // Closing boundary "--<boundary>--"
    if (bodyBuffer.slice(partStart, partStart + 2).equals(Buffer.from('--'))) {
      break;
    }
    if (bodyBuffer.slice(partStart, partStart + 2).equals(CRLF)) {
      partStart += 2;
    } else if (bodyBuffer[partStart] === 0x0a) {
      partStart += 1;
    }

    const nextBoundary = bodyBuffer.indexOf(delimiter, partStart);
    if (nextBoundary === -1) {
      throw new Error('Malformed multipart payload: closing boundary not found');
    }

    partCount += 1;
    if (partCount > maxParts) {
      throw new Error(`Too many multipart parts (max ${maxParts})`);
    }

    // Strip the single trailing CRLF before the next boundary delimiter
    let partEnd = nextBoundary;
    if (partEnd >= 2 && bodyBuffer[partEnd - 2] === 0x0d && bodyBuffer[partEnd - 1] === 0x0a) {
      partEnd -= 2;
    } else if (partEnd >= 1 && bodyBuffer[partEnd - 1] === 0x0a) {
      partEnd -= 1;
    }

    const headerSep = bodyBuffer.indexOf(HEADER_END, partStart);
    if (headerSep === -1 || headerSep > partEnd) {
      throw new Error('Malformed multipart part: missing header separator');
    }

    const headers = parseHeaders(bodyBuffer.slice(partStart, headerSep));
    const data = bodyBuffer.slice(headerSep + HEADER_END.length, partEnd);
    const { name, filename } = parseContentDisposition(headers['content-disposition']);

    if (name) {
      if (filename !== null && filename !== '') {
        files.push({
          fieldName: name,
          filename,
          contentType: headers['content-type'] || 'application/octet-stream',
          data,
        });
      } else if (filename === '') {
        // Ignore empty file input slots
      } else {
        const value = data.toString('utf8');
        if (!fields[name]) fields[name] = [];
        fields[name].push(value);
      }
    }

    cursor = nextBoundary;
  }

  return { fields, files };
}
