import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import {
  categoryForExitCode,
  classifyError,
  createDiagnostic,
  diagnosticCode,
  exitCodeForCategory,
  EXIT_CODES,
  EXIT_CODE_HELP,
  formatCommandResult,
  formatDiagnostic,
} from '../src/errors/exitCodes/index.ts';
import {
  categoryForProcessExit,
  CliUsageError,
  exitCodeForDiagnostics,
  parseCliOptions,
  runCommand,
  usageText,
} from '../src/cli/runner.ts';
import { ManifestError } from '../src/manifest.ts';
import { PipelineError } from '../src/core/errors.ts';

const repoRoot = resolve(dirname(new URL(import.meta.url).pathname), '..');

type ProcessRun = { code: number | null; stdout: string; stderr: string };

function runScript(script: string, args: string[], cwd = repoRoot): Promise<ProcessRun> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, [join(repoRoot, 'scripts', script), ...args], {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => { stdout += chunk; });
    child.stderr.on('data', (chunk: string) => { stderr += chunk; });
    child.on('error', rejectPromise);
    child.on('close', (code) => resolvePromise({ code, stdout, stderr }));
  });
}

