import { useState } from 'react';
import { ShieldCheck, Globe, Clock, ArrowRight } from 'lucide-react';
import {
  ANCHOR_META,
  ANCHOR_ORDER,
  AnchorTimesMap,
  COMMON_TIMEZONES,
  MEDICAL_DISCLAIMER_TEXT,
  UserProfile,
} from '../types/medication';
import { formatTimezoneLabel } from '../lib/timezone';
import { isValidClockTime } from '../lib/validation';

interface OnboardingFlowProps {
  profile: UserProfile;
  onComplete: (data: {
    timezone: string;
    anchorTimes: AnchorTimesMap;
    privateMode: boolean;
    loadExample: boolean;
  }) => Promise<void>;
  saving: boolean;
}

export function OnboardingFlow({ profile, onComplete, saving }: OnboardingFlowProps) {
  const [healthConsent, setHealthConsent] = useState(false);
  const [voiceConsent, setVoiceConsent] = useState(false);
  const [disclaimerAck, setDisclaimerAck] = useState(false);
  const [privateMode, setPrivateMode] = useState(profile.privateMode);
  const [timezone, setTimezone] = useState(profile.timezone);
  const [anchorTimes, setAnchorTimes] = useState<AnchorTimesMap>({ ...profile.anchorTimes });
  const [loadExample, setLoadExample] = useState(true);
  const [formError, setFormError] = useState('');

  const timezoneOptions = Array.from(new Set([profile.timezone, ...COMMON_TIMEZONES]));
  const canSubmit = healthConsent && voiceConsent && disclaimerAck && !saving;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!healthConsent || !voiceConsent || !disclaimerAck) {
      setFormError('Please acknowledge all three required privacy and disclaimer notices to continue.');
      return;
    }
    for (const key of ANCHOR_ORDER) {
      if (!isValidClockTime(anchorTimes[key])) {
        setFormError(`Please enter a valid 24-hour time (HH:MM) for ${ANCHOR_META[key].label}.`);
        return;
      }
    }
    setFormError('');
    await onComplete({ timezone, anchorTimes, privateMode, loadExample });
  };

  return (
    <div className="min-h-screen bg-[#F7F9FA] py-8 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto">
        <div className="mb-8">
          <p className="text-xs font-medium text-[#0F766E] mb-2">DoseAnchor setup</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#102A43] mb-2">
            Confirm privacy preferences and daily timing
          </h1>
          <p className="text-sm text-[#52606D]">
            Before scheduling reminders, review how your medication data is handled and adjust your default local anchor times.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
          {/* Consent & Disclaimer Card */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-[#0F766E] shrink-0" />
              <h2 className="font-display text-base font-bold text-[#102A43]">
                Consent & medical disclaimer
              </h2>
            </div>

            <div className="bg-[#F7F9FA] border border-slate-200 rounded-xl p-4 text-xs leading-relaxed text-[#334E68]">
              <strong className="font-semibold text-[#102A43]">Important:</strong>{' '}
              {MEDICAL_DISCLAIMER_TEXT}
            </div>

            <div className="space-y-3">
              <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition-colors min-h-[44px]">
                <input
                  type="checkbox"
                  checked={healthConsent}
                  onChange={(e) => setHealthConsent(e.target.checked)}
                  className="mt-1 w-4 h-4 accent-[#0F766E] shrink-0"
                />
                <span className="text-sm text-[#102A43]">
                  <strong className="font-semibold">Health data processing consent:</strong>{' '}
                  <span className="text-[#52606D]">
                    I agree to store my condition names, medication schedules, and intake logs privately in my account for reminders and history.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition-colors min-h-[44px]">
                <input
                  type="checkbox"
                  checked={voiceConsent}
                  onChange={(e) => setVoiceConsent(e.target.checked)}
                  className="mt-1 w-4 h-4 accent-[#0F766E] shrink-0"
                />
                <span className="text-sm text-[#102A43]">
                  <strong className="font-semibold">Smart-home voice disclosure:</strong>{' '}
                  <span className="text-[#52606D]">
                    I understand spoken reminders can announce medication names aloud on shared home speakers unless Private Mode is enabled.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition-colors min-h-[44px]">
                <input
                  type="checkbox"
                  checked={disclaimerAck}
                  onChange={(e) => setDisclaimerAck(e.target.checked)}
                  className="mt-1 w-4 h-4 accent-[#0F766E] shrink-0"
                />
                <span className="text-sm text-[#102A43]">
                  <strong className="font-semibold">Medical disclaimer acknowledgment:</strong>{' '}
                  <span className="text-[#52606D]">
                    I acknowledge DoseAnchor is a tracking and reminder tool only and does not replace medical advice or prescriptions.
                  </span>
                </span>
              </label>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#102A43]">Enable Private Mode for voice reminders</p>
                <p className="text-xs text-[#627D98]">
                  Announces “You have a scheduled health reminder” instead of speaking medication names.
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
          </section>

          {/* Timezone & Anchor Times */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-2.5">
              <Globe className="w-5 h-5 text-[#0F766E] shrink-0" />
              <h2 className="font-display text-base font-bold text-[#102A43]">
                Timezone & daily anchors
              </h2>
            </div>

            <div>
              <label htmlFor="onb-tz" className="block text-xs font-medium text-[#52606D] mb-1.5">
                Your IANA timezone
              </label>
              <select
                id="onb-tz"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
              >
                {timezoneOptions.map((tz) => (
                  <option key={tz} value={tz}>
                    {formatTimezoneLabel(tz)}
                  </option>
                ))}
              </select>
            </div>

            <div className="pt-2">
              <div className="flex items-center gap-2 text-xs font-medium text-[#52606D] mb-3">
                <Clock className="w-4 h-4" />
                <span>Default anchor clock times (editable anytime in Settings)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {ANCHOR_ORDER.map((key) => (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 border border-slate-200 rounded-xl"
                  >
                    <label htmlFor={`anchor-${key}`} className="text-sm font-medium text-[#102A43]">
                      {ANCHOR_META[key].label}
                    </label>
                    <input
                      id={`anchor-${key}`}
                      type="time"
                      value={anchorTimes[key]}
                      onChange={(e) =>
                        setAnchorTimes((prev) => ({ ...prev, [key]: e.target.value }))
                      }
                      className="font-mono text-sm tabular-nums bg-[#F7F9FA] border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
                    />
                  </div>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-3 pt-3 border-t border-slate-100 cursor-pointer">
              <input
                type="checkbox"
                checked={loadExample}
                onChange={(e) => setLoadExample(e.target.checked)}
                className="w-4 h-4 accent-[#0F766E]"
              />
              <span className="text-sm text-[#334E68]">
                Load example chronic-condition schedule (Levothyroxine, Metformin, Lisinopril, Basal Insulin) to explore right away
              </span>
            </label>
          </section>

          {formError && (
            <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
              {formError}
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!canSubmit}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[48px] rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {saving ? 'Saving preferences...' : 'Complete setup'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
