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
