import { invalid } from './errors.js';

/** Trimmed string with friendly, specific failures. */
export function text(value, { field, label, min = 1, max = 500 } = {}) {
  if (typeof value !== 'string') {
    throw invalid(`${label} must be text.`, field);
  }
  const clean = value.replace(/\s+/g, ' ').trim();
  if (clean.length === 0) throw invalid(`${label} can't be empty.`, field);
  if (clean.length < min) {
    throw invalid(`${label} needs at least ${min} characters.`, field);
  }
  if (clean.length > max) {
    throw invalid(`${label} can be at most ${max} characters.`, field);
  }
  return clean;
}

/** Multi-line text: keeps line breaks, collapses runs of blank lines. */
export function multiline(value, { field, label, min = 1, max = 1000 } = {}) {
  if (typeof value !== 'string') throw invalid(`${label} must be text.`, field);
  const clean = value
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (clean.length === 0) throw invalid(`${label} can't be empty.`, field);
  if (clean.length < min) {
    throw invalid(`${label} needs at least ${min} characters.`, field);
  }
  if (clean.length > max) throw invalid(`${label} can be at most ${max} characters.`, field);
  return clean;
}

export function oneOf(value, allowed, { field, label }) {
  if (!allowed.includes(value)) {
    throw invalid(`${label} must be one of: ${allowed.join(', ')}.`, field);
  }
  return value;
}

/** ISO timestamp we can compare and display. */
export function timestamp(value, { field, label }) {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
    throw invalid(`${label} must be an ISO date and time, for example 2027-01-10T10:00:00Z.`, field);
  }
  return new Date(value).toISOString();
}

export function isoDate(value, { field, label }) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) {
    throw invalid(`${label} must be a date like 2027-01-10.`, field);
  }
  return value;
}

export function positiveInt(value, { field, label, min = 1, max = 30 }) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw invalid(`${label} must be a whole number between ${min} and ${max}.`, field);
  }
  return n;
}
