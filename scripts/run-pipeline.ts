#!/usr/bin/env node
import { runCommand, type CommandContext } from '../src/cli/runner.ts';
import { createDiagnostic, type Diagnostic } from '../src/errors/exitCodes/index.ts';
import { formatPipelineResult, runPipeline } from '../src/core/pipeline/index.ts';

const HELP = 'Run the full load, parse, tokenize, validate, and render pipeline over manifest sources.';

async function pipeline(context: CommandContext): Promise<Diagnostic[]> {
  const batch = await runPipeline({ root: context.root });
  const diagnostics: Diagnostic[] = [];

  if (!context.json) {
    for (const result of batch.results) {
      process.stdout.write(`${formatPipelineResult(result)}\n`);
    }
  } else {
    for (const result of batch.results) {
      diagnostics.push({
        category: 'internal',
        code: 'SOURCE_PROCESSED',
        message: `${result.id}: ${result.sections.length} sections, valid=${result.report.valid}`,
        severity: 'info',
        command: context.name,
        sourceId: result.id,
        path: result.path,
      });
    }
  }

  for (const failure of batch.failures) {
    diagnostics.push(createDiagnostic('validation', failure.code, `FAIL ${failure.id} (${failure.path}) [${failure.code}]: ${failure.message}`, {
      command: context.name,
      sourceId: failure.id,
      path: failure.path,
    }));
  }
  if (batch.results.length === 0) {
    diagnostics.push(createDiagnostic('validation', 'NO_SOURCES', 'No manifest-declared sources were processed', {
      command: context.name,
    }));
  }
  return diagnostics;
}

await runCommand('run-pipeline', pipeline, { helpText: HELP });
