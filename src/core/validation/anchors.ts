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
