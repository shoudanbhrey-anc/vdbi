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

export type PipelineConfig = {
  sourceDirectory: string;
  allowedExtensions: string[];
  allowedEncodings: string[];
  maxDocumentBytes: number;
  maxRenderedBodyChars: number;
};

export type Manifest = {
  schemaVersion: number;
  project: { name: string; description: string; version: string };
  directories: Record<string, string>;
  pipeline: PipelineConfig;
  legacySources: LegacySource[];
};

export const DEFAULT_PIPELINE_CONFIG: PipelineConfig = {
  sourceDirectory: 'docs/legacy',
  allowedExtensions: ['.md'],
  allowedEncodings: ['utf8'],
  maxDocumentBytes: 1_000_000,
  maxRenderedBodyChars: 200_000,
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

export function validateManifest(input: unknown): Manifest {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new ManifestError('INVALID_MANIFEST', 'Manifest root must be a JSON object');
  }
  const data = input as Record<string, unknown>;
  if (data.schemaVersion !== 1) {
    throw new ManifestError('UNSUPPORTED_SCHEMA', `Unsupported schemaVersion: ${String(data.schemaVersion)}`);
  }
  const project = data.project;
  if (project === null || typeof project !== 'object' || Array.isArray(project)) {
    throw new ManifestError('INVALID_PROJECT', 'Manifest project must be an object');
  }
  const p = project as Record<string, unknown>;
  for (const key of ['name', 'description', 'version']) {
    if (typeof p[key] !== 'string' || (p[key] as string).trim() === '') {
      throw new ManifestError('INVALID_PROJECT', `Manifest project.${key} must be a non-empty string`);
    }
  }
  const directories = data.directories;
  if (directories === null || typeof directories !== 'object' || Array.isArray(directories)) {
    throw new ManifestError('INVALID_DIRECTORIES', 'Manifest directories must be an object');
  }
  for (const [key, value] of Object.entries(directories as Record<string, unknown>)) {
    assertSafeRelativePath(value, `directories.${key}`);
  }
  const pipeline = validatePipelineConfig(data.pipeline, directories as Record<string, string>);
  if (!Array.isArray(data.legacySources)) {
    throw new ManifestError('INVALID_SOURCES', 'Manifest legacySources must be an array');
  }
  const ids = new Set<string>();
  const sources: LegacySource[] = data.legacySources.map((entry, index) => {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new ManifestError('INVALID_SOURCE', `legacySources[${index}] must be an object`);
    }
    const s = entry as Record<string, unknown>;
    for (const key of ['id', 'originalPath', 'path', 'sha256', 'encoding', 'note']) {
      if (typeof s[key] !== 'string' || (s[key] as string).trim() === '') {
        throw new ManifestError('INVALID_SOURCE', `legacySources[${index}].${key} must be a non-empty string`);
      }
    }
    if (typeof s.sizeBytes !== 'number' || !Number.isSafeInteger(s.sizeBytes) || s.sizeBytes < 0) {
      throw new ManifestError('INVALID_SOURCE', `legacySources[${index}].sizeBytes must be a non-negative safe integer`);
    }
    if (s.status !== 'archived') {
      throw new ManifestError('INVALID_SOURCE', `legacySources[${index}].status must be "archived"`);
    }
    if (typeof s.publishable !== 'boolean') {
      throw new ManifestError('INVALID_SOURCE', `legacySources[${index}].publishable must be a boolean`);
    }
    if (!/^[0-9a-f]{64}$/.test(s.sha256 as string)) {
      throw new ManifestError('INVALID_SOURCE', `legacySources[${index}].sha256 must be a lowercase hex SHA-256 digest`);
    }
    assertSafeRelativePath(s.originalPath, `legacySources[${index}].originalPath`);
    assertSafeRelativePath(s.path, `legacySources[${index}].path`);
    const id = s.id as string;
    if (ids.has(id)) {
      throw new ManifestError('DUPLICATE_SOURCE_ID', `Duplicate legacy source id: ${id}`);
    }
    ids.add(id);
    return {
      id,
      originalPath: s.originalPath as string,
      path: s.path as string,
      sha256: s.sha256 as string,
      sizeBytes: s.sizeBytes,
      encoding: s.encoding as string,
      status: 'archived',
      publishable: s.publishable as boolean,
      note: s.note as string,
    };
  });
  return {
    schemaVersion: 1,
    project: {
      name: p.name as string,
      description: p.description as string,
      version: p.version as string,
    },
    directories: directories as Record<string, string>,
    pipeline,
    legacySources: sources,
  };
}

