import { useState } from 'react';
import { Bell, Download, Globe, LogOut, ShieldAlert, Trash2 } from 'lucide-react';
import {
  ANCHOR_META,
  ANCHOR_ORDER,
  AnchorTimesMap,
  COMMON_TIMEZONES,
  Condition,
  DoseLog,
  MEDICAL_DISCLAIMER_TEXT,
  Medication,
  ReminderEvent,
  UserProfile,
  VoiceDevice,
} from '../types/medication';
import { formatTimezoneLabel } from '../lib/timezone';
import { isValidClockTime } from '../lib/validation';
import { exportDataAsJson, exportDoseLogsAsCsv } from '../lib/dataService';

interface SettingsViewProps {
  profile: UserProfile;
  conditions: Condition[];
  medications: Medication[];
  doseLogs: DoseLog[];
  voiceDevices: VoiceDevice[];
  reminderEvents: ReminderEvent[];
  onSavePreferences: (patch: {
    anchorTimes: AnchorTimesMap;
    reminderLeadMin: number;
    snoozeIntervalMin: number;
    maxFollowups: number;
    privateMode: boolean;
    soundRemindersEnabled: boolean;
  }) => Promise<void>;
  onChangeTimezone: (newTz: string, mode: 'local_clock' | 'home_schedule') => Promise<void>;
  onSignOut: () => Promise<void>;
  onDeleteAllData: () => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
}

