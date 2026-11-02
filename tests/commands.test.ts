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

test('diagnostic formatting renders readable and JSON output', () => {
  const d = createDiagnostic('validation', 'INTEGRITY_FAILED', 'digest mismatch', {
    command: 'validate',
    sourceId: 'sample',
    path: 'docs/legacy/sample.md',
  });
  assert.match(formatDiagnostic(d), /ERROR \[validation\/INTEGRITY_FAILED\]/);
  assert.match(formatDiagnostic(d), /command=validate source=sample/);
  const json = JSON.parse(formatDiagnostic(d, true));
  assert.equal(json.category, 'validation');
  assert.equal(json.sourceId, 'sample');
  assert.equal(json.level, 'error');

  const result = { command: 'validate', exitCode: EXIT_CODES.VALIDATION_FAILED, ok: false, diagnostics: [d] };
  assert.equal(formatCommandResult(result, true), JSON.stringify(result));
  assert.match(formatCommandResult({ ...result, exitCode: 0, ok: true, diagnostics: [] }), /^OK \[validate\] exit=0$/);
});

test('parseCliOptions handles --json, --root, --help and rejects invalid options', () => {
  const parsed = parseCliOptions(['--json', '--root=tmp/proj', '--help', 'extra'], repoRoot);
  assert.equal(parsed.json, true);
  assert.equal(parsed.help, true);
  assert.equal(parsed.root, 'tmp/proj');
  assert.deepEqual(parsed.args, ['extra']);

  assert.throws(() => parseCliOptions(['--unknown'], repoRoot), CliUsageError);
  assert.throws(() => parseCliOptions(['--root'], repoRoot), CliUsageError);
  assert.throws(() => parseCliOptions(['--root='], repoRoot), CliUsageError);
  assert.match(usageText('build', 'Build artifacts'), /Usage: node scripts\/build\.ts/);
});

test('runCommand exits with precedence usage > internal > io > validation and ignores warnings', async () => {
  const diags = [
    createDiagnostic('validation', 'INTEGRITY_FAILED', 'bad digest'),
    createDiagnostic('io', 'ENOENT', 'missing'),
    { ...createDiagnostic('validation', 'PROMOTIONAL_LINKS_PRESENT', 'warning'), severity: 'warning' as const },
  ];
  assert.equal(exitCodeForDiagnostics(diags), EXIT_CODES.IO_FAILED);
  assert.equal(exitCodeForDiagnostics([diags[2]]), EXIT_CODES.SUCCESS);
  assert.equal(exitCodeForDiagnostics([...diags, createDiagnostic('usage', 'USAGE_ERROR', 'bad')]), EXIT_CODES.USAGE_ERROR);
  assert.equal(exitCodeForDiagnostics([...diags, createDiagnostic('internal', 'INTERNAL_ERROR', 'boom')]), EXIT_CODES.INTERNAL_ERROR);

  const stdout: string[] = [];
  const stderr: string[] = [];
  const result = await runCommand('validate', () => [createDiagnostic('validation', 'INTEGRITY_FAILED', 'bad')], {
    argv: ['--root', repoRoot],
    setProcessExitCode: false,
    write: (chunk, stream) => (stream === 'stdout' ? stdout : stderr).push(chunk),
  });
  assert.equal(result.exitCode, EXIT_CODES.VALIDATION_FAILED);
  assert.equal(result.ok, false);
  assert.equal(stderr.join('').includes('INTEGRITY_FAILED'), true);
  assert.equal(stdout.join('').includes('OK [validate]'), false);
});

test('runCommand emits a single JSON document and maps thrown errors to exit codes', async () => {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const result = await runCommand('build', () => {
    throw Object.assign(new Error('no such file'), { code: 'ENOENT' });
  }, {
    argv: ['--json'],
    setProcessExitCode: false,
    write: (chunk, stream) => (stream === 'stdout' ? stdout : stderr).push(chunk),
  });
  assert.equal(result.exitCode, EXIT_CODES.IO_FAILED);
  assert.equal(stderr.length, 0);
  const parsed = JSON.parse(stdout.join(''));
  assert.equal(parsed.command, 'build');
  assert.equal(parsed.exitCode, EXIT_CODES.IO_FAILED);
  assert.equal(parsed.diagnostics[0].code, 'ENOENT');
  assert.equal(parsed.diagnostics[0].category, 'io');
});

