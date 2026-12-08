import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export function toWebpKey(storageKey) {
  return storageKey.replace(/\.(jpe?g|png|bmp|tiff?|webp)$/i, '') + '.webp';
}

async function getWidth(filePath) {
  try {
    const { stdout } = await execFileAsync('sips', ['-g', 'pixelWidth', filePath]);
    const m = stdout.match(/pixelWidth:\s*(\d+)/);
    return m ? Number(m[1]) : 0;
  } catch {
    return 0;
  }
}

/**
 * Compress a raster image buffer to WebP (max width 1600px, quality 82) via cwebp.
 * Skips SVGs, GIFs, or outputs that are not smaller than the original.
 */
export async function compressToWebpBuffer(buf, origKey, origMime = 'image/jpeg', { maxWidth = 1600, quality = 82 } = {}) {
  const origBytes = buf.byteLength;
  const lower = `${origKey} ${origMime}`.toLowerCase();
  if (lower.includes('svg') || lower.includes('gif')) {
    return { buf, key: origKey, mimeType: origMime, origBytes, finalBytes: origBytes, savedBytes: 0, compressed: false };
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tectrom-cwebp-'));
  const inPath = path.join(tmpDir, 'input');
  const outPath = path.join(tmpDir, 'output.webp');
  try {
    await fs.writeFile(inPath, buf);
    const width = await getWidth(inPath);
    const args = ['-q', String(quality), '-mt'];
    if (width > maxWidth) args.push('-resize', String(maxWidth), '0');
    args.push(inPath, '-o', outPath);
    await execFileAsync('cwebp', args);
    const webpBuf = await fs.readFile(outPath);
    if (webpBuf.byteLength > 0 && webpBuf.byteLength < origBytes) {
      return {
        buf: webpBuf,
        key: toWebpKey(origKey),
        mimeType: 'image/webp',
        origBytes,
        finalBytes: webpBuf.byteLength,
        savedBytes: origBytes - webpBuf.byteLength,
        compressed: true,
      };
    }
  } catch {
    // Fall back to original buffer on unsupported formats
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }

  return { buf, key: origKey, mimeType: origMime, origBytes, finalBytes: origBytes, savedBytes: 0, compressed: false };
}
