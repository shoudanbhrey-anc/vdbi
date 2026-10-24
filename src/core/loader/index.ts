import { readFile, readdir } from 'node:fs/promises';
import { extname, posix } from 'node:path';
import { PipelineError } from '../errors.ts';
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
