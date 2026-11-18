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
