import { randomBytes } from 'node:crypto';
import { copyFile, mkdir, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { TROUBLESHOOTING_HINTS, toIoError, VdbiIoError } from '../errors/hierarchy.ts';
import { MAX_OUTPUT_BYTES, normalizeOutputPath, type NormalizedOutputPath } from './path.ts';

export type AtomicWriteOptions = {
  /** Maximum UTF-8 byte length allowed for the generated output. */
  maxBytes?: number;
  /** Keep a `<filename>.bak` copy of the previous output before replacing it. */
  backup?: boolean;
  /** Project-relative path reported in diagnostics. */
  displayPath?: string;
};

export type AtomicWriteResult = {
  path: NormalizedOutputPath;
  bytes: number;
  backedUp: boolean;
  tempPath: string;
};

function tempFilePath(target: string): string {
  return `${target}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
}

async function fileSize(path: string): Promise<number> {
  try {
    return (await stat(path)).size;
  } catch {
    return 0;
  }
}

/**
 * Writes generated output safely: path confinement, size limit, temp-file write,
 * optional backup of an existing target, and atomic rename into place.
 * Temporary files and backups are cleaned up on failure so outputs are never left half-written.
 */
export async function atomicWriteText(
  root: string,
  relativeOutputPath: string,
  content: string,
  options: AtomicWriteOptions = {},
): Promise<AtomicWriteResult> {
  const path = normalizeOutputPath(root, relativeOutputPath);
  const displayPath = options.displayPath ?? path.relative;
  const maxBytes = options.maxBytes ?? MAX_OUTPUT_BYTES;
  const bytes = Buffer.byteLength(content, 'utf8');
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new VdbiIoError('INVALID_OUTPUT_LIMIT', `Invalid output byte limit: ${String(maxBytes)}`, {
      path: displayPath,
      hint: TROUBLESHOOTING_HINTS.OUTPUT_TOO_LARGE,
    });
  }
  if (bytes > maxBytes) {
    throw new VdbiIoError(
      'OUTPUT_TOO_LARGE',
      `Generated output is ${bytes} bytes, exceeding the ${maxBytes}-byte limit`,
      { path: displayPath, hint: TROUBLESHOOTING_HINTS.OUTPUT_TOO_LARGE },
    );
  }

  try {
    await mkdir(path.directory, { recursive: true });
  } catch (error) {
    throw toIoError(error, 'OUTPUT_WRITE_FAILED', { path: displayPath });
  }

  const temp = tempFilePath(path.absolute);
  const backup = join(path.directory, `${path.filename}.bak`);
  let hadTarget = false;
  let backedUp = false;

  try {
    await writeFile(temp, content, { encoding: 'utf8', flag: 'wx' });
    hadTarget = await exists(path.absolute) || (await fileSize(path.absolute)) > 0;
    if (hadTarget && options.backup !== false) {
      try {
        await copyFile(path.absolute, backup);
        backedUp = true;
      } catch (error) {
        throw toIoError(error, 'OUTPUT_BACKUP_FAILED', { path: displayPath });
      }
    }
    try {
      await rename(temp, path.absolute);
    } catch (error) {
      throw toIoError(error, 'OUTPUT_RENAME_FAILED', { path: displayPath });
    }
    return { path, bytes, backedUp, tempPath: temp };
  } catch (error) {
    await rm(temp, { force: true }).catch(() => {});
    if (backedUp && !hadTarget) {
      await rm(backup, { force: true }).catch(() => {});
    }
    throw error;
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** Best-effort removal of a stale temporary file created by an interrupted write. */
export async function cleanupTempFile(path: string): Promise<boolean> {
  try {
    await unlink(path);
    return true;
  } catch {
    return false;
  }
}
