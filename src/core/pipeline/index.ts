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
