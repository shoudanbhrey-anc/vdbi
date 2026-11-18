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
