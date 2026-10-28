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
    return 1;
  }
}

process.exitCode = await main();
