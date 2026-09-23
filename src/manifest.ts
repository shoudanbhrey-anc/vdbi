import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MANIFEST_FILENAME = 'config/manifest.json';

export type LegacySource = {
  id: string;
  originalPath: string;
  path: string;
  sha256: string;
  sizeBytes: number;
  encoding: string;
  status: 'archived';
  publishable: boolean;
  note: string;
};

export type Manifest = {
  schemaVersion: number;
  project: { name: string; description: string; version: string };
  directories: Record<string, string>;
  legacySources: LegacySource[];
};

export class ManifestError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'ManifestError';
    this.code = code;
  }
}

export function getProjectRoot(fromUrl: string = import.meta.url): string {
  return resolve(dirname(fileURLToPath(fromUrl)), '..');
}

export function isSafeRelativePath(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.includes('\0')) {
    return false;
  }
  if (isAbsolute(value) || /^[a-zA-Z]:[\\/]/.test(value)) {
    return false;
  }
  const normalized = value.replace(/\\/g, '/');
  const segments = normalized.split('/');
  return segments.every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

export function assertSafeRelativePath(value: unknown, field: string): string {
  if (!isSafeRelativePath(value)) {
    throw new ManifestError('UNSAFE_PATH', `Invalid relative path for ${field}: ${String(value)}`);
  }
  return value;
}

export function resolveInside(root: string, relativePath: string): string {
  assertSafeRelativePath(relativePath, 'relativePath');
  const base = resolve(root);
  const target = resolve(base, relativePath);
  const rel = relative(base, target);
  if (rel.startsWith('..') || isAbsolute(rel) || rel.split(sep).includes('..')) {
    throw new ManifestError('PATH_ESCAPE', `Path escapes project root: ${relativePath}`);
  }
  return target;
}

