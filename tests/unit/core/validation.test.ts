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
