import { PipelineError } from '../errors.ts';
import { getProjectRoot, loadManifest, type LegacySource, type Manifest } from '../../manifest.ts';
import { discoverSourcePaths, loadDocument, loadManifestDocuments } from '../loader/index.ts';
import { parseDocument } from '../parser/index.ts';
import { tokenizeSections } from '../parser/tokenizer.ts';
import { renderDocument } from '../renderer/index.ts';
import {
  createValidationReport,
  defaultValidators,
  mergeValidationReports,
  runValidators,
} from '../validator/index.ts';
import type {
  LoadedDocument,
  PipelineBatchResult,
  PipelineOptions,
  PipelineResult,
  ValidationIssue,
  ValidationReport,
  Validator,
} from '../types.ts';

export type PreparedManifest = {
  root: string;
  manifest: Manifest;
};

export async function prepareManifest(options: PipelineOptions = {}): Promise<PreparedManifest> {
  const root = options.root ?? getProjectRoot();
  const manifest = await loadManifest(root);
  await discoverSourcePaths(root, manifest);
  return { root, manifest };
}

function transform(
  document: LoadedDocument,
  validators: Validator[],
  options: PipelineOptions,
): PipelineResult {
  const parsed = parseDocument(document.content, document.id);
  const sections = tokenizeSections(parsed.body, { startLine: parsed.frontmatterLines + 1 });
  const report = runValidators(validators, {
    document,
    metadata: parsed.metadata,
    sections,
  });
  const title = parsed.metadata.title ?? document.id;
  const renderOptions = {
    ...options.render,
    maxBodyChars: options.render?.maxBodyChars ?? document.sizeBytes * 4,
  };
  const rendered = renderDocument({
    title,
    metadata: parsed.metadata,
    sections,
    options: renderOptions,
  });
  return {
    id: document.id,
    path: document.path,
    document,
    metadata: parsed.metadata,
    sections,
    report,
    rendered,
  };
}

/** Runs the full load -> parse -> tokenize -> validate -> render pipeline for one source. */
export async function processSource(
  root: string,
  manifest: Manifest,
  source: LegacySource,
  options: PipelineOptions = {},
): Promise<PipelineResult> {
  const document = await loadDocument(root, source, { config: manifest.pipeline });
  return transform(document, options.validators ?? defaultValidators, options);
}

/**
 * Runs the pipeline across all manifest-declared sources.
 * Per-source load and stage failures are collected without aborting the batch,
 * while manifest/discovery errors propagate as PipelineError.
 */
export async function runPipeline(options: PipelineOptions = {}): Promise<PipelineBatchResult> {
  const { root, manifest } = await prepareManifest(options);
  const validators = options.validators ?? defaultValidators;
  const batch = await loadManifestDocuments(root, manifest);
  const results: PipelineResult[] = [];
  const failures: PipelineBatchResult['failures'] = [...batch.failures];
  const reports: ValidationReport[] = [];

  for (const document of batch.documents) {
    try {
      const result = transform(document, validators, options);
      results.push(result);
      reports.push(result.report);
      if (!result.report.valid) {
        failures.push({
          id: result.id,
          path: result.path,
          code: 'INTEGRITY_FAILED',
          message: result.report.issues
            .filter((issue: ValidationIssue) => issue.severity === 'error')
            .map((issue) => issue.code)
            .join(', '),
        });
      }
    } catch (error) {
      const err = error as PipelineError;
      failures.push({
        id: document.id,
        path: document.path,
        code: err.code ?? 'PIPELINE_FAILED',
        message: err.message,
      });
    }
  }

  return {
    results,
    failures,
    report: mergeValidationReports(...reports),
  };
}

export function formatPipelineResult(result: PipelineResult): string {
  return [
    `ID          ${result.id}`,
    `Path        ${result.path}`,
    `Title       ${result.metadata.title ?? '(none)'}`,
    `Sections    ${result.sections.length}`,
    `Links       ${result.metadata.linkCount}`,
    `Valid       ${result.report.valid}`,
    `Redacted    ${result.rendered.redacted}`,
    `Rendered    ${result.rendered.body.length} chars`,
    `Issues      ${result.report.issues.map((issue) => `${issue.severity}:${issue.code}`).join(', ') || 'none'}`,
  ].join('\n');
}

export { createValidationReport, defaultValidators, redactUrls } from '../validator/index.ts';
export type { PipelineErrorCode, PipelineError } from '../errors.ts';
