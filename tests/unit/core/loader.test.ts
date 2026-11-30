import assert from 'node:assert/strict';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import {
  discoverSourcePaths,
  loadDocument,
  loadManifestDocuments,
} from '../../../src/core/loader/index.ts';
import { PipelineError } from '../../../src/core/errors.ts';
import { DEFAULT_PIPELINE_CONFIG } from '../../../src/manifest.ts';
import {
  loadTestConfig,
  makeLegacyFixtureProject,
  makeTempProject,
  readSampleBytes,
  samplePath,
  sha256,
  withTempProject,
} from '../../harness.ts';

test('fixture catalog and test config describe the byte-identical legacy copy', async () => {
  const config = await loadTestConfig();
  const copy = await readSampleBytes('minimal');
  assert.ok(copy.length > 0);
  assert.equal(config.legacy.sha256, '23844e23e6e3335178e1aa2699c52061f5137ccabf10afcceb67041516b4a4cb');
  assert.equal(config.expectedCodes.INTEGRITY_FAILED, 'INTEGRITY_FAILED');
  assert.equal(config.diagnostics.exitCodes.validationFailed, 1);
  assert.equal(config.diagnostics.exitCodes.ioFailed, 2);
  assert.equal(config.diagnostics.exitCodes.usageError, 4);
  assert.ok(await samplePath('malformedFrontmatter'));
});

test('loadDocument loads a verified UTF-8 fixture and preserves manifest metadata', async () => {
  const project = await makeLegacyFixtureProject();
  try {
    const source = project.manifest.legacySources[0];
    const doc = await loadDocument(project.root, source);
    assert.equal(doc.id, source.id);
    assert.equal(doc.path, source.path);
    assert.equal(doc.originalPath, source.originalPath);
    assert.equal(doc.publishable, false);
    assert.equal(doc.sha256, source.sha256);
    assert.equal(doc.sizeBytes, 19851);
    assert.equal(Buffer.byteLength(doc.content, 'utf8'), 19851);
    assert.match(doc.content, /^#/);
  } finally {
    await project.cleanup();
  }
});

test('loadDocument rejects unsupported extensions before touching the filesystem', async () => {
  await withTempProject({}, async ({ root, manifest }) => {
    const source = { ...manifest.legacySources[0], path: 'docs/legacy/sample.txt' };
    await assert.rejects(() => loadDocument(root, source), (e: unknown) =>
      e instanceof PipelineError
      && e.code === 'UNSUPPORTED_EXTENSION'
      && e.sourceId === source.id
      && /allowed: \.md/.test(e.message));
  });
});

test('loadDocument rejects unsupported encodings case-insensitively', async () => {
  await withTempProject({}, async ({ root, manifest }) => {
    const latin = { ...manifest.legacySources[0], encoding: 'ISO-8859-1' };
    await assert.rejects(() => loadDocument(root, latin), (e: unknown) =>
      e instanceof PipelineError
      && e.code === 'UNSUPPORTED_ENCODING'
      && /ISO-8859-1/.test(e.message));

    const utf8Alias = { ...manifest.legacySources[0], encoding: 'UTF_8' };
    const doc = await loadDocument(root, utf8Alias, { allowedEncodings: ['utf8'] });
    assert.equal(doc.encoding, 'UTF_8');
  });
});

test('loadDocument fails integrity verification for tampered and missing files', async () => {
  await withTempProject({}, async ({ root, manifest }) => {
    const source = manifest.legacySources[0];
    await writeFile(join(root, source.path), 'tampered', 'utf8');
    await assert.rejects(() => loadDocument(root, source), (e: unknown) =>
      e instanceof PipelineError
      && e.code === 'INTEGRITY_FAILED'
      && /hash_mismatch/.test(e.message)
      && e.sourceId === source.id);

    await rm(join(root, source.path));
    await assert.rejects(() => loadDocument(root, source), (e: unknown) =>
      e instanceof PipelineError
      && e.code === 'INTEGRITY_FAILED'
      && /read_failed:/.test(e.message));
  });
});

test('loadDocument enforces maxDocumentBytes and INVALID UTF-8 decoding', async () => {
  const badBytes = await readSampleBytes('invalidUtf8');
  await withTempProject({
    sources: [{ relativePath: 'docs/legacy/invalid.md', data: badBytes }],
  }, async ({ root, manifest }) => {
    const source = manifest.legacySources[0];
    await assert.rejects(() => loadDocument(root, source, { maxBytes: 4 }), (e: unknown) =>
      e instanceof PipelineError
      && e.code === 'INTEGRITY_FAILED'
      && /maxDocumentBytes/.test(e.message));

    await assert.rejects(() => loadDocument(root, source), (e: unknown) =>
      e instanceof PipelineError
      && e.code === 'DECODE_FAILED'
      && /Invalid UTF-8/.test(e.message)
      && e.sourceId === source.id);
  });
});

test('loadDocument confines source paths with resolveInside', async () => {
  await withTempProject({}, async ({ root, manifest }) => {
    const source = { ...manifest.legacySources[0], path: '../outside.md' };
    await assert.rejects(() => loadDocument(root, source), (e: unknown) =>
      e instanceof PipelineError && e.code === 'UNSAFE_PATH' && e.sourceId === source.id);
  });
});
