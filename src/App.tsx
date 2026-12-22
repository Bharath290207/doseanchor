import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  CalendarCheck,
  Globe,
  HeartPulse,
  Pill,
  Plus,
  Settings,
  Volume2,
} from 'lucide-react';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './lib/firebase';
import {
  ActionSource,
  AnchorTimesMap,
  AppView,
  Condition,
  DoseLog,
  Medication,
  ReminderEvent,
  UserProfile,
  VoiceDevice,
  VoicePlatform,
} from './types/medication';
import {
  applyTimezoneChange,
  archiveMedication,
  confirmDoseLog,
  createCondition,
  createMedication,
  createVoiceDevice,
  deleteAllUserData,
  deleteCondition,
  deleteVoiceDevice,
  editMedicationSafely,
  ensureDoseLogsForDates,
  getOrCreateUserProfile,
  logReminderEvent,
  MedicationInput,
  seedExampleSchedule,
  skipDoseLog,
  snoozeDoseLog,
  transitionDoseByScheduler,
  undoDoseLog,
  updateCondition,
  updateDoseNote,
  updateUserProfile,
  updateVoiceDevice,
} from './lib/dataService';
import { addDays, detectBrowserTimezone, getLocalDateString, minutesBetweenUtc } from './lib/timezone';
import { buildSpokenPrompt, notificationDispatcher, speakPrompt } from './lib/reminders';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingAuthView } from './components/LandingAuthView';
import { OnboardingFlow } from './components/OnboardingFlow';
import { DailyTrackingView } from './components/DailyTrackingView';
import { MedicationsView } from './components/MedicationsView';
import { ConditionsView } from './components/ConditionsView';
import { VoiceHubView } from './components/VoiceHubView';
import { SettingsView } from './components/SettingsView';
import { MedicationModal } from './components/MedicationModal';
import { ToastBanner, ToastItem, ToastTone } from './components/ToastBanner';

function AppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [onboardingSaving, setOnboardingSaving] = useState(false);

  const [conditions, setConditions] = useState<Condition[]>([]);
  const [medications, setMedications] = useState<Medication[]>([]);
  const [doseLogs, setDoseLogs] = useState<DoseLog[]>([]);
  const [voiceDevices, setVoiceDevices] = useState<VoiceDevice[]>([]);
  const [reminderEvents, setReminderEvents] = useState<ReminderEvent[]>([]);

  const [view, setView] = useState<AppView>('today');
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    getLocalDateString(new Date(), detectBrowserTimezone())
  );
  const [medModalOpen, setMedModalOpen] = useState(false);
  const [editingMedication, setEditingMedication] = useState<Medication | null>(null);
  const [busyDoseId, setBusyDoseId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastItem | null>(null);
  const [dismissedTzBanner, setDismissedTzBanner] = useState(false);

  const dispatchedKeysRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, tone: ToastTone = 'info') => {
    setToast({ id: String(Date.now()), message, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  // Auth readiness gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfile(null);
        setConditions([]);
        setMedications([]);
        setDoseLogs([]);
        setVoiceDevices([]);
        setReminderEvents([]);
      }
    });
    return unsub;
  }, []);

  const uid = user?.uid || '';

  // Load or bootstrap user profile on sign-in
  useEffect(() => {
    if (!authReady || !uid || !user) return;
    let active = true;
    setProfileLoading(true);
    getOrCreateUserProfile(uid, user.email || '', user.displayName || '')
      .then((p) => {
        if (!active) return;
        setProfile(p);
        setSelectedDate(getLocalDateString(new Date(), p.timezone));
      })
      .catch((err) => {
        console.error(err);
        if (active) showToast('Unable to load your account profile.', 'warning');
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authReady, uid, user, showToast]);

  // Bounded live listeners (strictly gated on authReady && uid)
  useEffect(() => {
    if (!authReady || !uid) return;

    const unsubCond = onSnapshot(
      query(collection(db, 'users', uid, 'conditions'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        setConditions(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Condition, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/conditions`)
    );

    const unsubMeds = onSnapshot(
      query(collection(db, 'users', uid, 'medications'), where('ownerId', '==', uid), limit(80)),
      (snap) => {
        setMedications(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Medication, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/medications`)
    );

    const unsubLogs = onSnapshot(
      query(
        collection(db, 'users', uid, 'doseLogs'),
        where('ownerId', '==', uid),
        limit(120)
      ),
      (snap) => {
        const items = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<DoseLog, 'id'>) }))
          .sort((a, b) => b.localDate.localeCompare(a.localDate) || a.scheduledLocalTime.localeCompare(b.scheduledLocalTime));
        setDoseLogs(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/doseLogs`)
    );

    const unsubDevices = onSnapshot(
      query(collection(db, 'users', uid, 'voiceDevices'), where('ownerId', '==', uid), limit(25)),
      (snap) => {
        setVoiceDevices(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VoiceDevice, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/voiceDevices`)
    );

    const unsubEvents = onSnapshot(
      query(
        collection(db, 'users', uid, 'reminderEvents'),
        where('ownerId', '==', uid),
        limit(40)
      ),
      (snap) => {
        const items = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ReminderEvent, 'id'>) }))
          .sort((a, b) => b.timestampUtc.localeCompare(a.timestampUtc));
        setReminderEvents(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/reminderEvents`)
    );

    return () => {
      unsubCond();
      unsubMeds();
      unsubLogs();
      unsubDevices();
      unsubEvents();
    };
  }, [authReady, uid]);

  const todayLocalDate = useMemo(
    () => getLocalDateString(new Date(), profile?.timezone || detectBrowserTimezone()),
    [profile?.timezone]
  );

  // Materialize daily dose logs idempotently when viewing a date or when active meds load
  useEffect(() => {
    if (!uid || !profile?.onboardingCompleted) return;
    if (medications.length === 0) return;
    const datesToEnsure = Array.from(new Set([todayLocalDate, addDays(todayLocalDate, 1), selectedDate]));
    void ensureDoseLogsForDates(uid, profile, medications, doseLogs, datesToEnsure);
    // Run only when key dependencies change, not on every tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, profile?.onboardingCompleted, profile?.timezone, medications.length, selectedDate, todayLocalDate]);

  // Local reminder state machine tick (Spec §5.2): zero Firestore polling!
  // Only writes when a dose crosses upcoming -> due or due -> missed after follow-up grace window.
  useEffect(() => {
    if (!uid || !profile?.onboardingCompleted || doseLogs.length === 0) return;

    const evaluate = async () => {
      const nowMs = Date.now();
      for (const dose of doseLogs) {
        if (dose.localDate !== todayLocalDate) continue;
        if (dose.status === 'taken' || dose.status === 'skipped' || dose.status === 'missed') {
          continue;
        }
        const minsUntil = minutesBetweenUtc(nowMs, dose.scheduledAtUtc);

        // 1. Pre-reminder trigger: upcoming -> due
        if (dose.status === 'upcoming' && minsUntil <= dose.leadMinutes) {
          const transitionKey = `due:${dose.id}`;
          if (dispatchedKeysRef.current.has(transitionKey)) continue;
          dispatchedKeysRef.current.add(transitionKey);

          await transitionDoseByScheduler(uid, dose, 'due', dose.followupCount);
          const prompt = buildSpokenPrompt(dose, profile.privateMode, 'pre_reminder', dose.leadMinutes);
          const results = await notificationDispatcher.dispatch(voiceDevices, dose, {
            eventType: 'pre_reminder',
            leadMinutes: dose.leadMinutes,
            globalPrivateMode: profile.privateMode,
          });
          for (const r of results) {
            await logReminderEvent(uid, {
              doseLogId: dose.id,
              channel: r.channel,
              deviceLabel: r.deviceLabel,
              eventType: r.fallbackUsed ? 'fallback_push' : 'pre_reminder',
              spokenPrompt: prompt,
              outcome: r.outcome,
              idempotencyKey: dose.idempotencyKey,
            });
          }
          if (profile.soundRemindersEnabled) speakPrompt(prompt);
          showToast(`Reminder due: ${dose.medicationName} ${dose.doseDisplay}`, 'warning');
          continue;
        }

        // 2. Missed timeout after final follow-up grace window
        const minsPast = -minsUntil;
        const missedThreshold =
          Math.max(45, (profile.maxFollowups + 1) * profile.snoozeIntervalMin + 15);
        const snoozedStillActive =
          dose.snoozedUntilUtc && Date.parse(dose.snoozedUntilUtc) > nowMs;

        if (dose.status === 'due' && !snoozedStillActive && minsPast >= missedThreshold) {
          const missedKey = `missed:${dose.id}`;
          if (dispatchedKeysRef.current.has(missedKey)) continue;
          dispatchedKeysRef.current.add(missedKey);

          await transitionDoseByScheduler(uid, dose, 'missed', profile.maxFollowups);
          await logReminderEvent(uid, {
            doseLogId: dose.id,
            channel: 'system',
            deviceLabel: 'Scheduler',
            eventType: 'missed_timeout',
            spokenPrompt: '',
            outcome: `Marked missed after ${missedThreshold}m without confirmation.`,
            idempotencyKey: dose.idempotencyKey,
          });
        }
      }
    };

    void evaluate();
    const timer = window.setInterval(() => void evaluate(), 30000);
    return () => window.clearInterval(timer);
  }, [uid, profile, doseLogs, voiceDevices, todayLocalDate, showToast]);

  const browserTz = useMemo(() => detectBrowserTimezone(), []);
  const showTimezonePrompt = Boolean(
    profile?.onboardingCompleted &&
      !dismissedTzBanner &&
      browserTz &&
      profile.timezone &&
      browserTz !== profile.timezone
  );

  const todayDoses = useMemo(
    () =>
      doseLogs
        .filter((l) => l.localDate === todayLocalDate)
        .sort((a, b) => a.scheduledLocalTime.localeCompare(b.scheduledLocalTime)),
    [doseLogs, todayLocalDate]
  );

  const dueCountToday = useMemo(
    () => todayDoses.filter((d) => d.status === 'due').length,
    [todayDoses]
  );

  // Actions
  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('Sign-in was cancelled. Click Continue with Google to try again.');
      } else {
        setAuthError('Could not complete Google Sign-In. Please try again.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleCompleteOnboarding = async (data: {
    timezone: string;
    anchorTimes: AnchorTimesMap;
    privateMode: boolean;
    loadExample: boolean;
  }) => {
    if (!uid || !profile) return;
    setOnboardingSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const patch = {
        timezone: data.timezone,
        anchorTimes: data.anchorTimes,
        privateMode: data.privateMode,
        consentAcceptedAt: nowIso,
        voiceConsentAcceptedAt: nowIso,
        disclaimerAckAt: nowIso,
        onboardingCompleted: true,
      };
      await updateUserProfile(uid, patch);
      const nextProfile: UserProfile = { ...profile, ...patch };
      setProfile(nextProfile);
      setSelectedDate(getLocalDateString(new Date(), data.timezone));
      if (data.loadExample && !profile.sampleSeeded) {
        await seedExampleSchedule(uid, nextProfile);
        setProfile({ ...nextProfile, sampleSeeded: true });
        showToast('Setup complete with example schedule loaded.', 'success');
      } else {
        showToast('Setup complete.', 'success');
      }
    } finally {
      setOnboardingSaving(false);
    }
  };

  const handleConfirmDose = async (
    dose: DoseLog,
    source: Exclude<ActionSource, '' | 'system_timeout'> = 'app_tap'
  ) => {
    if (!uid || !profile) return { alreadyTaken: false, message: '' };
    setBusyDoseId(dose.id);
    try {
      const res = await confirmDoseLog(uid, dose.id, source, profile.timezone);
      if (source === 'app_tap') {
        showToast(res.message, res.alreadyTaken ? 'info' : 'success');
      }
      return res;
    } finally {
      setBusyDoseId(null);
    }
  };

  const handleSkipDose = async (dose: DoseLog) => {
    if (!uid) return;
    setBusyDoseId(dose.id);
    try {
      await skipDoseLog(uid, dose.id);
      showToast(`Skipped ${dose.medicationName}.`, 'info');
    } finally {
      setBusyDoseId(null);
    }
  };

  const handleUndoDose = async (dose: DoseLog) => {
    if (!uid) return;
    setBusyDoseId(dose.id);
    try {
      await undoDoseLog(uid, dose);
      showToast(`Restored ${dose.medicationName}.`, 'info');
    } finally {
      setBusyDoseId(null);
    }
  };

  const handleSnoozeDose = async (
    dose: DoseLog,
    channel: 'app_tap' | 'alexa' | 'google_gemini' | 'webhook' = 'app_tap'
  ) => {
    if (!uid || !profile) return;
    setBusyDoseId(dose.id);
    try {
      await snoozeDoseLog(uid, dose, profile.snoozeIntervalMin, channel);
      if (channel === 'app_tap') {
        showToast(`Snoozed ${dose.medicationName} for ${profile.snoozeIntervalMin} min.`, 'info');
      }
    } finally {
      setBusyDoseId(null);
    }
  };

  const handleSaveNote = async (dose: DoseLog, note: string) => {
    if (!uid) return;
    setBusyDoseId(dose.id);
    try {
      await updateDoseNote(uid, dose.id, note);
      showToast('Note saved.', 'success');
    } finally {
      setBusyDoseId(null);
    }
  };

  const handleSaveMedication = async (input: MedicationInput, editing: Medication | null) => {
    if (!uid || !profile) return;
    if (editing) {
      await editMedicationSafely(uid, profile, editing, input, doseLogs);
      showToast(`Saved ${input.name} as version ${editing.version + 1}.`, 'success');
    } else {
      await createMedication(uid, profile, input);
      showToast(`Added ${input.name} to your daily schedule.`, 'success');
    }
  };

  const handleTimezoneChange = async (newTz: string, mode: 'local_clock' | 'home_schedule') => {
    if (!uid || !profile) return;
    const count = await applyTimezoneChange(uid, profile, newTz, mode, doseLogs);
    setProfile({ ...profile, timezone: newTz });
    setSelectedDate(getLocalDateString(new Date(), newTz));
    setDismissedTzBanner(true);
    showToast(
      `Timezone updated to ${newTz}. Recomputed ${count} upcoming ${count === 1 ? 'dose' : 'doses'}.`,
      'success'
    );
  };

  const handleSavePreferences = async (patch: {
    anchorTimes: AnchorTimesMap;
    reminderLeadMin: number;
    snoozeIntervalMin: number;
    maxFollowups: number;
    privateMode: boolean;
    soundRemindersEnabled: boolean;
  }) => {
    if (!uid || !profile) return;
    await updateUserProfile(uid, patch);
    setProfile({ ...profile, ...patch });
  };

  const handleDeleteAllData = async () => {
    if (!uid) return;
    await deleteAllUserData(uid);
    await signOut(auth);
  };

  if (!authReady || (user && profileLoading && !profile)) {
    return (
      <div className="min-h-screen bg-[#F7F9FA] flex items-center justify-center p-6">
        <div className="text-center">
          <p className="font-display text-lg font-bold text-[#102A43]">DoseAnchor</p>
          <p className="text-sm text-[#627D98] mt-1">Loading your schedule...</p>
        </div>
      </div>
    );
  }

  if (!user || !profile) {
    return <LandingAuthView onSignIn={handleSignIn} signingIn={signingIn} error={authError} />;
  }

  if (!profile.onboardingCompleted) {
    return (
      <OnboardingFlow
        profile={profile}
        onComplete={handleCompleteOnboarding}
        saving={onboardingSaving}
      />
    );
  }

  const navItems: { id: AppView; label: string; shortLabel: string; icon: typeof CalendarCheck }[] = [
    { id: 'today', label: 'Today', shortLabel: 'Today', icon: CalendarCheck },
    { id: 'medications', label: 'Medications', shortLabel: 'Meds', icon: Pill },
    { id: 'conditions', label: 'Conditions', shortLabel: 'Conditions', icon: HeartPulse },
    { id: 'voice', label: 'Voice & Alerts', shortLabel: 'Voice', icon: Volume2 },
    { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
  ];

  const mobileNavItems = navItems.filter((n) => n.id !== 'conditions');

  return (
    <div className="min-h-screen bg-[#F7F9FA] text-[#102A43] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 lg:left-0 bg-white border-r border-slate-200 z-30">
        <div className="h-16 px-6 flex items-center border-b border-slate-100">
          <span className="font-display text-xl font-bold tracking-tight text-[#102A43] whitespace-nowrap">
            DoseAnchor
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setView(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0F766E]/10 text-[#0F766E] font-semibold'
                    : 'text-[#52606D] hover:bg-slate-50 hover:text-[#102A43]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </span>
                {item.id === 'today' && dueCountToday > 0 && (
                  <span className="font-mono text-xs font-semibold tabular-nums text-amber-800">
                    {dueCountToday}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 text-xs text-[#627D98]">
          <p className="font-medium text-[#334E68] truncate">{profile.displayName || profile.email}</p>
          <p className="font-mono text-[11px] truncate mt-0.5">{profile.timezone}</p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-60 flex flex-col min-h-screen">
        {/* Compact Mobile Top Bar (48px) / Desktop Top Bar (64px) — strictly under 15% mobile sticky cap with 56px bottom nav */}
        <header className="sticky top-0 z-30 h-12 lg:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4">
          <span className="font-display text-base lg:text-sm font-bold lg:font-medium text-[#102A43] lg:text-[#52606D] whitespace-nowrap shrink-0">
            <span className="lg:hidden">DoseAnchor</span>
            <span className="hidden lg:inline">{navItems.find((n) => n.id === view)?.label}</span>
          </span>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline font-mono text-xs text-[#627D98] tabular-nums whitespace-nowrap">
              {profile.timezone}
            </span>
            <button
              onClick={() => {
                setEditingMedication(null);
                setMedModalOpen(true);
              }}
              aria-label="Add medication"
              className="inline-flex items-center justify-center gap-1.5 px-3 lg:px-4 h-9 lg:h-10 rounded-xl bg-[#0F766E] text-white text-xs lg:text-sm font-semibold hover:bg-[#115E59] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Add medication</span>
              <span className="sm:hidden">Add</span>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-12 space-y-6">
          {/* Timezone Change Detection Prompt (Spec §7.1) */}
          {showTimezonePrompt && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-sm text-amber-950">
                <Globe className="w-4 h-4 mt-0.5 shrink-0" />
                <p>
                  You’re now in <strong className="font-mono">{browserTz}</strong>. Keep upcoming medication times anchored to local time, or keep your home schedule ({profile.timezone})?
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  onClick={() => void handleTimezoneChange(browserTz, 'local_clock')}
                  className="px-3.5 py-2 min-h-[40px] rounded-xl bg-amber-900 text-white text-xs font-semibold hover:bg-amber-950 whitespace-nowrap"
                >
                  Use local time
                </button>
                <button
                  onClick={() => setDismissedTzBanner(true)}
                  className="px-3.5 py-2 min-h-[40px] rounded-xl bg-white border border-amber-300 text-amber-900 text-xs font-medium hover:bg-amber-100 whitespace-nowrap"
                >
                  Keep home schedule
                </button>
              </div>
            </div>
          )}

          {view === 'today' && (
            <DailyTrackingView
              profile={profile}
              todayLocalDate={todayLocalDate}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              doseLogs={doseLogs}
              onConfirmDose={(dose) => handleConfirmDose(dose, 'app_tap').then(() => undefined)}
              onSkipDose={handleSkipDose}
              onUndoDose={handleUndoDose}
              onSnoozeDose={(dose) => handleSnoozeDose(dose, 'app_tap')}
              onSaveNote={handleSaveNote}
              onAddMedication={() => {
                setEditingMedication(null);
                setMedModalOpen(true);
              }}
              onLoadExample={async () => {
                await seedExampleSchedule(uid, profile);
                setProfile({ ...profile, sampleSeeded: true });
                showToast('Loaded example schedule.', 'success');
              }}
              busyDoseId={busyDoseId}
            />
          )}

          {(view === 'medications' || view === 'conditions') && (
            <div className="lg:hidden flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit">
              <button
                onClick={() => setView('medications')}
                className={`px-4 py-2 min-h-[40px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  view === 'medications' ? 'bg-white text-[#102A43] shadow-sm' : 'text-[#52606D]'
                }`}
              >
                Medications
              </button>
              <button
                onClick={() => setView('conditions')}
                className={`px-4 py-2 min-h-[40px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  view === 'conditions' ? 'bg-white text-[#102A43] shadow-sm' : 'text-[#52606D]'
                }`}
              >
                Conditions
              </button>
            </div>
          )}

          {view === 'medications' && (
            <MedicationsView
              profile={profile}
              medications={medications}
              onAdd={() => {
                setEditingMedication(null);
                setMedModalOpen(true);
              }}
              onEdit={(med) => {
                setEditingMedication(med);
                setMedModalOpen(true);
              }}
              onArchive={async (med) => {
                await archiveMedication(uid, profile, med, doseLogs);
                showToast(`Stopped ${med.name}. Historical logs preserved.`, 'info');
              }}
            />
          )}

          {view === 'conditions' && (
            <ConditionsView
              conditions={conditions}
              medications={medications}
              onCreate={async (name, notes) => {
                await createCondition(uid, name, notes);
                showToast(`Added ${name}.`, 'success');
              }}
              onUpdate={async (id, patch) => {
                await updateCondition(uid, id, patch);
                showToast('Condition updated.', 'success');
              }}
              onDelete={async (id) => {
                await deleteCondition(uid, id);
                showToast('Condition removed.', 'info');
              }}
            />
          )}

          {view === 'voice' && (
            <VoiceHubView
              profile={profile}
              todayDoses={todayDoses}
              devices={voiceDevices}
              events={reminderEvents}
              onAddDevice={(input) => createVoiceDevice(uid, input).then(() => undefined)}
              onUpdateDevice={(deviceId, patch) => updateVoiceDevice(uid, deviceId, patch)}
              onDeleteDevice={(deviceId) => deleteVoiceDevice(uid, deviceId)}
              onLogEvent={(input) => logReminderEvent(uid, input)}
              onVoiceConfirm={(dose, source) => handleConfirmDose(dose, source)}
              onVoiceSnooze={(dose, source) => handleSnoozeDose(dose, source)}
              onNotify={showToast}
            />
          )}

          {view === 'settings' && (
            <SettingsView
              profile={profile}
              conditions={conditions}
              medications={medications}
              doseLogs={doseLogs}
              voiceDevices={voiceDevices}
              reminderEvents={reminderEvents}
              onSavePreferences={handleSavePreferences}
              onChangeTimezone={handleTimezoneChange}
              onSignOut={() => signOut(auth)}
              onDeleteAllData={handleDeleteAllData}
              onNotify={showToast}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (56px height — 48+56=104px, ~12% of mobile viewport) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 pb-safe"
      >
        {mobileNavItems.map((item) => {
          const Icon = item.icon;
          const active = view === item.id || (item.id === 'medications' && view === 'conditions');
          return (
            <button
              key={item.id}
              onClick={() => setView(item.id)}
              className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
                active ? 'text-[#0F766E]' : 'text-[#627D98]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium tracking-tight mt-0.5 leading-none">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Secondary quick tab strip for Conditions on mobile inside Medications view handled neatly via Settings/nav? Better: add Conditions shortcut cleanly inside Medications view or Settings! */}

      {medModalOpen && (
        <MedicationModal
          profile={profile}
          conditions={conditions}
          editingMedication={editingMedication}
          onClose={() => {
            setMedModalOpen(false);
            setEditingMedication(null);
          }}
          onSave={handleSaveMedication}
        />
      )}

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
