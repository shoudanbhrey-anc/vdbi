export type PipelineErrorCode =
  | 'NO_SOURCES'
  | 'MISSING_FILE'
  | 'EMPTY_CONTENT'
  | 'INTEGRITY_FAILED'
  | 'OUTSIDE_LEGACY_DIRECTORY'
  | 'UNSUPPORTED_ENCODING'
  | 'UNSUPPORTED_EXTENSION'
  | 'DECODE_FAILED'
  | 'INVALID_FRONTMATTER'
  | 'MALFORMED_METADATA'
  | 'DUPLICATE_ANCHOR'
  | 'UNSAFE_RELATIVE_PATH'
  | 'BROKEN_INTERNAL_LINK'
  | 'INVALID_SECTION_BOUNDS'
  | 'RENDER_LIMIT_EXCEEDED'
  | 'PIPELINE_FAILED';

export class PipelineError extends Error {
  readonly code: PipelineErrorCode;
  readonly sourceId?: string;
  readonly line?: number;
  readonly column?: number;

  constructor(
    code: PipelineErrorCode,
    message: string,
    sourceId?: string,
    location?: { line?: number; column?: number },
  ) {
    super(message);
    this.name = 'PipelineError';
    this.code = code;
    this.sourceId = sourceId;
    this.line = location?.line;
    this.column = location?.column;
  }
}

export function formatErrorLocation(error: PipelineError): string {
  if (error.line === undefined) return '';
  return error.column === undefined ? `line ${error.line}` : `line ${error.line}, column ${error.column}`;
}
