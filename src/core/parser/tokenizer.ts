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
export function tokenizeSections(body: string, options: TokenizeOptions = {}): ContentSection[] {
  const startLine = options.startLine ?? 1;
  if (!Number.isSafeInteger(startLine) || startLine < 1) {
    throw new PipelineError('INVALID_SECTION_BOUNDS', `Invalid startLine: ${String(startLine)}`);
  }

  const lines = body.split(/\r?\n/);
  const sections: ContentSection[] = [];
  let current: {
    kind: SectionKind;
    heading: string | null;
    level: number;
    startLine: number;
    lines: string[];
  } | null = null;
  let fenceChar: string | null = null;
  let fenceLength = 0;
  let activeHeading: string | null = null;
  let activeLevel = 0;

  const flush = (): void => {
    if (!current) return;
    const endLine = current.startLine + current.lines.length - 1;
    sections.push({
      index: sections.length,
      kind: current.kind,
      heading: current.heading,
      level: current.level,
      startLine: current.startLine,
      endLine,
      lines: [...current.lines],
      text: current.lines.join('\n'),
    });
    current = null;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lineNumber = startLine + i;
    if (fenceChar !== null) {
      const closing = FENCE.exec(line);
      if (!current || current.kind !== 'code') {
        throw new PipelineError('INVALID_SECTION_BOUNDS', `Code fence without section at line ${lineNumber}`);
      }
      current.lines.push(line);
      if (closing && closing[1][0] === fenceChar && closing[1].length >= fenceLength) {
        fenceChar = null;
        fenceLength = 0;
        flush();
      }
      continue;
    }

    const opening = FENCE.exec(line);
    if (opening) {
      flush();
      fenceChar = opening[1][0];
      fenceLength = opening[1].length;
      current = {
        kind: 'code',
        heading: activeHeading,
        level: activeLevel,
        startLine: lineNumber,
        lines: [line],
      };
      continue;
    }

    const headingMatch = HEADING.exec(line);
    if (headingMatch) {
      flush();
      activeLevel = headingMatch[1].length;
      activeHeading = headingMatch[2].trim();
      current = {
        kind: 'heading',
        heading: activeHeading,
        level: activeLevel,
        startLine: lineNumber,
        lines: [line],
      };
      flush();
      continue;
    }

    if (line.trim() === '') {
      flush();
      continue;
    }

    const kind = classifyLine(line);
    if (current === null || current.kind !== kind) {
      flush();
      current = {
        kind,
        heading: activeHeading,
        level: activeLevel,
        startLine: lineNumber,
        lines: [line],
      };
    } else {
      current.lines.push(line);
    }
  }

  if (fenceChar !== null) {
    throw new PipelineError('INVALID_SECTION_BOUNDS', 'Unterminated code fence in document body');
  }
  flush();
  return sections;
}
