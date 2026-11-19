import { isAbsolute, posix, relative, resolve, sep } from 'node:path';
import { VdbiValidationError } from '../errors/hierarchy.ts';

export const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

export type NormalizedOutputPath = {
  /** Project-relative POSIX path, safe for diagnostics and manifests. */
  relative: string;
  /** Absolute resolved path guaranteed to stay inside root. */
  absolute: string;
  /** Directory portion of the absolute path. */
  directory: string;
  /** Final path segment. */
  filename: string;
};

function normalizeSlashes(value: string): string {
  return value.replace(/\\/g, '/');
}

/**
 * Normalizes a user-supplied output path and confines it to `root`.
 * Rejects empty paths, NUL bytes, absolute/drive-qualified paths, UNC prefixes,
 * and any `..` segment that would escape the project root.
 */
