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
