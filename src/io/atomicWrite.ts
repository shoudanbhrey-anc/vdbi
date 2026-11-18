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
