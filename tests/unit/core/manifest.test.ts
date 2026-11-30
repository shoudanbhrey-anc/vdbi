import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import {
  assertSafeRelativePath,
  DEFAULT_PIPELINE_CONFIG,
  isSafeRelativePath,
  loadManifest,
  ManifestError,
  resolveInside,
  validateManifest,
  verifyAllLegacySources,
  verifyLegacySource,
} from '../../../src/manifest.ts';
import {
  legacySourceFor,
  loadTestConfig,
  makeManifest,
  readSampleBytes,
  TEST_ROOT,
  withTempProject,
} from '../../harness.ts';

const emptyDigest = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

function baseSource(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sample',
    originalPath: 'sample.md',
    path: 'docs/legacy/sample.md',
    sha256: emptyDigest,
    sizeBytes: 0,
    encoding: 'utf8',
    status: 'archived',
    publishable: false,
    note: 'empty sample',
    ...overrides,
  };
}
