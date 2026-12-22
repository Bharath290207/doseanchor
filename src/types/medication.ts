export type TimeAnchor =
  | 'early_morning'
  | 'morning'
  | 'afternoon'
  | 'evening'
  | 'night'
  | 'before_bed';

export type FoodInstruction =
  | 'before_food'
  | 'with_food'
  | 'after_food'
  | 'empty_stomach'
  | 'anytime';

export type FrequencyType = 'daily' | 'weekly_days';

export type DoseStatus = 'upcoming' | 'due' | 'taken' | 'skipped' | 'missed';

export type ActionSource =
  | ''
  | 'app_tap'
  | 'alexa'
  | 'google_gemini'
  | 'webhook'
  | 'system_timeout';

export type VoicePlatform = 'alexa' | 'google_gemini' | 'push' | 'webhook';

export type ReminderEventType =
  | 'pre_reminder'
  | 'followup'
  | 'fallback_push'
  | 'voice_confirm'
  | 'duplicate_ignored'
  | 'missed_timeout'
  | 'snooze';

export type AppView = 'today' | 'medications' | 'conditions' | 'voice' | 'settings';

export type AnchorTimesMap = Record<TimeAnchor, string>;

export interface MedicationScheduleRule {
  id: string;
  timeAnchor: TimeAnchor;
  overrideTime: string; // '' or 'HH:MM'
  foodInstruction: FoodInstruction;
  leadMinutes: number;
}

export interface UserProfile {
  ownerId: string;
  email: string;
  displayName: string;
  timezone: string;
  anchorTimes: AnchorTimesMap;
  reminderLeadMin: number;
  snoozeIntervalMin: number;
  maxFollowups: number;
  privateMode: boolean;
  soundRemindersEnabled: boolean;
  consentAcceptedAt?: string;
  voiceConsentAcceptedAt?: string;
  disclaimerAckAt?: string;
  onboardingCompleted: boolean;
  sampleSeeded: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Condition {
  id: string;
  ownerId: string;
  name: string;
  notes: string;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Medication {
  id: string;
  ownerId: string;
  conditionId: string;
  conditionName: string;
  name: string;
  doseAmount: string;
  doseUnit: string;
  frequencyType: FrequencyType;
  daysOfWeek: number[];
  schedules: MedicationScheduleRule[];
  notes: string;
  isActive: boolean;
  effectiveFrom: string;
  effectiveUntil: string;
  version: number;
  previousVersionId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DoseLog {
  id: string;
  ownerId: string;
  medicationId: string;
  medicationName: string;
  doseDisplay: string;
  conditionName: string;
  scheduleId: string;
  timeAnchor: TimeAnchor;
  scheduledLocalTime: string;
  foodInstruction: FoodInstruction;
  leadMinutes: number;
  localDate: string;
  scheduledAtUtc: string;
  timezoneAtGen: string;
  status: DoseStatus;
  actionAtUtc: string;
  actionSource: ActionSource;
  followupCount: number;
  snoozedUntilUtc: string;
  note: string;
  idempotencyKey: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VoiceDevice {
  id: string;
  ownerId: string;
  platform: VoicePlatform;
  deviceLabel: string;
  externalId: string;
  isEnabled: boolean;
  simulateOffline: boolean;
  privateModeOverride: boolean;
  lastDispatchedAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReminderEvent {
  id: string;
  ownerId: string;
  doseLogId: string;
  channel: 'alexa' | 'google_gemini' | 'push' | 'webhook' | 'app_tap' | 'system';
  deviceLabel: string;
  eventType: ReminderEventType;
  spokenPrompt: string;
  outcome: string;
  idempotencyKey: string;
  timestampUtc: string;
  createdAt?: unknown;
}

export const ANCHOR_ORDER: TimeAnchor[] = [
  'early_morning',
  'morning',
  'afternoon',
  'evening',
  'night',
  'before_bed',
];

export const DEFAULT_ANCHOR_TIMES: AnchorTimesMap = {
  early_morning: '06:30',
  morning: '08:30',
  afternoon: '13:30',
  evening: '18:30',
  night: '21:00',
  before_bed: '22:30',
};

export const ANCHOR_META: Record<TimeAnchor, { label: string; example: string }> = {
  early_morning: { label: 'Early morning', example: 'Thyroid medication on an empty stomach' },
  morning: { label: 'Morning', example: 'Post-breakfast medication' },
  afternoon: { label: 'Afternoon', example: 'Midday dose with lunch' },
  evening: { label: 'Evening', example: 'Pre-dinner medication' },
  night: { label: 'Night', example: 'Post-dinner dose' },
  before_bed: { label: 'Before bed', example: 'Basal insulin or bedtime medication' },
};

export const FOOD_LABELS: Record<FoodInstruction, string> = {
  empty_stomach: 'Empty stomach',
  before_food: 'Before food',
  with_food: 'With food',
  after_food: 'After food',
  anytime: 'Anytime',
};

export const FOOD_SPOKEN: Record<FoodInstruction, string> = {
  empty_stomach: 'on an empty stomach',
  before_food: 'before eating',
  with_food: 'with food',
  after_food: 'after eating',
  anytime: 'with or without food',
};

export const SOURCE_LABELS: Record<ActionSource, string> = {
  '': '',
  app_tap: 'App',
  alexa: 'Alexa',
  google_gemini: 'Google Home',
  webhook: 'Webhook',
  system_timeout: 'Timeout',
};

export const PLATFORM_LABELS: Record<VoicePlatform, string> = {
  alexa: 'Amazon Alexa',
  google_gemini: 'Google Home / Gemini',
  push: 'Mobile / Browser Push',
  webhook: 'Home Assistant / Webhook',
};

export const DOSE_UNITS = ['mg', 'mcg', 'g', 'mL', 'units', 'tablet', 'tablets', 'capsule', 'drops', 'puff'];

export const WEEKDAYS: { value: number; short: string; label: string }[] = [
  { value: 1, short: 'Mon', label: 'Monday' },
  { value: 2, short: 'Tue', label: 'Tuesday' },
  { value: 3, short: 'Wed', label: 'Wednesday' },
  { value: 4, short: 'Thu', label: 'Thursday' },
  { value: 5, short: 'Fri', label: 'Friday' },
  { value: 6, short: 'Sat', label: 'Saturday' },
  { value: 7, short: 'Sun', label: 'Sunday' },
];

export const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Paris',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
  'UTC',
];

export const MEDICAL_DISCLAIMER_TEXT =
  'This application only helps you remember and track medications based on the schedule you enter. It does not provide medical advice, verify drug interactions, or replace a doctor’s prescription. Always consult your physician or pharmacist before making any changes to your medication, dosage, or timing. If you miss a dose and are unsure what to do, contact your healthcare provider or follow your medication’s official patient leaflet.';
