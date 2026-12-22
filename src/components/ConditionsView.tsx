import { useState } from 'react';
import { HeartPulse, Pencil, Plus, Trash2 } from 'lucide-react';
import { Condition, Medication } from '../types/medication';
import { LIMITS } from '../lib/validation';

interface ConditionsViewProps {
  conditions: Condition[];
  medications: Medication[];
  onCreate: (name: string, notes: string) => Promise<void>;
  onUpdate: (id: string, patch: Pick<Condition, 'name' | 'notes' | 'isActive'>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function ConditionsView({
  conditions,
  medications,
  onCreate,
  onUpdate,
  onDelete,
}: ConditionsViewProps) {
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const startEdit = (c: Condition) => {
    setEditingId(c.id);
    setName(c.name);
    setNotes(c.notes);
    setError('');
  };

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setNotes('');
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter a condition name.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (editingId) {
        const current = conditions.find((c) => c.id === editingId);
        await onUpdate(editingId, {
          name,
          notes,
          isActive: current?.isActive ?? true,
        });
      } else {
        await onCreate(name, notes);
      }
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save condition.');
    } finally {
      setSaving(false);
    }
  };

  const linkedMedCount = (condId: string) =>
    medications.filter((m) => m.isActive && m.conditionId === condId).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#102A43]">Conditions</h1>
        <p className="text-sm text-[#52606D] mt-0.5">
          Track the chronic conditions linked to your daily medication schedules.
        </p>
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
      >
        <h2 className="font-display text-sm font-bold text-[#102A43]">
          {editingId ? 'Edit condition' : 'Add condition'}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cond-name" className="block text-xs font-medium text-[#52606D] mb-1.5">
              Condition name
            </label>
            <input
              id="cond-name"
              type="text"
              maxLength={LIMITS.conditionName}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Hypothyroidism"
              className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
            />
          </div>
          <div>
            <label htmlFor="cond-notes" className="block text-xs font-medium text-[#52606D] mb-1.5">
              Notes (optional)
            </label>
            <input
              id="cond-notes"
              type="text"
              maxLength={LIMITS.notes}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Annual lab review"
              className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
            />
          </div>
        </div>
        {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
        <div className="flex items-center gap-2 justify-end">
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 min-h-[44px] rounded-xl border border-slate-200 text-sm font-medium text-[#52606D] hover:bg-slate-50"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Saving...' : editingId ? 'Save changes' : 'Add condition'}
          </button>
        </div>
      </form>

      {conditions.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
          <HeartPulse className="w-8 h-8 text-[#0F766E] mx-auto mb-3" />
          <p className="text-sm text-[#52606D]">
            No conditions recorded yet. Add one above to link it with your medications.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {conditions.map((cond) => {
            const count = linkedMedCount(cond.id);
            return (
              <div key={cond.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[#102A43]">{cond.name}</h3>
                  <p className="text-xs text-[#627D98] mt-0.5 tabular-nums">
                    {count} active {count === 1 ? 'medication' : 'medications'}
                    {cond.notes ? (
                      <>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span>{cond.notes}</span>
                      </>
                    ) : null}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => startEdit(cond)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl border border-slate-200 text-sm font-medium text-[#102A43] hover:bg-slate-50"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  {confirmDeleteId === cond.id ? (
                    <>
                      <button
                        onClick={() => {
                          setConfirmDeleteId(null);
                          void onDelete(cond.id);
                        }}
                        className="px-3 py-2 min-h-[44px] rounded-xl bg-red-700 text-white text-xs font-semibold hover:bg-red-800"
                      >
                        Confirm delete
                      </button>
                      <button
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-3 py-2 min-h-[44px] rounded-xl border border-slate-200 text-xs font-medium text-[#52606D]"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => setConfirmDeleteId(cond.id)}
                      aria-label={`Delete ${cond.name}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl border border-slate-200 text-sm font-medium text-[#52606D] hover:text-red-700 hover:border-red-200"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
