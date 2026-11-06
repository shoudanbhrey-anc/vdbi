import { PipelineError, formatErrorLocation } from '../errors.ts';
import type { ValidationIssue, ValidationSeverity } from '../types.ts';
import type { ValidationConfig } from './config.ts';

export type IssueLocation = {
  line?: number;
  column?: number;
  sectionIndex?: number | null;
};

/** Creates a validation issue with optional position and actionable hint. */
export function validationIssue(
  config: ValidationConfig,
  code: string,
  message: string,
  location: IssueLocation = {},
  hint?: string,
): ValidationIssue {
  const severity: ValidationSeverity = config.severity[code] ?? 'error';
  return {
    code,
    severity,
    message,
    sectionIndex: location.sectionIndex ?? null,
    ...(location.line === undefined ? {} : { line: location.line }),
    ...(location.column === undefined ? {} : { column: location.column }),
    ...(hint === undefined ? {} : { hint }),
  };
}
