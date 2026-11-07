import { readFile, readdir } from 'node:fs/promises';
import { extname, posix } from 'node:path';
import { PipelineError } from '../errors.ts';
import { isSupportedEncoding, assertDecodableUtf8 } from '../validation/input.ts';
import { validateValidationConfig } from '../validation/config.ts';
import type { LoadedDocument } from '../types.ts';
import {
  DEFAULT_PIPELINE_CONFIG,
  resolveInside,
  verifyLegacySource,
  type LegacySource,
  type Manifest,
  type PipelineConfig,
} from '../../manifest.ts';

export type LoadOptions = {
  config?: PipelineConfig;
  maxBytes?: number;
  allowedEncodings?: string[];
  allowedExtensions?: string[];
};

export type LoadFailure = {
  id: string;
  path: string;
  code: string;
  message: string;
};

export type LoadBatchResult = {
  documents: LoadedDocument[];
  failures: LoadFailure[];
};

function normalizeExtensionRequirement(source: LegacySource, allowedExtensions: string[]): void {
  const ext = extname(source.path).toLowerCase();
  if (!allowedExtensions.includes(ext)) {
    throw new PipelineError(
      'UNSUPPORTED_EXTENSION',
      `Unsupported file extension "${ext}" for ${source.path}; allowed: ${allowedExtensions.join(', ')}`,
      source.id,
    );
  }
}

function decodeContent(data: Buffer, encoding: string, sourceId: string): string {
  const canonical = encoding.toLowerCase().replace('_', '-');
  if (canonical === 'utf8' || canonical === 'utf-8') {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(data);
    } catch (error) {
      throw new PipelineError(
        'DECODE_FAILED',
        `Invalid UTF-8 byte sequence: ${(error as Error).message}`,
        sourceId,
      );
    }
  }
  throw new PipelineError(
    'UNSUPPORTED_ENCODING',
    `Unsupported source encoding "${encoding}"`,
    sourceId,
  );
}

/**
 * Loads a single manifest-declared source after verifying its integrity.
 * Never trusts a raw file path: all paths are confined through resolveInside.
 */
export async function loadDocument(
  root: string,
  source: LegacySource,
  options: LoadOptions = {},
): Promise<LoadedDocument> {
  const config = options.config ?? DEFAULT_PIPELINE_CONFIG;
  const allowedExtensions = options.allowedExtensions ?? config.allowedExtensions;
  const allowedEncodings = options.allowedEncodings ?? config.allowedEncodings;
  const maxBytes = options.maxBytes ?? config.maxDocumentBytes;

  normalizeExtensionRequirement(source, allowedExtensions);
  if (!allowedEncodings.some((enc) => enc.toLowerCase() === source.encoding.toLowerCase())) {
    throw new PipelineError(
      'UNSUPPORTED_ENCODING',
      `Unsupported source encoding "${source.encoding}"; allowed: ${allowedEncodings.join(', ')}`,
      source.id,
    );
  }

  const integrity = await verifyLegacySource(root, source);
  if (!integrity.ok) {
    throw new PipelineError('INTEGRITY_FAILED', integrity.reason ?? 'Integrity check failed', source.id);
  }
  if (source.sizeBytes > maxBytes) {
    throw new PipelineError(
      'INTEGRITY_FAILED',
      `Document exceeds maxDocumentBytes: ${source.sizeBytes} > ${maxBytes}`,
      source.id,
    );
  }

  const target = resolveInside(root, source.path);
  let data: Buffer;
  try {
    data = await readFile(target);
  } catch (error) {
    throw new PipelineError(
      'INTEGRITY_FAILED',
      `read_failed: ${(error as Error).message}`,
      source.id,
    );
  }
  const content = decodeContent(data, source.encoding, source.id);
  return {
    id: source.id,
    path: source.path,
    originalPath: source.originalPath,
    publishable: source.publishable,
    encoding: source.encoding,
    note: source.note,
    sha256: source.sha256,
    sizeBytes: source.sizeBytes,
    content,
  };
}

/**
 * Discovers candidate source files inside the manifest-declared source directory.
 * Directory contents are limited to a flat listing of safe relative paths.
 */
export async function discoverSourcePaths(root: string, manifest: Manifest): Promise<string[]> {
  const dir = manifest.pipeline.sourceDirectory;
  const base = resolveInside(root, dir);
  let entries: { name: string; isFile: boolean }[];
  try {
    entries = await readdir(base, { withFileTypes: true });
  } catch (error) {
    throw new PipelineError(
      'NO_SOURCES',
      `Unable to read source directory "${dir}": ${(error as Error).message}`,
    );
  }
  const allowed = manifest.pipeline.allowedExtensions;
  const paths: string[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || !allowed.includes(extname(entry.name).toLowerCase())) {
      continue;
    }
    const relativePath = posix.join(dir, entry.name);
    resolveInside(root, relativePath);
    paths.push(relativePath);
  }
  return paths.sort();
}

/**
 * Loads every source declared in the manifest, cross-checked against the
 * manifest-driven directory discovery so that undeclared or missing files fail loudly.
 */
export async function loadManifestDocuments(
  root: string,
  manifest: Manifest,
  options: LoadOptions = {},
): Promise<LoadBatchResult> {
  const discovered = await discoverSourcePaths(root, manifest);
  const discoveredSet = new Set(discovered);
  const declaredByPath = new Map<string, LegacySource>();
  for (const source of manifest.legacySources) {
    declaredByPath.set(source.path, source);
  }

  const failures: LoadFailure[] = [];
  for (const path of discovered) {
    if (!declaredByPath.has(path)) {
      failures.push({
        id: path,
        path,
        code: 'OUTSIDE_LEGACY_DIRECTORY',
        message: `Discovered file is not declared in manifest.legacySources: ${path}`,
      });
    }
  }
  for (const source of manifest.legacySources) {
    if (!discoveredSet.has(source.path)) {
      failures.push({
        id: source.id,
        path: source.path,
        code: 'INTEGRITY_FAILED',
        message: `Declared source missing from ${manifest.pipeline.sourceDirectory}: ${source.path}`,
      });
    }
  }
  if (failures.length > 0) {
    return { documents: [], failures };
  }

  const documents: LoadedDocument[] = [];
  for (const source of manifest.legacySources) {
    try {
      documents.push(await loadDocument(root, source, { ...options, config: manifest.pipeline }));
    } catch (error) {
      const err = error as PipelineError;
      failures.push({
        id: source.id,
        path: source.path,
        code: err.code ?? 'PIPELINE_FAILED',
        message: err.message,
      });
    }
  }
  return { documents, failures };
}
