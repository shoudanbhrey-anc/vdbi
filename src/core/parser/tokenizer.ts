import { PipelineError } from '../errors.ts';
import type { ContentSection, SectionKind } from '../types.ts';

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const HEADING = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const LIST_ITEM = /^ {0,3}(?:[-*+]|\d+[.)])\s+/;

export type TokenizeOptions = {
  startLine?: number;
};

function classifyLine(line: string): SectionKind {
  if (HEADING.test(line)) return 'heading';
  if (LIST_ITEM.test(line)) return 'list';
  if (/^ {0,3}>/.test(line)) return 'quote';
  if (/^\s*<(?:[A-Za-z][\w-]*|\/|\!)/.test(line)) return 'html';
  return 'paragraph';
}

/**
 * Splits a Markdown body into ordered sections, preserving line ranges so that
 * validation issues and renderers can refer back to exact source positions.
 */
