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
