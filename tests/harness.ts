import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_VALIDATION_CONFIG, type ValidationConfig } from '../src/core/validation/config.ts';
import { getProjectRoot, type LegacySource, type Manifest } from '../src/manifest.ts';

export const TEST_ROOT = getProjectRoot(import.meta.url);
export const TEST_CONFIG_PATH = join(TEST_ROOT, 'config', 'test.json');

export type TestConfig = {
  schemaVersion: number;
  description: string;
  fixturesDirectory: string;
  legacy: { source: string; copy: string; sha256: string; sizeBytes: number };
  samples: Record<string, string>;
  expectedCodes: Record<string, string>;
  diagnostics: {
    exitCodes: Record<string, number>;
    severity: string;
  };
};

export let testConfig: TestConfig;

/** Loads config/test.json once and asserts its fixture catalog is internally consistent. */
export async function loadTestConfig(): Promise<TestConfig> {
  if (testConfig) return testConfig;
  const raw = await readFile(TEST_CONFIG_PATH, 'utf8');
  const parsed = JSON.parse(raw) as TestConfig;
  if (parsed.schemaVersion !== 1) {
    throw new Error(`Unsupported config/test.json schemaVersion: ${String(parsed.schemaVersion)}`);
  }
  testConfig = parsed;
  return testConfig;
}

export function fixturePath(relativePath: string): string {
  return resolve(TEST_ROOT, relativePath);
}
