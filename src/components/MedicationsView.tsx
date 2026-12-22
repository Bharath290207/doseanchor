import { useState } from 'react';
import { Archive, ChevronDown, ChevronUp, Pencil, Pill, Plus } from 'lucide-react';
import {
  ANCHOR_META,
  FOOD_LABELS,
  Medication,
  UserProfile,
  WEEKDAYS,
} from '../types/medication';
import { formatClockTime12h } from '../lib/timezone';
import { resolveScheduleClockTime } from '../lib/dataService';

interface MedicationsViewProps {
  profile: UserProfile;
  medications: Medication[];
  onAdd: () => void;
  onEdit: (med: Medication) => void;
  onArchive: (med: Medication) => Promise<void>;
}

export function MedicationsView({
  profile,
  medications,
  onAdd,
  onEdit,
  onArchive,
}: MedicationsViewProps) {
  const [showHistory, setShowHistory] = useState(false);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);

  const active = medications
    .filter((m) => m.isActive)
    .sort((a, b) => a.name.localeCompare(b.name));
  const archived = medications
    .filter((m) => !m.isActive)
    .sort((a, b) => (b.effectiveUntil || '').localeCompare(a.effectiveUntil || ''));

  const formatFrequency = (med: Medication) => {
    if (med.frequencyType === 'daily') return 'Daily';
    const labels = med.daysOfWeek
      .map((d) => WEEKDAYS.find((w) => w.value === d)?.short)
      .filter(Boolean);
    return labels.length > 0 ? labels.join(', ') : 'Custom days';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#102A43]">Medications</h1>
          <p className="text-sm text-[#52606D] mt-0.5">
            Edits create a new version so past adherence records remain accurate.
          </p>
        </div>
        <button
          onClick={onAdd}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add medication
        </button>
      </div>

      {active.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
          <Pill className="w-8 h-8 text-[#0F766E] mx-auto mb-3" />
          <h2 className="font-display text-base font-bold text-[#102A43] mb-1">
            No active medications
          </h2>
          <p className="text-sm text-[#52606D] mb-5">
            Add your prescribed medications to start generating daily schedules.
          </p>
          <button
            onClick={onAdd}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59]"
          >
            <Plus className="w-4 h-4" />
            Add medication
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {active.map((med) => (
            <div key={med.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <h2 className="text-base font-bold text-[#102A43]">{med.name}</h2>
                  <span className="font-mono text-sm font-medium text-[#334E68] tabular-nums">
                    {med.doseAmount} {med.doseUnit}
                  </span>
                  <span className="text-xs text-[#627D98] tabular-nums">Version {med.version}</span>
                </div>

                <p className="text-xs text-[#627D98]">
                  {med.conditionName ? (
                    <>
                      <span>{med.conditionName}</span>
                      <span aria-hidden="true" className="mx-1.5">·</span>
                    </>
                  ) : null}
                  <span>{formatFrequency(med)}</span>
                  <span aria-hidden="true" className="mx-1.5">·</span>
                  <span className="tabular-nums">Effective from {med.effectiveFrom}</span>
                </p>

                <div className="pt-1 space-y-1">
                  {med.schedules.map((sch) => {
                    const clock = resolveScheduleClockTime(sch, profile.anchorTimes);
                    return (
                      <p key={sch.id} className="text-xs text-[#334E68]">
                        <span className="font-mono tabular-nums font-medium">
                          {formatClockTime12h(clock)}
                        </span>
                        <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                        <span>{ANCHOR_META[sch.timeAnchor].label}</span>
                        <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                        <span>{FOOD_LABELS[sch.foodInstruction]}</span>
                        <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                        <span className="text-[#627D98] tabular-nums">{sch.leadMinutes}m lead</span>
                      </p>
                    );
                  })}
                </div>

                {med.notes && <p className="text-xs text-[#52606D] pt-1">{med.notes}</p>}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => onEdit(med)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-white border border-slate-200 text-[#102A43] text-sm font-medium hover:bg-slate-50 whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </button>
                {confirmArchiveId === med.id ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => {
                        setConfirmArchiveId(null);
                        void onArchive(med);
                      }}
                      className="px-3 py-2 min-h-[44px] rounded-xl bg-red-700 text-white text-xs font-semibold hover:bg-red-800 whitespace-nowrap"
                    >
                      Confirm stop
                    </button>
                    <button
                      onClick={() => setConfirmArchiveId(null)}
                      className="px-3 py-2 min-h-[44px] rounded-xl border border-slate-200 text-xs font-medium text-[#52606D] hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmArchiveId(med.id)}
                    aria-label={`Archive ${med.name}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-white border border-slate-200 text-[#52606D] text-sm font-medium hover:text-red-700 hover:border-red-200 whitespace-nowrap"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    Stop
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {archived.length > 0 && (
        <section className="pt-2">
          <button
            onClick={() => setShowHistory((v) => !v)}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#52606D] hover:text-[#102A43] min-h-[44px]"
          >
            {showHistory ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            Previous versions & stopped medications ({archived.length})
          </button>

          {showHistory && (
            <div className="mt-2 bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
              {archived.map((med) => (
                <div key={med.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                  <div>
                    <span className="font-semibold text-[#52606D]">{med.name}</span>{' '}
                    <span className="font-mono text-xs tabular-nums text-[#627D98]">
                      {med.doseAmount} {med.doseUnit} · v{med.version}
                    </span>
                    <p className="text-xs text-[#627D98] mt-0.5 tabular-nums">
                      Active {med.effectiveFrom} to {med.effectiveUntil || 'archived'}
                    </p>
                  </div>
                  <span className="text-xs text-[#627D98]">Preserved for history</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
