#!/usr/bin/env node
import { runCommand, type CommandContext } from '../src/cli/runner.ts';
import {
  createDiagnostic,
  EXIT_CODES,
  type Diagnostic,
} from '../src/errors/exitCodes/index.ts';
import { getProjectRoot, verifyAllLegacySources } from '../src/manifest.ts';
import { discoverSourcePaths } from '../src/core/loader/index.ts';

const HELP = 'Validate manifest schema, directory boundaries, and archived source integrity.';

async function validate(context: CommandContext): Promise<Diagnostic[]> {
  const diagnostics: Diagnostic[] = [];
  const root = context.root === getProjectRoot() ? getProjectRoot() : context.root;

  const verification = await verifyAllLegacySources(root);
  if (verification.length === 0) {
    diagnostics.push(createDiagnostic('validation', 'NO_SOURCES', 'No legacy sources declared in config/manifest.json', {
      command: context.name,
      path: 'config/manifest.json',
    }));
    return diagnostics;
  }

  for (const result of verification) {
    if (result.ok) {
      diagnostics.push({
        category: 'internal',
        code: 'SOURCE_OK',
        message: `${result.id} (${result.path}, ${result.actualBytes} bytes, sha256=${result.actualSha256})`,
        severity: 'info',
        command: context.name,
        sourceId: result.id,
        path: result.path,
      });
    } else {
      diagnostics.push(createDiagnostic('validation', 'INTEGRITY_FAILED', result.reason ?? 'Integrity check failed', {
        command: context.name,
        sourceId: result.id,
        path: result.path,
      }));
    }
  }

  // Cross-check declared sources against files present in the pipeline source directory.
  try {
    const { loadManifest } = await import('../src/manifest.ts');
    const manifest = await loadManifest(root);
    const discovered = await discoverSourcePaths(root, manifest);
    const discoveredSet = new Set(discovered);
    for (const source of manifest.legacySources) {
      if (!discoveredSet.has(source.path)) {
        diagnostics.push(createDiagnostic(
          'validation',
          'INTEGRITY_FAILED',
          `Declared source missing from ${manifest.pipeline.sourceDirectory}: ${source.path}`,
          { command: context.name, sourceId: source.id, path: source.path },
        ));
      }
    }
    for (const path of discovered) {
      if (!manifest.legacySources.some((source) => source.path === path)) {
        diagnostics.push(createDiagnostic(
          'validation',
          'OUTSIDE_LEGACY_DIRECTORY',
          `Discovered file is not declared in manifest.legacySources: ${path}`,
          { command: context.name, path },
        ));
      }
    }
  } catch (error) {
    // Re-throw so runCommand classifies manifest/read errors with the right category.
    throw error;
  }

  return diagnostics;
}

await runCommand('validate', validate, { helpText: HELP });
