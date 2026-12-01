import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { PipelineError, formatErrorLocation } from '../../../src/core/errors.ts';
import { loadValidationConfig, validateValidationConfig, DEFAULT_VALIDATION_CONFIG } from '../../../src/core/validation/config.ts';
import { assertDecodableUtf8, isSupportedEncoding, normalizeEncoding, validateInput } from '../../../src/core/validation/input.ts';
import { isValidTimestamp, validateMetadata } from '../../../src/core/validation/metadata.ts';
import { formatValidationIssue, issueFromError, validationIssue } from '../../../src/core/validation/issues.ts';
import { inspectLinkTarget } from '../../../src/core/validation/pathSafety.ts';
import type { DocumentMetadata, LoadedDocument } from '../../../src/core/types.ts';
import { legacySourceFor, readSampleBytes, TEST_ROOT, withTempProject } from '../../harness.ts';

const config = structuredClone(DEFAULT_VALIDATION_CONFIG);

function metadata(overrides: Partial<DocumentMetadata> = {}): DocumentMetadata {
  return {
    title: 'Sample',
    updatedAt: null,
    tags: [],
    frontmatter: {},
    linkCount: 0,
    headingCount: 1,
    ...overrides,
  };
}

function document(overrides: Partial<LoadedDocument> = {}): LoadedDocument {
  return {
    ...legacySourceFor('docs/legacy/sample.md', '# Sample\n'),
    content: '# Sample\n',
    ...overrides,
  };
}

test('validateValidationConfig applies defaults, lowercases arrays, and merges severity', () => {
  const minimal = validateValidationConfig({ schemaVersion: 1 });
  assert.equal(minimal.enabled, true);
  assert.deepEqual(minimal.input.allowedEncodings, ['utf8', 'utf-8']);
  assert.equal(minimal.metadata.maxTags, 32);
  assert.equal(minimal.severity.MISSING_FILE, 'error');

  const custom = validateValidationConfig({
    schemaVersion: 1,
    enabled: false,
    input: { allowedEncodings: ['UTF-8', 'UTF_8'], maxDocumentBytes: 12 },
    links: { forbiddenUriSchemes: ['JAVASCRIPT:'] },
    severity: { EMPTY_CONTENT: 'warning' },
  });
  assert.equal(custom.enabled, false);
  assert.deepEqual(custom.input.allowedEncodings, ['utf-8', 'utf_8']);
  assert.equal(custom.input.maxDocumentBytes, 12);
  assert.deepEqual(custom.links.forbiddenUriSchemes, ['javascript:']);
  assert.equal(custom.severity.EMPTY_CONTENT, 'warning');
  assert.equal(custom.severity.MISSING_FILE, 'error');
});

test('validateValidationConfig rejects malformed schema, types, and severity values', () => {
  assert.throws(() => validateValidationConfig(null), (e: unknown) =>
    e instanceof PipelineError && e.code === 'MALFORMED_METADATA' && /root must be an object/.test(e.message));
  assert.throws(() => validateValidationConfig({}), (e: unknown) =>
    e instanceof PipelineError && /schemaVersion/.test(e.message));
  assert.throws(() => validateValidationConfig({ schemaVersion: 1, enabled: 'yes' }), (e: unknown) =>
    e instanceof PipelineError && /enabled must be a boolean/.test(e.message));
  assert.throws(() => validateValidationConfig({ schemaVersion: 1, input: { maxDocumentBytes: 0 } }), (e: unknown) =>
    e instanceof PipelineError && /positive safe integer/.test(e.message));
  assert.throws(() => validateValidationConfig({ schemaVersion: 1, input: { allowedEncodings: [1] } }), (e: unknown) =>
    e instanceof PipelineError && /array of strings/.test(e.message));
  assert.throws(() => validateValidationConfig({ schemaVersion: 1, severity: { X: 'fatal' } }), (e: unknown) =>
    e instanceof PipelineError && /severity.X/.test(e.message));
});

