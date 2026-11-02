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

async function makeTempProject(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vdbi-cli-'));
  await mkdir(join(dir, 'config'), { recursive: true });
  await mkdir(join(dir, 'docs', 'legacy'), { recursive: true });
  await mkdir(join(dir, 'tests'), { recursive: true });
  const content = '# Sample\n\nNo links here.\n';
  const { createHash } = await import('node:crypto');
  const sha256 = createHash('sha256').update(content, 'utf8').digest('hex');
  await writeFile(join(dir, 'docs', 'legacy', 'sample.md'), content, 'utf8');
  const manifest = {
    schemaVersion: 1,
    project: { name: 'vdbi-test', description: 'test', version: '0.1.0' },
    directories: { config: 'config', docs: 'docs', legacy: 'docs/legacy', tests: 'tests' },
    pipeline: {
      sourceDirectory: 'docs/legacy',
      allowedExtensions: ['.md'],
      allowedEncodings: ['utf8'],
      maxDocumentBytes: 100000,
      maxRenderedBodyChars: 50000,
    },
    legacySources: [
      {
        id: 'sample',
        originalPath: 'sample.md',
        path: 'docs/legacy/sample.md',
        sha256,
        sizeBytes: Buffer.byteLength(content, 'utf8'),
        encoding: 'utf8',
        status: 'archived',
        publishable: false,
        note: 'test sample',
      },
    ],
  };
  await writeFile(join(dir, 'config', 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return dir;
}

test('exit codes and categories map consistently in both directions', () => {
  assert.equal(EXIT_CODES.SUCCESS, 0);
  assert.equal(EXIT_CODES.VALIDATION_FAILED, 1);
  assert.equal(EXIT_CODES.IO_FAILED, 2);
  assert.equal(EXIT_CODES.INTERNAL_ERROR, 3);
  assert.equal(EXIT_CODES.USAGE_ERROR, 4);

  for (const category of ['validation', 'io', 'internal', 'usage'] as const) {
    const code = exitCodeForCategory(category);
    assert.equal(categoryForExitCode(code), category);
  }
  assert.equal(categoryForProcessExit(null), 'internal');
  assert.equal(categoryForProcessExit(EXIT_CODES.SUCCESS), 'internal');
  assert.equal(categoryForProcessExit(EXIT_CODES.IO_FAILED), 'io');
  assert.match(EXIT_CODE_HELP, /validation failure/);
});

test('classifyError distinguishes IO, validation, usage, and internal errors', () => {
  assert.equal(classifyError(new CliUsageError('bad option')), 'usage');
  assert.equal(classifyError(Object.assign(new Error('missing'), { code: 'ENOENT' })), 'io');
  assert.equal(classifyError(new ManifestError('MANIFEST_READ_FAILED', 'read failed')), 'io');
  assert.equal(classifyError(new ManifestError('INVALID_MANIFEST', 'bad shape')), 'validation');
  assert.equal(classifyError(new PipelineError('INTEGRITY_FAILED', 'digest mismatch')), 'validation');
  assert.equal(classifyError(Object.assign(new Error('corrupt'), { code: 'read_failed' })), 'io');
  assert.equal(classifyError(new Error('unexpected bug')), 'internal');
  assert.equal(diagnosticCode(new ManifestError('UNSAFE_PATH', 'bad'), 'validation'), 'UNSAFE_PATH');
  assert.equal(diagnosticCode(new Error('plain'), 'io'), 'IO_ERROR');
  assert.equal(diagnosticCode(new Error('plain'), 'internal'), 'INTERNAL_ERROR');
});
