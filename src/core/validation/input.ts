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

/**
 * Validates input preconditions: file existence, supported encoding, declared size,
 * and non-empty decoded content. Returns positioned issues for each failure.
 */
export async function validateInput(
  root: string,
  document: LoadedDocument,
  config: ValidationConfig,
): Promise<ValidationIssue[]> {
  const issues: ValidationIssue[] = [];
  const location = { line: 1, column: 1 };

  if (config.input.requireExistingFile) {
    const target = resolveInside(root, document.path);
    try {
      await access(target);
    } catch (error) {
      issues.push(validationIssue(
        config,
        'MISSING_FILE',
        `Input file does not exist or is not readable: ${document.path} (${(error as Error).message})`,
        location,
        'Restore the file from the legacy archive or remove its entry from config/manifest.json.',
      ));
    }
  }

  if (!isSupportedEncoding(document.encoding, config)) {
    issues.push(validationIssue(
      config,
      'UNSUPPORTED_ENCODING',
      `Unsupported source encoding "${document.encoding}"; allowed: ${config.input.allowedEncodings.join(', ')}`,
      location,
      `Convert ${document.path} to ${config.input.allowedEncodings[0]} and update its encoding field in config/manifest.json.`,
    ));
  }

  if (document.sizeBytes < 0 || !Number.isSafeInteger(document.sizeBytes)) {
    issues.push(validationIssue(
      config,
      'MALFORMED_METADATA',
      `Invalid sizeBytes in manifest for ${document.path}: ${String(document.sizeBytes)}`,
      location,
      'Set sizeBytes to a non-negative safe integer matching the file length.',
    ));
  } else if (document.sizeBytes > config.input.maxDocumentBytes) {
    issues.push(validationIssue(
      config,
      'INTEGRITY_FAILED',
      `Document size ${document.sizeBytes} bytes exceeds limit ${config.input.maxDocumentBytes} bytes`,
      location,
      'Split the document or raise input.maxDocumentBytes in config/validation.json.',
    ));
  }

  if (config.input.requireNonEmptyContent && document.content.replace(UTF8_BOM, '').trim().length === 0) {
    issues.push(validationIssue(
      config,
      'EMPTY_CONTENT',
      `Input file is empty or contains only whitespace: ${document.path}`,
      location,
      'Provide non-empty Markdown content or remove the empty source from the manifest.',
    ));
  }

  return issues;
}

/** Throws a positioned PipelineError when a file cannot be decoded as UTF-8. */
export function assertDecodableUtf8(data: Buffer, sourceId: string, line = 1): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch (error) {
    throw new PipelineError(
      'DECODE_FAILED',
      `Invalid UTF-8 byte sequence at line ${line}: ${(error as Error).message}`,
      sourceId,
      { line },
    );
  }
}
