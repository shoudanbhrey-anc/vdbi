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

test('repository manifest and config/test.json describe the same archived legacy bytes', async () => {
  const config = await loadTestConfig();
  const manifest = await loadManifest(TEST_ROOT);
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.project.name, 'vdbi');
  assert.equal(manifest.pipeline.sourceDirectory, 'docs/legacy');
  assert.equal(manifest.legacySources.length, 1);
  assert.equal(manifest.legacySources[0].sha256, config.legacy.sha256);
  assert.equal(manifest.legacySources[0].sizeBytes, config.legacy.sizeBytes);
  const verified = await verifyAllLegacySources(TEST_ROOT);
  assert.equal(verified.length, 1);
  assert.equal(verified[0].ok, true);
  assert.equal(verified[0].actualBytes, config.legacy.sizeBytes);
});

test('isSafeRelativePath and assertSafeRelativePath guard path syntax', () => {
  for (const valid of ['docs/legacy/file.md', 'config/manifest.json', 'a/b/c']) {
    assert.equal(isSafeRelativePath(valid), true);
    assert.equal(assertSafeRelativePath(valid, 'path'), valid);
  }
  for (const invalid of [
    '', null, undefined, 42, 'a\0b', '/etc/passwd', 'C:\\Windows', '../a', 'a/../b',
    'a//b', './a', '.', '..', '\\server\\share',
  ]) {
    assert.equal(isSafeRelativePath(invalid), false, `expected unsafe: ${String(invalid)}`);
    assert.throws(() => assertSafeRelativePath(invalid, 'path'), (e: unknown) =>
      e instanceof ManifestError && e.code === 'UNSAFE_PATH' && /Invalid relative path for path/.test(e.message));
  }
});

test('resolveInside confines normal paths and reports PATH_ESCAPE or UNSAFE_PATH', () => {
  assert.equal(resolveInside('/repo', 'docs/legacy/a.md'), join('/repo', 'docs', 'legacy', 'a.md'));
  assert.equal(resolveInside('/repo', './docs/a.md'), join('/repo', 'docs', 'a.md'));
  assert.throws(() => resolveInside('/repo', '../secret'), (e: unknown) =>
    e instanceof ManifestError && e.code === 'UNSAFE_PATH');
  assert.throws(() => resolveInside('/repo', 'a\0b'), (e: unknown) =>
    e instanceof ManifestError && e.code === 'UNSAFE_PATH');
});

test('validateManifest applies pipeline defaults and accepts a valid manifest', () => {
  const manifest = makeManifest([legacySourceFor('docs/legacy/sample.md', '# Sample\n')], {
    pipeline: undefined,
  });
  assert.deepEqual(manifest.pipeline, DEFAULT_PIPELINE_CONFIG);
  const validated = validateManifest(manifest);
  assert.equal(validated.schemaVersion, 1);
  assert.equal(validated.legacySources.length, 1);
});

test('validateManifest rejects invalid root, schema, project, and directories', () => {
  for (const root of [null, [], 'text', 7]) {
    assert.throws(() => validateManifest(root), (e: unknown) =>
      e instanceof ManifestError && e.code === 'INVALID_MANIFEST');
  }
  assert.throws(() => validateManifest(makeManifest([], { schemaVersion: '1' })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'UNSUPPORTED_SCHEMA');
  assert.throws(() => validateManifest(makeManifest([], { project: null })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_PROJECT');
  assert.throws(() => validateManifest(makeManifest([], { project: { name: '  ', description: 'd', version: '1' } })),
    (e: unknown) => e instanceof ManifestError && e.code === 'INVALID_PROJECT');
  assert.throws(() => validateManifest(makeManifest([], { directories: [] })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_DIRECTORIES');
  assert.throws(() => validateManifest(makeManifest([], { directories: { legacy: '../escape' } })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'UNSAFE_PATH');
});

test('validateManifest enforces pipeline limits, extensions, encodings, and source directory', () => {
  const withPipeline = (pipeline: Record<string, unknown>) => makeManifest([], { pipeline });
  assert.throws(() => validateManifest(withPipeline({ sourceDirectory: 'elsewhere' })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_PIPELINE' && /must be declared in directories/.test(e.message));
  assert.throws(() => validateManifest(withPipeline({ allowedExtensions: [] })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_PIPELINE');
  assert.throws(() => validateManifest(withPipeline({ allowedExtensions: ['md'] })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_PIPELINE');
  assert.throws(() => validateManifest(withPipeline({ allowedEncodings: ['utf 8'] })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_PIPELINE');
  assert.throws(() => validateManifest(withPipeline({ maxDocumentBytes: 0 })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_PIPELINE');
  assert.throws(() => validateManifest(withPipeline({ maxRenderedBodyChars: 1.5 })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_PIPELINE');
});

test('validateManifest enforces source fields, digest format, path safety, and unique ids', () => {
  const withSource = (source: Record<string, unknown>) =>
    makeManifest([], { legacySources: [baseSource(source)] });
  assert.throws(() => validateManifest(makeManifest([], { legacySources: {} })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_SOURCES');
  assert.throws(() => validateManifest(makeManifest([], { legacySources: [null] })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_SOURCE');
  assert.throws(() => validateManifest(withSource({ title: 'extra', id: '' })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_SOURCE');
  assert.throws(() => validateManifest(withSource({ sizeBytes: -5 })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_SOURCE');
  assert.throws(() => validateManifest(withSource({ sizeBytes: 1.2 })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_SOURCE');
  assert.throws(() => validateManifest(withSource({ status: 'published' })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_SOURCE');
  assert.throws(() => validateManifest(withSource({ publishable: 'false' })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_SOURCE');
  assert.throws(() => validateManifest(withSource({ sha256: 'ABCD' })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'INVALID_SOURCE');
  assert.throws(() => validateManifest(withSource({ path: '../outside.md' })), (e: unknown) =>
    e instanceof ManifestError && e.code === 'UNSAFE_PATH');
  assert.throws(() => validateManifest(makeManifest([], { legacySources: [baseSource(), baseSource()] })),
    (e: unknown) => e instanceof ManifestError && e.code === 'DUPLICATE_SOURCE_ID');
});
