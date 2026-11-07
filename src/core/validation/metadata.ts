import type { DocumentMetadata, ValidationIssue } from '../types.ts';
import type { ValidationConfig } from './config.ts';
import { validationIssue } from './issues.ts';

const UPDATED_AT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}):(\d{2}))?$/;

/** Checks calendar validity for a YYYY-MM-DD[ T]HH:mm:ss timestamp. */
export function isValidTimestamp(value: string): boolean {
  const match = UPDATED_AT_PATTERN.exec(value.trim());
  if (!match) return false;
  const [, year, month, day, hour, minute, second] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() + 1 !== Number(month)
    || date.getUTCDate() !== Number(day)) {
    return false;
  }
  if (hour === undefined) return true;
  return Number(hour) <= 23 && Number(minute) <= 59 && Number(second) <= 59;
}

/** Validates parsed metadata against configured boundaries. */
