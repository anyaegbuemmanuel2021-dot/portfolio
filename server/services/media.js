import { randomUUID, createHash } from 'node:crypto';
import { HttpError } from '../lib/validate.js';
import { config } from '../config.js';
import { inflateRawSync } from 'node:zlib';
const now = () => new Date().toISOString();
const MAX_IMAGE_PIXELS = 40_000_000;
const TYPES = { png: ['image/png', 'png'], jpeg: ['image/jpeg', 'jpg'], gif: ['image/gif', 'gif'], webp: ['image/webp', 'webp'], pdf: ['application/pdf', 'pdf'], docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx'], wav: ['audio/wav', 'wav'] };

const MAX_DOCX_ENTRIES = 512;
const MAX_DOCX_UNCOMPRESSED = 64 * 1024 * 1024;
const MAX_DOCX_ENTRY_UNCOMPRESSED = 16 * 1024 * 1024;
const MAX_DOCX_COMPRESSION_RATIO = 100;
function zipCrc32(data) { let crc = 0xffffffff; for (const byte of data) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)); } return (crc ^ 0xffffffff) >>> 0; }

export function isDocxPackage(buf) {
  try {
    if (!Buffer.isBuffer(buf) || buf.length < 22 || buf.length > config.maxUploadBytes) return false;
    const min = Math.max(0, buf.length - 22 - 0xffff);
    let end = -1;
    for (let i = buf.length - 22; i >= min; i--) {
      if (buf.readUInt32LE(i) === 0x06054b50 && i + 22 + buf.readUInt16LE(i + 20) === buf.length) { end = i; break; }
    }
    if (end < 0 || buf.readUInt16LE(end + 4) !== 0 || buf.readUInt16LE(end + 6) !== 0) return false;
    const diskEntries = buf.readUInt16LE(end + 8), entries = buf.readUInt16LE(end + 10);
    const centralSize = buf.readUInt32LE(end + 12), centralOffset = buf.readUInt32LE(end + 16);
    if (!entries || entries !== diskEntries || entries > MAX_DOCX_ENTRIES || centralOffset + centralSize !== end) return false;
    const names = new Set(), required = new Map();
    let cursor = centralOffset, totalUncompressed = 0;
    for (let n = 0; n < entries; n++) {
      if (cursor + 46 > end || buf.readUInt32LE(cursor) !== 0x02014b50) return false;
      const flags = buf.readUInt16LE(cursor + 8), method = buf.readUInt16LE(cursor + 10);
      const compressed = buf.readUInt32LE(cursor + 20), uncompressed = buf.readUInt32LE(cursor + 24);
      const nameLength = buf.readUInt16LE(cursor + 28), extraLength = buf.readUInt16LE(cursor + 30), commentLength = buf.readUInt16LE(cursor + 32);
      const diskStart = buf.readUInt16LE(cursor + 34), externalAttrs = buf.readUInt32LE(cursor + 38), localOffset = buf.readUInt32LE(cursor + 42);
      const recordEnd = cursor + 46 + nameLength + extraLength + commentLength;
      if (recordEnd > end || !nameLength || diskStart !== 0 || (flags & 1) || (method !== 0 && method !== 8)) return false;
      const name = new TextDecoder('utf-8', { fatal: true }).decode(buf.subarray(cursor + 46, cursor + 46 + nameLength));
      if (!name || name.startsWith('/') || name.includes(String.fromCharCode(92)) || name.includes(String.fromCharCode(0)) || name.split('/').some(part => part === '..' || part === '.')) return false;
      if (names.has(name) || ((externalAttrs >>> 16) & 0xf000) === 0xa000) return false;
      names.add(name);
      if (uncompressed > MAX_DOCX_ENTRY_UNCOMPRESSED) return false;
      totalUncompressed += uncompressed;
      if (totalUncompressed > MAX_DOCX_UNCOMPRESSED) return false;
      if (uncompressed > 0 && (compressed === 0 || uncompressed / compressed > MAX_DOCX_COMPRESSION_RATIO)) return false;
      if (localOffset + 30 > centralOffset || buf.readUInt32LE(localOffset) !== 0x04034b50) return false;
      const localNameLength = buf.readUInt16LE(localOffset + 26), localExtraLength = buf.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + localNameLength + localExtraLength;
      if (dataStart + compressed > centralOffset) return false;
      const localName = new TextDecoder('utf-8', { fatal: true }).decode(buf.subarray(localOffset + 30, localOffset + 30 + localNameLength));
      if (localName !== name || buf.readUInt16LE(localOffset + 6) !== flags || buf.readUInt16LE(localOffset + 8) !== method) return false;
      if (name === '[Content_Types].xml' || name === 'word/document.xml') required.set(name, { start: dataStart, compressed, uncompressed, method, crc: buf.readUInt32LE(cursor + 16) });
      cursor = recordEnd;
    }
    if (cursor !== centralOffset + centralSize || !names.has('[Content_Types].xml') || !names.has('word/document.xml') || required.size !== 2) return false;
    const readXml = entry => {
      const packed = buf.subarray(entry.start, entry.start + entry.compressed);
      const data = entry.method === 0 ? packed : inflateRawSync(packed, { maxOutputLength: MAX_DOCX_ENTRY_UNCOMPRESSED });
      if (data.length !== entry.uncompressed || zipCrc32(data) !== entry.crc) throw new Error('Invalid ZIP entry checksum');
      return new TextDecoder('utf-8', { fatal: true }).decode(data);
    };
    const cleanXml = xml => xml.replace(/^\uFEFF/, '').replace(/<\?xml[^?]*\?>/i, '').replace(/<!--[\s\S]*?-->/g, '').trim();
    const typesXml = cleanXml(readXml(required.get('[Content_Types].xml')));
    const documentXml = cleanXml(readXml(required.get('word/document.xml')));
    if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(typesXml + documentXml)) return false;
    const typeRoot = typesXml.match(/^<((?:[A-Za-z_][\w.-]*:)?)Types\b([^>]*)>/);
    const documentRoot = documentXml.match(/^<((?:[A-Za-z_][\w.-]*:)?)document\b([^>]*)>/);
    if (!typeRoot || !documentRoot) return false;
    const attrValue = (attrs, wanted) => {
      const re = /([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
      let match; while ((match = re.exec(attrs))) if (match[1] === wanted) return match[2] ?? match[3];
      return '';
    };
    const typeNsName = typeRoot[1] ? 'xmlns:' + typeRoot[1].slice(0, -1) : 'xmlns';
    const documentNsName = documentRoot[1] ? 'xmlns:' + documentRoot[1].slice(0, -1) : 'xmlns';
    const overrides = [...typesXml.matchAll(/<(?:[A-Za-z_][\w.-]*:)?Override\b([^>]*)\/?\s*>/g)];
    const hasMainDocument = overrides.some(([, attrs]) => attrValue(attrs, 'PartName') === '/word/document.xml' && attrValue(attrs, 'ContentType') === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml');
    return attrValue(typeRoot[2], typeNsName) === 'http://schemas.openxmlformats.org/package/2006/content-types'
      && attrValue(documentRoot[2], documentNsName) === 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
      && hasMainDocument;
  } catch { return false; }
}


const MAX_GIF_FRAMES = 500;
function skipGifSubBlocks(buf, offset) {
  while (offset < buf.length) {
    const size = buf[offset++];
    if (size === 0) return offset;
    if (offset + size > buf.length) return -1;
    offset += size;
  }
  return -1;
}
export function validateGifAnimation(buf) {
  try {
    if (!Buffer.isBuffer(buf) || buf.length < 20 || !['GIF87a', 'GIF89a'].includes(buf.subarray(0, 6).toString())) return false;
    const screenWidth = buf.readUInt16LE(6), screenHeight = buf.readUInt16LE(8), screenFlags = buf[10];
    validateImageDimensions({ width: screenWidth, height: screenHeight });
    const hasGlobalTable = Boolean(screenFlags & 0x80);
    let offset = 13;
    if (hasGlobalTable) offset += 3 * (2 ** ((screenFlags & 0x07) + 1));
    if (offset > buf.length) return false;
    let frames = 0, totalPixels = 0;
    while (offset < buf.length) {
      const marker = buf[offset++];
      if (marker === 0x3b) return frames > 0 && offset === buf.length;
      if (marker === 0x21) {
        if (offset >= buf.length) return false;
        offset = skipGifSubBlocks(buf, offset + 1);
        if (offset < 0) return false;
        continue;
      }
      if (marker !== 0x2c || offset + 9 > buf.length) return false;
      const left = buf.readUInt16LE(offset), top = buf.readUInt16LE(offset + 2);
      const width = buf.readUInt16LE(offset + 4), height = buf.readUInt16LE(offset + 6);
      const flags = buf[offset + 8];
      offset += 9;
      if (!width || !height || left + width > screenWidth || top + height > screenHeight) return false;
      validateImageDimensions({ width, height });
      frames++;
      if (frames > MAX_GIF_FRAMES) throw new HttpError(413, 'GIF contains too many animation frames');
      totalPixels += width * height;
      if (totalPixels > MAX_IMAGE_PIXELS) throw new HttpError(413, 'GIF animation exceeds the 40 megapixel total frame limit');
      const hasLocalTable = Boolean(flags & 0x80);
      if (hasLocalTable) offset += 3 * (2 ** ((flags & 0x07) + 1));
      else if (!hasGlobalTable) return false;
      if (offset >= buf.length) return false;
      const lzwMinimumCodeSize = buf[offset++];
      if (lzwMinimumCodeSize < 2 || lzwMinimumCodeSize > 8) return false;
      offset = skipGifSubBlocks(buf, offset);
      if (offset < 0) return false;
    }
    return false;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    return false;
  }
}


const readUInt24LE = (buf, offset) => buf.readUIntLE(offset, 3);
export function validateWebpAnimation(buf) {
  try {
    if (!Buffer.isBuffer(buf) || buf.length < 12 || buf.subarray(0, 4).toString() !== 'RIFF' || buf.subarray(8, 12).toString() !== 'WEBP') return false;
    if (buf.readUInt32LE(4) + 8 !== buf.length) return false;
    let offset = 12, canvas = null, hasAnimFlag = false, hasAnimControl = false, frames = 0, totalPixels = 0;
    while (offset < buf.length) {
      if (offset + 8 > buf.length) return false;
      const type = buf.subarray(offset, offset + 4).toString();
      const size = buf.readUInt32LE(offset + 4);
      const start = offset + 8, end = start + size, paddedEnd = end + (size & 1);
      if (end > buf.length || paddedEnd > buf.length) return false;
      if (type === 'VP8X') {
        if (size !== 10 || canvas) return false;
        hasAnimFlag = Boolean(buf[start] & 0x02);
        canvas = { width: 1 + readUInt24LE(buf, start + 4), height: 1 + readUInt24LE(buf, start + 7) };
        validateImageDimensions(canvas);
      } else if (type === 'ANIM') {
        if (size !== 6 || hasAnimControl) return false;
        hasAnimControl = true;
      } else if (type === 'ANMF') {
        if (!canvas || !hasAnimFlag || !hasAnimControl || size < 26) return false;
        const left = readUInt24LE(buf, start) * 2, top = readUInt24LE(buf, start + 3) * 2;
        const width = 1 + readUInt24LE(buf, start + 6), height = 1 + readUInt24LE(buf, start + 9);
        if (left + width > canvas.width || top + height > canvas.height) return false;
        validateImageDimensions({ width, height });
        frames++;
        if (frames > MAX_GIF_FRAMES) throw new HttpError(413, 'WebP contains too many animation frames');
        totalPixels += width * height;
        if (totalPixels > MAX_IMAGE_PIXELS) throw new HttpError(413, 'WebP animation exceeds the 40 megapixel total frame limit');
        let inner = start + 16, hasImageData = false;
        while (inner < end) {
          if (inner + 8 > end) return false;
          const innerType = buf.subarray(inner, inner + 4).toString();
          const innerSize = buf.readUInt32LE(inner + 4);
          const innerEnd = inner + 8 + innerSize, innerPaddedEnd = innerEnd + (innerSize & 1);
          if (innerEnd > end || innerPaddedEnd > end) return false;
          if (innerType === 'VP8 ' || innerType === 'VP8L') hasImageData = true;
          else if (innerType !== 'ALPH') return false;
          inner = innerPaddedEnd;
        }
        if (!hasImageData || inner !== end) return false;
      }
      offset = paddedEnd;
    }
    if (offset !== buf.length) return false;
    return hasAnimFlag ? hasAnimControl && frames > 0 : !hasAnimControl && frames === 0;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    return false;
  }
}


export function validateApngAnimation(buf) {
  try {
    if (!Buffer.isBuffer(buf) || buf.length < 33 || !buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return false;
    let offset = 8, canvas = null, expectedFrames = null, frames = 0, totalPixels = 0, seenIdat = false, ended = false;
    while (offset + 12 <= buf.length) {
      const size = buf.readUInt32BE(offset), type = buf.subarray(offset + 4, offset + 8).toString();
      const start = offset + 8, end = start + size, next = end + 4;
      if (end > buf.length || next > buf.length) return false;
      if (type === 'IHDR') {
        if (canvas || offset !== 8 || size !== 13) return false;
        canvas = { width: buf.readUInt32BE(start), height: buf.readUInt32BE(start + 4) };
        validateImageDimensions(canvas);
      } else if (type === 'acTL') {
        if (expectedFrames !== null || seenIdat || size !== 8 || !canvas) return false;
        expectedFrames = buf.readUInt32BE(start);
        if (!expectedFrames) return false;
        if (expectedFrames > MAX_GIF_FRAMES) throw new HttpError(413, 'APNG contains too many animation frames');
      } else if (type === 'fcTL') {
        if (expectedFrames === null || size !== 26) return false;
        const width = buf.readUInt32BE(start + 4), height = buf.readUInt32BE(start + 8);
        const left = buf.readUInt32BE(start + 12), top = buf.readUInt32BE(start + 16);
        if (!width || !height || left + width > canvas.width || top + height > canvas.height) return false;
        validateImageDimensions({ width, height });
        frames++;
        if (frames > MAX_GIF_FRAMES) throw new HttpError(413, 'APNG contains too many animation frames');
        totalPixels += width * height;
        if (totalPixels > MAX_IMAGE_PIXELS) throw new HttpError(413, 'APNG animation exceeds the 40 megapixel total frame limit');
      } else if (type === 'IDAT') {
        seenIdat = true;
      } else if (type === 'IEND') {
        if (size !== 0 || next !== buf.length) return false;
        ended = true;
        break;
      }
      offset = next;
    }
    if (!canvas || !ended || !seenIdat) return false;
    return expectedFrames === null || (frames === expectedFrames && frames > 0);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    return false;
  }
}

export function sniff(b, name = '') { // validate by actual content (magic bytes), never by the client's claim
  if (b.length > 12 && b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return validateApngAnimation(b) ? 'png' : null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg'; if (b.slice(0, 4).toString() === 'GIF8') return validateGifAnimation(b) ? 'gif' : null;
  if (b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP') return validateWebpAnimation(b) ? 'webp' : null; if (b.slice(0, 5).toString() === '%PDF-') return 'pdf';
  if (b[0] === 0x50 && b[1] === 0x4b && /\.docx$/i.test(name)) return isDocxPackage(b) ? 'docx' : null;
  if (b.length >= 44 && b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WAVE' && b.subarray(12, 16).toString() === 'fmt ' && b.readUInt32LE(16) === 16 && b.readUInt16LE(20) === 1 && [1, 2].includes(b.readUInt16LE(22)) && b.readUInt16LE(34) === 16 && b.subarray(36, 40).toString() === 'data' && b.readUInt32LE(40) === b.length - 44) return 'wav';
  return null;
}
export function validateImageDimensions(size) {
  const width = size?.width, height = size?.height;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) {
    throw new HttpError(422, 'Image dimensions could not be verified');
  }
  if (width > MAX_IMAGE_PIXELS / height) {
    throw new HttpError(413, 'Image dimensions exceed the 40 megapixel limit');
  }
  return { width, height };
}

export function imageSize(b, kind) {
  try {
    if (kind === 'png') return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }; if (kind === 'gif') return { width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
    if (kind === 'jpeg') { let i = 2; while (i < b.length) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) }; i += 2 + b.readUInt16BE(i + 2); } }
    if (kind === 'webp') { const t = b.slice(12, 16).toString(); if (t === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) }; if (t === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff }; if (t === 'VP8L') { const v = b.readUInt32LE(21); return { width: (v & 0x3fff) + 1, height: ((v >> 14) & 0x3fff) + 1 }; } }
  } catch { /* fall through */ } return {};
}
let sharpP; const getSharp = () => (sharpP ||= import('sharp').then(m => m.default).catch(() => null)); // optional dependency

// Resolve image dimensions with the optional decoder when the lightweight
// header parser does not understand a valid image variant (notably some JPEGs).
export async function resolveImageDimensions(buf, kind, sharpLoader = getSharp) {
  let size = imageSize(buf, kind);
  if (!Number.isSafeInteger(size.width) || !Number.isSafeInteger(size.height) || size.width < 1 || size.height < 1) {
    const sharp = await sharpLoader();
    if (sharp) {
      try {
        const metadata = await sharp(buf, { failOn: 'error', limitInputPixels: MAX_IMAGE_PIXELS }).metadata();
        size = { width: metadata.width, height: metadata.height };
      } catch {
        // Keep the original validation error below; never trust client metadata.
      }
    }
  }
  return validateImageDimensions(size);
}
export function mediaService(db, storage) {
  const svc = {
    // Migrate existing references to stable same-origin URLs without moving or deleting stored objects.
    async repairPublicUrls() {
      // Older local uploads used /media/<key>. After switching to object
      // storage that static route is no longer mounted. Repair legacy
      // references to the stable same-origin media endpoint.
      const rows = (await db.query('SELECT id, url, storage_key, storage_provider, mime_type, variants FROM media_files WHERE storage_key IS NOT NULL AND storage_provider IN ($1, $2)', [storage.name, 'local'])).rows;
      const localUrl = key => '/api/media/file?key=' + encodeURIComponent(key);
      const repairLegacyUrl = value => {
        if (typeof value !== 'string' || !value) return value;
        try {
          const parsed = new URL(value, 'https://portfolio.invalid');
          if (parsed.pathname.startsWith('/media/')) return localUrl(decodeURIComponent(parsed.pathname.slice('/media/'.length)));
          if (parsed.pathname === '/api/media/file' && parsed.searchParams.has('key')) return localUrl(parsed.searchParams.get('key'));
        } catch {}
        return value;
      };
      let repaired = 0;
      for (const row of rows) {
        const nextUrl = row.storage_provider === 'local' ? localUrl(row.storage_key) : storage.publicUrl(row.storage_key);
        let variants = [];
        try { variants = Array.isArray(row.variants) ? row.variants : JSON.parse(row.variants || '[]'); } catch { variants = []; }
        const nextVariants = variants.map(v => ({ ...v, url: repairLegacyUrl(v.url) }));
        const variantsChanged = JSON.stringify(nextVariants) !== JSON.stringify(variants);
        const isDocument = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'].includes(row.mime_type);
        const cvNeedsProxy = row.storage_provider === 'cloudinary' && isDocument
          && (await db.query('SELECT id FROM biography WHERE cv_url = $1 LIMIT 1', [row.url])).rows.length > 0;
        if (row.url === nextUrl && !variantsChanged && !cvNeedsProxy) continue;
        await db.tx(async tx => {
          if (row.url !== nextUrl) {
            await tx.query('UPDATE media_files SET url = $1 WHERE id = $2', [nextUrl, row.id]);
            await tx.query('UPDATE articles SET featured_image_url = $1 WHERE featured_image_url = $2', [nextUrl, row.url]);
            await tx.query('UPDATE article_images SET url = $1 WHERE url = $2', [nextUrl, row.url]);
            await tx.query('UPDATE articles SET content_md = REPLACE(content_md, $1, $2), content_html = REPLACE(content_html, $1, $2) WHERE content_md LIKE $3 OR content_html LIKE $3', [row.url, nextUrl, `%${row.url}%`]);
            await tx.query('UPDATE article_revisions SET content_md = REPLACE(content_md, $1, $2) WHERE content_md LIKE $3', [row.url, nextUrl, `%${row.url}%`]);
            await tx.query('UPDATE biography SET photo_url = $1 WHERE photo_url = $2', [nextUrl, row.url]);
            await tx.query('UPDATE project_images SET url = $1 WHERE url = $2', [nextUrl, row.url]);
          }
          // Keep the active CV on the portfolio origin. The media route streams it
          // from Cloudinary using a server-generated signed delivery URL.
          if (cvNeedsProxy) await tx.query('UPDATE biography SET cv_url = $1 WHERE cv_url = $2', [localUrl(row.storage_key), row.url]);
          if (variantsChanged) await tx.query('UPDATE media_files SET variants = $1 WHERE id = $2', [JSON.stringify(nextVariants), row.id]);
        });
        repaired++;
      }
      return { checked: rows.length, repaired };
    },
    async upload(buf, { filename = 'upload', folderId = null, alt = null, adminId }) {
      if (!buf.length) throw new HttpError(400, 'Empty file'); if (buf.length > config.maxUploadBytes) throw new HttpError(413, `File exceeds ${config.maxUploadBytes / 1048576} MB limit`);
      const kind = sniff(buf, filename); if (!kind) throw new HttpError(415, 'Unsupported file type. Allowed: PNG, JPEG, GIF, WebP, PDF, DOCX, PCM WAV audio');
      const safeName = String(filename).replace(/[^\w .-]+/g, '_').trim().slice(0, 120) || 'upload';
      let uploadedKeys = [];
      try {
        return await db.tx(async tx => {
          if (tx.dialect === 'postgres') await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['media-name:' + safeName.toLowerCase()]);
          const duplicate = (await tx.query('SELECT id FROM media_files WHERE lower(trim(original_name)) = lower(trim($1)) LIMIT 1', [safeName])).rows[0];
          if (duplicate) throw new HttpError(409, 'Name already exists', { field: 'filename' });
          let [mime, ext] = TYPES[kind]; let data = buf, size = imageSize(buf, kind); const variants = []; const id = randomUUID(); const d = new Date(); const base = `uploads/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${id}`;
          const sharp = ['png', 'jpeg', 'webp'].includes(kind) ? await getSharp() : null;
          if (['png', 'jpeg', 'gif', 'webp'].includes(kind)) {
            size = await resolveImageDimensions(buf, kind, async () => sharp);
          }
          if (sharp) {
            // Image optimization is optional: a decoder/encoder issue must not
            // prevent a valid original image from being saved. Keep the source
            // bytes and let the browser display the original when optimization
            // is unavailable for a particular image.
            try {
              const img = sharp(buf, { failOn: 'error', limitInputPixels: MAX_IMAGE_PIXELS }).rotate();
              const meta = await img.metadata();
              if (meta.width && meta.height && meta.width * meta.height > MAX_IMAGE_PIXELS) throw new HttpError(413, 'Image dimensions exceed the 40 megapixel limit');
              const out = await img.resize({ width: Math.min(meta.width || 2400, 2400), withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
              if (out.data.length < buf.length) { data = out.data; mime = 'image/webp'; ext = 'webp'; size = { width: out.info.width, height: out.info.height }; }
              for (const w of [480, 960]) if ((size.width || 0) > w) {
                const v = await sharp(data, { limitInputPixels: MAX_IMAGE_PIXELS }).resize({ width: w }).webp({ quality: 78 }).toBuffer();
                const variantKey = `${base}-${w}.webp`;
                await storage.put(variantKey, v, 'image/webp');
                uploadedKeys.push(variantKey);
                variants.push({ width: w, url: storage.publicUrl(variantKey) });
              }
            } catch (error) {
              if (error instanceof HttpError) throw error;
              await Promise.all(uploadedKeys.map(key => storage.remove(key).catch(() => {})));
              uploadedKeys = [];
              data = buf;
              mime = TYPES[kind][0];
              ext = TYPES[kind][1];
              size = imageSize(buf, kind);
              variants.length = 0;
            }
          }
          const key = `${base}.${ext}`; await storage.put(key, data, mime); uploadedKeys.push(key);
          const row = { id, folder_id: folderId, storage_provider: storage.name, storage_key: key, url: storage.publicUrl(key), original_name: safeName, mime_type: mime, size_bytes: data.length, width: size.width || null, height: size.height || null, checksum: createHash('sha256').update(data).digest('hex'), alt_text: alt, variants: JSON.stringify(variants), created_by: adminId, created_at: now() };
          const keys = Object.keys(row); await tx.query(`INSERT INTO media_files (${keys.join(',')}) VALUES (${keys.map((_, i) => '
        });
      } catch (error) {
        await Promise.all(uploadedKeys.map(key => storage.remove(key).catch(() => {})));
        throw error;
      }
    },
    async list({ q, type, folderId, page = 1, limit = 30 }) { const w = [], p = []; if (q) { p.push('%' + q + '%'); w.push(`(original_name ILIKE $${p.length} OR alt_text ILIKE $${p.length})`); } if (type === 'image') w.push("mime_type LIKE 'image/%'"); if (type === 'document') w.push("mime_type NOT LIKE 'image/%'"); if (folderId) { p.push(folderId); w.push(`folder_id = $${p.length}`); } const cl = w.length ? ' WHERE ' + w.join(' AND ') : ''; limit = Math.min(Math.max(Math.floor(+limit) || 30, 1), 100);
      const total = Number((await db.query(`SELECT COUNT(*) AS c FROM media_files${cl}`, p)).rows[0].c); const rows = (await db.query(`SELECT * FROM media_files${cl} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${(Math.max(parseInt(page) || 1, 1) - 1) * limit}`, p)).rows.map(r => ({ ...r, variants: r.variants ? JSON.parse(r.variants) : [] })); return { rows, total, page: +page, limit }; },
    usage: async id => (await db.query('SELECT entity, entity_id FROM media_usage_references WHERE media_id = $1', [id])).rows,
    async remove(id, { force = false } = {}) { const m = (await db.query('SELECT * FROM media_files WHERE id = $1', [id])).rows[0]; if (!m) throw new HttpError(404, 'Not found'); const u = await svc.usage(id); if (u.length && !force) throw new HttpError(409, `This file is used in ${u.length} place(s). Remove it from them first.`, { usage: u });
      await storage.remove(m.storage_key).catch(() => {}); for (const v of JSON.parse(m.variants || '[]')) await storage.remove(v.url.split('/').slice(-4).join('/')).catch(() => {}); await db.query('DELETE FROM media_files WHERE id = $1', [id]); },
    async syncUsage(entity, entityId, urls) { await db.query('DELETE FROM media_usage_references WHERE entity = $1 AND entity_id = $2', [entity, entityId]); for (const u of [...new Set((urls || []).filter(Boolean))]) { const m = (await db.query('SELECT id FROM media_files WHERE url = $1', [u])).rows[0]; if (m) await db.query('INSERT INTO media_usage_references (id,media_id,entity,entity_id,created_at) VALUES ($1,$2,$3,$4,$5)', [randomUUID(), m.id, entity, entityId, now()]); } },
    stats: async () => { const r = (await db.query('SELECT COUNT(*) AS c, COALESCE(SUM(size_bytes),0) AS s FROM media_files')).rows[0]; return { files: Number(r.c), bytes: Number(r.s) }; },
  };
  return svc;
}
 + (i + 1)).join(',')})`, keys.map(k => row[k]));
          // A newly uploaded PDF/DOCX is the new active CV. Store a same-origin
          // URL so the public frontend can stream the registered object through
          // /api/media/file regardless of whether the backing store is Cloudinary
          // or local storage.
          if (['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'].includes(mime)) {
            const cvUrl = '/api/media/file?key=' + encodeURIComponent(key);
            const biography = (await tx.query('SELECT id FROM biography LIMIT 1')).rows[0];
            if (biography) {
              await tx.query('UPDATE biography SET cv_url = $1, updated_at = $2 WHERE id = $3', [cvUrl, now(), biography.id]);
            } else {
              await tx.query('INSERT INTO biography (id, headline, body, photo_url, cv_url, updated_at) VALUES ($1, $2, $3, $4, $5, $6)', [randomUUID(), null, null, null, cvUrl, now()]);
            }
          }
          return { ...row, variants, optimized: !!sharp };
        });
      } catch (error) {
        await Promise.all(uploadedKeys.map(key => storage.remove(key).catch(() => {})));
        throw error;
      }
    },
    async list({ q, type, folderId, page = 1, limit = 30 }) { const w = [], p = []; if (q) { p.push('%' + q + '%'); w.push(`(original_name ILIKE $${p.length} OR alt_text ILIKE $${p.length})`); } if (type === 'image') w.push("mime_type LIKE 'image/%'"); if (type === 'document') w.push("mime_type NOT LIKE 'image/%'"); if (folderId) { p.push(folderId); w.push(`folder_id = $${p.length}`); } const cl = w.length ? ' WHERE ' + w.join(' AND ') : ''; limit = Math.min(Math.max(Math.floor(+limit) || 30, 1), 100);
      const total = Number((await db.query(`SELECT COUNT(*) AS c FROM media_files${cl}`, p)).rows[0].c); const rows = (await db.query(`SELECT * FROM media_files${cl} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${(Math.max(parseInt(page) || 1, 1) - 1) * limit}`, p)).rows.map(r => ({ ...r, variants: r.variants ? JSON.parse(r.variants) : [] })); return { rows, total, page: +page, limit }; },
    usage: async id => (await db.query('SELECT entity, entity_id FROM media_usage_references WHERE media_id = $1', [id])).rows,
    async remove(id, { force = false } = {}) { const m = (await db.query('SELECT * FROM media_files WHERE id = $1', [id])).rows[0]; if (!m) throw new HttpError(404, 'Not found'); const u = await svc.usage(id); if (u.length && !force) throw new HttpError(409, `This file is used in ${u.length} place(s). Remove it from them first.`, { usage: u });
      await storage.remove(m.storage_key).catch(() => {}); for (const v of JSON.parse(m.variants || '[]')) await storage.remove(v.url.split('/').slice(-4).join('/')).catch(() => {}); await db.query('DELETE FROM media_files WHERE id = $1', [id]); },
    async syncUsage(entity, entityId, urls) { await db.query('DELETE FROM media_usage_references WHERE entity = $1 AND entity_id = $2', [entity, entityId]); for (const u of [...new Set((urls || []).filter(Boolean))]) { const m = (await db.query('SELECT id FROM media_files WHERE url = $1', [u])).rows[0]; if (m) await db.query('INSERT INTO media_usage_references (id,media_id,entity,entity_id,created_at) VALUES ($1,$2,$3,$4,$5)', [randomUUID(), m.id, entity, entityId, now()]); } },
    stats: async () => { const r = (await db.query('SELECT COUNT(*) AS c, COALESCE(SUM(size_bytes),0) AS s FROM media_files')).rows[0]; return { files: Number(r.c), bytes: Number(r.s) }; },
  };
  return svc;
}
