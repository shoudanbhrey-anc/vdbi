import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import {
  categoryForExitCode,
  classifyError,
  createDiagnostic,
  diagnosticCode,
  exitCodeForCategory,
  EXIT_CODES,
  EXIT_CODE_HELP,
  formatCommandResult,
  formatDiagnostic,
} from '../../../src/errors/exitCodes/index.ts';
import {
  categoryForProcessExit,
  CliUsageError,
  exitCodeForDiagnostics,
  parseCliOptions,
  runCommand,
  usageText,
} from '../../../src/cli/runner.ts';
import { PipelineError } from '../../../src/core/errors.ts';
import { ManifestError } from '../../../src/manifest.ts';
import { validationIssue, formatValidationIssue } from '../../../src/core/validation/issues.ts';
import { DEFAULT_VALIDATION_CONFIG } from '../../../src/core/validation/config.ts';
import { makeTempProject, TEST_ROOT, withTempProject } from '../../harness.ts';

type ProcessRun = { code: number | null; stdout: string; stderr: string };

