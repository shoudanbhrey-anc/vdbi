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

