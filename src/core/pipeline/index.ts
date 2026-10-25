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

