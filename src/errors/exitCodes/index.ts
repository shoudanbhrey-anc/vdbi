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

