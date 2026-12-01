import assert from 'node:assert/strict';
import test from 'node:test';
import { tokenizeSections } from '../../../src/core/parser/tokenizer.ts';
import { PipelineError } from '../../../src/core/errors.ts';
import { readSample } from '../../harness.ts';

test('tokenizeSections classifies paragraph, list, quote, code, html, and heading blocks', async () => {
  const body = await readSample('sections');
  const sections = tokenizeSections(body);
  assert.deepEqual(sections.map((s) => s.kind), [
    'heading', 'paragraph', 'list', 'list', 'quote', 'code', 'html', 'heading', 'paragraph',
  ]);
  assert.deepEqual(sections.map((s) => s.index), sections.map((_, i) => i));
  assert.deepEqual(sections.map((s) => s.heading), [
    'Section Fixture', 'Section Fixture', 'Section Fixture', 'Section Fixture',
    'Section Fixture', 'Section Fixture', 'Section Fixture', 'Second Heading', 'Second Heading',
  ]);
  assert.deepEqual(sections.map((s) => s.level), [1, 1, 1, 1, 1, 1, 1, 2, 2]);
  for (const section of sections) {
    assert.equal(section.endLine - section.startLine + 1, section.lines.length);
    assert.equal(section.text, section.lines.join('\n'));
  }
  assert.equal(sections[0].startLine, 1);
  assert.equal(sections[0].endLine, 1);
  assert.equal(sections[1].lines.length, 2);
  assert.equal(sections[5].lines.length, 3);
  assert.equal(sections[5].text.includes('# not a heading'), true);
});

test('tokenizeSections respects startLine offsets for exact source positions', () => {
  const sections = tokenizeSections('## Offset\n\nText\n', { startLine: 8 });
  assert.equal(sections.length, 2);
  assert.equal(sections[0].startLine, 8);
  assert.equal(sections[0].endLine, 8);
  assert.equal(sections[1].startLine, 10);
  assert.equal(sections[1].endLine, 10);
});

test('tokenizeSections handles blank bodies, CRLF, and consecutive blank lines', () => {
  assert.deepEqual(tokenizeSections(''), []);
  assert.deepEqual(tokenizeSections('   \n\n\r\n'), []);
  const sections = tokenizeSections('---\r\n\r\n\r\nalpha\r\nbeta\r\n');
  assert.equal(sections.length, 1);
  assert.deepEqual(sections[0].lines, ['alpha', 'beta']);
  assert.equal(sections[0].text, 'alpha\nbeta');
});

test('tokenizeSections supports tilde fences and longer closing fences', () => {
  const sections = tokenizeSections('~~~md\n## inside fence\n~~~~\n');
  assert.equal(sections.length, 1);
  assert.equal(sections[0].kind, 'code');
  assert.equal(sections[0].lines.length, 3);
});

test('tokenizeSections rejects unterminated code fences', async () => {
  const body = await readSample('unterminatedFence');
  assert.throws(() => tokenizeSections(body), (e: unknown) =>
    e instanceof PipelineError
    && e.code === 'INVALID_SECTION_BOUNDS'
    && /Unterminated code fence/.test(e.message));
});

test('tokenizeSections rejects invalid startLine values', () => {
  for (const startLine of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => tokenizeSections('text', { startLine }), (e: unknown) =>
      e instanceof PipelineError
      && e.code === 'INVALID_SECTION_BOUNDS'
      && /Invalid startLine/.test(e.message));
  }
});
