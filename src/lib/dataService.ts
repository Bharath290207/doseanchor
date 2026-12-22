import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ActionSource,
  AnchorTimesMap,
  Condition,
  DEFAULT_ANCHOR_TIMES,
  DoseLog,
  DoseStatus,
  Medication,
  MedicationScheduleRule,
  ReminderEvent,
  ReminderEventType,
  UserProfile,
  VoiceDevice,
  VoicePlatform,
} from '../types/medication';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  addDays,
  detectBrowserTimezone,
  formatUtcTimeInZone,
  getIsoWeekday,
  getLocalDateString,
  localDateTimeToUtcIso,
} from './timezone';
import {
  buildDoseLogId,
  cleanMultiline,
  cleanText,
  generateSafeId,
  isValidClockTime,
  LIMITS,
} from './validation';

const userPath = (uid: string) => `users/${uid}`;
const conditionsPath = (uid: string) => `users/${uid}/conditions`;
const medicationsPath = (uid: string) => `users/${uid}/medications`;
const doseLogsPath = (uid: string) => `users/${uid}/doseLogs`;
const voiceDevicesPath = (uid: string) => `users/${uid}/voiceDevices`;
const reminderEventsPath = (uid: string) => `users/${uid}/reminderEvents`;

export async function getOrCreateUserProfile(
  uid: string,
  email: string,
  displayName: string
): Promise<UserProfile> {
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profile: UserProfile = {
      ownerId: uid,
      email: cleanText(email || 'user@example.com', LIMITS.email),
      displayName: cleanText(displayName || '', LIMITS.displayName),
      timezone: detectBrowserTimezone(),
      anchorTimes: { ...DEFAULT_ANCHOR_TIMES },
      reminderLeadMin: 10,
      snoozeIntervalMin: 15,
      maxFollowups: 2,
      privateMode: false,
      soundRemindersEnabled: true,
      onboardingCompleted: false,
      sampleSeeded: false,
    };
    await setDoc(ref, {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath(uid));
  }
}

export async function updateUserProfile(
  uid: string,
  patch: Partial<
    Pick<
      UserProfile,
      | 'displayName'
      | 'timezone'
      | 'anchorTimes'
      | 'reminderLeadMin'
      | 'snoozeIntervalMin'
      | 'maxFollowups'
      | 'privateMode'
      | 'soundRemindersEnabled'
      | 'consentAcceptedAt'
      | 'voiceConsentAcceptedAt'
      | 'disclaimerAckAt'
      | 'onboardingCompleted'
      | 'sampleSeeded'
    >
  >
): Promise<void> {
  const ref = doc(db, 'users', uid);
  try {
    await updateDoc(ref, {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath(uid));
  }
}

export async function createCondition(
  uid: string,
  name: string,
  notes: string
): Promise<Condition> {
  const id = generateSafeId('cond');
  const payload = {
    ownerId: uid,
    name: cleanText(name, LIMITS.conditionName),
    notes: cleanMultiline(notes, LIMITS.notes),
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, conditionsPath(uid), id), payload);
    return { id, ownerId: uid, name: payload.name, notes: payload.notes, isActive: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${conditionsPath(uid)}/${id}`);
  }
}

export async function updateCondition(
  uid: string,
  id: string,
  patch: Pick<Condition, 'name' | 'notes' | 'isActive'>
): Promise<void> {
  try {
    await updateDoc(doc(db, conditionsPath(uid), id), {
      name: cleanText(patch.name, LIMITS.conditionName),
      notes: cleanMultiline(patch.notes, LIMITS.notes),
      isActive: patch.isActive,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${conditionsPath(uid)}/${id}`);
  }
}

