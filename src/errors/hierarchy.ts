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