test('validate, build, test, verify-legacy, and run-pipeline succeed on the repository baseline', async () => {
  for (const cmd of ['validate', 'verify-legacy', 'run-pipeline', 'build', 'test']) {
    const run = await runScript(`${cmd}.ts`, ['--json']);
    assert.equal(run.code, EXIT_CODES.SUCCESS, `${cmd}: ${run.stderr}`);
    const parsed = JSON.parse(run.stdout);
    assert.equal(parsed.command, cmd);
    assert.equal(parsed.exitCode, EXIT_CODES.SUCCESS);
    assert.equal(parsed.ok, true);
  }
  const artifact = JSON.parse(await readFile(join(repoRoot, 'dist', 'build.json'), 'utf8'));
  assert.equal(artifact.documents.length, 1);
  assert.equal(artifact.documents[0].redacted, true);
  assert.equal(artifact.documents[0].publishable, false);
});

test('--help prints usage and exits 0 for every entrypoint', async () => {
  for (const cmd of ['validate', 'build', 'test']) {
    const run = await runScript(`${cmd}.ts`, ['--help']);
    assert.equal(run.code, EXIT_CODES.SUCCESS, `${cmd}: ${run.stderr}`);
    assert.match(run.stdout, new RegExp(`Usage: node scripts/${cmd}\\.ts`));
    assert.match(run.stdout, /Exit codes:/);
  }
});

test('invalid options produce usage exit code 4 with structured diagnostics', async () => {
  for (const args of [['--bogus'], ['--root']]) {
    const run = await runScript('validate.ts', [...args, '--json']);
    assert.equal(run.code, EXIT_CODES.USAGE_ERROR);
    const parsed = JSON.parse(run.stdout);
    assert.equal(parsed.diagnostics[0].category, 'usage');
    assert.equal(parsed.diagnostics[0].code, 'USAGE_ERROR');
  }
  const badOut = await runScript('build.ts', ['--out', '--json']);
  assert.equal(badOut.code, EXIT_CODES.USAGE_ERROR);
});

test('validate and build report validation failure (1) on corrupted legacy sources', async () => {
  const dir = await makeTempProject();
  try {
    await writeFile(join(dir, 'docs', 'legacy', 'sample.md'), 'tampered', 'utf8');
    for (const cmd of ['validate.ts', 'verify-legacy.ts', 'build.ts']) {
      const run = await runScript(cmd, ['--json', '--root', dir]);
      assert.equal(run.code, EXIT_CODES.VALIDATION_FAILED, `${cmd}: ${run.stdout}`);
      const parsed = JSON.parse(run.stdout);
      assert.equal(parsed.exitCode, EXIT_CODES.VALIDATION_FAILED);
      assert.equal(parsed.diagnostics.some((d: { code: string }) => d.code === 'INTEGRITY_FAILED'), true);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('missing manifest yields IO failure (2) across commands', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'vdbi-cli-empty-'));
  try {
    for (const cmd of ['validate.ts', 'build.ts']) {
      const run = await runScript(cmd, ['--json', '--root', dir]);
      assert.equal(run.code, EXIT_CODES.IO_FAILED, `${cmd}: ${run.stdout}`);
      const parsed = JSON.parse(run.stdout);
      assert.equal(parsed.diagnostics[0].category, 'io');
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('build honors --out and reports IO failure when the output cannot be written', async () => {
  const dir = await makeTempProject();
  try {
    const ok = await runScript('build.ts', ['--json', '--root', dir, '--out', 'out/artifact.json']);
    assert.equal(ok.code, EXIT_CODES.SUCCESS, ok.stdout);
    const built = JSON.parse(await readFile(join(dir, 'out', 'artifact.json'), 'utf8'));
    assert.equal(built.documents.length, 1);

    await writeFile(join(dir, 'out', 'artifact.json'), 'blocked', 'utf8');
    await mkdir(join(dir, 'out', 'artifact.json', 'child'), { recursive: true }).catch(() => {});
    const bad = await runScript('build.ts', ['--json', '--root', dir, '--out', 'out/artifact.json/child.json']);
    assert.equal(bad.code, EXIT_CODES.IO_FAILED, bad.stdout);
    assert.equal(JSON.parse(bad.stdout).diagnostics[0].category, 'io');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('test command reports validation failure when no test suites exist', async () => {
  const dir = await makeTempProject();
  try {
    const run = await runScript('test.ts', ['--json', '--root', dir]);
    assert.equal(run.code, EXIT_CODES.VALIDATION_FAILED, run.stdout);
    assert.equal(JSON.parse(run.stdout).diagnostics[0].code, 'NO_TESTS');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
