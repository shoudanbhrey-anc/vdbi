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
