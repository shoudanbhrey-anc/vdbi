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
