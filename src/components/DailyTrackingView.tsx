import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  MinusCircle,
  Plus,
  RotateCcw,
  StickyNote,
  Volume2,
} from 'lucide-react';
import {
  ANCHOR_META,
  ANCHOR_ORDER,
  DoseLog,
  DoseStatus,
  FOOD_LABELS,
  SOURCE_LABELS,
  UserProfile,
} from '../types/medication';
import {
  addDays,
  formatClockTime12h,
  formatDayChip,
  formatDisplayDate,
  formatUtcTimeInZone,
} from '../lib/timezone';
import { buildSpokenPrompt, speakPrompt } from '../lib/reminders';

interface DailyTrackingViewProps {
  profile: UserProfile;
  todayLocalDate: string;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  doseLogs: DoseLog[];
  onConfirmDose: (dose: DoseLog) => Promise<void>;
  onSkipDose: (dose: DoseLog) => Promise<void>;
  onUndoDose: (dose: DoseLog) => Promise<void>;
  onSnoozeDose: (dose: DoseLog) => Promise<void>;
  onSaveNote: (dose: DoseLog, note: string) => Promise<void>;
  onAddMedication: () => void;
  onLoadExample: () => Promise<void>;
  busyDoseId: string | null;
}

type StatusFilter = 'all' | DoseStatus;

