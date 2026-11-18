import {
  classifyError,
  createDiagnostic,
  diagnosticCode,
  exitCodeForCategory,
  type Diagnostic,
  type DiagnosticCategory,
  type ExitCode,
} from './exitCodes/index.ts';

export type VdbiErrorOptions = {
  hint?: string;
  path?: string;
  sourceId?: string;
  cause?: unknown;
};

/**
 * Base class for structured, recoverable errors with a stable diagnostic
 * category, code, and actionable hint. All CLI entrypoints convert these to
 * diagnostics instead of leaking raw stack traces.
 */
export class VdbiError extends Error {
  readonly category: DiagnosticCategory;
  readonly code: string;
  readonly hint?: string;
  readonly path?: string;
  readonly sourceId?: string;
  readonly cause?: unknown;

  constructor(
    category: DiagnosticCategory,
    code: string,
    message: string,
    options: VdbiErrorOptions = {},
  ) {
    super(message);
    this.name = new.target.name;
    this.category = category;
    this.code = code;
    this.hint = options.hint;
    this.path = options.path;
    this.sourceId = options.sourceId;
    this.cause = options.cause;
  }

  get exitCode(): ExitCode {
    return exitCodeForCategory(this.category);
  }

  toDiagnostic(command?: string): Diagnostic {
    const diagnostic = createDiagnostic(this.category, this.code, this.message, {
      ...(command === undefined ? {} : { command }),
      ...(this.hint === undefined ? {} : { hint: this.hint }),
      ...(this.path === undefined ? {} : { path: this.path }),
      ...(this.sourceId === undefined ? {} : { sourceId: this.sourceId }),
    });
    return diagnostic;
  }
}

export class VdbiIoError extends VdbiError {
  constructor(code: string, message: string, options: VdbiErrorOptions = {}) {
    super('io', code, message, options);
  }
}

export class VdbiValidationError extends VdbiError {
  constructor(code: string, message: string, options: VdbiErrorOptions = {}) {
    super('validation', code, message, options);
  }
}

export class VdbiUsageError extends VdbiError {
  constructor(code: string, message: string, options: VdbiErrorOptions = {}) {
    super('usage', code, message, options);
  }
}

export class VdbiInternalError extends VdbiError {
  constructor(code: string, message: string, options: VdbiErrorOptions = {}) {
    super('internal', code, message, options);
  }
}

export function isVdbiError(error: unknown): error is VdbiError {
  return error instanceof VdbiError;
}

/** Troubleshooting guidance attached to diagnostics for frequent failure codes. */
export const TROUBLESHOOTING_HINTS: Record<string, string> = {
  ENOENT: 'Confirm the file or directory exists, then verify --root and config/manifest.json paths.',
  EACCES: 'Check read/write permissions on the path and any parent directory.',
  EPERM: 'Check file permissions and avoid writing into protected system directories.',
  ENOTDIR: 'A parent path component is a file rather than a directory; remove or rename it.',
  ENOSPC: 'Free disk space before retrying, then rerun the command.',
  EROFS: 'The target filesystem is read-only; choose a writable --out location.',
  MANIFEST_READ_FAILED: 'Restore config/manifest.json and verify it is readable UTF-8 JSON.',
  INVALID_MANIFEST: 'Fix the schema errors reported in config/manifest.json (see README troubleshooting).',
  UNSAFE_PATH: 'Use a confined relative path without absolute prefixes or ".." traversal segments.',
  PATH_ESCAPE: 'Use a path inside the project root; ".." segments and absolute paths are rejected.',
  UNSAFE_OUTPUT_PATH: 'Pass --out as a project-relative path without "..", drive prefixes, or NUL bytes.',
  OUTPUT_TOO_LARGE: 'Reduce the artifact size or raise the configured output byte limit.',
  OUTPUT_WRITE_FAILED: 'Verify the output directory is writable and that sufficient disk space is available.',
  OUTPUT_BACKUP_FAILED: 'Check permissions on the output directory; atomic writes abort if a backup cannot be made.',
  OUTPUT_RENAME_FAILED: 'Check that the target is not a directory and that the filesystem permits atomic rename.',
  INTEGRITY_FAILED: 'Restore the archived source to match its SHA-256 digest in config/manifest.json.',
  INVALID_LOGGING_CONFIG: 'Fix config/logging.json or remove it to fall back to built-in logging defaults.',
  NO_SOURCES: 'Declare at least one source in config/manifest.json and place it in pipeline.sourceDirectory.',
  NO_TESTS: 'Add at least one tests/*.test.ts suite before running scripts/test.ts.',
  USAGE_ERROR: 'Run the command with --help to see supported options.',
};

/** Converts arbitrary thrown values into a structured diagnostic with a hint. */
export function toDiagnostic(error: unknown, command?: string): Diagnostic {
  if (isVdbiError(error)) {
    return error.toDiagnostic(command);
  }
  const category = classifyError(error);
  const code = diagnosticCode(error, category);
  const message = error instanceof Error ? error.message : String(error);
  const hint = TROUBLESHOOTING_HINTS[code]
    ?? (category === 'validation' ? TROUBLESHOOTING_HINTS.INVALID_MANIFEST : undefined);
  return createDiagnostic(category, code, message, {
    ...(command === undefined ? {} : { command }),
    ...(hint === undefined ? {} : { hint }),
  });
}

/** Converts a Node.js filesystem error to a typed IO error while keeping its code. */
export function toIoError(
  error: unknown,
  fallbackCode = 'OUTPUT_WRITE_FAILED',
  options: VdbiErrorOptions = {},
): VdbiIoError {
  if (isVdbiError(error) && error.category === 'io') {
    return error;
  }
  const errCode = typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code: unknown }).code)
    : fallbackCode;
  const code = /^[A-Z][A-Z0-9_]*$/.test(errCode) ? errCode : fallbackCode;
  const message = error instanceof Error ? error.message : String(error);
  return new VdbiIoError(code, message, {
    ...options,
    hint: options.hint ?? TROUBLESHOOTING_HINTS[code] ?? TROUBLESHOOTING_HINTS[fallbackCode],
    cause: error,
  });
}
