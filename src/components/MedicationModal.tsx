import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import {
  ANCHOR_META,
  ANCHOR_ORDER,
  Condition,
  DOSE_UNITS,
  FOOD_LABELS,
  FoodInstruction,
  FrequencyType,
  Medication,
  MedicationScheduleRule,
  TimeAnchor,
  UserProfile,
  WEEKDAYS,
} from '../types/medication';
import { MedicationInput } from '../lib/dataService';
import { generateSafeId, isValidClockTime, LIMITS } from '../lib/validation';

interface MedicationModalProps {
  profile: UserProfile;
  conditions: Condition[];
  editingMedication: Medication | null;
  onClose: () => void;
  onSave: (input: MedicationInput, editing: Medication | null) => Promise<void>;
}

const FOOD_OPTIONS: FoodInstruction[] = [
  'empty_stomach',
  'before_food',
  'with_food',
  'after_food',
  'anytime',
];

export function MedicationModal({
  profile,
  conditions,
  editingMedication,
  onClose,
  onSave,
}: MedicationModalProps) {
  const activeConditions = conditions.filter((c) => c.isActive);
  const [name, setName] = useState(editingMedication?.name || '');
  const [doseAmount, setDoseAmount] = useState(editingMedication?.doseAmount || '');
  const [doseUnit, setDoseUnit] = useState(editingMedication?.doseUnit || 'mg');
  const [conditionId, setConditionId] = useState(editingMedication?.conditionId || '');
  const [frequencyType, setFrequencyType] = useState<FrequencyType>(
    editingMedication?.frequencyType || 'daily'
  );
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>(
    editingMedication?.daysOfWeek?.length ? editingMedication.daysOfWeek : [1, 2, 3, 4, 5, 6, 7]
  );
  const [schedules, setSchedules] = useState<MedicationScheduleRule[]>(
    editingMedication?.schedules?.length
      ? editingMedication.schedules.map((s) => ({ ...s }))
      : [
          {
            id: generateSafeId('sch'),
            timeAnchor: 'morning',
            overrideTime: '',
            foodInstruction: 'after_food',
            leadMinutes: profile.reminderLeadMin,
          },
        ]
  );
  const [notes, setNotes] = useState(editingMedication?.notes || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const toggleDay = (day: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()
    );
  };

  const updateSchedule = (idx: number, patch: Partial<MedicationScheduleRule>) => {
    setSchedules((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const addScheduleSlot = () => {
    if (schedules.length >= LIMITS.maxSchedulesPerMed) return;
    const used = new Set(schedules.map((s) => s.timeAnchor));
    const nextAnchor: TimeAnchor = ANCHOR_ORDER.find((a) => !used.has(a)) || 'night';
    setSchedules((prev) => [
      ...prev,
      {
        id: generateSafeId('sch'),
        timeAnchor: nextAnchor,
        overrideTime: '',
        foodInstruction: 'with_food',
        leadMinutes: profile.reminderLeadMin,
      },
    ]);
  };

  const removeScheduleSlot = (idx: number) => {
    if (schedules.length <= 1) return;
    setSchedules((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter a medication name.');
      return;
    }
    if (!doseAmount.trim()) {
      setError('Please enter the prescribed dose amount.');
      return;
    }
    if (frequencyType === 'weekly_days' && daysOfWeek.length === 0) {
      setError('Select at least one weekday.');
      return;
    }
    for (const s of schedules) {
      if (s.overrideTime && !isValidClockTime(s.overrideTime)) {
        setError('Override time must be in HH:MM format.');
        return;
      }
    }
    setError('');
    setSaving(true);
    try {
      const selectedCondition = activeConditions.find((c) => c.id === conditionId);
      await onSave(
        {
          conditionId: selectedCondition?.id || '',
          conditionName: selectedCondition?.name || '',
          name,
          doseAmount,
          doseUnit,
          frequencyType,
          daysOfWeek,
          schedules,
          notes,
        },
        editingMedication
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save medication.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={editingMedication ? 'Edit medication safely' : 'Add medication'}
    >
      <div className="bg-white w-full sm:max-w-xl max-h-[92vh] rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden animate-sheet-up">
        <div className="flex items-center justify-center pt-2.5 sm:hidden">
          <span className="w-10 h-1.5 rounded-full bg-slate-300" />
        </div>

        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-100">
          <div>
            <h2 className="font-display text-lg font-bold text-[#102A43]">
              {editingMedication ? `Edit ${editingMedication.name}` : 'Add medication'}
            </h2>
            {editingMedication && (
              <p className="text-xs text-[#627D98] mt-0.5">
                Saves as version {editingMedication.version + 1} so historical dose logs stay accurate.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-[#52606D] hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="med-name" className="block text-xs font-medium text-[#52606D] mb-1.5">
                Medication name
              </label>
              <input
                id="med-name"
                type="text"
                maxLength={LIMITS.medicationName}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Levothyroxine"
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
              />
            </div>

            <div>
              <label htmlFor="med-dose" className="block text-xs font-medium text-[#52606D] mb-1.5">
                Dose amount
              </label>
              <input
                id="med-dose"
                type="text"
                maxLength={LIMITS.doseAmount}
                value={doseAmount}
                onChange={(e) => setDoseAmount(e.target.value)}
                placeholder="e.g., 50"
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
              />
            </div>

            <div>
              <label htmlFor="med-unit" className="block text-xs font-medium text-[#52606D] mb-1.5">
                Unit
              </label>
              <select
                id="med-unit"
                value={doseUnit}
                onChange={(e) => setDoseUnit(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
              >
                {DOSE_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="med-cond" className="block text-xs font-medium text-[#52606D] mb-1.5">
                Linked chronic condition (optional)
              </label>
              <select
                id="med-cond"
                value={conditionId}
                onChange={(e) => setConditionId(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
              >
                <option value="">None linked</option>
                {activeConditions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Frequency */}
          <div>
            <span className="block text-xs font-medium text-[#52606D] mb-2">Frequency</span>
            <div className="inline-flex p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setFrequencyType('daily')}
                className={`px-4 py-2 min-h-[40px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  frequencyType === 'daily' ? 'bg-white text-[#102A43] shadow-sm' : 'text-[#52606D]'
                }`}
              >
                Every day
              </button>
              <button
                type="button"
                onClick={() => setFrequencyType('weekly_days')}
                className={`px-4 py-2 min-h-[40px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  frequencyType === 'weekly_days' ? 'bg-white text-[#102A43] shadow-sm' : 'text-[#52606D]'
                }`}
              >
                Specific weekdays
              </button>
            </div>

            {frequencyType === 'weekly_days' && (
              <div className="flex flex-wrap gap-2 mt-3">
                {WEEKDAYS.map((wd) => {
                  const selected = daysOfWeek.includes(wd.value);
                  return (
                    <button
                      key={wd.value}
                      type="button"
                      onClick={() => toggleDay(wd.value)}
                      className={`min-w-[48px] min-h-[44px] px-3 rounded-xl border text-xs font-medium transition-colors ${
                        selected
                          ? 'bg-[#102A43] text-white border-[#102A43]'
                          : 'bg-white text-[#52606D] border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {wd.short}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Timing Rules */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#52606D]">
                Daily timing rules ({schedules.length} / {LIMITS.maxSchedulesPerMed})
              </span>
              {schedules.length < LIMITS.maxSchedulesPerMed && (
                <button
                  type="button"
                  onClick={addScheduleSlot}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add dose time
                </button>
              )}
            </div>

            {schedules.map((sch, idx) => (
              <div
                key={sch.id}
                className="p-3.5 bg-[#F7F9FA] border border-slate-200 rounded-xl space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#334E68]">Dose {idx + 1}</span>
                  {schedules.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeScheduleSlot(idx)}
                      aria-label={`Remove dose ${idx + 1}`}
                      className="p-1.5 text-slate-500 hover:text-red-700 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-[#627D98] mb-1">Time-of-day anchor</label>
                    <select
                      value={sch.timeAnchor}
                      onChange={(e) => updateSchedule(idx, { timeAnchor: e.target.value as TimeAnchor })}
                      className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
                    >
                      {ANCHOR_ORDER.map((anchor) => (
                        <option key={anchor} value={anchor}>
                          {ANCHOR_META[anchor].label} ({profile.anchorTimes[anchor]})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-[#627D98] mb-1">Food relation</label>
                    <select
                      value={sch.foodInstruction}
                      onChange={(e) =>
                        updateSchedule(idx, { foodInstruction: e.target.value as FoodInstruction })
                      }
                      className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
                    >
                      {FOOD_OPTIONS.map((f) => (
                        <option key={f} value={f}>
                          {FOOD_LABELS[f]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-[#627D98] mb-1">Exact time override (optional)</label>
                    <input
                      type="time"
                      value={sch.overrideTime}
                      onChange={(e) => updateSchedule(idx, { overrideTime: e.target.value })}
                      className="w-full min-h-[40px] px-3 py-2 font-mono text-sm tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-[#627D98] mb-1">Reminder lead (minutes before)</label>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={sch.leadMinutes}
                      onChange={(e) =>
                        updateSchedule(idx, {
                          leadMinutes: Math.max(0, Math.min(120, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-full min-h-[40px] px-3 py-2 font-mono text-sm tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div>
            <label htmlFor="med-notes" className="block text-xs font-medium text-[#52606D] mb-1.5">
              Prescription instructions / notes (optional)
            </label>
            <textarea
              id="med-notes"
              rows={2}
              maxLength={LIMITS.notes}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Wait 30–60 minutes before eating breakfast"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
              {error}
            </p>
          )}
        </form>

        <div className="px-5 sm:px-6 py-4 border-t border-slate-100 bg-white flex items-center justify-end gap-3 pb-safe">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 min-h-[44px] rounded-xl border border-slate-200 text-[#52606D] text-sm font-medium hover:bg-slate-50 whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={(e) => void handleSubmit(e as unknown as React.FormEvent)}
            className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-50 whitespace-nowrap"
          >
            {saving
              ? 'Saving...'
              : editingMedication
                ? `Save as v${editingMedication.version + 1}`
                : 'Add medication'}
          </button>
        </div>
      </div>
    </div>
  );
}
