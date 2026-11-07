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
