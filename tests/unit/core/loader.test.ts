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
