import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { resolveInside } from '../../manifest.ts';
import { VdbiValidationError } from '../../errors/hierarchy.ts';
import type { Diagnostic, DiagnosticSeverity } from '../../errors/exitCodes/index.ts';

export const LOGGING_CONFIG_FILENAME = 'config/logging.json';

export const LOG_LEVELS = ['debug', 'info', 'warn', 'error', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export type LogFormat = 'text' | 'json';
export type LogStream = 'stderr' | 'stdout';

export type LoggingConfig = {
  schemaVersion: 1;
  level: LogLevel;
  format: LogFormat;
  stream: LogStream;
  includeTimestamp: boolean;
  includeCategory: boolean;
  redactPaths: boolean;
  hints: { enabled: boolean; maxHints: number };
};

export type LogSink = (line: string, stream: LogStream) => void;

export const DEFAULT_LOGGING_CONFIG: LoggingConfig = {
  schemaVersion: 1,
  level: 'info',
  format: 'text',
  stream: 'stderr',
  includeTimestamp: false,
  includeCategory: true,
  redactPaths: true,
  hints: { enabled: true, maxHints: 3 },
};

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

function requireBoolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') {
    throw new VdbiValidationError('INVALID_LOGGING_CONFIG', `${field} must be a boolean`);
  }
  return value;
}

function requirePositiveInteger(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
    throw new VdbiValidationError('INVALID_LOGGING_CONFIG', `${field} must be a positive safe integer`);
  }
  return value;
}

/** Validates and normalizes the optional config/logging.json document. */
export function validateLoggingConfig(input: unknown): LoggingConfig {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new VdbiValidationError('INVALID_LOGGING_CONFIG', 'Logging config root must be an object');
  }
  const raw = input as Record<string, unknown>;
  if (raw.schemaVersion !== 1) {
    throw new VdbiValidationError(
      'INVALID_LOGGING_CONFIG',
      `Unsupported logging config schemaVersion: ${String(raw.schemaVersion)}`,
    );
  }
  const level = raw.level ?? DEFAULT_LOGGING_CONFIG.level;
  if (typeof level !== 'string' || !LOG_LEVELS.includes(level as LogLevel)) {
    throw new VdbiValidationError('INVALID_LOGGING_CONFIG', `Invalid logging level: ${String(level)}`);
  }
  const format = raw.format ?? DEFAULT_LOGGING_CONFIG.format;
  if (format !== 'text' && format !== 'json') {
    throw new VdbiValidationError('INVALID_LOGGING_CONFIG', `Invalid logging format: ${String(format)}`);
  }
  const stream = raw.stream ?? DEFAULT_LOGGING_CONFIG.stream;
  if (stream !== 'stderr' && stream !== 'stdout') {
    throw new VdbiValidationError('INVALID_LOGGING_CONFIG', `Invalid logging stream: ${String(stream)}`);
  }
  const hintsRaw = raw.hints ?? {};
  if (hintsRaw === null || typeof hintsRaw !== 'object' || Array.isArray(hintsRaw)) {
    throw new VdbiValidationError('INVALID_LOGGING_CONFIG', 'hints must be an object');
  }
  const hints = hintsRaw as Record<string, unknown>;
  return {
    schemaVersion: 1,
    level: level as LogLevel,
    format: format as LogFormat,
    stream: stream as LogStream,
    includeTimestamp: requireBoolean(
      raw.includeTimestamp ?? DEFAULT_LOGGING_CONFIG.includeTimestamp,
      'includeTimestamp',
    ),
    includeCategory: requireBoolean(
      raw.includeCategory ?? DEFAULT_LOGGING_CONFIG.includeCategory,
      'includeCategory',
    ),
    redactPaths: requireBoolean(raw.redactPaths ?? DEFAULT_LOGGING_CONFIG.redactPaths, 'redactPaths'),
    hints: {
      enabled: requireBoolean(hints.enabled ?? DEFAULT_LOGGING_CONFIG.hints.enabled, 'hints.enabled'),
      maxHints: requirePositiveInteger(hints.maxHints ?? DEFAULT_LOGGING_CONFIG.hints.maxHints, 'hints.maxHints'),
    },
  };
}

