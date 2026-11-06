import { access } from 'node:fs/promises';
import { PipelineError } from '../errors.ts';
import type { LoadedDocument } from '../types.ts';
import { resolveInside } from '../../manifest.ts';
import type { ValidationConfig } from './config.ts';
import { validationIssue } from './issues.ts';
import type { ValidationIssue } from '../types.ts';

const UTF8_BOM = /^\uFEFF/;

/** Canonicalizes encoding aliases such as "UTF_8" to "utf-8". */
export function normalizeEncoding(encoding: string): string {
  return encoding.trim().toLowerCase().replace(/_/g, '-');
}

export function isSupportedEncoding(encoding: string, config: ValidationConfig): boolean {
  const canonical = normalizeEncoding(encoding);
  return config.input.allowedEncodings.some((allowed) => normalizeEncoding(allowed) === canonical);
}
