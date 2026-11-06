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

/** Formats a diagnostic for humans, including line/column and hint when available. */
export function formatValidationIssue(issue: ValidationIssue, path?: string): string {
  const scope = [path ? `path=${path}` : null, issue.line !== undefined ? `line ${issue.line}` : null,
    issue.column !== undefined ? `col ${issue.column}` : null].filter(Boolean).join(' ');
  const prefix = `${issue.severity.toUpperCase()} [${issue.code}]`;
  const head = scope ? `${prefix} (${scope}): ${issue.message}` : `${prefix}: ${issue.message}`;
  return issue.hint ? `${head}\n  Hint: ${issue.hint}` : head;
}

/** Converts a thrown PipelineError into a positioned validation issue. */
export function issueFromError(config: ValidationConfig, error: unknown): ValidationIssue {
  if (error instanceof PipelineError) {
    const location = formatErrorLocation(error);
    return validationIssue(
      config,
      error.code,
      location ? `${error.message} (${location})` : error.message,
      { line: error.line, column: error.column },
    );
  }
  return validationIssue(config, 'PIPELINE_FAILED', (error as Error).message);
}
