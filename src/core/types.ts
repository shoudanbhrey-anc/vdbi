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
