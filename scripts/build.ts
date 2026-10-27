#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { CommandUsageError, runCommand, type CommandContext } from '../src/cli/runner.ts';
import { createDiagnostic, type Diagnostic } from '../src/errors/exitCodes/index.ts';
import { loadManifest, resolveInside } from '../src/manifest.ts';
import { runPipeline } from '../src/core/pipeline/index.ts';

const HELP = 'Build a neutral, non-publishable render artifact from validated manifest sources.';
const DEFAULT_OUTPUT = 'dist/build.json';

async function build(context: CommandContext): Promise<Diagnostic[]> {
  const outArgIndex = context.args.indexOf('--out');
  let outputPath = DEFAULT_OUTPUT;
  if (outArgIndex !== -1) {
    const value = context.args[outArgIndex + 1];
    if (!value || value.startsWith('-')) {
      throw new CommandUsageError('--out requires a non-empty path');
    }
    outputPath = value;
    context.args.splice(outArgIndex, 2);
  }
  if (context.args.length > 0) {
    throw new CommandUsageError(`unexpected arguments: ${context.args.join(' ')}`);
  }

  const diagnostics: Diagnostic[] = [];
  const manifest = await loadManifest(context.root);
  const batch = await runPipeline({ root: context.root });

  for (const result of batch.results) {
    diagnostics.push({
      category: 'internal',
      code: 'SOURCE_RENDERED',
      message: `${result.id}: ${result.rendered.body.length} chars, valid=${result.report.valid}, redacted=${result.rendered.redacted}`,
      severity: 'info',
      command: context.name,
      sourceId: result.id,
      path: result.path,
    });
  }
  for (const failure of batch.failures) {
    diagnostics.push(createDiagnostic('validation', failure.code, failure.message, {
      command: context.name,
      sourceId: failure.id,
      path: failure.path,
    }));
  }
  if (batch.results.length === 0) {
    diagnostics.push(createDiagnostic('validation', 'NO_SOURCES', 'No manifest-declared sources were processed', {
      command: context.name,
    }));
    return diagnostics;
  }

  const hasErrors = diagnostics.some((d) => d.severity === 'error');
  if (hasErrors) {
    return diagnostics;
  }

  const target = resolveInside(context.root, outputPath);
  const artifact = {
    schemaVersion: 1,
    project: manifest.project,
    generatedBy: 'scripts/build.ts',
    documents: batch.results.map((result) => ({
      id: result.id,
      path: result.path,
      title: result.rendered.title,
      format: result.rendered.format,
      sectionCount: result.rendered.sectionCount,
      redacted: result.rendered.redacted,
      publishable: result.document.publishable,
      body: result.rendered.body,
      issues: result.report.issues,
    })),
    report: batch.report,
  };

  try {
    await mkdir(resolve(target, '..'), { recursive: true });
    await writeFile(target, `${JSON.stringify(artifact, null, 2)}\n`, 'utf8');
  } catch (error) {
    diagnostics.push(createDiagnostic(
      'io',
      (error as NodeJS.ErrnoException).code ?? 'IO_ERROR',
      `Unable to write build artifact to ${outputPath}: ${(error as Error).message}`,
      { command: context.name, path: outputPath },
    ));
    return diagnostics;
  }

  diagnostics.push({
    category: 'internal',
    code: 'ARTIFACT_WRITTEN',
    message: `Wrote ${batch.results.length} document(s) to ${outputPath}`,
    severity: 'info',
    command: context.name,
    path: outputPath,
  });
  return diagnostics;
}

await runCommand('build', build, { helpText: `${HELP}\n  --out <path>   Output artifact path (default: ${DEFAULT_OUTPUT})` });
