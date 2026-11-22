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
export function normalizeOutputPath(root: string, input: unknown): NormalizedOutputPath {
  if (typeof input !== 'string' || input.trim() === '' || input.includes('\0')) {
    throw new VdbiValidationError('UNSAFE_OUTPUT_PATH', 'Output path must be a non-empty string without NUL bytes', {
      hint: 'Pass --out as a project-relative path such as dist/build.json.',
    });
  }
  const cleaned = normalizeSlashes(input.trim());
  if (isAbsolute(cleaned) || /^[a-zA-Z]:/.test(cleaned) || cleaned.startsWith('//')) {
    throw new VdbiValidationError('UNSAFE_OUTPUT_PATH', `Absolute or drive-qualified output path is not allowed: ${input}`, {
      hint: 'Use a project-relative path confined to the project root.',
    });
  }
  const segments = cleaned.split('/').filter((segment) => segment !== '' && segment !== '.');
  if (segments.length === 0 || segments.some((segment) => segment === '..')) {
    throw new VdbiValidationError('UNSAFE_OUTPUT_PATH', `Unsafe output path: ${input}`, {
      hint: 'Output paths must not contain ".." traversal segments.',
    });
  }
  const posixRelative = posix.normalize(segments.join('/'));
  const base = resolve(root);
  const absolute = resolve(base, ...posixRelative.split('/'));
  const rel = relative(base, absolute);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel) || rel.split(sep).includes('..')) {
    throw new VdbiValidationError('OUTPUT_PATH_ESCAPE', `Output path escapes project root: ${input}`, {
      hint: 'Choose a destination inside the project root.',
    });
  }
  return {
    relative: posixRelative,
    absolute,
    directory: resolve(absolute, '..'),
    filename: posix.basename(posixRelative),
  };
}

export type PathCheck = { ok: true; normalized: NormalizedOutputPath } | { ok: false; error: VdbiValidationError };

/** Non-throwing variant of normalizeOutputPath for optional sections and callers. */
export function checkOutputPath(root: string, input: unknown): PathCheck {
  try {
    return { ok: true, normalized: normalizeOutputPath(root, input) };
  } catch (error) {
    return { ok: false, error: error as VdbiValidationError };
  }
}
