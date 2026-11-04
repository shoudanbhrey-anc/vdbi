export type DocumentMetadata = {
  title: string | null;
  updatedAt: string | null;
  tags: string[];
  frontmatter: Record<string, string>;
  linkCount: number;
  headingCount: number;
};

export type SectionKind = 'heading' | 'paragraph' | 'list' | 'quote' | 'code' | 'html' | 'frontmatter';

export type ContentSection = {
  index: number;
  kind: SectionKind;
  heading: string | null;
  level: number;
  startLine: number;
  endLine: number;
  lines: string[];
  text: string;
};

export type LoadedDocument = {
  id: string;
  path: string;
  originalPath: string;
  publishable: boolean;
  encoding: string;
  note: string;
  sha256: string;
  sizeBytes: number;
  content: string;
};

export type ParsedDocument = {
  metadata: DocumentMetadata;
  body: string;
  frontmatterLines: number;
};

export type ValidationSeverity = 'error' | 'warning';

export type ValidationIssue = {
  code: string;
  severity: ValidationSeverity;
  message: string;
  sectionIndex: number | null;
  line?: number;
  column?: number;
  hint?: string;
};

export type ValidationReport = {
  valid: boolean;
  issues: ValidationIssue[];
};

export type ValidationContext = {
  document: LoadedDocument;
  metadata: DocumentMetadata;
  sections: ContentSection[];
};

export type Validator = {
  name: string;
  validate(context: ValidationContext): ValidationIssue[];
};

export type RenderFormat = 'markdown' | 'text';

export type RenderOptions = {
  format?: RenderFormat;
  redactLinks?: boolean;
  includeMetadata?: boolean;
  maxBodyChars?: number;
};

export type RenderedDocument = {
  format: RenderFormat;
  title: string;
  body: string;
  sectionCount: number;
  redacted: boolean;
};

export type PipelineOptions = {
  root?: string;
  validators?: Validator[];
  render?: RenderOptions;
};

export type PipelineResult = {
  id: string;
  path: string;
  document: LoadedDocument;
  metadata: DocumentMetadata;
  sections: ContentSection[];
  report: ValidationReport;
  rendered: RenderedDocument;
};

export type PipelineBatchResult = {
  results: PipelineResult[];
  failures: { id: string; path: string; code: string; message: string }[];
  report: ValidationReport;
};
