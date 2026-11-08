import { access } from 'node:fs/promises';
import { resolveInside } from '../../manifest.ts';
import type { LoadedDocument, ValidationIssue, ValidationReport, ValidationContext } from '../types.ts';
import { createValidationReport } from '../validator/index.ts';
import { collectAnchors, validateAnchors } from './anchors.ts';
import {
  DEFAULT_VALIDATION_CONFIG,
  loadValidationConfig,
  validateValidationConfig,
  type ValidationConfig,
} from './config.ts';
import { assertDecodableUtf8, isSupportedEncoding, validateInput } from './input.ts';
import { validationIssue } from './issues.ts';
import { validateLinks } from './links.ts';
import { validateMetadata } from './metadata.ts';
import { inspectLinkTarget } from './pathSafety.ts';

export type { ValidationConfig, ValidationSeveritySetting } from './config.ts';
export type { AnchorEntry } from './anchors.ts';
export type { LinkReference } from './links.ts';
export { DEFAULT_VALIDATION_CONFIG, loadValidationConfig, validateValidationConfig } from './config.ts';
export { validationIssue, formatValidationIssue, issueFromError } from './issues.ts';
export { validateInput, isSupportedEncoding, normalizeEncoding, assertDecodableUtf8 } from './input.ts';
export { validateMetadata, isValidTimestamp } from './metadata.ts';
export { collectAnchors, slugifyHeading, validateAnchors } from './anchors.ts';
export { collectLinkReferences, validateLinks } from './links.ts';
export { inspectLinkTarget } from './pathSafety.ts';

/**
 * Runs the full boundary validation suite over input, metadata, anchors, and links.
 * Pass `root` to include on-disk existence checks for the loaded document.
 */
export async function validateDocument(
  context: ValidationContext,
  options: { root?: string; config?: ValidationConfig } = {},
): Promise<ValidationReport> {
  const config = options.config ?? DEFAULT_VALIDATION_CONFIG;
  if (!config.enabled) {
    return createValidationReport([]);
  }
  const issues: ValidationIssue[] = [];
  if (options.root !== undefined) {
    issues.push(...await validateInput(options.root, context.document, config));
  } else {
    if (!isSupportedEncoding(context.document.encoding, config)) {
      issues.push(validationIssue(
        config,
        'UNSUPPORTED_ENCODING',
        `Unsupported source encoding "${context.document.encoding}"; allowed: ${config.input.allowedEncodings.join(', ')}`,
        { line: 1, column: 1 },
        `Convert ${context.document.path} to ${config.input.allowedEncodings[0]} and update config/manifest.json.`,
      ));
    }
    if (config.input.requireNonEmptyContent && context.document.content.trim().length === 0) {
      issues.push(validationIssue(
        config,
        'EMPTY_CONTENT',
        `Input file is empty or contains only whitespace: ${context.document.path}`,
        { line: 1, column: 1 },
        'Provide non-empty Markdown content or remove the empty source from the manifest.',
      ));
    }
  }

  issues.push(...validateMetadata(context.metadata, config));
  const anchors = collectAnchors(context.sections, config);
  issues.push(...validateAnchors(context.sections, config));
  issues.push(...validateLinks(context.sections, anchors, config));
  return createValidationReport(issues);
}

/** Validates a project root's validation config plus on-disk presence of declared sources. */
export async function validateProjectInputs(
  root: string,
  documents: LoadedDocument[],
  config: ValidationConfig = await loadValidationConfig(root),
): Promise<ValidationIssue[]> {
  const issues: ValidationIssue[] = [];
  for (const document of documents) {
    issues.push(...await validateInput(root, document, config));
  }
  return issues;
}

/** Checks that a path string can be used safely inside the project root. */
export function assertValidationPath(root: string, relativePath: string): string {
  return resolveInside(root, relativePath);
}

/** Verifies that a candidate file exists before parsing. */
export async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}
