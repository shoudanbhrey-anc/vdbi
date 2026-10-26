import { PipelineError } from '../errors.ts';
import type {
  ContentSection,
  DocumentMetadata,
  RenderedDocument,
  RenderOptions,
} from '../types.ts';
import { redactUrls } from '../validator/index.ts';

export type RenderInput = {
  title: string;
  metadata: DocumentMetadata;
  sections: ContentSection[];
  options?: RenderOptions;
};

function sanitizeLine(line: string, redactLinks: boolean): string {
  let text = line;
  if (redactLinks) {
    text = text.replace(/\[([^\]]*)\]\(([^)]+)\)/g, (_match, label: string) => `[${label}]([REDACTED_URL])`);
    text = redactUrls(text);
  }
  if (text.includes('<')) {
    text = text.replace(/<[^>]*>/g, '');
  }
  return text;
}

function renderMarkdown(input: RenderInput, redactLinks: boolean, maxChars: number): RenderedDocument {
  const { metadata, sections, options } = input;
  const parts: string[] = [];
  if (options?.includeMetadata) {
    parts.push(`# ${input.title}`);
    if (metadata.updatedAt) {
      parts.push(`Updated: ${metadata.updatedAt}`);
    }
    parts.push('');
  }
  for (const section of sections) {
    const rendered = section.lines.map((line) => sanitizeLine(line, redactLinks)).join('\n');
    if (rendered.trim() === '') continue;
    parts.push(rendered);
  }
  let body = parts.join('\n\n').trim();
  if (body.length > maxChars) {
    throw new PipelineError(
      'RENDER_LIMIT_EXCEEDED',
      `Rendered body exceeds maxRenderedBodyChars: ${body.length} > ${maxChars}`,
    );
  }
  return {
    format: 'markdown',
    title: input.title,
    body,
    sectionCount: sections.length,
    redacted: redactLinks,
  };
}

function renderText(input: RenderInput, redactLinks: boolean, maxChars: number): RenderedDocument {
  const { sections, options } = input;
  const parts: string[] = [];
  if (options?.includeMetadata) {
    parts.push(input.title);
    if (input.metadata.updatedAt) {
      parts.push(`Updated: ${input.metadata.updatedAt}`);
    }
  }
  for (const section of sections) {
    const lines = section.lines
      .map((line) => sanitizeLine(line, redactLinks).replace(/^ {0,3}#{1,6}\s+/, ''))
      .filter((line) => line.trim() !== '');
    if (lines.length > 0) {
      parts.push(lines.join('\n'));
    }
  }
  let body = parts.join('\n\n').trim();
  if (body.length > maxChars) {
    throw new PipelineError(
      'RENDER_LIMIT_EXCEEDED',
      `Rendered body exceeds maxRenderedBodyChars: ${body.length} > ${maxChars}`,
    );
  }
  return {
    format: 'text',
    title: input.title,
    body,
    sectionCount: sections.length,
    redacted: redactLinks,
  };
}

/**
 * Renders tokenized sections into a neutral, non-publishable representation.
 * By default all URLs and raw HTML tags are redacted/stripped.
 */
export function renderDocument(input: RenderInput): RenderedDocument {
  const options = input.options ?? {};
  const format = options.format ?? 'markdown';
  const redactLinks = options.redactLinks !== false;
  const maxChars = options.maxBodyChars ?? 200_000;
  if (!Number.isSafeInteger(maxChars) || maxChars < 1) {
    throw new PipelineError('INVALID_SECTION_BOUNDS', `Invalid maxBodyChars: ${String(maxChars)}`);
  }
  if (format === 'text') {
    return renderText(input, redactLinks, maxChars);
  }
  return renderMarkdown(input, redactLinks, maxChars);
}
