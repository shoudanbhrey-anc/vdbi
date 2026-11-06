import type { ContentSection, ValidationIssue } from '../types.ts';
import type { ValidationConfig } from './config.ts';
import type { AnchorEntry } from './anchors.ts';
import { inspectLinkTarget } from './pathSafety.ts';
import { validationIssue } from './issues.ts';

const MARKDOWN_LINK = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const IMAGE_LINK = /!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const HTML_HREF = /\b(?:href|src)\s*=\s*["']([^"']+)["']/gi;

export type LinkReference = {
  target: string;
  line: number;
  column: number;
  sectionIndex: number | null;
};

/** Extracts link targets from Markdown links/images and HTML href/src attributes. */
export function collectLinkReferences(sections: ContentSection[]): LinkReference[] {
  const links: LinkReference[] = [];
  for (const section of sections) {
    for (let offset = 0; offset < section.lines.length; offset += 1) {
      const line = section.lines[offset];
      const lineNumber = section.startLine + offset;
      for (const match of line.matchAll(MARKDOWN_LINK)) {
        links.push({
          target: match[1],
          line: lineNumber,
          column: match.index + 1,
          sectionIndex: section.index,
        });
      }
      for (const match of line.matchAll(IMAGE_LINK)) {
        links.push({
          target: match[1],
          line: lineNumber,
          column: match.index + 1,
          sectionIndex: section.index,
        });
      }
      for (const match of line.matchAll(HTML_HREF)) {
        links.push({
          target: match[1],
          line: lineNumber,
          column: match.index + 1,
          sectionIndex: section.index,
        });
      }
    }
  }
  return links;
}

/** Validates relative path safety and resolves internal #anchor links. */
export function validateLinks(
  sections: ContentSection[],
  anchors: AnchorEntry[],
  config: ValidationConfig,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const anchorSet = new Set(anchors.map((anchor) => anchor.slug));
  const seen = new Set<string>();

  for (const link of collectLinkReferences(sections)) {
    const key = `${link.line}:${link.column}:${link.target}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const location = { line: link.line, column: link.column, sectionIndex: link.sectionIndex };
    const target = link.target.trim();
    if (target.startsWith('#')) {
      if (!config.links.checkBrokenInternalLinks) continue;
      const fragment = target.slice(1).trim();
      const slug = config.anchors.caseInsensitive ? fragment.toLowerCase() : fragment;
      if (slug === '' && target !== '#') {
        issues.push(validationIssue(
          config,
          'BROKEN_INTERNAL_LINK',
          `Empty internal anchor link "${target}" at line ${link.line}`,
          location,
          'Point to an existing anchor, for example [Section](#section-title).',
        ));
        continue;
      }
      if (slug !== '' && !anchorSet.has(slug)) {
        issues.push(validationIssue(
          config,
          'BROKEN_INTERNAL_LINK',
          `Broken internal link "${target}" at line ${link.line}: no matching anchor in this document`,
          location,
          'Add a heading with a matching slug or update the fragment to an existing anchor.',
        ));
      }
      continue;
    }

    if (config.links.checkUnsafeRelativePaths) {
      const result = inspectLinkTarget(target, config);
      if (!result.safe) {
        issues.push(validationIssue(
          config,
          'UNSAFE_RELATIVE_PATH',
          `${result.reason} at line ${link.line}, column ${link.column}`,
          location,
          result.hint,
        ));
      }
    }
  }
  return issues;
}
