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

function makeManifest(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    project: { name: 'vdbi', description: 'test', version: '0.1.0' },
    directories: { src: 'src', docs: 'docs', legacy: 'docs/legacy' },
    legacySources: [{ ...validSource }],
    ...overrides,
  };
}

test('loadManifest reads the repository manifest and validates its shape', async () => {
  const manifest = await loadManifest(repoRoot);
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.project.name, 'vdbi');
  assert.equal(manifest.legacySources.length, 1);
  assert.equal(manifest.directories.legacy, 'docs/legacy');
});

test('verifyAllLegacySources confirms the migrated file is byte-identical to its digest', async () => {
  const results = await verifyAllLegacySources(repoRoot);
  assert.equal(results.length, 1);
  assert.equal(results[0].ok, true);
  assert.equal(results[0].reason, null);
  assert.equal(results[0].actualBytes, 19851);
});

test('isSafeRelativePath rejects absolute, traversal, empty, and NUL paths', () => {
  assert.equal(isSafeRelativePath('docs/legacy/file.md'), true);
  assert.equal(isSafeRelativePath(''), false);
  assert.equal(isSafeRelativePath('a\0b'), false);
  assert.equal(isSafeRelativePath('/etc/passwd'), false);
  assert.equal(isSafeRelativePath('C:\\Windows\\system32'), false);
  assert.equal(isSafeRelativePath('../outside.md'), false);
  assert.equal(isSafeRelativePath('docs/../outside.md'), false);
  assert.equal(isSafeRelativePath('docs//file.md'), false);
  assert.throws(() => assertSafeRelativePath('../x', 'path'), (e: unknown) =>
    e instanceof ManifestError && e.code === 'UNSAFE_PATH');
});

test('resolveInside confines target resolution to the project root', () => {
  assert.equal(resolveInside(repoRoot, 'config/manifest.json'), resolve(repoRoot, 'config/manifest.json'));
  assert.throws(() => resolveInside('/repo', '../../secret'), (e: unknown) =>
    e instanceof ManifestError && e.code === 'UNSAFE_PATH');
});

test('validateManifest rejects malformed roots, schema versions, and fields', () => {
  assert.throws(() => validateManifest(null), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_MANIFEST');
  assert.throws(() => validateManifest([]), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_MANIFEST');
  assert.throws(() => validateManifest(makeManifest({ schemaVersion: 2 })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'UNSUPPORTED_SCHEMA');
  assert.throws(() => validateManifest(makeManifest({ project: { name: 'vdbi' } })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_PROJECT');
  assert.throws(() => validateManifest(makeManifest({ directories: { legacy: '../x' } })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'UNSAFE_PATH');
  assert.throws(() => validateManifest(makeManifest({ legacySources: 'nope' })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_SOURCES');
});

test('validateManifest enforces source digests, sizes, status, and unique ids', () => {
  const badDigest = makeManifest({
    legacySources: [{ ...validSource, sha256: 'NOT_HEX' }],
  });
  assert.throws(() => validateManifest(badDigest), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_SOURCE');

  const badSize = makeManifest({ legacySources: [{ ...validSource, sizeBytes: -1 }] });
  assert.throws(() => validateManifest(badSize), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_SOURCE');

  const badStatus = makeManifest({ legacySources: [{ ...validSource, status: 'draft' }] });
  assert.throws(() => validateManifest(badStatus), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_SOURCE');

  const duplicated = makeManifest({
    legacySources: [{ ...validSource }, { ...validSource }],
  });
  assert.throws(() => validateManifest(duplicated), (e: unknown) =>
    e instanceof ManifestError && e.code === 'DUPLICATE_SOURCE_ID');
});

test('loadManifest reports structured errors for missing and invalid JSON', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'vdbi-manifest-'));
  try {
    await assert.rejects(() => loadManifest(dir), (e: unknown) =>
      e instanceof ManifestError && e.code === 'MANIFEST_READ_FAILED');
    await mkdir(join(dir, 'config'), { recursive: true });
    await writeFile(join(dir, 'config', 'manifest.json'), '{not json', 'utf8');
    await assert.rejects(() => loadManifest(dir), (e: unknown) =>
      e instanceof ManifestError && e.code === 'MANIFEST_PARSE_FAILED');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('verifyLegacySource distinguishes missing files, size mismatch, and hash mismatch', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'vdbi-source-'));
  const targetDir = join(dir, 'docs', 'legacy');
  const target = join(targetDir, 'sample.md');
  try {
    const missing = await verifyLegacySource(dir, validSource);
    assert.equal(missing.ok, false);
    assert.equal(missing.actualSha256, null);
    assert.equal(missing.actualBytes, null);
    assert.match(missing.reason ?? '', /^read_failed:/);

    await mkdir(targetDir, { recursive: true });
    await writeFile(target, 'abc', 'utf8');
    const sizeMismatch = await verifyLegacySource(dir, { ...validSource, sizeBytes: 10 });
    assert.equal(sizeMismatch.ok, false);
    assert.equal(sizeMismatch.actualBytes, 3);
    assert.match(sizeMismatch.reason ?? '', /^size_mismatch:/);

    await writeFile(target, 'abc', 'utf8');
    const hashMismatch = await verifyLegacySource(dir, { ...validSource, sizeBytes: 3 });
    assert.equal(hashMismatch.ok, false);
    assert.equal(hashMismatch.actualBytes, 3);
    assert.match(hashMismatch.reason ?? '', /^hash_mismatch:/);

    await writeFile(target, '', 'utf8');
    const exact = await verifyLegacySource(dir, validSource);
    assert.equal(exact.ok, true);
    assert.equal(exact.actualBytes, 0);
    assert.equal(exact.reason, null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
