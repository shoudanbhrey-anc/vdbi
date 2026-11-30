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

test('discoverSourcePaths lists only allowed flat files in sorted order', async () => {
  const minimal = await readSampleBytes('minimal');
  const frontmatter = await readSampleBytes('frontmatter');
  await withTempProject({
    sources: [
      { relativePath: 'docs/legacy/b.md', data: frontmatter },
      { relativePath: 'docs/legacy/a.md', data: minimal },
      { relativePath: 'docs/legacy/notes.txt', data: 'ignored' },
    ],
  }, async ({ root, manifest }) => {
    assert.deepEqual(await discoverSourcePaths(root, manifest), [
      'docs/legacy/a.md',
      'docs/legacy/b.md',
    ]);
    const custom = { ...manifest, pipeline: { ...manifest.pipeline, allowedExtensions: ['.txt'] } };
    assert.deepEqual(await discoverSourcePaths(root, custom), ['docs/legacy/notes.txt']);
  });
});

test('discoverSourcePaths reports NO_SOURCES for a missing source directory', async () => {
  await withTempProject({}, async ({ root, manifest }) => {
    await rm(join(root, 'docs', 'legacy'), { recursive: true, force: true });
    await assert.rejects(() => discoverSourcePaths(root, manifest), (e: unknown) =>
      e instanceof PipelineError && e.code === 'NO_SOURCES' && /Unable to read source directory/.test(e.message));
  });
});

test('loadManifestDocuments accepts a declared set and rejects undeclared or missing files', async () => {
  const minimal = '# Declared\n\nNo links.\n';
  const undeclared = '# Undeclared\n';
  await withTempProject({
    sources: [{ relativePath: 'docs/legacy/declared.md', data: minimal }],
  }, async ({ root, manifest }) => {
    const ok = await loadManifestDocuments(root, manifest);
    assert.equal(ok.failures.length, 0);
    assert.equal(ok.documents.length, 1);
    assert.equal(ok.documents[0].content, minimal);

    await writeFile(join(root, 'docs', 'legacy', 'extra.md'), undeclared, 'utf8');
    const extra = await loadManifestDocuments(root, manifest);
    assert.equal(extra.documents.length, 0);
    assert.equal(extra.failures.length, 1);
    assert.equal(extra.failures[0].code, 'OUTSIDE_LEGACY_DIRECTORY');
    assert.match(extra.failures[0].message, /extra\.md/);

    await rm(join(root, 'docs', 'legacy', 'declared.md'));
    await rm(join(root, 'docs', 'legacy', 'extra.md'));
    const missing = await loadManifestDocuments(root, manifest);
    assert.equal(missing.documents.length, 0);
    assert.equal(missing.failures[0].code, 'INTEGRITY_FAILED');
    assert.match(missing.failures[0].message, /Declared source missing/);
  });
});

test('loadManifestDocuments aggregates per-source load failures with typed codes', async () => {
  const badBytes = await readSampleBytes('invalidUtf8');
  await withTempProject({
    sources: [{ relativePath: 'docs/legacy/invalid.md', data: badBytes }],
  }, async ({ root, manifest }) => {
    const result = await loadManifestDocuments(root, manifest);
    assert.equal(result.documents.length, 0);
    assert.equal(result.failures.length, 1);
    assert.equal(result.failures[0].code, 'DECODE_FAILED');
    assert.equal(result.failures[0].path, 'docs/legacy/invalid.md');
  });
});

test('loadDocument respects custom option overrides over default pipeline config', async () => {
  await withTempProject({}, async ({ root, manifest }) => {
    assert.ok(DEFAULT_PIPELINE_CONFIG.maxDocumentBytes >= manifest.pipeline.maxDocumentBytes);
    const doc = await loadDocument(root, manifest.legacySources[0], {
      config: { ...manifest.pipeline, allowedExtensions: ['.txt'] },
      allowedExtensions: ['.md'],
      maxBytes: 100000,
    });
    assert.ok(doc.content.includes('No links here.'));
    const digest = sha256(doc.content);
    assert.notEqual(digest, doc.sha256);
  });
});