export function SettingsView({
  profile,
  conditions,
  medications,
  doseLogs,
  voiceDevices,
  reminderEvents,
  onSavePreferences,
  onChangeTimezone,
  onSignOut,
  onDeleteAllData,
  onNotify,
}: SettingsViewProps) {
  const [anchorTimes, setAnchorTimes] = useState<AnchorTimesMap>({ ...profile.anchorTimes });
  const [leadMin, setLeadMin] = useState(profile.reminderLeadMin);
  const [snoozeMin, setSnoozeMin] = useState(profile.snoozeIntervalMin);
  const [maxFollowups, setMaxFollowups] = useState(profile.maxFollowups);
  const [privateMode, setPrivateMode] = useState(profile.privateMode);
  const [soundEnabled, setSoundEnabled] = useState(profile.soundRemindersEnabled);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [targetTz, setTargetTz] = useState(profile.timezone);
  const [tzMode, setTzMode] = useState<'local_clock' | 'home_schedule'>('local_clock');
  const [updatingTz, setUpdatingTz] = useState(false);

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  const tzOptions = Array.from(new Set([profile.timezone, ...COMMON_TIMEZONES]));

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    for (const key of ANCHOR_ORDER) {
      if (!isValidClockTime(anchorTimes[key])) {
        onNotify(`Enter a valid HH:MM time for ${ANCHOR_META[key].label}.`, 'warning');
        return;
      }
    }
    setSavingPrefs(true);
    try {
      await onSavePreferences({
        anchorTimes,
        reminderLeadMin: Math.max(0, Math.min(120, Number(leadMin) || 10)),
        snoozeIntervalMin: Math.max(5, Math.min(60, Number(snoozeMin) || 15)),
        maxFollowups: Math.max(0, Math.min(5, Number(maxFollowups) || 0)),
        privateMode,
        soundRemindersEnabled: soundEnabled,
      });
      onNotify('Preferences saved.', 'success');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleTimezoneApply = async () => {
    if (targetTz === profile.timezone) {
      onNotify('Already using this timezone.', 'info');
      return;
    }
    setUpdatingTz(true);
    try {
      await onChangeTimezone(targetTz, tzMode);
    } finally {
      setUpdatingTz(false);
    }
  };

  const requestPushPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      onNotify('Browser notifications are not supported on this device.', 'info');
      return;
    }
    const perm = await Notification.requestPermission();
    onNotify(
      perm === 'granted'
        ? 'Browser reminder notifications enabled.'
        : 'Notification permission was not granted.',
      perm === 'granted' ? 'success' : 'info'
    );
  };

  const handleErase = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') return;
    setDeleting(true);
    try {
      await onDeleteAllData();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#102A43]">Settings & Privacy</h1>
          <p className="text-sm text-[#52606D] mt-0.5">{profile.email}</p>
        </div>
        <button
          onClick={() => void onSignOut()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[44px] rounded-xl border border-slate-300 bg-white text-sm font-medium text-[#102A43] hover:bg-slate-50 w-fit"
        >
          <LogOut className="w-4 h-4" />
          Sign out
        </button>
      </div>

      {/* Anchors & Reminder Rules */}
      <form
        onSubmit={(e) => void handleSavePrefs(e)}
        className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-center gap-2">
          <Bell className="w-5 h-5 text-[#0F766E]" />
          <h2 className="font-display text-base font-bold text-[#102A43]">
            Time-of-day anchors & escalation rules
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {ANCHOR_ORDER.map((anchor) => (
            <div
              key={anchor}
              className="flex items-center justify-between gap-3 px-3.5 py-2.5 border border-slate-200 rounded-xl"
            >
              <label htmlFor={`set-anchor-${anchor}`} className="text-sm font-medium text-[#102A43]">
                {ANCHOR_META[anchor].label}
              </label>
              <input
                id={`set-anchor-${anchor}`}
                type="time"
                value={anchorTimes[anchor]}
                onChange={(e) => setAnchorTimes((prev) => ({ ...prev, [anchor]: e.target.value }))}
                className="font-mono text-sm tabular-nums bg-[#F7F9FA] border border-slate-200 rounded-lg px-2.5 py-1.5"
              />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          <div>
            <label htmlFor="pref-lead" className="block text-xs font-medium text-[#52606D] mb-1">
              Pre-reminder lead (min)
            </label>
            <input
              id="pref-lead"
              type="number"
              min={0}
              max={120}
              value={leadMin}
              onChange={(e) => setLeadMin(Number(e.target.value))}
              className="w-full min-h-[44px] px-3.5 py-2 font-mono text-sm tabular-nums border border-slate-300 rounded-xl"
            />
          </div>
          <div>
            <label htmlFor="pref-snooze" className="block text-xs font-medium text-[#52606D] mb-1">
              Snooze / follow-up interval (min)
            </label>
            <input
              id="pref-snooze"
              type="number"
              min={5}
              max={60}
              value={snoozeMin}
              onChange={(e) => setSnoozeMin(Number(e.target.value))}
              className="w-full min-h-[44px] px-3.5 py-2 font-mono text-sm tabular-nums border border-slate-300 rounded-xl"
            />
          </div>
          <div>
            <label htmlFor="pref-followups" className="block text-xs font-medium text-[#52606D] mb-1">
              Max follow-ups before missed
            </label>
            <input
              id="pref-followups"
              type="number"
              min={0}
              max={5}
              value={maxFollowups}
              onChange={(e) => setMaxFollowups(Number(e.target.value))}
              className="w-full min-h-[44px] px-3.5 py-2 font-mono text-sm tabular-nums border border-slate-300 rounded-xl"
            />
          </div>
        </div>

        <div className="space-y-3 pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#102A43]">Voice Private Mode</p>
              <p className="text-xs text-[#627D98]">
                Omit medication names from spoken reminders on shared home speakers.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={privateMode}
              onClick={() => setPrivateMode((v) => !v)}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                privateMode ? 'bg-[#0F766E]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 rounded-full bg-white transition-transform ${
                  privateMode ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#102A43]">Spoken alerts in browser</p>
              <p className="text-xs text-[#627D98]">
                Read due reminders aloud when DoseAnchor is open.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={soundEnabled}
              onClick={() => setSoundEnabled((v) => !v)}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                soundEnabled ? 'bg-[#0F766E]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 rounded-full bg-white transition-transform ${
                  soundEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={() => void requestPushPermission()}
            className="px-4 py-2 min-h-[44px] rounded-xl border border-slate-300 bg-white text-sm font-medium text-[#102A43] hover:bg-slate-50"
          >
            Enable browser notifications
          </button>
          <button
            type="submit"
            disabled={savingPrefs}
            className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-50"
          >
            {savingPrefs ? 'Saving...' : 'Save preferences'}
          </button>
        </div>
      </form>

      {/* Timezone & Travel Handling (Spec §7.1) */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Globe className="w-5 h-5 text-[#0F766E]" />
          <h2 className="font-display text-base font-bold text-[#102A43]">Timezone & travel</h2>
        </div>
        <p className="text-xs text-[#627D98]">
          Current schedule timezone: <strong className="text-[#102A43] font-mono">{profile.timezone}</strong>. Switching recomputes only future upcoming doses and never modifies past taken or missed logs.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="tz-select" className="block text-xs font-medium text-[#52606D] mb-1">
              New IANA timezone
            </label>
            <select
              id="tz-select"
              value={targetTz}
              onChange={(e) => setTargetTz(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl"
            >
              {tzOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {formatTimezoneLabel(tz)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tz-mode" className="block text-xs font-medium text-[#52606D] mb-1">
              When adjusting future upcoming doses
            </label>
            <select
              id="tz-mode"
              value={tzMode}
              onChange={(e) => setTzMode(e.target.value as 'local_clock' | 'home_schedule')}
              className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl"
            >
              <option value="local_clock">Keep anchored to local clock time</option>
              <option value="home_schedule">Keep home timezone schedule (UTC)</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={updatingTz || targetTz === profile.timezone}
            onClick={() => void handleTimezoneApply()}
            className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#102A43] text-white text-sm font-semibold hover:bg-[#243B53] disabled:opacity-45"
          >
            {updatingTz ? 'Recomputing upcoming doses...' : 'Apply timezone change'}
          </button>
        </div>
      </section>

      {/* Data Rights: Export & Erasure (Spec §8) */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <h2 className="font-display text-base font-bold text-[#102A43]">Data rights & export</h2>
        <p className="text-xs text-[#627D98]">
          Download a complete copy of your records or permanently erase all conditions, medications, logs, and preferences.
        </p>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              exportDataAsJson({
                profile,
                conditions,
                medications,
                doseLogs,
                voiceDevices,
                reminderEvents,
              });
              onNotify('Exported full JSON archive.', 'success');
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-slate-300 bg-white text-sm font-medium text-[#102A43] hover:bg-slate-50"
          >
            <Download className="w-4 h-4" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => {
              exportDoseLogsAsCsv(doseLogs);
              onNotify('Exported dose logs CSV.', 'success');
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-slate-300 bg-white text-sm font-medium text-[#102A43] hover:bg-slate-50"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => setConfirmDeleteOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-red-200 bg-white text-sm font-medium text-red-700 hover:bg-red-50"
          >
            <Trash2 className="w-4 h-4" />
            Delete all my data
          </button>
        </div>

        {confirmDeleteOpen && (
          <div className="mt-3 p-4 rounded-xl bg-red-50 border border-red-200 space-y-3">
            <p className="text-sm font-medium text-red-900">
              This permanently removes your profile, conditions, medications, dose logs, voice endpoints, and reminder history. Type <strong className="font-mono">DELETE</strong> to confirm.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="Type DELETE"
                className="flex-1 min-h-[44px] px-3.5 py-2 text-sm font-mono bg-white border border-red-300 rounded-xl"
              />
              <button
                type="button"
                disabled={deleteConfirmText.trim().toUpperCase() !== 'DELETE' || deleting}
                onClick={() => void handleErase()}
                className="px-4 py-2 min-h-[44px] rounded-xl bg-red-700 text-white text-sm font-semibold hover:bg-red-800 disabled:opacity-45"
              >
                {deleting ? 'Deleting...' : 'Confirm permanent deletion'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteOpen(false);
                  setDeleteConfirmText('');
                }}
                className="px-4 py-2 min-h-[44px] rounded-xl border border-red-200 bg-white text-sm font-medium text-red-900"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Persistent Medical Disclaimer (Spec §9) */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-[#52606D] shrink-0 mt-0.5" />
          <div>
            <h2 className="font-display text-sm font-bold text-[#102A43] mb-1">
              Medical disclaimer & consent record
            </h2>
            <p className="text-xs leading-relaxed text-[#52606D]">{MEDICAL_DISCLAIMER_TEXT}</p>
            {(profile.consentAcceptedAt || profile.disclaimerAckAt) && (
              <p className="text-[11px] text-[#627D98] mt-3 tabular-nums">
                Consent recorded: {profile.consentAcceptedAt?.slice(0, 10) || 'Pending'}
                <span aria-hidden="true" className="mx-1.5">·</span>
                Disclaimer acknowledged: {profile.disclaimerAckAt?.slice(0, 10) || 'Pending'}
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