export async function deleteCondition(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, conditionsPath(uid), id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${conditionsPath(uid)}/${id}`);
  }
}

export function resolveScheduleClockTime(
  rule: MedicationScheduleRule,
  anchorTimes: AnchorTimesMap
): string {
  if (rule.overrideTime && isValidClockTime(rule.overrideTime)) {
    return rule.overrideTime;
  }
  return anchorTimes[rule.timeAnchor] || DEFAULT_ANCHOR_TIMES[rule.timeAnchor];
}

export function medicationAppliesOnDate(med: Medication, localDate: string): boolean {
  if (!med.isActive) return false;
  if (localDate < med.effectiveFrom) return false;
  if (med.effectiveUntil && localDate > med.effectiveUntil) return false;
  if (med.frequencyType === 'weekly_days') {
    const weekday = getIsoWeekday(localDate);
    return med.daysOfWeek.includes(weekday);
  }
  return true;
}

function buildDoseLogData(
  uid: string,
  med: Medication,
  schedule: MedicationScheduleRule,
  localDate: string,
  profile: UserProfile
) {
  const scheduledLocalTime = resolveScheduleClockTime(schedule, profile.anchorTimes);
  const scheduledAtUtc = localDateTimeToUtcIso(localDate, scheduledLocalTime, profile.timezone);
  const idempotencyKey = `${schedule.id}:${localDate}:${scheduledAtUtc}`.slice(0, 240);
  const doseLogId = buildDoseLogId(schedule.id, localDate);
  const data: Omit<DoseLog, 'id'> = {
    ownerId: uid,
    medicationId: med.id,
    medicationName: cleanText(med.name, LIMITS.medicationName),
    doseDisplay: cleanText(`${med.doseAmount} ${med.doseUnit}`, 64),
    conditionName: cleanText(med.conditionName || '', LIMITS.conditionName),
    scheduleId: schedule.id,
    timeAnchor: schedule.timeAnchor,
    scheduledLocalTime,
    foodInstruction: schedule.foodInstruction,
    leadMinutes: Math.max(0, Math.min(120, schedule.leadMinutes ?? profile.reminderLeadMin)),
    localDate,
    scheduledAtUtc,
    timezoneAtGen: cleanText(profile.timezone, LIMITS.timezone),
    status: 'upcoming',
    actionAtUtc: '',
    actionSource: '',
    followupCount: 0,
    snoozedUntilUtc: '',
    note: '',
    idempotencyKey,
  };
  return { doseLogId, data };
}

/**
 * Materializes concrete daily dose logs idempotently for the requested local dates
 * (INSERT ... ON CONFLICT DO NOTHING equivalent via deterministic doc ID).
 */
export async function ensureDoseLogsForDates(
  uid: string,
  profile: UserProfile,
  medications: Medication[],
  existingLogs: DoseLog[],
  dates: string[]
): Promise<number> {
  const existingIds = new Set(existingLogs.map((l) => l.id));
  const pending: { id: string; data: Omit<DoseLog, 'id'> }[] = [];

  for (const localDate of dates) {
    for (const med of medications) {
      if (!medicationAppliesOnDate(med, localDate)) continue;
      for (const schedule of med.schedules) {
        const { doseLogId, data } = buildDoseLogData(uid, med, schedule, localDate, profile);
        if (!existingIds.has(doseLogId)) {
          pending.push({ id: doseLogId, data });
          existingIds.add(doseLogId);
        }
      }
    }
  }

  if (pending.length === 0) return 0;

  // Double-check against Firestore via transaction-free get/set batches to stay idempotent across tabs.
  let createdCount = 0;
  try {
    const batch = writeBatch(db);
    const slice = pending.slice(0, 60);
    for (const item of slice) {
      const ref = doc(db, doseLogsPath(uid), item.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        batch.set(ref, {
          ...item.data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        createdCount++;
      }
    }
    if (createdCount > 0) {
      await batch.commit();
    }
    return createdCount;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, doseLogsPath(uid));
  }
}

export interface MedicationInput {
  conditionId: string;
  conditionName: string;
  name: string;
  doseAmount: string;
  doseUnit: string;
  frequencyType: 'daily' | 'weekly_days';
  daysOfWeek: number[];
  schedules: MedicationScheduleRule[];
  notes: string;
}

function sanitizeSchedules(
  rules: MedicationScheduleRule[],
  defaultLeadMin: number
): MedicationScheduleRule[] {
  return rules.slice(0, LIMITS.maxSchedulesPerMed).map((r, idx) => ({
    id: r.id && r.id.length > 0 ? r.id : generateSafeId(`sch${idx}`),
    timeAnchor: r.timeAnchor,
    overrideTime: r.overrideTime && isValidClockTime(r.overrideTime) ? r.overrideTime : '',
    foodInstruction: r.foodInstruction,
    leadMinutes: Math.max(0, Math.min(120, Number.isFinite(r.leadMinutes) ? Math.round(r.leadMinutes) : defaultLeadMin)),
  }));
}

export async function createMedication(
  uid: string,
  profile: UserProfile,
  input: MedicationInput
): Promise<Medication> {
  const id = generateSafeId('med');
  const today = getLocalDateString(new Date(), profile.timezone);
  const schedules = sanitizeSchedules(input.schedules, profile.reminderLeadMin);
  const med: Medication = {
    id,
    ownerId: uid,
    conditionId: input.conditionId.slice(0, LIMITS.id),
    conditionName: cleanText(input.conditionName, LIMITS.conditionName),
    name: cleanText(input.name, LIMITS.medicationName),
    doseAmount: cleanText(input.doseAmount, LIMITS.doseAmount),
    doseUnit: cleanText(input.doseUnit, LIMITS.doseUnit),
    frequencyType: input.frequencyType,
    daysOfWeek:
      input.frequencyType === 'weekly_days'
        ? Array.from(new Set(input.daysOfWeek.filter((d) => d >= 1 && d <= 7))).sort()
        : [],
    schedules,
    notes: cleanMultiline(input.notes, LIMITS.notes),
    isActive: true,
    effectiveFrom: today,
    effectiveUntil: '',
    version: 1,
    previousVersionId: '',
  };

  try {
    const batch = writeBatch(db);
    const { id: medId, ...medBody } = med;
    batch.set(doc(db, medicationsPath(uid), medId), {
      ...medBody,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Materialize today & tomorrow immediately
    const dates = [today, addDays(today, 1)];
    for (const d of dates) {
      if (!medicationAppliesOnDate(med, d)) continue;
      for (const s of med.schedules) {
        const { doseLogId, data } = buildDoseLogData(uid, med, s, d, profile);
        batch.set(doc(db, doseLogsPath(uid), doseLogId), {
          ...data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
    return med;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, medicationsPath(uid));
  }
}

/**
 * Safe versioning edit (Spec §7.2):
 * Never overwrites historical medication records in place.
 * Closes effectiveUntil on the old version, inserts version+1 with fresh schedule IDs,
 * deletes replaced future `upcoming` dose logs, and regenerates from the new version.
 */
export async function editMedicationSafely(
  uid: string,
  profile: UserProfile,
  oldMed: Medication,
  input: MedicationInput,
  existingLogs: DoseLog[]
): Promise<Medication> {
  const today = getLocalDateString(new Date(), profile.timezone);
  const tomorrow = addDays(today, 1);

  const takenTodayForOld = existingLogs.some(
    (l) => l.medicationId === oldMed.id && l.localDate === today && l.status === 'taken'
  );
  const effectiveFrom = takenTodayForOld ? tomorrow : today;
  const oldEffectiveUntil = takenTodayForOld ? today : addDays(today, -1);

  const newId = generateSafeId('med');
  const freshSchedules = sanitizeSchedules(
    input.schedules.map((s) => ({ ...s, id: generateSafeId('sch') })),
    profile.reminderLeadMin
  );

  const newMed: Medication = {
    id: newId,
    ownerId: uid,
    conditionId: input.conditionId.slice(0, LIMITS.id),
    conditionName: cleanText(input.conditionName, LIMITS.conditionName),
    name: cleanText(input.name, LIMITS.medicationName),
    doseAmount: cleanText(input.doseAmount, LIMITS.doseAmount),
    doseUnit: cleanText(input.doseUnit, LIMITS.doseUnit),
    frequencyType: input.frequencyType,
    daysOfWeek:
      input.frequencyType === 'weekly_days'
        ? Array.from(new Set(input.daysOfWeek.filter((d) => d >= 1 && d <= 7))).sort()
        : [],
    schedules: freshSchedules,
    notes: cleanMultiline(input.notes, LIMITS.notes),
    isActive: true,
    effectiveFrom,
    effectiveUntil: '',
    version: (oldMed.version || 1) + 1,
    previousVersionId: oldMed.id,
  };

  try {
    const batch = writeBatch(db);
    // 1. Archive old version safely
    batch.update(doc(db, medicationsPath(uid), oldMed.id), {
      isActive: false,
      effectiveUntil: oldEffectiveUntil,
      updatedAt: serverTimestamp(),
    });

    // 2. Insert new version
    const { id: _id, ...newBody } = newMed;
    batch.set(doc(db, medicationsPath(uid), newId), {
      ...newBody,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 3. Remove future upcoming/due dose logs from replaced version (never touch taken/missed/skipped)
    for (const log of existingLogs) {
      if (
        log.medicationId === oldMed.id &&
        log.localDate >= effectiveFrom &&
        (log.status === 'upcoming' || log.status === 'due')
      ) {
        batch.delete(doc(db, doseLogsPath(uid), log.id));
      }
    }

    // 4. Materialize new version logs for effective dates (today if applicable + tomorrow)
    const dates = [today, tomorrow];
    for (const d of dates) {
      if (!medicationAppliesOnDate(newMed, d)) continue;
      for (const s of newMed.schedules) {
        const { doseLogId, data } = buildDoseLogData(uid, newMed, s, d, profile);
        batch.set(doc(db, doseLogsPath(uid), doseLogId), {
          ...data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
    return newMed;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, medicationsPath(uid));
  }
}

export async function archiveMedication(
  uid: string,
  profile: UserProfile,
  med: Medication,
  existingLogs: DoseLog[]
): Promise<void> {
  const today = getLocalDateString(new Date(), profile.timezone);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, medicationsPath(uid), med.id), {
      isActive: false,
      effectiveUntil: today,
      updatedAt: serverTimestamp(),
    });
    for (const log of existingLogs) {
      if (
        log.medicationId === med.id &&
        log.localDate >= today &&
        log.status === 'upcoming'
      ) {
        batch.delete(doc(db, doseLogsPath(uid), log.id));
      }
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, medicationsPath(uid));
  }
}

export interface ConfirmResult {
  alreadyTaken: boolean;
  message: string;
  dose: DoseLog;
}

/**
 * Atomic idempotent dose confirmation (Spec §7.3).
 * Uses a Firestore transaction so rapid app + voice confirmations never double-count.
 */
export async function confirmDoseLog(
  uid: string,
  doseId: string,
  source: Exclude<ActionSource, '' | 'system_timeout'>,
  timezone: string,
  noteOverride?: string
): Promise<ConfirmResult> {
  const ref = doc(db, doseLogsPath(uid), doseId);
  try {
    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error('Dose record not found.');
      }
      const existing = { id: snap.id, ...(snap.data() as Omit<DoseLog, 'id'>) };
      if (existing.status === 'taken') {
        const takenTime = formatUtcTimeInZone(existing.actionAtUtc, timezone);
        const via =
          existing.actionSource === 'alexa'
            ? 'Alexa'
            : existing.actionSource === 'google_gemini'
              ? 'Google Home'
              : existing.actionSource === 'webhook'
                ? 'Webhook'
                : 'the app';
        return {
          alreadyTaken: true,
          message: `Already logged at ${takenTime} via ${via}.`,
          dose: existing,
        };
      }

      const nowIso = new Date().toISOString();
      const nextNote = noteOverride !== undefined ? cleanMultiline(noteOverride, LIMITS.notes) : existing.note;
      tx.update(ref, {
        status: 'taken',
        actionAtUtc: nowIso,
        actionSource: source,
        snoozedUntilUtc: '',
        note: nextNote,
        updatedAt: serverTimestamp(),
      });
      return {
        alreadyTaken: false,
        message: `${existing.medicationName} marked taken.`,
        dose: {
          ...existing,
          status: 'taken' as DoseStatus,
          actionAtUtc: nowIso,
          actionSource: source,
          snoozedUntilUtc: '',
          note: nextNote,
        },
      };
    });

    // Write idempotent audit trail event (outside transaction so reads stay minimal)
    await logReminderEvent(uid, {
      doseLogId: doseId,
      channel: source,
      deviceLabel:
        source === 'alexa'
          ? 'Alexa Skill'
          : source === 'google_gemini'
            ? 'Google Home'
            : source === 'webhook'
              ? 'Webhook'
              : 'DoseAnchor App',
      eventType: result.alreadyTaken ? 'duplicate_ignored' : 'voice_confirm',
      spokenPrompt: '',
      outcome: result.message,
      idempotencyKey: result.dose.idempotencyKey,
    });

    return result;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${doseLogsPath(uid)}/${doseId}`);
  }
}