test('loadValidationConfig falls back to defaults and reports malformed config files', async () => {
  await withTempProject({ validationConfig: null }, async ({ root }) => {
    const fallback = await loadValidationConfig(root);
    assert.deepEqual(fallback, DEFAULT_VALIDATION_CONFIG);
    assert.notEqual(fallback, DEFAULT_VALIDATION_CONFIG);

    await mkdir(join(root, 'config'), { recursive: true });
    await writeFile(join(root, 'config', 'validation.json'), '{not json', 'utf8');
    await assert.rejects(() => loadValidationConfig(root), (e: unknown) =>
      e instanceof PipelineError && e.code === 'MALFORMED_METADATA' && /Invalid validation config JSON/.test(e.message));

    await writeFile(join(root, 'config', 'validation.json'), JSON.stringify({ schemaVersion: 9 }), 'utf8');
    await assert.rejects(() => loadValidationConfig(root), (e: unknown) =>
      e instanceof PipelineError && /Unsupported validation config schemaVersion/.test(e.message));
  });

  const repoConfig = await loadValidationConfig(TEST_ROOT);
  assert.equal(repoConfig.enabled, true);
  assert.equal(repoConfig.links.checkBrokenInternalLinks, true);
});

test('normalizeEncoding, isSupportedEncoding, and assertDecodableUtf8 handle aliases and invalid bytes', async () => {
  assert.equal(normalizeEncoding(' UTF_8 '), 'utf-8');
  assert.equal(isSupportedEncoding('UTF_8', config), true);
  assert.equal(isSupportedEncoding('latin1', config), false);

  const bad = await readSampleBytes('invalidUtf8');
  assert.throws(() => assertDecodableUtf8(bad, 'invalid', 9), (e: unknown) =>
    e instanceof PipelineError
    && e.code === 'DECODE_FAILED'
    && e.sourceId === 'invalid'
    && e.line === 9
    && /line 9/.test(e.message));
  assert.equal(formatErrorLocation(new PipelineError('DECODE_FAILED', 'bad', 'x', { line: 3, column: 5 })), 'line 3, column 5');
  assert.equal(formatErrorLocation(new PipelineError('DECODE_FAILED', 'bad')), '');
});

test('validateInput reports missing file, encoding, size, and empty content issues', async () => {
  await withTempProject({}, async ({ root }) => {
    const clean = await validateInput(root, document(), config);
    assert.deepEqual(clean, []);

    const issues = await validateInput(root, document({
      path: 'docs/legacy/absent.md',
      encoding: 'latin1',
      sizeBytes: 2_000_000,
      content: '  \uFEFF  ',
    }), config);
    assert.deepEqual(issues.map((i) => i.code), [
      'MISSING_FILE', 'UNSUPPORTED_ENCODING', 'INTEGRITY_FAILED', 'EMPTY_CONTENT',
    ]);
    assert.equal(issues[0].line, 1);
    assert.equal(issues[0].column, 1);
    assert.ok(issues[0].hint);

    const negativeSize = await validateInput(root, document({ sizeBytes: -1 }), config);
    assert.equal(negativeSize[0].code, 'MALFORMED_METADATA');
  });
});

test('isValidTimestamp checks calendar validity and time bounds', () => {
  for (const valid of ['2026-11-14', '2026-11-14 06:00:56', '2026-11-14T23:59:59', ' 2024-02-29 ']) {
    assert.equal(isValidTimestamp(valid), true, valid);
  }
  for (const invalid of ['2026-02-30', '2026-13-01', '2026-11-14 24:00:00', '2026-11-14 06:60:00', '14-11-2026', '']) {
    assert.equal(isValidTimestamp(invalid), false, invalid);
  }
});

