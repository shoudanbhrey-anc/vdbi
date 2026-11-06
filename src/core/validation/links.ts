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
