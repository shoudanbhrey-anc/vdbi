import { PipelineError, formatErrorLocation } from '../errors.ts';
import type { ValidationIssue, ValidationSeverity } from '../types.ts';
import type { ValidationConfig } from './config.ts';

export type IssueLocation = {
  line?: number;
  column?: number;
  sectionIndex?: number | null;
};
