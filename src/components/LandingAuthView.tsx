import { Check, Clock, ShieldCheck, Volume2 } from 'lucide-react';
import { MEDICAL_DISCLAIMER_TEXT } from '../types/medication';

interface LandingAuthViewProps {
  onSignIn: () => Promise<void>;
  signingIn: boolean;
  error: string;
}

export function LandingAuthView({ onSignIn, signingIn, error }: LandingAuthViewProps) {
  const previewRows = [
    { time: '06:30 AM', med: 'Levothyroxine 50 mcg', meta: 'Hypothyroidism · Empty stomach', state: 'Taken at 6:34 AM via Alexa', done: true },
    { time: '08:30 AM', med: 'Metformin 500 mg', meta: 'Type 2 Diabetes · After food', state: 'Due now', due: true },
    { time: '06:30 PM', med: 'Lisinopril 10 mg', meta: 'Hypertension · Before food', state: 'Upcoming' },
    { time: '10:30 PM', med: 'Basal Insulin 12 units', meta: 'Type 2 Diabetes · Anytime', state: 'Upcoming' },
  ];

  return (
    <div className="min-h-screen bg-[#F7F9FA] text-[#102A43] flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
        <span className="font-display text-xl font-bold tracking-tight text-[#102A43] whitespace-nowrap shrink-0">
          DoseAnchor
        </span>
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#52606D]">
          <a href="#features" className="hover:text-[#102A43] transition-colors whitespace-nowrap shrink-0">How it works</a>
          <a href="#privacy" className="hover:text-[#102A43] transition-colors whitespace-nowrap shrink-0">Privacy</a>
          <a href="#disclaimer" className="hover:text-[#102A43] transition-colors whitespace-nowrap shrink-0">Disclaimer</a>
        </nav>
        <button
          onClick={() => void onSignIn()}
          disabled={signingIn}
          className="px-4 py-2 min-h-[40px] text-sm font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          {signingIn ? 'Signing in...' : 'Sign in'}
        </button>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-10 lg:py-16">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <h1
              className="font-display font-bold tracking-tight text-[#102A43] mb-5"
              style={{ fontSize: 'clamp(2.1rem, 4vw, 3.25rem)', lineHeight: 1.1, textWrap: 'balance' }}
            >
              Calm, reliable daily tracking for chronic-condition medications.
            </h1>
            <p className="text-base leading-relaxed text-[#52606D] max-w-xl mb-8">
              Organize prescriptions by time-of-day anchors and food rules, confirm doses by tap or smart speaker, and keep historical logs accurate across edits and timezone travel.
            </p>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-6">
              <button
                onClick={() => void onSignIn()}
                disabled={signingIn}
                className="inline-flex items-center justify-center gap-3 px-6 py-3 min-h-[48px] rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1H12v2.9h5.35c-.25 1.4-1.65 4.1-5.35 4.1-3.22 0-5.85-2.66-5.85-5.95S8.78 6.2 12 6.2c1.83 0 3.06.78 3.76 1.45l2.56-2.47C16.68 3.65 14.56 2.75 12 2.75 6.9 2.75 2.75 6.9 2.75 12S6.9 21.25 12 21.25c5.34 0 8.88-3.75 8.88-9.03 0-.6-.07-1.06-.15-1.12Z"
                  />
                </svg>
                {signingIn ? 'Opening Google Sign-In...' : 'Continue with Google'}
              </button>
              <span className="text-xs text-[#627D98]">Private account sync across phone and desktop</span>
            </div>

            {error && (
              <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3 max-w-xl">
                {error}
              </p>
            )}
          </div>

          <div className="lg:col-span-6 flex items-stretch">
            <div className="w-full bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-5">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#102A43]">Today’s schedule</h2>
                  <p className="text-xs text-[#627D98] mt-0.5 tabular-nums">
                    Taken: 1 / 4 <span aria-hidden="true">·</span> Due: 1 <span aria-hidden="true">·</span> Missed: 0
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-[#627D98]">Asia / Kolkata</span>
              </div>

              <div className="divide-y divide-slate-100">
                {previewRows.map((row) => (
                  <div key={row.time + row.med} className="py-3.5 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                        <span className="font-mono text-xs font-medium text-[#52606D] tabular-nums">
                          {row.time}
                        </span>
                        <span className="text-sm font-semibold text-[#102A43]">{row.med}</span>
                      </div>
                      <p className="text-xs text-[#627D98] mt-1">{row.meta}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      {row.done ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                          <Check className="w-3.5 h-3.5" />
                          Taken
                        </span>
                      ) : row.due ? (
                        <span className="text-xs font-semibold text-amber-800">Due now</span>
                      ) : (
                        <span className="text-xs text-[#627D98]">Upcoming</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-[#627D98]">
                <span>Example preview schedule</span>
                <span className="tabular-nums">Idempotent tracking</span>
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="mt-16 pt-12 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-8">
          <div>
            <Clock className="w-5 h-5 text-[#0F766E] mb-3" />
            <h3 className="font-display text-base font-bold text-[#102A43] mb-1.5">Time-of-day anchors</h3>
            <p className="text-sm text-[#52606D] leading-relaxed">
              Map doses to editable local anchors from early morning to bedtime with explicit food instructions.
            </p>
          </div>
          <div>
            <Volume2 className="w-5 h-5 text-[#0F766E] mb-3" />
            <h3 className="font-display text-base font-bold text-[#102A43] mb-1.5">Voice reminders & fallback</h3>
            <p className="text-sm text-[#52606D] leading-relaxed">
              Configure Alexa, Google Home, or webhook adapters with private-mode announcements and push fallback.
            </p>
          </div>
          <div id="privacy">
            <ShieldCheck className="w-5 h-5 text-[#0F766E] mb-3" />
            <h3 className="font-display text-base font-bold text-[#102A43] mb-1.5">Strict privacy & versioning</h3>
            <p className="text-sm text-[#52606D] leading-relaxed">
              Your records stay strictly isolated to your account. Safe schedule edits preserve past dose accuracy, with one-click export or erasure.
            </p>
          </div>
        </section>

        <section id="disclaimer" className="mt-12 pt-8 border-t border-slate-200">
          <p className="text-xs leading-relaxed text-[#52606D] max-w-4xl">
            <strong className="font-semibold text-[#102A43]">Medical disclaimer:</strong>{' '}
            {MEDICAL_DISCLAIMER_TEXT}
          </p>
        </section>
      </main>
    </div>
  );
}
