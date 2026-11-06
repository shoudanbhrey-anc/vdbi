import type { ContentSection, ValidationIssue } from '../types.ts';
import type { ValidationConfig } from './config.ts';
import { validationIssue } from './issues.ts';

const HEADING = /^ {0,3}(#{1,6})(?:\s+(.*?)\s*#*\s*)?$/;
const EXPLICIT_ANCHOR = /\{#([A-Za-z0-9_.:-]+)\}\s*$/;
const HTML_ID = /<[A-Za-z][\w-]*\b[^>]*\bid\s*=\s*["']([^"']+)["'][^>]*>/gi;

export type AnchorEntry = {
  slug: string;
  line: number;
  sectionIndex: number | null;
  raw: string;
};

/** Converts a Markdown heading title into a GitHub-style anchor slug. */
export function slugifyHeading(heading: string): string {
  return heading
    .trim()
    .toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '');
}

/** Collects anchors from headings, explicit {#id} suffixes, and HTML id attributes. */
export function collectAnchors(sections: ContentSection[], config: ValidationConfig): AnchorEntry[] {
  const anchors: AnchorEntry[] = [];
  for (const section of sections) {
    for (let offset = 0; offset < section.lines.length; offset += 1) {
      const line = section.lines[offset];
      const lineNumber = section.startLine + offset;
      const headingMatch = HEADING.exec(line);
      if (headingMatch) {
        let raw = (headingMatch[2] ?? '').trim();
        const explicit = EXPLICIT_ANCHOR.exec(raw);
        if (explicit) {
          raw = explicit[1];
        } else {
          raw = slugifyHeading(raw);
        }
        if (raw !== '') {
          anchors.push({ slug: config.anchors.caseInsensitive ? raw.toLowerCase() : raw, line: lineNumber, sectionIndex: section.index, raw });
        }
      }
      for (const match of line.matchAll(HTML_ID)) {
        const raw = match[1].trim();
        if (raw !== '') {
          anchors.push({ slug: config.anchors.caseInsensitive ? raw.toLowerCase() : raw, line: lineNumber, sectionIndex: section.index, raw });
        }
      }
    }
  }
  return anchors;
}

/** Detects duplicate anchors and overlong headings with line numbers and fix hints. */
export function validateAnchors(sections: ContentSection[], config: ValidationConfig): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!config.anchors.checkDuplicates) return issues;

  const seen = new Map<string, AnchorEntry>();
  for (const section of sections) {
    if (section.kind === 'heading' && section.heading.length > config.anchors.maxHeadingLength) {
      issues.push(validationIssue(
        config,
        'DUPLICATE_ANCHOR',
        `Heading at line ${section.startLine} is ${section.heading.length} characters, exceeding maxHeadingLength=${config.anchors.maxHeadingLength}`,
        { line: section.startLine, sectionIndex: section.index },
        'Shorten the heading or provide an explicit {#anchor-id} suffix.',
      ));
    }
  }

  for (const anchor of collectAnchors(sections, config)) {
    const first = seen.get(anchor.slug);
    if (first) {
      issues.push(validationIssue(
        config,
        'DUPLICATE_ANCHOR',
        `Duplicate anchor "#${anchor.raw}" at line ${anchor.line} (first defined at line ${first.line})`,
        { line: anchor.line, sectionIndex: anchor.sectionIndex },
        'Rename one heading or add a unique explicit {#anchor-id} suffix.',
      ));
    } else {
      seen.set(anchor.slug, anchor);
    }
  }
  return issues;
}
