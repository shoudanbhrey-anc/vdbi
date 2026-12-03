import { isAbsolute, posix, win32 } from 'node:path';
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
export function inspectLinkTarget(target: string, config: ValidationConfig): PathSafetyResult {
  const raw = target.trim();
  if (raw === '') {
    return { safe: false, reason: 'Empty link target' };
  }
  const lower = raw.toLowerCase();
  for (const scheme of config.links.forbiddenUriSchemes) {
    if (lower.startsWith(scheme)) {
      return {
        safe: false,
        reason: `Forbidden URI scheme in link target "${raw}"`,
        hint: 'Remove active script/data/file links from archived content.',
      };
    }
  }

  const [pathPart] = raw.split(/[?#]/, 1);
  if (pathPart === '') return { safe: true };

  const decoded = safeDecode(pathPart);
  if (decoded === null) {
    return { safe: false, reason: `Malformed percent-encoding in link target "${raw}"` };
  }
  if (/[\0-\x1f\x7f]/.test(decoded)) {
    return { safe: false, reason: `Control character in link target "${raw}"` };
  }

  if (isAbsolute(decoded) || win32.isAbsolute(decoded) || decoded.startsWith('//')) {
    return {
      safe: false,
      reason: `Absolute or drive-qualified path in link target "${raw}"`,
      hint: 'Use a project-relative path confined to the source directory.',
    };
  }

  const normalizedSlashes = decoded.replace(/\\/g, '/');
  const hasTraversal = normalizedSlashes.split('/').some((segment) => segment === '..');
  if (hasTraversal || !isSafeRelativePath(normalizedSlashes)) {
    return {
      safe: false,
      reason: `Unsafe relative path in link target "${raw}" (directory traversal or invalid path)`,
      hint: 'Use a confined relative path such as ./page.md or an explicit #anchor fragment.',
    };
  }
  if (isAbsolute(decoded) || /^[a-zA-Z]:[\\/]/.test(decoded) || normalizedSlashes.startsWith('//')) {
    return {
      safe: false,
      reason: `Absolute or drive-qualified path in link target "${raw}"`,
      hint: 'Use a project-relative path confined to the source directory.',
    };
  }

  if (config.links.allowedRelativePrefixes.length > 0
    && !config.links.allowedRelativePrefixes.some((prefix) => normalizedSlashes.startsWith(prefix))) {
    return {
      safe: false,
      reason: `Relative link target "${raw}" is missing an allowed prefix (${config.links.allowedRelativePrefixes.join(', ')})`,
      hint: 'Prefix relative links with ./ or ../ so their scope is explicit.',
    };
  }

  const cleaned = posix.normalize(normalizedSlashes);
  if (cleaned.startsWith('..')) {
    return { safe: false, reason: `Link target "${raw}" escapes the source directory` };
  }
  return { safe: true };
}

function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}
