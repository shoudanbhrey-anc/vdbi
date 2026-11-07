import type { DocumentMetadata, ValidationIssue } from '../types.ts';
import type { ValidationConfig } from './config.ts';
import { validationIssue } from './issues.ts';

const UPDATED_AT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}):(\d{2}))?$/;

/** Checks calendar validity for a YYYY-MM-DD[ T]HH:mm:ss timestamp. */
export function isValidTimestamp(value: string): boolean {
  const match = UPDATED_AT_PATTERN.exec(value.trim());
  if (!match) return false;
  const [, year, month, day, hour, minute, second] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() + 1 !== Number(month)
    || date.getUTCDate() !== Number(day)) {
    return false;
  }
  if (hour === undefined) return true;
  return Number(hour) <= 23 && Number(minute) <= 59 && Number(second) <= 59;
}

/** Validates parsed metadata against configured boundaries. */
export function validateMetadata(
  metadata: DocumentMetadata,
  config: ValidationConfig,
  frontmatterLine = 1,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const limits = config.metadata;

  if (limits.requireTitle && (!metadata.title || metadata.title.trim() === '')) {
    issues.push(validationIssue(
      config,
      'MALFORMED_METADATA',
      'Missing document title: add a frontmatter title or a level 1-6 Markdown heading',
      { line: frontmatterLine },
      'Set "title: <title>" in frontmatter or add "# Title" to the document.',
    ));
  }

  if (limits.validateUpdatedAt && metadata.updatedAt !== null && !isValidTimestamp(metadata.updatedAt)) {
    issues.push(validationIssue(
      config,
      'MALFORMED_METADATA',
      `Malformed updatedAt value "${metadata.updatedAt}"; expected ${limits.allowedUpdatedAtFormats.join(' | ')}`,
      { line: frontmatterLine },
      'Use an ISO-like date such as 2026-11-14 or 2026-11-14 06:00:56.',
    ));
  }

  const entries = Object.entries(metadata.frontmatter);
  if (entries.length > limits.maxFrontmatterKeys) {
    issues.push(validationIssue(
      config,
      'MALFORMED_METADATA',
      `Frontmatter declares ${entries.length} keys, exceeding maxFrontmatterKeys=${limits.maxFrontmatterKeys}`,
      { line: frontmatterLine },
      'Remove redundant frontmatter keys or raise metadata.maxFrontmatterKeys in config/validation.json.',
    ));
  }
  for (const [key, value] of entries) {
    if (value.length > limits.maxFrontmatterValueLength) {
      issues.push(validationIssue(
        config,
        'MALFORMED_METADATA',
        `Frontmatter key "${key}" value length ${value.length} exceeds maxFrontmatterValueLength=${limits.maxFrontmatterValueLength}`,
        { line: frontmatterLine },
        'Shorten the value or store long text in the document body.',
      ));
    }
  }

  if (metadata.tags.length > limits.maxTags) {
    issues.push(validationIssue(
      config,
      'MALFORMED_METADATA',
      `Frontmatter declares ${metadata.tags.length} tags, exceeding maxTags=${limits.maxTags}`,
      { line: frontmatterLine },
      'Reduce the number of tags or raise metadata.maxTags in config/validation.json.',
    ));
  }
  const seenTags = new Set<string>();
  for (const tag of metadata.tags) {
    const key = tag.toLowerCase();
    if (seenTags.has(key)) {
      issues.push(validationIssue(
        config,
        'MALFORMED_METADATA',
        `Duplicate frontmatter tag "${tag}"`,
        { line: frontmatterLine },
        'Remove the duplicate entry from the tags list.',
      ));
    }
    seenTags.add(key);
    if (tag.length > limits.maxTagLength) {
      issues.push(validationIssue(
        config,
        'MALFORMED_METADATA',
        `Tag "${tag.slice(0, 32)}..." exceeds maxTagLength=${limits.maxTagLength}`,
        { line: frontmatterLine },
        'Use a shorter tag or raise metadata.maxTagLength in config/validation.json.',
      ));
    }
  }

  if (!Number.isSafeInteger(metadata.linkCount) || metadata.linkCount < 0) {
    issues.push(validationIssue(
      config,
      'MALFORMED_METADATA',
      `Invalid linkCount: ${String(metadata.linkCount)}`,
      { line: frontmatterLine },
      'Verify that the document parser produced a non-negative integer link count.',
    ));
  }
  if (!Number.isSafeInteger(metadata.headingCount) || metadata.headingCount < 0) {
    issues.push(validationIssue(
      config,
      'MALFORMED_METADATA',
      `Invalid headingCount: ${String(metadata.headingCount)}`,
      { line: frontmatterLine },
      'Verify that the document parser produced a non-negative integer heading count.',
    ));
  }

  return issues;
}