function validatePipelineConfig(input: unknown, directories: Record<string, string>): PipelineConfig {
  if (input === undefined) {
    return { ...DEFAULT_PIPELINE_CONFIG };
  }
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new ManifestError('INVALID_PIPELINE', 'Manifest pipeline must be an object');
  }
  const p = input as Record<string, unknown>;

  const sourceDirectory = p.sourceDirectory === undefined
    ? DEFAULT_PIPELINE_CONFIG.sourceDirectory
    : p.sourceDirectory;
  assertSafeRelativePath(sourceDirectory, 'pipeline.sourceDirectory');
  const declaredDirs = new Set(Object.values(directories));
  if (!declaredDirs.has(sourceDirectory as string)) {
    throw new ManifestError(
      'INVALID_PIPELINE',
      `pipeline.sourceDirectory must be declared in directories: ${String(sourceDirectory)}`,
    );
  }

  const allowedExtensions = p.allowedExtensions === undefined
    ? [...DEFAULT_PIPELINE_CONFIG.allowedExtensions]
    : p.allowedExtensions;
  if (!Array.isArray(allowedExtensions) || allowedExtensions.length === 0) {
    throw new ManifestError('INVALID_PIPELINE', 'pipeline.allowedExtensions must be a non-empty array');
  }
  for (const ext of allowedExtensions) {
    if (typeof ext !== 'string' || !/^\.[a-z0-9]+$/.test(ext)) {
      throw new ManifestError('INVALID_PIPELINE', `Invalid file extension in pipeline.allowedExtensions: ${String(ext)}`);
    }
  }

  const allowedEncodings = p.allowedEncodings === undefined
    ? [...DEFAULT_PIPELINE_CONFIG.allowedEncodings]
    : p.allowedEncodings;
  if (!Array.isArray(allowedEncodings) || allowedEncodings.length === 0) {
    throw new ManifestError('INVALID_PIPELINE', 'pipeline.allowedEncodings must be a non-empty array');
  }
  for (const enc of allowedEncodings) {
    if (typeof enc !== 'string' || !/^[a-z0-9_-]+$/i.test(enc)) {
      throw new ManifestError('INVALID_PIPELINE', `Invalid encoding in pipeline.allowedEncodings: ${String(enc)}`);
    }
  }

  const maxDocumentBytes = p.maxDocumentBytes === undefined
    ? DEFAULT_PIPELINE_CONFIG.maxDocumentBytes
    : p.maxDocumentBytes;
  if (typeof maxDocumentBytes !== 'number' || !Number.isSafeInteger(maxDocumentBytes) || maxDocumentBytes < 1) {
    throw new ManifestError('INVALID_PIPELINE', 'pipeline.maxDocumentBytes must be a positive safe integer');
  }

  const maxRenderedBodyChars = p.maxRenderedBodyChars === undefined
    ? DEFAULT_PIPELINE_CONFIG.maxRenderedBodyChars
    : p.maxRenderedBodyChars;
  if (typeof maxRenderedBodyChars !== 'number' || !Number.isSafeInteger(maxRenderedBodyChars) || maxRenderedBodyChars < 1) {
    throw new ManifestError('INVALID_PIPELINE', 'pipeline.maxRenderedBodyChars must be a positive safe integer');
  }

  return {
    sourceDirectory: sourceDirectory as string,
    allowedExtensions: allowedExtensions as string[],
    allowedEncodings: allowedEncodings as string[],
    maxDocumentBytes,
    maxRenderedBodyChars,
  };
}

export async function loadManifest(root: string = getProjectRoot()): Promise<Manifest> {
  const manifestPath = resolveInside(root, MANIFEST_FILENAME);
  let raw: string;
  try {
    raw = await readFile(manifestPath, 'utf8');
  } catch (error) {
    throw new ManifestError('MANIFEST_READ_FAILED', `Unable to read manifest at ${manifestPath}: ${(error as Error).message}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new ManifestError('MANIFEST_PARSE_FAILED', `Unable to parse manifest JSON: ${(error as Error).message}`);
  }
  return validateManifest(parsed);
}

export type IntegrityResult = {
  id: string;
  path: string;
  ok: boolean;
  expectedSha256: string;
  actualSha256: string | null;
  expectedBytes: number;
  actualBytes: number | null;
  reason: string | null;
};

export async function verifyLegacySource(
  root: string,
  source: LegacySource,
): Promise<IntegrityResult> {
  const target = resolveInside(root, source.path);
  const result: IntegrityResult = {
    id: source.id,
    path: source.path,
    ok: false,
    expectedSha256: source.sha256,
    actualSha256: null,
    expectedBytes: source.sizeBytes,
    actualBytes: null,
    reason: null,
  };
  let data: Buffer;
  try {
    data = await readFile(target);
  } catch (error) {
    result.reason = `read_failed: ${(error as Error).message}`;
    return result;
  }
  result.actualBytes = data.length;
  result.actualSha256 = createHash('sha256').update(data).digest('hex');
  if (data.length !== source.sizeBytes) {
    result.reason = `size_mismatch: expected ${source.sizeBytes}, got ${data.length}`;
    return result;
  }
  if (result.actualSha256 !== source.sha256) {
    result.reason = `hash_mismatch: expected ${source.sha256}, got ${result.actualSha256}`;
    return result;
  }
  result.ok = true;
  return result;
}

export async function verifyAllLegacySources(root: string = getProjectRoot()): Promise<IntegrityResult[]> {
  const manifest = await loadManifest(root);
  const results: IntegrityResult[] = [];
  for (const source of manifest.legacySources) {
    results.push(await verifyLegacySource(root, source));
  }
  return results;
}
