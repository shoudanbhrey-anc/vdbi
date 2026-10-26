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
