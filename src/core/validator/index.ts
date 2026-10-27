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

export function runValidators(validators: Validator[], context: ValidationContext): ValidationReport {
  return createValidationReport(validators.flatMap((validator) => validator.validate(context)));
}

export function redactUrls(text: string): string {
  return text
    .replace(/https?:\/\/[^\s<>"')]+/gi, '[REDACTED_URL]')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[REDACTED_URL]')
    .replace(/[Ａ-Ｚａ-ｚ０-９．]/g, (char) =>
      String.fromCharCode(char.charCodeAt(0) - 0xfee0).toLowerCase(),
    )
    .replace(/\b(?:[a-z0-9-]+\.)+(?:cc|vip|com|net|org|cn)\b/gi, '[REDACTED_URL]');
}
