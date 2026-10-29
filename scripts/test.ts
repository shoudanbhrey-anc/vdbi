#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { runCommand, type CommandContext } from '../src/cli/runner.ts';
import { createDiagnostic, EXIT_CODES, type Diagnostic } from '../src/errors/exitCodes/index.ts';
import { resolveInside } from '../src/manifest.ts';

const HELP = 'Run the Node.js built-in test runner against all tests/*.test.ts suites.';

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
  let names: string[];
  try {
    names = await readdir(testsDir, { withFileTypes: true }).then((entries) =>
      entries.filter((entry) => entry.isFile() && entry.name.endsWith('.test.ts')).map((entry) => entry.name),
    );
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    throw Object.assign(new Error(`Unable to read tests directory: ${err.message}`), { code: err.code });
  }
  return names.sort().map((name) => resolve(testsDir, name));
}
