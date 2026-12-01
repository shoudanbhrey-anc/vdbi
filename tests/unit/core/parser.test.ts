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

test('parseFrontmatter parses simple key/value pairs, quotes, comments, and CRLF', () => {
  const content = '---\r\ntitle: "Quoted Title"\r\n# comment\r\n\r\ntags: a,b\r\nupdatedAt: 2026-11-14\r\n---\r\n# Body\r\n';
  const result = parseFrontmatter(content, 'sample');
  assert.equal(result.lineCount, 7);
  assert.deepEqual(result.data, {
    title: 'Quoted Title',
    tags: 'a,b',
    updatedAt: '2026-11-14',
  });
  assert.equal(result.body, '# Body');
});

test('parseFrontmatter rejects malformed lines and duplicate keys with source ids', async () => {
  const malformed = await readSample('malformedFrontmatter');
  assert.throws(() => parseFrontmatter(malformed, 'bad-fm'), (e: unknown) =>
    e instanceof PipelineError
    && e.code === 'INVALID_FRONTMATTER'
    && e.sourceId === 'bad-fm'
    && /Malformed frontmatter line 3/.test(e.message));

  const duplicate = await readSample('duplicateFrontmatterKey');
  assert.throws(() => parseFrontmatter(duplicate), (e: unknown) =>
    e instanceof PipelineError
    && e.code === 'INVALID_FRONTMATTER'
    && /Duplicate frontmatter key: title/.test(e.message));
});

test('parseFrontmatter rejects unterminated blocks', async () => {
  const unterminated = await readSample('unterminatedFrontmatter');
  assert.throws(() => parseFrontmatter(unterminated, 'unclosed'), (e: unknown) =>
    e instanceof PipelineError
    && e.code === 'INVALID_FRONTMATTER'
    && e.sourceId === 'unclosed'
    && /Unterminated frontmatter block/.test(e.message));
});

test('countLinks deduplicates markdown links and bare URLs and strips trailing punctuation', () => {
  assert.equal(countLinks('No links.'), 0);
  assert.equal(countLinks('[a](./x.md) [b](./x.md)'), 1);
  assert.equal(countLinks('See https://example.com/a, https://example.com/a.'), 1);
  assert.equal(countLinks('[doc](https://example.com/a) and https://example.com/a'), 1);
  assert.equal(countLinks('[a](./a.md) [b](./b.md) https://example.com/c'), 3);
});

test('extractTitle prefers frontmatter title, then the first ATX heading', () => {
  assert.equal(extractTitle('# Heading', { title: 'From Frontmatter' }), 'From Frontmatter');
  assert.equal(extractTitle('  ## Nested Heading  ##', {}), 'Nested Heading');
  assert.equal(extractTitle('Text before\n# Real Title', {}), 'Real Title');
  assert.equal(extractTitle('######', {}), null);
  assert.equal(extractTitle('No heading here', {}), null);
  assert.equal(extractTitle('# Title', { title: '   ' }), null);
});

test('parseDocument extracts metadata and body from the frontmatter fixture', async () => {
  const content = await readSample('frontmatter');
  const parsed = parseDocument(content, 'frontmatter');
  assert.equal(parsed.frontmatterLines, 7);
  assert.deepEqual(parsed.metadata, {
    title: 'Frontmatter Fixture',
    updatedAt: '2026-11-14 06:00:56',
    tags: ['docs', 'fixtures', 'unit test'],
    frontmatter: {
      title: 'Frontmatter Fixture',
      updatedAt: '2026-11-14 06:00:56',
      tags: 'docs, fixtures, "unit test"',
    },
    linkCount: 2,
    headingCount: 2,
  });
  assert.match(parsed.body, /^# Frontmatter Body/);
  assert.equal(parsed.body.includes('title:'), false);
});

test('parseDocument detects inline updatedAt and title without frontmatter', async () => {
  const minimal = await readSample('minimal');
  const parsed = parseDocument(`${minimal}\n更新时间：2026-11-14\n`);
  assert.equal(parsed.frontmatterLines, 0);
  assert.equal(parsed.metadata.title, 'Minimal Fixture');
  assert.equal(parsed.metadata.updatedAt, '2026-11-14');
  assert.deepEqual(parsed.metadata.tags, []);
  assert.equal(parsed.metadata.linkCount, 0);
  assert.equal(parsed.metadata.headingCount, 1);
});

test('parseDocument propagates frontmatter errors from malformed fixtures', async () => {
  await assert.rejects(() => parseDocument(await readSample('duplicateFrontmatterKey'), 'dup'), (e: unknown) =>
    e instanceof PipelineError && e.code === 'INVALID_FRONTMATTER' && e.sourceId === 'dup');
  const bytes = await readSampleBytes('invalidUtf8');
  const decoded = new TextDecoder('utf-8').decode(bytes);
  assert.match(decoded, /Invalid UTF-8/);
});
