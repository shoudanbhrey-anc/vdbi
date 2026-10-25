import { PipelineError } from '../errors.ts';
import type { DocumentMetadata, ParsedDocument } from '../types.ts';

const FRONTMATTER_FENCE = '---';
const KEY_VALUE = /^([A-Za-z][A-Za-z0-9_-]*)\s*:\s*(.*)$/;
const UPDATED_AT = /更新时间[：:]\s*(\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}:\d{2})?)/;
const MARKDOWN_LINK = /\[[^\]]*\]\(([^)]+)\)/g;
const BARE_URL = /https?:\/\/[^\s<>"')]+/gi;
const HEADING = /^ {0,3}(#{1,6})(?:\s+|$)/;

export type FrontmatterParseResult = {
  data: Record<string, string>;
  body: string;
  lineCount: number;
};

/**
 * Parses an optional YAML-like `---` frontmatter block of simple key: value pairs.
 * Complex YAML structures are rejected rather than silently misread.
 */
export function parseFrontmatter(content: string, sourceId?: string): FrontmatterParseResult {
  const lines = content.split(/\r?\n/);
  if (lines.length === 0 || lines[0].trim() !== FRONTMATTER_FENCE) {
    return { data: {}, body: content, lineCount: 0 };
  }
  const data: Record<string, string> = {};
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === FRONTMATTER_FENCE) {
      return {
        data,
        body: lines.slice(i + 1).join('\n'),
        lineCount: i + 1,
      };
    }
    if (line.trim() === '' || line.trimStart().startsWith('#')) {
      continue;
    }
    const match = KEY_VALUE.exec(line);
    if (!match) {
      throw new PipelineError(
        'INVALID_FRONTMATTER',
        `Malformed frontmatter line ${i + 1}: ${line}`,
        sourceId,
      );
    }
    const key = match[1];
    if (Object.prototype.hasOwnProperty.call(data, key)) {
      throw new PipelineError('INVALID_FRONTMATTER', `Duplicate frontmatter key: ${key}`, sourceId);
    }
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    data[key] = value;
  }
  throw new PipelineError('INVALID_FRONTMATTER', 'Unterminated frontmatter block', sourceId);
}

export function countLinks(text: string): number {
  const links = new Set<string>();
  for (const match of text.matchAll(MARKDOWN_LINK)) {
    links.add(match[1].trim());
  }
  for (const match of text.matchAll(BARE_URL)) {
    links.add(match[0].replace(/[.,;!?]+$/, ''));
  }
  return links.size;
}

export function extractTitle(body: string, frontmatter: Record<string, string>): string | null {
  if (frontmatter.title) {
    return frontmatter.title;
  }
  for (const line of body.split(/\r?\n/)) {
    const match = HEADING.exec(line);
    if (match) {
      return line.slice(match[1].length).trim().replace(/#+\s*$/, '') || null;
    }
  }
  return null;
}

/**
 * Produces document metadata and the body section without frontmatter.
 */
export function parseDocument(content: string, sourceId?: string): ParsedDocument {
  const { data, body, lineCount } = parseFrontmatter(content, sourceId);
  const bodyLines = body.split(/\r?\n/);
  const headingCount = bodyLines.reduce((count, line) => (HEADING.test(line) ? count + 1 : count), 0);
  const updatedAt = data.updatedAt ?? UPDATED_AT.exec(body)?.[1] ?? null;
  const tags = data.tags
    ? data.tags.split(/[,;|]/).map((tag) => tag.trim()).filter((tag) => tag.length > 0)
    : [];
  const metadata: DocumentMetadata = {
    title: extractTitle(body, data),
    updatedAt,
    tags,
    frontmatter: data,
    linkCount: countLinks(body),
    headingCount,
  };
  return { metadata, body, frontmatterLines: lineCount };
}