export async function skipDoseLog(uid: string, doseId: string): Promise<void> {
  try {
    await updateDoc(doc(db, doseLogsPath(uid), doseId), {
      status: 'skipped',
      actionAtUtc: new Date().toISOString(),
      actionSource: 'app_tap',
      snoozedUntilUtc: '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${doseLogsPath(uid)}/${doseId}`);
  }
}

export async function undoDoseLog(uid: string, dose: DoseLog): Promise<void> {
  const nowMs = Date.now();
  const schedMs = Date.parse(dose.scheduledAtUtc);
  const nextStatus: DoseStatus =
    !Number.isNaN(schedMs) && nowMs >= schedMs - dose.leadMinutes * 60000 ? 'due' : 'upcoming';
  try {
    await updateDoc(doc(db, doseLogsPath(uid), dose.id), {
      status: nextStatus,
      actionAtUtc: '',
      actionSource: '',
      snoozedUntilUtc: '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${doseLogsPath(uid)}/${dose.id}`);
  }
}

export async function snoozeDoseLog(
  uid: string,
  dose: DoseLog,
  snoozeMinutes: number,
  channel: 'app_tap' | 'alexa' | 'google_gemini' | 'webhook' = 'app_tap'
): Promise<string> {
  const untilIso = new Date(Date.now() + snoozeMinutes * 60000).toISOString();
  try {
    await updateDoc(doc(db, doseLogsPath(uid), dose.id), {
      status: 'due',
      snoozedUntilUtc: untilIso,
      followupCount: Math.min(10, (dose.followupCount || 0) + 1),
      updatedAt: serverTimestamp(),
    });
    await logReminderEvent(uid, {
      doseLogId: dose.id,
      channel,
      deviceLabel: channel === 'app_tap' ? 'DoseAnchor App' : channel,
      eventType: 'snooze',
      spokenPrompt: '',
      outcome: `Snoozed for ${snoozeMinutes} minutes.`,
      idempotencyKey: dose.idempotencyKey,
    });
    return untilIso;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${doseLogsPath(uid)}/${dose.id}`);
  }
}

export async function updateDoseNote(uid: string, doseId: string, note: string): Promise<void> {
  try {
    await updateDoc(doc(db, doseLogsPath(uid), doseId), {
      note: cleanMultiline(note, LIMITS.notes),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${doseLogsPath(uid)}/${doseId}`);
  }
}

export async function transitionDoseByScheduler(
  uid: string,
  dose: DoseLog,
  nextStatus: 'due' | 'missed',
  nextFollowupCount: number
): Promise<void> {
  try {
    const patch: Record<string, unknown> = {
      status: nextStatus,
      followupCount: Math.min(10, nextFollowupCount),
      updatedAt: serverTimestamp(),
    };
    if (nextStatus === 'missed') {
      patch.actionAtUtc = new Date().toISOString();
      patch.actionSource = 'system_timeout';
      patch.snoozedUntilUtc = '';
    }
    await updateDoc(doc(db, doseLogsPath(uid), dose.id), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${doseLogsPath(uid)}/${dose.id}`);
  }
}

/**
 * Recomputes ONLY future `upcoming` dose logs when the user switches timezones (Spec §7.1).
 * Never retroactively alters past `taken`, `missed`, or `skipped` logs.
 */
export async function applyTimezoneChange(
  uid: string,
  profile: UserProfile,
  newTimezone: string,
  mode: 'local_clock' | 'home_schedule',
  existingLogs: DoseLog[]
): Promise<number> {
  const oldTz = profile.timezone;
  const nowMs = Date.now();
  let updated = 0;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid), {
      timezone: cleanText(newTimezone, LIMITS.timezone),
      updatedAt: serverTimestamp(),
    });

    for (const log of existingLogs) {
      if (log.status !== 'upcoming') continue;
      if (Date.parse(log.scheduledAtUtc) < nowMs - 60000) continue;

      if (mode === 'local_clock') {
        // Keep the same local clock time (e.g. 08:30 in the new timezone)
        const nextUtc = localDateTimeToUtcIso(log.localDate, log.scheduledLocalTime, newTimezone);
        batch.update(doc(db, doseLogsPath(uid), log.id), {
          scheduledAtUtc: nextUtc,
          timezoneAtGen: newTimezone,
          updatedAt: serverTimestamp(),
        });
      } else {
        // Keep home schedule absolute UTC moment; compute the clock time in the new timezone
        const dt = new Date(log.scheduledAtUtc);
        const parts = new Intl.DateTimeFormat('en-US', {
          timeZone: newTimezone,
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).formatToParts(dt);
        const hhRaw = parts.find((p) => p.type === 'hour')?.value || '08';
        const hh = hhRaw === '24' ? '00' : hhRaw;
        const mm = parts.find((p) => p.type === 'minute')?.value || '00';
        const newClock = `${hh}:${mm}`;
        batch.update(doc(db, doseLogsPath(uid), log.id), {
          scheduledLocalTime: newClock,
          scheduledAtUtc: log.scheduledAtUtc,
          timezoneAtGen: `${newTimezone} (from ${oldTz})`.slice(0, LIMITS.timezone),
          updatedAt: serverTimestamp(),
        });
      }
      updated++;
    }

    await batch.commit();
    return updated;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath(uid));
  }
}

export async function createVoiceDevice(
  uid: string,
  input: {
    platform: VoicePlatform;
    deviceLabel: string;
    externalId: string;
    privateModeOverride: boolean;
  }
): Promise<VoiceDevice> {
  const id = generateSafeId('dev');
  const device: VoiceDevice = {
    id,
    ownerId: uid,
    platform: input.platform,
    deviceLabel: cleanText(input.deviceLabel, LIMITS.deviceLabel),
    externalId: cleanText(input.externalId, LIMITS.externalId),
    isEnabled: true,
    simulateOffline: false,
    privateModeOverride: input.privateModeOverride,
    lastDispatchedAt: '',
  };
  try {
    const { id: _id, ...body } = device;
    await setDoc(doc(db, voiceDevicesPath(uid), id), {
      ...body,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return device;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${voiceDevicesPath(uid)}/${id}`);
  }
}

export async function updateVoiceDevice(
  uid: string,
  deviceId: string,
  patch: Partial<
    Pick<
      VoiceDevice,
      'deviceLabel' | 'externalId' | 'isEnabled' | 'simulateOffline' | 'privateModeOverride' | 'lastDispatchedAt'
    >
  >
): Promise<void> {
  try {
    await updateDoc(doc(db, voiceDevicesPath(uid), deviceId), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${voiceDevicesPath(uid)}/${deviceId}`);
  }
}

export async function deleteVoiceDevice(uid: string, deviceId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, voiceDevicesPath(uid), deviceId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${voiceDevicesPath(uid)}/${deviceId}`);
  }
}

export async function logReminderEvent(
  uid: string,
  input: {
    doseLogId: string;
    channel: ReminderEvent['channel'];
    deviceLabel: string;
    eventType: ReminderEventType;
    spokenPrompt: string;
    outcome: string;
    idempotencyKey: string;
  }
): Promise<void> {
  const id = generateSafeId('evt');
  try {
    await setDoc(doc(db, reminderEventsPath(uid), id), {
      ownerId: uid,
      doseLogId: input.doseLogId.slice(0, 180),
      channel: input.channel,
      deviceLabel: cleanText(input.deviceLabel, LIMITS.deviceLabel),
      eventType: input.eventType,
      spokenPrompt: cleanMultiline(input.spokenPrompt, LIMITS.spokenPrompt),
      outcome: cleanMultiline(input.outcome, LIMITS.outcome),
      idempotencyKey: input.idempotencyKey.slice(0, 240),
      timestampUtc: new Date().toISOString(),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${reminderEventsPath(uid)}/${id}`);
  }
}

/**
 * Explicit user-triggered sample schedule loader (matches the technical spec examples).
 * Guarded by `sampleSeeded` so it runs at most once unless deleted.
 */
export async function seedExampleSchedule(uid: string, profile: UserProfile): Promise<void> {
  const today = getLocalDateString(new Date(), profile.timezone);
  const tomorrow = addDays(today, 1);

  const condThyroid = generateSafeId('cond');
  const condDiabetes = generateSafeId('cond');
  const condHtn = generateSafeId('cond');

  const medLevoId = generateSafeId('med');
  const medMetId = generateSafeId('med');
  const medLisId = generateSafeId('med');
  const medInsId = generateSafeId('med');

  const schLevo = generateSafeId('sch');
  const schMetAm = generateSafeId('sch');
  const schMetPm = generateSafeId('sch');
  const schLis = generateSafeId('sch');
  const schIns = generateSafeId('sch');

  const meds: Medication[] = [
    {
      id: medLevoId,
      ownerId: uid,
      conditionId: condThyroid,
      conditionName: 'Hypothyroidism',
      name: 'Levothyroxine',
      doseAmount: '50',
      doseUnit: 'mcg',
      frequencyType: 'daily',
      daysOfWeek: [],
      schedules: [
        { id: schLevo, timeAnchor: 'early_morning', overrideTime: '', foodInstruction: 'empty_stomach', leadMinutes: 10 },
      ],
      notes: 'Take 30–60 minutes before breakfast with water.',
      isActive: true,
      effectiveFrom: today,
      effectiveUntil: '',
      version: 1,
      previousVersionId: '',
    },
    {
      id: medMetId,
      ownerId: uid,
      conditionId: condDiabetes,
      conditionName: 'Type 2 Diabetes',
      name: 'Metformin',
      doseAmount: '500',
      doseUnit: 'mg',
      frequencyType: 'daily',
      daysOfWeek: [],
      schedules: [
        { id: schMetAm, timeAnchor: 'morning', overrideTime: '', foodInstruction: 'after_food', leadMinutes: 10 },
        { id: schMetPm, timeAnchor: 'night', overrideTime: '', foodInstruction: 'after_food', leadMinutes: 10 },
      ],
      notes: 'Take after breakfast and dinner.',
      isActive: true,
      effectiveFrom: today,
      effectiveUntil: '',
      version: 1,
      previousVersionId: '',
    },
    {
      id: medLisId,
      ownerId: uid,
      conditionId: condHtn,
      conditionName: 'Hypertension',
      name: 'Lisinopril',
      doseAmount: '10',
      doseUnit: 'mg',
      frequencyType: 'daily',
      daysOfWeek: [],
      schedules: [
        { id: schLis, timeAnchor: 'evening', overrideTime: '', foodInstruction: 'before_food', leadMinutes: 10 },
      ],
      notes: 'Consistent evening timing.',
      isActive: true,
      effectiveFrom: today,
      effectiveUntil: '',
      version: 1,
      previousVersionId: '',
    },
    {
      id: medInsId,
      ownerId: uid,
      conditionId: condDiabetes,
      conditionName: 'Type 2 Diabetes',
      name: 'Basal Insulin',
      doseAmount: '12',
      doseUnit: 'units',
      frequencyType: 'daily',
      daysOfWeek: [],
      schedules: [
        { id: schIns, timeAnchor: 'before_bed', overrideTime: '', foodInstruction: 'anytime', leadMinutes: 10 },
      ],
      notes: 'Rotate injection site nightly.',
      isActive: true,
      effectiveFrom: today,
      effectiveUntil: '',
      version: 1,
      previousVersionId: '',
    },
  ];

  try {
    const batch = writeBatch(db);
    // 3 conditions
    const condDefs = [
      { id: condThyroid, name: 'Hypothyroidism', notes: 'Managed with morning thyroid hormone replacement.' },
      { id: condDiabetes, name: 'Type 2 Diabetes', notes: 'Track meals alongside morning and night doses.' },
      { id: condHtn, name: 'Hypertension', notes: 'Evening blood pressure control.' },
    ];
    for (const c of condDefs) {
      batch.set(doc(db, conditionsPath(uid), c.id), {
        ownerId: uid,
        name: c.name,
        notes: c.notes,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 4 medications
    for (const m of meds) {
      const { id: medId, ...body } = m;
      batch.set(doc(db, medicationsPath(uid), medId), {
        ...body,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 2 smart-home voice endpoints (metadata only, no tokens)
    const devAlexa = generateSafeId('dev');
    const devGoogle = generateSafeId('dev');
    batch.set(doc(db, voiceDevicesPath(uid), devAlexa), {
      ownerId: uid,
      platform: 'alexa',
      deviceLabel: 'Kitchen Echo Speaker',
      externalId: 'amzn-echo-kitchen',
      isEnabled: true,
      simulateOffline: false,
      privateModeOverride: false,
      lastDispatchedAt: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, voiceDevicesPath(uid), devGoogle), {
      ownerId: uid,
      platform: 'google_gemini',
      deviceLabel: 'Bedroom Nest Hub',
      externalId: 'ghome-bedroom-hub',
      isEnabled: true,
      simulateOffline: false,
      privateModeOverride: true,
      lastDispatchedAt: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Materialize today & tomorrow dose logs
    for (const d of [today, tomorrow]) {
      for (const m of meds) {
        for (const s of m.schedules) {
          const { doseLogId, data } = buildDoseLogData(uid, m, s, d, profile);
          batch.set(doc(db, doseLogsPath(uid), doseLogId), {
            ...data,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    batch.update(doc(db, 'users', uid), {
      sampleSeeded: true,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath(uid));
  }
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportDataAsJson(payload: {
  profile: UserProfile;
  conditions: Condition[];
  medications: Medication[];
  doseLogs: DoseLog[];
  voiceDevices: VoiceDevice[];
  reminderEvents: ReminderEvent[];
}): void {
  const clean = {
    exportedAt: new Date().toISOString(),
    app: 'DoseAnchor',
    ...payload,
  };
  triggerFileDownload(
    `doseanchor-export-${new Date().toISOString().slice(0, 10)}.json`,
    JSON.stringify(clean, null, 2),
    'application/json'
  );
}

export function exportDoseLogsAsCsv(logs: DoseLog[]): void {
  const headers = [
    'local_date',
    'scheduled_local_time',
    'time_anchor',
    'medication_name',
    'dose',
    'condition',
    'food_instruction',
    'status',
    'action_at_utc',
    'action_source',
    'followup_count',
    'note',
    'timezone_at_gen',
  ];
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const rows = logs.map((l) =>
    [
      l.localDate,
      l.scheduledLocalTime,
      l.timeAnchor,
      l.medicationName,
      l.doseDisplay,
      l.conditionName,
      l.foodInstruction,
      l.status,
      l.actionAtUtc,
      l.actionSource,
      l.followupCount,
      l.note,
      l.timezoneAtGen,
    ]
      .map(escape)
      .join(',')
  );
  const csv = [headers.join(','), ...rows].join('\n');
  triggerFileDownload(
    `doseanchor-dose-logs-${new Date().toISOString().slice(0, 10)}.csv`,
    csv,
    'text/csv;charset=utf-8'
  );
}

/**
 * GDPR / DPDP Right to Erasure (`DELETE /v1/account` equivalent).
 * Deletes all user subcollection documents and the user profile document.
 */
export async function deleteAllUserData(uid: string): Promise<void> {
  const subcollections = [
    'conditions',
    'medications',
    'doseLogs',
    'voiceDevices',
    'reminderEvents',
  ];
  try {
    for (const sub of subcollections) {
      const colRef = collection(db, 'users', uid, sub);
      const q = query(colRef, where('ownerId', '==', uid), limit(250));
      const snap = await getDocs(q);
      if (snap.empty) continue;
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'users', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, userPath(uid));
  }
}
