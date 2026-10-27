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
      console.log(formatPipelineResult(result));
    }
    for (const failure of batch.failures) {
      console.error(`FAIL ${failure.id} (${failure.path}) [${failure.code}]: ${failure.message}`);
    }
    if (batch.results.length === 0) {
      console.error('No manifest-declared sources were processed.');
      return 1;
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
