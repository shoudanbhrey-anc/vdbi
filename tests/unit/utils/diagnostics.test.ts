import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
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
} from '../../../src/errors/exitCodes/index.ts';
import {
  categoryForProcessExit,
  CliUsageError,
  exitCodeForDiagnostics,
  parseCliOptions,
  runCommand,
  usageText,
} from '../../../src/cli/runner.ts';
import { PipelineError } from '../../../src/core/errors.ts';
import { ManifestError } from '../../../src/manifest.ts';
import { validationIssue, formatValidationIssue } from '../../../src/core/validation/issues.ts';
import { DEFAULT_VALIDATION_CONFIG } from '../../../src/core/validation/config.ts';
import { makeTempProject, TEST_ROOT, withTempProject } from '../../harness.ts';

type ProcessRun = { code: number | null; stdout: string; stderr: string };

function runScript(script: string, args: string[], cwd = TEST_ROOT): Promise<ProcessRun> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, [join(TEST_ROOT, 'scripts', script), ...args], {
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

test('exit code mappings, help text, and diagnostic codes are consistent', () => {
  assert.equal(exitCodeForCategory('validation'), EXIT_CODES.VALIDATION_FAILED);
  assert.equal(exitCodeForCategory('io'), EXIT_CODES.IO_FAILED);
  assert.equal(exitCodeForCategory('internal'), EXIT_CODES.INTERNAL_ERROR);
  assert.equal(exitCodeForCategory('usage'), EXIT_CODES.USAGE_ERROR);
  assert.equal(categoryForExitCode(1), 'validation');
  assert.equal(categoryForExitCode(2), 'io');
  assert.equal(categoryForExitCode(4), 'usage');
  assert.equal(categoryForExitCode(99), 'internal');
  assert.equal(categoryForProcessExit(0), 'internal');
  assert.equal(categoryForProcessExit(2), 'io');
  assert.match(EXIT_CODE_HELP, /Exit codes:/);
  assert.match(usageText('test', 'Run tests'), /Usage: node scripts\/test\.ts/);
  assert.equal(diagnosticCode(new PipelineError('INVALID_SECTION_BOUNDS', 'bad'), 'validation'), 'INVALID_SECTION_BOUNDS');
  assert.equal(diagnosticCode(new Error('plain'), 'usage'), 'USAGE_ERROR');
  assert.equal(diagnosticCode(new Error('plain'), 'validation'), 'VALIDATION_FAILED');
});
