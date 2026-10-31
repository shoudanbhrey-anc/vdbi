import { getProjectRoot, ManifestError } from '../manifest.ts';
import { PipelineError } from '../core/errors.ts';
import {
  categoryForExitCode,
  classifyError,
  createDiagnostic,
  diagnosticCode,
  EXIT_CODES,
  EXIT_CODE_HELP,
  exitCodeForCategory,
  formatCommandResult,
  formatDiagnostic,
  CommandUsageError,
  type CommandResult,
  type Diagnostic,
  type DiagnosticCategory,
  type ExitCode,
} from '../errors/exitCodes/index.ts';

export type CommandName = 'validate' | 'build' | 'test' | 'verify-legacy' | 'run-pipeline';

export type ParsedCliOptions = {
  json: boolean;
  help: boolean;
  root: string;
  args: string[];
};

export type CommandContext = {
  name: CommandName;
  root: string;
  json: boolean;
  args: string[];
  /** Records a structured diagnostic; errors printed to stderr, others to stdout. */
  report(diagnostic: Diagnostic): void;
  /** Records an informational message as a diagnostic with severity "info". */
  info(message: string, code?: string): void;
};

export type CommandHandler = (
  context: CommandContext,
) => Promise<void | Diagnostic[]> | void | Diagnostic[];

