import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import {
  assertSafeRelativePath,
  getProjectRoot,
  isSafeRelativePath,
  loadManifest,
  ManifestError,
  resolveInside,
  validateManifest,
  verifyAllLegacySources,
  verifyLegacySource,
  type LegacySource,
} from '../src/manifest.ts';

const repoRoot = getProjectRoot();

const validSource: LegacySource = {
  id: 'sample',
  originalPath: 'sample.md',
  path: 'docs/legacy/sample.md',
  sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  sizeBytes: 0,
  encoding: 'utf8',
  status: 'archived',
  publishable: false,
  note: 'empty sample',
};

