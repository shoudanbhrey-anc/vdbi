import { isAbsolute, posix } from 'node:path';
import { isSafeRelativePath } from '../../manifest.ts';
import type { ValidationConfig } from './config.ts';

export type PathSafetyResult = {
  safe: boolean;
  reason?: string;
  hint?: string;
};

/**
 * Checks a Markdown link target for traversal, absolute paths, embedded Windows
 * drive prefixes, control characters, and unsafe URI schemes.
 */
