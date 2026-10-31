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

export type RunCommandOptions = {
  argv?: string[];
  root?: string;
  helpText?: string;
  setProcessExitCode?: boolean;
  write?: (chunk: string, stream: 'stdout' | 'stderr') => void;
};

export const CliUsageError = CommandUsageError;
export { CommandUsageError };

const CATEGORY_PRECEDENCE: DiagnosticCategory[] = ['usage', 'internal', 'io', 'validation'];

/** Resolves the exit code from all recorded diagnostics; warnings never fail a command. */
export function exitCodeForDiagnostics(diagnostics: Diagnostic[]): ExitCode {
  const errorCategories = new Set(
    diagnostics.filter((d) => d.severity === 'error').map((d) => d.category),
  );
  for (const category of CATEGORY_PRECEDENCE) {
    if (errorCategories.has(category)) {
      return exitCodeForCategory(category);
    }
  }
  return EXIT_CODES.SUCCESS;
}

export function parseCliOptions(argv: string[], defaultRoot: string): ParsedCliOptions {
  const options: ParsedCliOptions = {
    json: false,
    help: false,
    root: defaultRoot,
    args: [],
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') {
      options.json = true;
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--root') {
      const value = argv[i + 1];
      if (value === undefined || value.trim() === '' || value.startsWith('-')) {
        throw new CliUsageError('--root requires a non-empty directory path');
      }
      options.root = value;
      i += 1;
    } else if (arg.startsWith('--root=')) {
      const value = arg.slice('--root='.length);
      if (value.trim() === '') {
        throw new CliUsageError('--root requires a non-empty directory path');
      }
      options.root = value;
    } else if (arg.startsWith('-')) {
      throw new CliUsageError(`Unknown option: ${arg}`);
    } else {
      options.args.push(arg);
    }
  }
  return options;
}

export function usageText(name: CommandName, helpText: string): string {
  return [
    `Usage: node scripts/${name}.ts [options]`,
    '',
    helpText,
    '',
    'Options:',
    '  --json          Emit a single structured JSON result document',
    '  --root <dir>    Run against an alternate project root',
    '  -h, --help      Show this help text',
    '',
    EXIT_CODE_HELP,
  ].join('\n');
}

export function diagnosticFromError(
  error: unknown,
  name: CommandName,
  extra: Partial<Omit<Diagnostic, 'category' | 'code' | 'message'>> = {},
): Diagnostic {
  // ManifestError and PipelineError carry domain codes that classifyError understands.
  void ManifestError;
  void PipelineError;
  const category = classifyError(error);
  const message = error instanceof Error ? error.message : String(error);
  return createDiagnostic(category, diagnosticCode(error, category), message, {
    command: name,
    ...extra,
  });
}

/**
 * Shared entrypoint contract for all vdbi CLI commands.
 * Parses options, captures diagnostics, maps thrown errors to stable exit codes,
 * emits either human-readable lines or a single JSON result document.
 */
