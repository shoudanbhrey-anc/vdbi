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

export const integrityPolicyValidator: Validator = {
  name: 'integrity-policy',
  validate(context: ValidationContext): ValidationIssue[] {
    const issues: ValidationIssue[] = [];
    if (context.document.publishable) {
      issues.push({
        code: 'PUBLISHABLE_LEGACY_SOURCE',
        severity: 'error',
        message: 'Legacy archive sources must not be marked publishable',
        sectionIndex: null,
      });
    }
    if (context.metadata.linkCount > 0) {
      issues.push({
        code: 'PROMOTIONAL_LINKS_PRESENT',
        severity: 'warning',
        message: `Archived content contains ${context.metadata.linkCount} distinct link(s); links must never be rendered active`,
        sectionIndex: null,
      });
    }
    for (const section of context.sections) {
      if (section.kind === 'html') {
        issues.push({
          code: 'EMBEDDED_HTML',
          severity: 'warning',
          message: `Embedded HTML at lines ${section.startLine}-${section.endLine} will be neutralized on render`,
          sectionIndex: section.index,
        });
      }
    }
    return issues;
  },
};

export const defaultValidators: Validator[] = [integrityPolicyValidator];

export type { Validator } from '../types.ts';
