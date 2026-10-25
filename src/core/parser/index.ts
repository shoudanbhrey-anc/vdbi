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
