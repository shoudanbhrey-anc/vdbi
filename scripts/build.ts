#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { CommandUsageError, runCommand, type CommandContext } from '../src/cli/runner.ts';
import { createDiagnostic, type Diagnostic } from '../src/errors/exitCodes/index.ts';
import { loadManifest, resolveInside } from '../src/manifest.ts';
import { runPipeline } from '../src/core/pipeline/index.ts';

const HELP = 'Build a neutral, non-publishable render artifact from validated manifest sources.';
const DEFAULT_OUTPUT = 'dist/build.json';

