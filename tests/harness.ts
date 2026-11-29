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

/** Returns the absolute path for a named sample in config/test.json. */
export async function samplePath(name: string): Promise<string> {
  const config = await loadTestConfig();
  const relative = config.samples[name];
  if (!relative) {
    throw new Error(`Unknown fixture sample "${name}" in config/test.json`);
  }
  return fixturePath(relative);
}

export async function readSample(name: string): Promise<string> {
  return readFile(await samplePath(name), 'utf8');
}

export async function readSampleBytes(name: string): Promise<Buffer> {
  return readFile(await samplePath(name));
}

export function sha256(data: Buffer | string): string {
  return createHash('sha256').update(data, 'utf8').digest('hex');
}

/** Builds a manifest-valid LegacySource descriptor for a file with the given content. */
export function legacySourceFor(
  relativePath: string,
  data: Buffer | string,
  overrides: Partial<LegacySource> = {},
): LegacySource {
  const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
  return {
    id: 'fixture',
    originalPath: relativePath,
    path: relativePath,
    sha256: sha256(bytes),
    sizeBytes: bytes.length,
    encoding: 'utf8',
    status: 'archived',
    publishable: false,
    note: 'unit test fixture',
    ...overrides,
  };
}

export function makeManifest(sources: LegacySource[], overrides: Record<string, unknown> = {}): Manifest {
  return {
    schemaVersion: 1,
    project: { name: 'vdbi-test', description: 'test fixture project', version: '0.1.0' },
    directories: {
      config: 'config',
      src: 'src',
      docs: 'docs',
      legacy: 'docs/legacy',
      tests: 'tests',
    },
    pipeline: {
      sourceDirectory: 'docs/legacy',
      allowedExtensions: ['.md'],
      allowedEncodings: ['utf8'],
      maxDocumentBytes: 100000,
      maxRenderedBodyChars: 50000,
    },
    legacySources: sources,
    ...overrides,
  } as Manifest;
}

export type TempProjectOptions = {
  sources?: { relativePath: string; data: Buffer | string; source?: Partial<LegacySource> }[];
  manifest?: Manifest;
  validationConfig?: ValidationConfig | Record<string, unknown> | null;
  includeTestsDir?: boolean;
};

export type TempProject = {
  root: string;
  manifest: Manifest;
  cleanup: () => Promise<void>;
};
