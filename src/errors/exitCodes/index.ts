/** Stable process exit codes shared by all CLI entrypoints and CI consumers. */
export const EXIT_CODES = {
  SUCCESS: 0,
  VALIDATION_FAILED: 1,
  IO_FAILED: 2,
  INTERNAL_ERROR: 3,
  USAGE_ERROR: 4,
} as const;

export type ExitCode = (typeof EXIT_CODES)[keyof typeof EXIT_CODES];

export type DiagnosticCategory = 'validation' | 'io' | 'internal' | 'usage';

export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export type Diagnostic = {
  category: DiagnosticCategory;
  code: string;
  message: string;
  severity: DiagnosticSeverity;
  command?: string;
  sourceId?: string;
  path?: string;
};

export type CommandResult = {
  command: string;
  exitCode: ExitCode;
  ok: boolean;
  diagnostics: Diagnostic[];
};

export function exitCodeForCategory(category: DiagnosticCategory): ExitCode {
  switch (category) {
    case 'validation':
      return EXIT_CODES.VALIDATION_FAILED;
    case 'io':
      return EXIT_CODES.IO_FAILED;
    case 'usage':
      return EXIT_CODES.USAGE_ERROR;
    case 'internal':
      return EXIT_CODES.INTERNAL_ERROR;
  }
}

export function categoryForExitCode(exitCode: number): DiagnosticCategory {
  switch (exitCode) {
    case EXIT_CODES.VALIDATION_FAILED:
      return 'validation';
    case EXIT_CODES.IO_FAILED:
      return 'io';
    case EXIT_CODES.USAGE_ERROR:
      return 'usage';
    default:
      return 'internal';
  }
}

/** Maps thrown errors to the diagnostic category used for exit code selection. */
export function classifyError(error: unknown): DiagnosticCategory {
  if (error instanceof CommandUsageError) {
    return 'usage';
  }
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code: unknown }).code)
    : '';
  const message = error instanceof Error ? error.message : String(error);
  if (code === 'ENOENT' || code === 'EACCES' || code === 'EPERM' || code === 'EISDIR'
    || code === 'ENOTDIR' || code === 'EIO' || code === 'ENOSPC' || code === 'EROFS'
    || code === 'EMFILE' || code === 'EAGAIN' || code === 'MANIFEST_READ_FAILED'
    || /read_failed/i.test(message)) {
    return 'io';
  }
  if (code.startsWith('INVALID_') || code.startsWith('UNSAFE_')
    || code === 'PATH_ESCAPE' || code === 'UNSUPPORTED_SCHEMA'
    || code === 'DUPLICATE_SOURCE_ID' || code === 'NO_SOURCES'
    || code === 'INTEGRITY_FAILED' || code === 'INVALID_FRONTMATTER'
    || code === 'INVALID_SECTION_BOUNDS' || code === 'UNSUPPORTED_ENCODING'
    || code === 'UNSUPPORTED_EXTENSION' || code === 'DECODE_FAILED'
    || code === 'RENDER_LIMIT_EXCEEDED' || code === 'TEST_FAILED'
    || code === 'NO_TESTS' || code === 'USAGE_ERROR') {
    return 'validation';
  }
  return 'internal';
}

export class CommandUsageError extends Error {
  readonly code = 'USAGE_ERROR';

  constructor(message: string) {
    super(message);
    this.name = 'CommandUsageError';
  }
}

export function diagnosticCode(error: unknown, category: DiagnosticCategory): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code;
    if (typeof code === 'string' && /^[A-Z][A-Z0-9_]*$/.test(code)) {
      return code;
    }
  }
  return category === 'io' ? 'IO_ERROR' : category === 'usage' ? 'USAGE_ERROR'
    : category === 'validation' ? 'VALIDATION_FAILED' : 'INTERNAL_ERROR';
}

export function createDiagnostic(
  category: DiagnosticCategory,
  code: string,
  message: string,
  extra: Partial<Omit<Diagnostic, 'category' | 'code' | 'message'>> = {},
): Diagnostic {
  return {
    category,
    code,
    message,
    severity: 'error',
    ...extra,
  };
}

