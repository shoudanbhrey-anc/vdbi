#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { runCommand, type CommandContext } from '../src/cli/runner.ts';
import { createDiagnostic, EXIT_CODES, type Diagnostic } from '../src/errors/exitCodes/index.ts';
import { resolveInside } from '../src/manifest.ts';

const HELP = 'Run the Node.js built-in test runner against all tests/**/*.test.ts suites.';

type ChildOutcome = { code: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string };

export function spawnNode(args: string[], cwd: string): Promise<ChildOutcome> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => { stdout += chunk; });
    child.stderr.on('data', (chunk: string) => { stderr += chunk; });
    child.on('error', rejectPromise);
    child.on('close', (code, signal) => resolvePromise({ code, signal, stdout, stderr }));
  });
}

async function discoverTestFiles(root: string): Promise<string[]> {
  const testsDir = resolveInside(root, 'tests');
  const files: string[] = [];
  const walk = async (dir: string): Promise<void> => {
    let entries: { name: string; isFile(): boolean; isDirectory(): boolean }[];
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      throw Object.assign(new Error(`Unable to read tests directory: ${err.message}`), { code: err.code });
    }
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isFile() && entry.name.endsWith('.test.ts')) {
        resolveInside(root, full.slice(root.length + 1).replace(/\\/g, '/'));
        files.push(full);
      } else if (entry.isDirectory()) {
        await walk(full);
      }
    }
  };
  await walk(testsDir);
  return files.sort();
}

async function test(context: CommandContext): Promise<Diagnostic[]> {
  const files = await discoverTestFiles(context.root);
  if (files.length === 0) {
    return [createDiagnostic('validation', 'NO_TESTS', 'No tests/**/*.test.ts files found', {
      command: context.name,
      path: 'tests',
    })];
  }

  const outcome = await spawnNode(['--test', ...files], context.root);
  const diagnostics: Diagnostic[] = [];

  if (outcome.code === null || outcome.signal !== null) {
    diagnostics.push(createDiagnostic(
      'internal',
      'TEST_RUNNER_TERMINATED',
      `Test runner terminated unexpectedly (signal=${outcome.signal ?? 'unknown'})`,
      { command: context.name },
    ));
  } else if (outcome.code === EXIT_CODES.SUCCESS) {
    diagnostics.push({
      category: 'internal',
      code: 'TESTS_PASSED',
      message: `${files.length} test file(s) passed`,
      severity: 'info',
      command: context.name,
    });
  } else {
    const category = outcome.code === EXIT_CODES.IO_FAILED ? 'io' : 'validation';
    diagnostics.push(createDiagnostic(
      category,
      'TEST_FAILED',
      `Test runner exited with code ${outcome.code}`,
      { command: context.name },
    ));
  }

  if (!context.json) {
    if (outcome.stdout.trim() !== '') {
      process.stdout.write(outcome.stdout);
    }
    if (outcome.stderr.trim() !== '') {
      for (const line of outcome.stderr.trim().split('\n')) {
        if (line.trim() !== '') {
          process.stderr.write(`TEST  ${line}\n`);
        }
      }
    }
  }
  return diagnostics;
}

await runCommand('test', test, { helpText: HELP });
