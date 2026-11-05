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

export const DEFAULT_VALIDATION_CONFIG: ValidationConfig = {
  enabled: true,
  input: {
    requireExistingFile: true,
    requireNonEmptyContent: true,
    allowedEncodings: ['utf8', 'utf-8'],
    maxDocumentBytes: 1_000_000,
  },
  metadata: {
    requireTitle: false,
    validateUpdatedAt: true,
    allowedUpdatedAtFormats: ['YYYY-MM-DD', 'YYYY-MM-DD HH:mm:ss', 'YYYY-MM-DDTHH:mm:ss'],
    maxTags: 32,
    maxTagLength: 64,
    maxFrontmatterKeys: 64,
    maxFrontmatterValueLength: 4096,
  },
  anchors: {
    checkDuplicates: true,
    caseInsensitive: true,
    maxHeadingLength: 256,
  },
  links: {
    checkBrokenInternalLinks: true,
    checkUnsafeRelativePaths: true,
    forbiddenUriSchemes: ['javascript:', 'data:', 'vbscript:', 'file:'],
    allowedRelativePrefixes: ['./', '../'],
  },
  severity: {
    EMPTY_CONTENT: 'error',
    MISSING_FILE: 'error',
    UNSUPPORTED_ENCODING: 'error',
    MALFORMED_METADATA: 'error',
    DUPLICATE_ANCHOR: 'error',
    UNSAFE_RELATIVE_PATH: 'error',
    BROKEN_INTERNAL_LINK: 'error',
  },
};

function requirePositiveInteger(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
    throw new PipelineError('MALFORMED_METADATA', `${field} must be a positive safe integer`);
  }
  return value;
}

function requireStringArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw new PipelineError('MALFORMED_METADATA', `${field} must be an array of strings`);
  }
  return value;
}

function requireBoolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') {
    throw new PipelineError('MALFORMED_METADATA', `${field} must be a boolean`);
  }
  return value;
}

/** Validates and normalizes the optional config/validation.json document. */
export function validateValidationConfig(input: unknown): ValidationConfig {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new PipelineError('MALFORMED_METADATA', 'Validation config root must be an object');
  }
  const raw = input as Record<string, unknown>;
  if (raw.schemaVersion !== 1) {
    throw new PipelineError('MALFORMED_METADATA', `Unsupported validation config schemaVersion: ${String(raw.schemaVersion)}`);
  }
  const defaults = DEFAULT_VALIDATION_CONFIG;
  const inputObj = (raw.input ?? {}) as Record<string, unknown>;
  const metadataObj = (raw.metadata ?? {}) as Record<string, unknown>;
  const anchorsObj = (raw.anchors ?? {}) as Record<string, unknown>;
  const linksObj = (raw.links ?? {}) as Record<string, unknown>;
  const severityObj = (raw.severity ?? {}) as Record<string, unknown>;

  for (const [key, value] of Object.entries(severityObj)) {
    if (value !== 'error' && value !== 'warning') {
      throw new PipelineError('MALFORMED_METADATA', `severity.${key} must be "error" or "warning"`);
    }
  }

  return {
    enabled: requireBoolean(raw.enabled ?? defaults.enabled, 'enabled'),
    input: {
      requireExistingFile: requireBoolean(
        inputObj.requireExistingFile ?? defaults.input.requireExistingFile,
        'input.requireExistingFile',
      ),
      requireNonEmptyContent: requireBoolean(
        inputObj.requireNonEmptyContent ?? defaults.input.requireNonEmptyContent,
        'input.requireNonEmptyContent',
      ),
      allowedEncodings: requireStringArray(
        inputObj.allowedEncodings ?? defaults.input.allowedEncodings,
        'input.allowedEncodings',
      ).map((enc) => enc.toLowerCase()),
      maxDocumentBytes: requirePositiveInteger(
        inputObj.maxDocumentBytes ?? defaults.input.maxDocumentBytes,
        'input.maxDocumentBytes',
      ),
    },
    metadata: {
      requireTitle: requireBoolean(metadataObj.requireTitle ?? defaults.metadata.requireTitle, 'metadata.requireTitle'),
      validateUpdatedAt: requireBoolean(
        metadataObj.validateUpdatedAt ?? defaults.metadata.validateUpdatedAt,
        'metadata.validateUpdatedAt',
      ),
      allowedUpdatedAtFormats: requireStringArray(
        metadataObj.allowedUpdatedAtFormats ?? defaults.metadata.allowedUpdatedAtFormats,
        'metadata.allowedUpdatedAtFormats',
      ),
      maxTags: requirePositiveInteger(metadataObj.maxTags ?? defaults.metadata.maxTags, 'metadata.maxTags'),
      maxTagLength: requirePositiveInteger(metadataObj.maxTagLength ?? defaults.metadata.maxTagLength, 'metadata.maxTagLength'),
      maxFrontmatterKeys: requirePositiveInteger(
        metadataObj.maxFrontmatterKeys ?? defaults.metadata.maxFrontmatterKeys,
        'metadata.maxFrontmatterKeys',
      ),
      maxFrontmatterValueLength: requirePositiveInteger(
        metadataObj.maxFrontmatterValueLength ?? defaults.metadata.maxFrontmatterValueLength,
        'metadata.maxFrontmatterValueLength',
      ),
    },
    anchors: {
      checkDuplicates: requireBoolean(anchorsObj.checkDuplicates ?? defaults.anchors.checkDuplicates, 'anchors.checkDuplicates'),
      caseInsensitive: requireBoolean(anchorsObj.caseInsensitive ?? defaults.anchors.caseInsensitive, 'anchors.caseInsensitive'),
      maxHeadingLength: requirePositiveInteger(
        anchorsObj.maxHeadingLength ?? defaults.anchors.maxHeadingLength,
        'anchors.maxHeadingLength',
      ),
    },
    links: {
      checkBrokenInternalLinks: requireBoolean(
        linksObj.checkBrokenInternalLinks ?? defaults.links.checkBrokenInternalLinks,
        'links.checkBrokenInternalLinks',
      ),
      checkUnsafeRelativePaths: requireBoolean(
        linksObj.checkUnsafeRelativePaths ?? defaults.links.checkUnsafeRelativePaths,
        'links.checkUnsafeRelativePaths',
      ),
      forbiddenUriSchemes: requireStringArray(
        linksObj.forbiddenUriSchemes ?? defaults.links.forbiddenUriSchemes,
        'links.forbiddenUriSchemes',
      ).map((scheme) => scheme.toLowerCase()),
      allowedRelativePrefixes: requireStringArray(
        linksObj.allowedRelativePrefixes ?? defaults.links.allowedRelativePrefixes,
        'links.allowedRelativePrefixes',
      ),
    },
    severity: { ...defaults.severity, ...severityObj } as Record<string, ValidationSeveritySetting>,
  };
}

/** Loads config/validation.json when present, falling back to built-in defaults. */
export async function loadValidationConfig(root: string): Promise<ValidationConfig> {
  let raw: string;
  try {
    raw = await readFile(resolveInside(root, VALIDATION_CONFIG_FILENAME), 'utf8');
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      return structuredClone(DEFAULT_VALIDATION_CONFIG);
    }
    throw new PipelineError('MALFORMED_METADATA', `Unable to read validation config: ${(error as Error).message}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new PipelineError('MALFORMED_METADATA', `Invalid validation config JSON: ${(error as Error).message}`);
  }
  return validateValidationConfig(parsed);
}