test('validateMetadata reports title, timestamp, tags, frontmatter limits, and invalid counts', () => {
  assert.deepEqual(validateMetadata(metadata(), config), []);

  const issues = validateMetadata(metadata({
    title: '  ',
    updatedAt: '2026-02-30',
    tags: ['alpha', 'ALPHA', 'a'.repeat(65)],
    frontmatter: { title: '  ', long: 'x'.repeat(4097), a: '1', b: '2' },
    linkCount: -1,
    headingCount: Number.NaN,
  }), config);
  assert.equal(issues[0].code, 'MALFORMED_METADATA');
  assert.ok(issues.some((i) => /Malformed updatedAt/.test(i.message)));
  assert.ok(issues.some((i) => /Duplicate frontmatter tag/.test(i.message)));
  assert.ok(issues.some((i) => /exceeds maxTagLength/.test(i.message)));
  assert.ok(issues.some((i) => /exceeds maxFrontmatterValueLength/.test(i.message)));
  assert.ok(issues.some((i) => /Invalid linkCount/.test(i.message)));
  assert.ok(issues.some((i) => /Invalid headingCount/.test(i.message)));

  const strict = structuredClone(config);
  strict.metadata.maxTags = 1;
  strict.metadata.maxFrontmatterKeys = 1;
  strict.metadata.requireTitle = false;
  const limited = validateMetadata(metadata({
    tags: ['a', 'b'],
    frontmatter: { a: '1', b: '2' },
  }), strict);
  assert.ok(limited.some((i) => /exceeding maxTags=1/.test(i.message)));
  assert.ok(limited.some((i) => /exceeding maxFrontmatterKeys=1/.test(i.message)));
});

test('inspectLinkTarget allows fragments, http URLs, and prefixed relative paths', () => {
  for (const target of ['#heading', 'https://example.com/a?x=1#y', './page.md', '../docs/page.md#sec', './%E6%B5%8B%E8%AF%95.md']) {
    assert.equal(inspectLinkTarget(target, config).safe, true, target);
  }
});

test('inspectLinkTarget rejects forbidden schemes, traversal, absolute paths, and malformed encoding', async () => {
  const expected: Record<string, string> = {
    'javascript:alert(1)': /Forbidden URI scheme/,
    'data:text/html,abc': /Forbidden URI scheme/,
    'FILE:///etc/passwd': /Forbidden URI scheme/,
    '../../etc/passwd': /Unsafe relative path/,
    './a/../../escape.md': /Unsafe relative path/,
    '/etc/passwd': /Absolute or drive-qualified/,
    'C:\\Windows\\system32': /Absolute or drive-qualified/,
    '//evil.example/x': /Absolute or drive-qualified/,
    './%ZZ.md': /Malformed percent-encoding/,
    './a\0b.md': /Control character/,
    'plain.md': /allowed prefix/,
    '   ': /Empty link target/,
  };
  for (const [target, pattern] of Object.entries(expected)) {
    const result = inspectLinkTarget(target, config);
    assert.equal(result.safe, false, target);
    assert.match(result.reason ?? '', pattern, target);
  }
  const unsafeSample = await import('../../harness.ts').then((h) => h.readSample('unsafeLinks'));
  const targets = [...unsafeSample.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1]);
  assert.equal(targets.length, 4);
  for (const target of targets) {
    assert.equal(inspectLinkTarget(target, config).safe, false, target);
  }
});

test('validationIssue, formatValidationIssue, and issueFromError format diagnostics', () => {
  const issue = validationIssue(config, 'MALFORMED_METADATA', 'bad title', { line: 3, column: 4, sectionIndex: 1 }, 'add a title');
  assert.equal(issue.severity, 'error');
  assert.equal(issue.sectionIndex, 1);
  assert.match(formatValidationIssue(issue, 'docs/legacy/a.md'), /ERROR \[MALFORMED_METADATA\] \(path=docs\/legacy\/a\.md line 3 col 4\)/);
  assert.match(formatValidationIssue(issue), /Hint: add a title/);

  const warning = validationIssue({ ...config, severity: { EMPTY_CONTENT: 'warning' } }, 'EMPTY_CONTENT', 'empty');
  assert.equal(warning.severity, 'warning');
  assert.equal(formatValidationIssue(warning), 'WARNING [EMPTY_CONTENT]: empty');

  const fromError = issueFromError(config, new PipelineError('DECODE_FAILED', 'bad bytes', 'x', { line: 5 }));
  assert.equal(fromError.code, 'DECODE_FAILED');
  assert.equal(fromError.line, 5);
  assert.match(fromError.message, /\(line 5\)/);

  const unknown = issueFromError(config, new Error('boom'));
  assert.equal(unknown.code, 'PIPELINE_FAILED');
  assert.equal(unknown.message, 'boom');
});
