import { readFile } from 'node:fs/promises';
import { resolveInside } from '../../manifest.ts';
import { PipelineError } from '../errors.ts';

export const VALIDATION_CONFIG_FILENAME = 'config/validation.json';

export type ValidationSeveritySetting = 'error' | 'warning';

export type ValidationConfig = {
  enabled: boolean;
  input: {
    requireExistingFile: boolean;
    requireNonEmptyContent: boolean;
    allowedEncodings: string[];
    maxDocumentBytes: number;
  };
  metadata: {
    requireTitle: boolean;
    validateUpdatedAt: boolean;
    allowedUpdatedAtFormats: string[];
    maxTags: number;
    maxTagLength: number;
    maxFrontmatterKeys: number;
    maxFrontmatterValueLength: number;
  };
  anchors: {
    checkDuplicates: boolean;
    caseInsensitive: boolean;
    maxHeadingLength: number;
  };
  links: {
    checkBrokenInternalLinks: boolean;
    checkUnsafeRelativePaths: boolean;
    forbiddenUriSchemes: string[];
    allowedRelativePrefixes: string[];
  };
  severity: Record<string, ValidationSeveritySetting>;
};

