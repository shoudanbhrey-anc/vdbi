import type { ValidationContext, ValidationIssue, ValidationReport, Validator } from '../types.ts';

export function createValidationReport(issues: ValidationIssue[]): ValidationReport {
  return {
    valid: !issues.some((issue) => issue.severity === 'error'),
    issues,
  };
}

export function mergeValidationReports(...reports: ValidationReport[]): ValidationReport {
  return createValidationReport(reports.flatMap((report) => report.issues));
}

