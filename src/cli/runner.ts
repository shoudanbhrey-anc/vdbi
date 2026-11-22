import { getProjectRoot, ManifestError } from '../manifest.ts';
import { PipelineError } from '../core/errors.ts';
import { TROUBLESHOOTING_HINTS, toDiagnostic } from '../errors/hierarchy.ts';
import { createLogger, loadLoggingConfig, type Logger } from '../utils/logging/index.ts';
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
  /** Configured logger for structured diagnostic and operational messages. */
  logger: Logger;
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
  const diagnostic = toDiagnostic(error, name);
  const hint = extra.hint ?? diagnostic.hint ?? TROUBLESHOOTING_HINTS[diagnostic.code];
  return {
    ...diagnostic,
    ...extra,
    ...(hint === undefined ? {} : { hint }),
  };
}

/**
 * Shared entrypoint contract for all vdbi CLI commands.
 * Parses options, captures diagnostics, maps thrown errors to stable exit codes,
 * emits either human-readable lines or a single JSON result document.
 */
export async function runCommand(
  name: CommandName,
  handler: CommandHandler,
  options: RunCommandOptions = {},
): Promise<CommandResult> {
  const write = options.write ?? ((chunk, stream) => {
    if (stream === 'stderr') {
      process.stderr.write(chunk);
    } else {
      process.stdout.write(chunk);
    }
  });
  const setExitCode = options.setProcessExitCode !== false;
  const diagnostics: Diagnostic[] = [];
  let logger = createLogger();

  const context: CommandContext = {
    name,
    root: options.root ?? getProjectRoot(),
    json: false,
    args: [],
    logger,
    report(diagnostic) {
      diagnostics.push(diagnostic);
      if (!context.json) {
        const stream = diagnostic.severity === 'error' ? 'stderr' : 'stdout';
        write(`${formatDiagnostic(diagnostic)}\n`, stream);
      }
    },
    info(message, code = 'INFO') {
      context.report({
        category: 'internal',
        code,
        message,
        severity: 'info',
        command: name,
      });
    },
  };

  let exitCode: ExitCode = EXIT_CODES.SUCCESS;
  try {
    const parsed = parseCliOptions(options.argv ?? process.argv.slice(2), context.root);
    context.json = parsed.json;
    context.root = parsed.root;
    context.args = parsed.args;

    // Optional logging config: a missing or malformed file must not abort the command.
    try {
      const config = await loadLoggingConfig(context.root);
      const sink: (line: string, stream: 'stderr' | 'stdout') => void = (line, stream) => write(`${line}\n`, stream);
      logger = createLogger(parsed.json ? { ...config, level: 'silent' } : config, sink);
      context.logger = logger;
    } catch (error) {
      const warning = diagnosticFromError(error, name);
      context.report({
        ...warning,
        severity: 'warning',
        category: 'internal',
        code: 'INVALID_LOGGING_CONFIG',
        message: `Ignoring invalid logging configuration: ${warning.message}`,
      });
    }

    if (parsed.help) {
      context.info(usageText(name, options.helpText ?? `Run the ${name} command.`), 'HELP');
    } else {
      const returned = await handler(context);
      if (Array.isArray(returned)) {
        for (const diagnostic of returned) {
          context.report(diagnostic);
        }
      }
      exitCode = exitCodeForDiagnostics(diagnostics);
    }
  } catch (error) {
    context.report(diagnosticFromError(error, name));
    exitCode = exitCodeForDiagnostics(diagnostics);
  }

  const result: CommandResult = { command: name, exitCode, ok: exitCode === EXIT_CODES.SUCCESS, diagnostics };
  if (context.json) {
    write(`${formatCommandResult(result, true)}\n`, 'stdout');
  } else if (diagnostics.length === 0) {
    write(`${formatCommandResult(result)}\n`, 'stdout');
  }
  if (setExitCode) {
    process.exitCode = exitCode;
  }
  return result;
}

/** Converts a known or unexpected child-process exit status to a category. */
export function categoryForProcessExit(exitCode: number | null): DiagnosticCategory {
  if (exitCode === null) return 'internal';
  if (exitCode === EXIT_CODES.SUCCESS) return 'internal';
  return categoryForExitCode(exitCode);
}
