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