export function DailyTrackingView({
  profile,
  todayLocalDate,
  selectedDate,
  onSelectDate,
  doseLogs,
  onConfirmDose,
  onSkipDose,
  onUndoDose,
  onSnoozeDose,
  onSaveNote,
  onAddMedication,
  onLoadExample,
  busyDoseId,
}: DailyTrackingViewProps) {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [loadingSample, setLoadingSample] = useState(false);

  const dateStrip = useMemo(
    () => [-3, -2, -1, 0, 1, 2, 3].map((delta) => addDays(todayLocalDate, delta)),
    [todayLocalDate]
  );

  const dayLogs = useMemo(() => {
    return doseLogs
      .filter((l) => l.localDate === selectedDate)
      .sort((a, b) => {
        const idxA = ANCHOR_ORDER.indexOf(a.timeAnchor);
        const idxB = ANCHOR_ORDER.indexOf(b.timeAnchor);
        if (idxA !== idxB) return idxA - idxB;
        if (a.scheduledLocalTime !== b.scheduledLocalTime) {
          return a.scheduledLocalTime.localeCompare(b.scheduledLocalTime);
        }
        return a.medicationName.localeCompare(b.medicationName);
      });
  }, [doseLogs, selectedDate]);

  const counts = useMemo(() => {
    let taken = 0;
    let due = 0;
    let missed = 0;
    let skipped = 0;
    let upcoming = 0;
    for (const l of dayLogs) {
      if (l.status === 'taken') taken++;
      else if (l.status === 'due') due++;
      else if (l.status === 'missed') missed++;
      else if (l.status === 'skipped') skipped++;
      else upcoming++;
    }
    return { total: dayLogs.length, taken, due, missed, skipped, upcoming };
  }, [dayLogs]);

  const filteredLogs = useMemo(
    () => (filter === 'all' ? dayLogs : dayLogs.filter((l) => l.status === filter)),
    [dayLogs, filter]
  );

  const groupedByAnchor = useMemo(() => {
    return ANCHOR_ORDER.map((anchor) => ({
      anchor,
      label: ANCHOR_META[anchor].label,
      items: filteredLogs.filter((l) => l.timeAnchor === anchor),
    })).filter((g) => g.items.length > 0);
  }, [filteredLogs]);

  const completionPct = counts.total > 0 ? Math.round((counts.taken / counts.total) * 100) : 0;
  const ringCircumference = 2 * Math.PI * 22;
  const ringOffset = ringCircumference - (completionPct / 100) * ringCircumference;

  const canUndoTaken = (dose: DoseLog) => {
    if (dose.status !== 'taken' || !dose.actionAtUtc) return false;
    const elapsedMin = (Date.now() - Date.parse(dose.actionAtUtc)) / 60000;
    return elapsedMin <= 30;
  };

  const openNoteEditor = (dose: DoseLog) => {
    setEditingNoteId(dose.id);
    setNoteDraft(dose.note || '');
  };

  const submitNote = async (dose: DoseLog) => {
    await onSaveNote(dose, noteDraft);
    setEditingNoteId(null);
    setNoteDraft('');
  };

  const handleSeed = async () => {
    setLoadingSample(true);
    try {
      await onLoadExample();
    } finally {
      setLoadingSample(false);
    }
  };

  const filterTabs: { id: StatusFilter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: counts.total },
    { id: 'due', label: 'Due', count: counts.due },
    { id: 'upcoming', label: 'Upcoming', count: counts.upcoming },
    { id: 'taken', label: 'Taken', count: counts.taken },
    { id: 'missed', label: 'Missed', count: counts.missed },
    { id: 'skipped', label: 'Skipped', count: counts.skipped },
  ];

  return (
    <div className="space-y-6">
      {/* Compact Top Summary Bar (Spec §4.2) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="relative w-14 h-14 shrink-0" aria-hidden="true">
            <svg className="w-14 h-14 -rotate-90" viewBox="0 0 56 56">
              <circle cx="28" cy="28" r="22" fill="none" stroke="#E2E8F0" strokeWidth="5" />
              <circle
                cx="28"
                cy="28"
                r="22"
                fill="none"
                stroke="#0F766E"
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-[stroke-dashoffset] duration-300"
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center font-mono text-xs font-semibold tabular-nums text-[#102A43]">
              {completionPct}%
            </span>
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-[#102A43]">
              {formatDisplayDate(selectedDate, todayLocalDate)}
            </h1>
            <p className="text-sm text-[#52606D] mt-0.5 tabular-nums font-medium">
              Taken: <span className="text-[#102A43] font-semibold">{counts.taken} / {counts.total}</span>
              <span aria-hidden="true" className="mx-2 text-slate-300">·</span>
              Due: <span className={counts.due > 0 ? 'text-amber-800 font-semibold' : 'text-[#102A43]'}>{counts.due}</span>
              <span aria-hidden="true" className="mx-2 text-slate-300">·</span>
              Missed: <span className={counts.missed > 0 ? 'text-red-700 font-semibold' : 'text-[#102A43]'}>{counts.missed}</span>
            </p>
          </div>
        </div>

        <button
          onClick={onAddMedication}
          className="hidden sm:inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#0F766E] text-white text-sm font-medium hover:bg-[#115E59] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add medication
        </button>
      </div>

      {/* Horizontal Date Scroller */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="tablist" aria-label="Select tracking date">
        {dateStrip.map((d) => {
          const { weekday, day } = formatDayChip(d);
          const isSelected = d === selectedDate;
          const isToday = d === todayLocalDate;
          return (
            <button
              key={d}
              role="tab"
              aria-selected={isSelected}
              onClick={() => onSelectDate(d)}
              className={`flex flex-col items-center justify-center min-w-[56px] min-h-[58px] px-3 py-2 rounded-xl border transition-colors shrink-0 ${
                isSelected
                  ? 'bg-[#102A43] text-white border-[#102A43]'
                  : 'bg-white text-[#334E68] border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span className={`text-[11px] font-medium ${isSelected ? 'text-slate-300' : 'text-[#627D98]'}`}>
                {weekday}
              </span>
              <span className="font-mono text-sm font-semibold tabular-nums mt-0.5">{day}</span>
              {isToday && (
                <span className={`text-[9px] leading-none mt-0.5 ${isSelected ? 'text-teal-300' : 'text-[#0F766E]'}`}>
                  Today
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Segmented Status Filters */}
      {dayLogs.length > 0 && (
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto" role="group" aria-label="Filter doses by status">
          {filterTabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-2 min-h-[40px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  active
                    ? 'bg-white text-[#102A43] shadow-sm'
                    : 'text-[#52606D] hover:text-[#102A43]'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            );
          })}
        </div>
      )}

      {/* Chronological Anchor Groups or Empty State */}
      {dayLogs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-12 text-center">
          <Clock className="w-8 h-8 text-[#0F766E] mx-auto mb-3" />
          <h2 className="font-display text-lg font-bold text-[#102A43] mb-1.5">
            No doses scheduled for this date
          </h2>
          <p className="text-sm text-[#52606D] max-w-md mx-auto mb-6">
            Add your medications with time-of-day anchors and food instructions to generate your daily tracking checklist.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              onClick={onAddMedication}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add first medication
            </button>
            {!profile.sampleSeeded && (
              <button
                onClick={() => void handleSeed()}
                disabled={loadingSample}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-white border border-slate-300 text-[#102A43] text-sm font-medium hover:bg-slate-50 transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                {loadingSample ? 'Loading...' : 'Load example schedule'}
              </button>
            )}
          </div>
        </div>
      ) : groupedByAnchor.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <p className="text-sm text-[#52606D] mb-3">No doses match the selected filter.</p>
          <button
            onClick={() => setFilter('all')}
            className="text-sm font-medium text-[#0F766E] hover:underline"
          >
            Show all doses for this day
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByAnchor.map((group) => (
            <section key={group.anchor} aria-label={group.label}>
              <div className="flex items-baseline justify-between mb-2.5 px-1">
                <h2 className="font-display text-sm font-bold text-[#334E68]">{group.label}</h2>
                <span className="font-mono text-xs text-[#627D98] tabular-nums">
                  {formatClockTime12h(profile.anchorTimes[group.anchor])}
                </span>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
                {group.items.map((dose) => {
                  const isBusy = busyDoseId === dose.id;
                  const isDue = dose.status === 'due';
                  const isMissed = dose.status === 'missed';
                  const isTaken = dose.status === 'taken';
                  const isSkipped = dose.status === 'skipped';
                  const snoozedActive =
                    isDue && dose.snoozedUntilUtc && Date.parse(dose.snoozedUntilUtc) > Date.now();

                  return (
                    <article
                      key={dose.id}
                      className={`p-4 sm:p-5 transition-colors ${
                        isDue ? 'bg-amber-50/60' : isMissed ? 'bg-red-50/40' : 'bg-white'
                      }`}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span className="font-mono text-sm font-semibold tabular-nums text-[#102A43]">
                              {formatClockTime12h(dose.scheduledLocalTime)}
                            </span>
                            <h3 className={`text-base font-semibold ${isTaken || isSkipped ? 'text-[#52606D]' : 'text-[#102A43]'}`}>
                              {dose.medicationName}{' '}
                              <span className="font-mono text-sm font-medium text-[#52606D] tabular-nums">
                                {dose.doseDisplay}
                              </span>
                            </h3>
                          </div>

                          {/* Clean unboxed typographic metadata (Zero-Pill Rule) */}
                          <p className="text-xs text-[#627D98] mt-1">
                            {dose.conditionName ? (
                              <>
                                <span>{dose.conditionName}</span>
                                <span aria-hidden="true" className="mx-1.5">·</span>
                              </>
                            ) : null}
                            <span>{FOOD_LABELS[dose.foodInstruction]}</span>
                            <span aria-hidden="true" className="mx-1.5">·</span>
                            {isTaken ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                <Check className="w-3.5 h-3.5" />
                                Taken at {formatUtcTimeInZone(dose.actionAtUtc, profile.timezone)}
                                {dose.actionSource ? ` via ${SOURCE_LABELS[dose.actionSource]}` : ''}
                              </span>
                            ) : isDue ? (
                              <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                                <Clock className="w-3.5 h-3.5" />
                                {snoozedActive
                                  ? `Snoozed until ${formatUtcTimeInZone(dose.snoozedUntilUtc, profile.timezone)}`
                                  : dose.followupCount > 0
                                    ? `Due · Follow-up ${dose.followupCount}/${profile.maxFollowups}`
                                    : 'Due now'}
                              </span>
                            ) : isMissed ? (
                              <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                                <AlertCircle className="w-3.5 h-3.5" />
                                Missed
                              </span>
                            ) : isSkipped ? (
                              <span className="inline-flex items-center gap-1 text-[#52606D] font-medium">
                                <MinusCircle className="w-3.5 h-3.5" />
                                Skipped
                              </span>
                            ) : (
                              <span>Upcoming</span>
                            )}
                          </p>

                          {dose.note && editingNoteId !== dose.id && (
                            <p className="text-xs text-[#334E68] mt-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 inline-block max-w-full">
                              Note: {dose.note}
                            </p>
                          )}
                        </div>

                        {/* Contextual Actions (Spec §4.1) */}
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {isDue && (
                            <>
                              <button
                                onClick={() => void onConfirmDose(dose)}
                                disabled={isBusy}
                                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[44px] rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] transition-colors disabled:opacity-50 whitespace-nowrap"
                              >
                                <Check className="w-4 h-4" />
                                Mark taken
                              </button>
                              <button
                                onClick={() => void onSnoozeDose(dose)}
                                disabled={isBusy}
                                className="px-3.5 py-2 min-h-[44px] rounded-xl bg-white border border-amber-300 text-amber-900 text-sm font-medium hover:bg-amber-50 transition-colors disabled:opacity-50 whitespace-nowrap"
                              >
                                Snooze {profile.snoozeIntervalMin}m
                              </button>
                              <button
                                onClick={() => void onSkipDose(dose)}
                                disabled={isBusy}
                                className="px-3.5 py-2 min-h-[44px] rounded-xl bg-white border border-slate-200 text-[#52606D] text-sm font-medium hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap"
                              >
                                Skip
                              </button>
                            </>
                          )}

                          {dose.status === 'upcoming' && (
                            <>
                              <button
                                onClick={() => void onConfirmDose(dose)}
                                disabled={isBusy}
                                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[44px] rounded-xl bg-white border border-[#0F766E]/40 text-[#0F766E] text-sm font-semibold hover:bg-[#0F766E]/5 transition-colors disabled:opacity-50 whitespace-nowrap"
                              >
                                <Check className="w-4 h-4" />
                                Take early
                              </button>
                              <button
                                onClick={() => void onSkipDose(dose)}
                                disabled={isBusy}
                                className="px-3.5 py-2 min-h-[44px] rounded-xl bg-white border border-slate-200 text-[#52606D] text-sm font-medium hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap"
                              >
                                Skip
                              </button>
                            </>
                          )}

                          {isMissed && (
                            <>
                              <button
                                onClick={() => void onConfirmDose(dose)}
                                disabled={isBusy}
                                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[44px] rounded-xl bg-[#102A43] text-white text-sm font-semibold hover:bg-[#243B53] transition-colors disabled:opacity-50 whitespace-nowrap"
                              >
                                Mark taken late
                              </button>
                              <button
                                onClick={() => openNoteEditor(dose)}
                                disabled={isBusy}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-white border border-slate-300 text-[#334E68] text-sm font-medium hover:bg-slate-50 transition-colors whitespace-nowrap"
                              >
                                <StickyNote className="w-4 h-4" />
                                {dose.note ? 'Edit note' : 'Add note'}
                              </button>
                            </>
                          )}

                          {isTaken && canUndoTaken(dose) && (
                            <button
                              onClick={() => void onUndoDose(dose)}
                              disabled={isBusy}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-white border border-slate-200 text-[#52606D] text-sm font-medium hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Undo
                            </button>
                          )}

                          {isSkipped && (
                            <button
                              onClick={() => void onUndoDose(dose)}
                              disabled={isBusy}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-white border border-slate-200 text-[#52606D] text-sm font-medium hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Undo
                            </button>
                          )}

                          {/* Listen to spoken reminder prompt affordance */}
                          {!isTaken && !isSkipped && (
                            <button
                              type="button"
                              onClick={() =>
                                speakPrompt(
                                  buildSpokenPrompt(
                                    dose,
                                    profile.privateMode,
                                    dose.followupCount > 0 ? 'followup' : 'pre_reminder',
                                    dose.leadMinutes
                                  )
                                )
                              }
                              aria-label={`Read aloud reminder for ${dose.medicationName}`}
                              title="Play spoken reminder prompt"
                              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white text-[#52606D] hover:text-[#0F766E] hover:border-[#0F766E]/40 transition-colors"
                            >
                              <Volume2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {editingNoteId === dose.id && (
                        <div className="mt-3 pt-3 border-t border-slate-200 flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            maxLength={500}
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder="Optional note (e.g., took with lunch after traveling)"
                            className="flex-1 min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
                          />
                          <div className="flex gap-2">
                            <button
                              onClick={() => void submitNote(dose)}
                              className="px-4 py-2 min-h-[44px] rounded-xl bg-[#0F766E] text-white text-sm font-medium hover:bg-[#115E59] whitespace-nowrap"
                            >
                              Save note
                            </button>
                            <button
                              onClick={() => setEditingNoteId(null)}
                              className="px-4 py-2 min-h-[44px] rounded-xl bg-white border border-slate-200 text-[#52606D] text-sm font-medium hover:bg-slate-50 whitespace-nowrap"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
