import assert from 'node:assert/strict';
import test from 'node:test';
import {
  countLinks,
  extractTitle,
  parseDocument,
  parseFrontmatter,
} from '../../../src/core/parser/index.ts';
import { PipelineError } from '../../../src/core/errors.ts';
import { readSample, readSampleBytes } from '../../harness.ts';

test('parseFrontmatter returns empty data and original body when no fence is present', () => {
  const content = '# Title\n\nBody\n';
  assert.deepEqual(parseFrontmatter(content), { data: {}, body: content, lineCount: 0 });
  assert.deepEqual(parseFrontmatter('---\n'), { data: {}, body: '---\n', lineCount: 0 });
});
