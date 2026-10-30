#!/usr/bin/env node
import { runCommand, type CommandContext } from '../src/cli/runner.ts';
import { createDiagnostic, type Diagnostic } from '../src/errors/exitCodes/index.ts';
import { verifyAllLegacySources } from '../src/manifest.ts';

async function main(): Promise<number> {
  try {
    const root = getProjectRoot();
    const results = await verifyAllLegacySources(root);
    if (results.length === 0) {
      console.error('No legacy sources declared in config/manifest.json');
      return 1;
    }
    let failed = false;
    for (const result of results) {
      if (result.ok) {
        console.log(`OK   ${result.id} (${result.path}, ${result.actualBytes} bytes, sha256=${result.actualSha256})`);
      } else {
        failed = true;
        console.error(`FAIL ${result.id} (${result.path}): ${result.reason}`);
      }
    }
    return failed ? 1 : 0;
  } catch (error) {
    if (error instanceof ManifestError) {
      console.error(`Manifest error [${error.code}]: ${error.message}`);
    } else {
      console.error(`Unexpected error: ${(error as Error).message}`);
    }
    return 1;
  }
}

process.exitCode = await main();
