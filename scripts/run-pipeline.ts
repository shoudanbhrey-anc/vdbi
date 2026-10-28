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
    return batch.failures.some((failure) => failure.code === 'INTEGRITY_FAILED') ? 1 : 0;
  } catch (error) {
    if (error instanceof ManifestError) {
      console.error(`Manifest error [${error.code}]: ${error.message}`);
    } else {
      console.error(`Pipeline error: ${(error as Error).message}`);
    }
    return 1;
  }
}

process.exitCode = await main();