/** Loads config/logging.json when present; missing files use built-in defaults. */
export async function loadLoggingConfig(root: string): Promise<LoggingConfig> {
  let raw: string;
  try {
    raw = await readFile(resolveInside(root, LOGGING_CONFIG_FILENAME), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return structuredClone(DEFAULT_LOGGING_CONFIG);
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new VdbiValidationError('INVALID_LOGGING_CONFIG', `Unable to read logging config: ${message}`, {
      path: LOGGING_CONFIG_FILENAME,
      hint: 'Fix config/logging.json or remove it to fall back to built-in defaults.',
      cause: error,
    });
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new VdbiValidationError(
      'INVALID_LOGGING_CONFIG',
      `Invalid logging config JSON: ${(error as Error).message}`,
      { path: LOGGING_CONFIG_FILENAME },
    );
  }
  return validateLoggingConfig(parsed);
}

export function severityForLevel(level: LogLevel): DiagnosticSeverity {
  if (level === 'error') return 'error';
  if (level === 'warn') return 'warning';
  return 'info';
}

export function enabledLevel(config: LoggingConfig, severity: DiagnosticSeverity): boolean {
  return config.level !== 'silent' && LEVEL_ORDER[severity] >= LEVEL_ORDER[config.level];
}

/** Masks absolute filesystem paths in log messages when configured to do so. */
export function redactMessagePaths(message: string, config: LoggingConfig): string {
  if (!config.redactPaths) return message;
  return message
    .replace(/[A-Za-z]:[\\/][^\s"'`]+/g, (match) => `<path>/${basename(match.replace(/\\/g, '/'))}`)
    .replace(/(?:^|[\s"'(])(\/[^\s"'`)]+)/g, (prefix, path: string) =>
      `${prefix}<path>/${basename(path)}`);
}

export function formatLogLine(
  severity: DiagnosticSeverity,
  message: string,
  config: LoggingConfig,
  meta: Partial<Diagnostic> = {},
  hints: string[] = [],
): string {
  const safeMessage = redactMessagePaths(message, config);
  if (config.format === 'json') {
    return JSON.stringify({
      level: severity,
      ...(config.includeTimestamp ? { time: new Date().toISOString() } : {}),
      ...(config.includeCategory && meta.category ? { category: meta.category } : {}),
      ...(meta.code ? { code: meta.code } : {}),
      message: safeMessage,
      ...(meta.command ? { command: meta.command } : {}),
      ...(meta.sourceId ? { sourceId: meta.sourceId } : {}),
      ...(meta.path ? { path: config.redactPaths ? basename(meta.path) : meta.path } : {}),
      ...(hints.length > 0 ? { hints } : {}),
    });
  }
  const parts: string[] = [];
  if (config.includeTimestamp) parts.push(new Date().toISOString());
  parts.push(severity.toUpperCase());
  if (config.includeCategory && meta.category) parts.push(`[${meta.category}]`);
  if (meta.code) parts.push(`(${meta.code})`);
  const prefix = parts.join(' ');
  const lines = [`${prefix}: ${safeMessage}`];
  for (const hint of hints.slice(0, config.hints.maxHints)) {
    lines.push(`  HINT: ${hint}`);
  }
  return lines.join('\n');
}

export type Logger = {
  readonly config: LoggingConfig;
  debug(message: string, meta?: Partial<Diagnostic>): void;
  info(message: string, meta?: Partial<Diagnostic>): void;
  warn(message: string, meta?: Partial<Diagnostic>, hints?: string[]): void;
  error(message: string, meta?: Partial<Diagnostic>, hints?: string[]): void;
  diagnostic(diagnostic: Diagnostic, hints?: string[]): void;
};

export function createLogger(config: LoggingConfig = DEFAULT_LOGGING_CONFIG, sink?: LogSink): Logger {
  const emit = (severity: DiagnosticSeverity, message: string, meta: Partial<Diagnostic>, hints: string[] = []) => {
    if (!enabledLevel(config, severity)) return;
    const effectiveHints = config.hints.enabled ? hints : [];
    const line = formatLogLine(severity, message, config, meta, effectiveHints);
    if (sink) {
      sink(line, config.stream);
      return;
    }
    const target = config.stream === 'stderr' ? process.stderr : process.stdout;
    target.write(`${line}\n`);
  };
  return {
    config,
    debug(message, meta = {}) { emit('info', message, { ...meta, code: meta.code ?? 'DEBUG' }); },
    info(message, meta = {}) { emit('info', message, meta); },
    warn(message, meta = {}, hints = []) { emit('warning', message, meta, hints); },
    error(message, meta = {}, hints = []) { emit('error', message, meta, hints); },
    diagnostic(diagnostic, hints = []) {
      emit(diagnostic.severity, diagnostic.message, diagnostic, hints);
    },
  };
}

/** Process-wide default logger with conservative stderr text output. */
export const defaultLogger = createLogger();
