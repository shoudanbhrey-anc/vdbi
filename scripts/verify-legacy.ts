#!/usr/bin/env node
import { runCommand, type CommandContext } from '../src/cli/runner.ts';
import { createDiagnostic, type Diagnostic } from '../src/errors/exitCodes/index.ts';
import { verifyAllLegacySources } from '../src/manifest.ts';

const HELP = 'Verify archived legacy sources against config/manifest.json integrity digests.';

async function verifyLegacy(context: CommandContext): Promise<Diagnostic[]> {
  const results = await verifyAllLegacySources(context.root);
  const diagnostics: Diagnostic[] = [];

  if (results.length === 0) {
    diagnostics.push(createDiagnostic('validation', 'NO_SOURCES', 'No legacy sources declared in config/manifest.json', {
      command: context.name,
      path: 'config/manifest.json',
    }));
    return diagnostics;
  }

  for (const result of results) {
    if (result.ok) {
      diagnostics.push({
        category: 'internal',
        code: 'SOURCE_OK',
        message: `OK   ${result.id} (${result.path}, ${result.actualBytes} bytes, sha256=${result.actualSha256})`,
        severity: 'info',
        command: context.name,
        sourceId: result.id,
        path: result.path,
      });
    } else {
      diagnostics.push(createDiagnostic('validation', 'INTEGRITY_FAILED', `FAIL ${result.id} (${result.path}): ${result.reason}`, {
        command: context.name,
        sourceId: result.id,
        path: result.path,
      }));
    }
  }
  return diagnostics;
}

await runCommand('verify-legacy', verifyLegacy, { helpText: HELP });
