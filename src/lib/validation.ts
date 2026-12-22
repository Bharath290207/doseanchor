export const LIMITS = {
  id: 128,
  displayName: 120,
  email: 254,
  timezone: 64,
  conditionName: 100,
  notes: 500,
  medicationName: 120,
  doseAmount: 32,
  doseUnit: 32,
  deviceLabel: 80,
  externalId: 128,
  spokenPrompt: 400,
  outcome: 200,
  maxSchedulesPerMed: 6,
};

export const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
export const CLOCK_TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function cleanText(value: string, maxLen: number): string {
  return value.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

export function cleanMultiline(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function generateSafeId(prefix: string): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || 'id';
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 12);
  return `${safePrefix}_${Date.now().toString(36)}_${rand}`;
}

export function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, LIMITS.id);
}

export function buildDoseLogId(scheduleId: string, localDate: string): string {
  return sanitizeId(`${scheduleId}_${localDate}`);
}

export function isValidClockTime(val: string): boolean {
  return CLOCK_TIME_REGEX.test(val);
}

export function isValidIsoDate(val: string): boolean {
  return ISO_DATE_REGEX.test(val);
}
