import { useMemo, useState } from 'react';
import { Mic, Play, Plus, Send, Square, Trash2, Volume2, WifiOff } from 'lucide-react';
import {
  ActionSource,
  DoseLog,
  PLATFORM_LABELS,
  ReminderEvent,
  UserProfile,
  VoiceDevice,
  VoicePlatform,
} from '../types/medication';
import {
  buildSpokenPrompt,
  matchVoiceCommand,
  notificationDispatcher,
  speakPrompt,
  stopSpeaking,
} from '../lib/reminders';
import { formatClockTime12h, formatUtcTimeInZone } from '../lib/timezone';
import { LIMITS } from '../lib/validation';

interface VoiceHubViewProps {
  profile: UserProfile;
  todayDoses: DoseLog[];
  devices: VoiceDevice[];
  events: ReminderEvent[];
  onAddDevice: (input: {
    platform: VoicePlatform;
    deviceLabel: string;
    externalId: string;
    privateModeOverride: boolean;
  }) => Promise<void>;
  onUpdateDevice: (
    deviceId: string,
    patch: Partial<
      Pick<
        VoiceDevice,
        'isEnabled' | 'simulateOffline' | 'privateModeOverride' | 'lastDispatchedAt'
      >
    >
  ) => Promise<void>;
  onDeleteDevice: (deviceId: string) => Promise<void>;
  onLogEvent: (input: {
    doseLogId: string;
    channel: ReminderEvent['channel'];
    deviceLabel: string;
    eventType: ReminderEvent['eventType'];
    spokenPrompt: string;
    outcome: string;
    idempotencyKey: string;
  }) => Promise<void>;
  onVoiceConfirm: (
    dose: DoseLog,
    source: Exclude<ActionSource, '' | 'system_timeout'>
  ) => Promise<{ alreadyTaken: boolean; message: string }>;
  onVoiceSnooze: (
    dose: DoseLog,
    source: 'alexa' | 'google_gemini' | 'webhook'
  ) => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
}

export function VoiceHubView({
  profile,
  todayDoses,
  devices,
  events,
  onAddDevice,
  onUpdateDevice,
  onDeleteDevice,
  onLogEvent,
  onVoiceConfirm,
  onVoiceSnooze,
  onNotify,
}: VoiceHubViewProps) {
  const [platform, setPlatform] = useState<VoicePlatform>('alexa');
  const [deviceLabel, setDeviceLabel] = useState('');
  const [externalId, setExternalId] = useState('');
  const [privateOverride, setPrivateOverride] = useState(false);
  const [adding, setAdding] = useState(false);

  const [selectedDoseId, setSelectedDoseId] = useState<string>(todayDoses[0]?.id || '');
  const [eventType, setEventType] = useState<'pre_reminder' | 'followup'>('pre_reminder');
  const [dispatching, setDispatching] = useState(false);
  const [voiceInput, setVoiceInput] = useState('');
  const [voiceSource, setVoiceSource] = useState<'alexa' | 'google_gemini'>('alexa');
  const [lastVoiceReply, setLastVoiceReply] = useState('');
  const [speaking, setSpeaking] = useState(false);

  const selectedDose = useMemo(() => {
    return todayDoses.find((d) => d.id === selectedDoseId) || todayDoses[0] || null;
  }, [todayDoses, selectedDoseId]);

  const previewPrompt = selectedDose
    ? buildSpokenPrompt(selectedDose, profile.privateMode, eventType, selectedDose.leadMinutes)
    : 'Add a medication scheduled for today to preview spoken smart-home reminders.';

  const handleAddDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deviceLabel.trim()) return;
    setAdding(true);
    try {
      await onAddDevice({
        platform,
        deviceLabel,
        externalId: externalId || `${platform}-endpoint`,
        privateModeOverride: privateOverride,
      });
      setDeviceLabel('');
      setExternalId('');
      setPrivateOverride(false);
      onNotify('Voice endpoint saved.', 'success');
    } finally {
      setAdding(false);
    }
  };

  const handleDispatchTest = async () => {
    if (!selectedDose) return;
    setDispatching(true);
    try {
      const results = await notificationDispatcher.dispatch(devices, selectedDose, {
        eventType,
        leadMinutes: selectedDose.leadMinutes,
        globalPrivateMode: profile.privateMode,
      });
      for (const r of results) {
        const prompt = buildSpokenPrompt(
          selectedDose,
          profile.privateMode,
          eventType,
          selectedDose.leadMinutes
        );
        await onLogEvent({
          doseLogId: selectedDose.id,
          channel: r.channel,
          deviceLabel: r.deviceLabel,
          eventType: r.fallbackUsed ? 'fallback_push' : r.eventType,
          spokenPrompt: prompt,
          outcome: r.outcome,
          idempotencyKey: selectedDose.idempotencyKey,
        });
        const matchedDev = devices.find((d) => d.deviceLabel === r.deviceLabel && d.platform === r.channel);
        if (matchedDev && r.ok) {
          await onUpdateDevice(matchedDev.id, { lastDispatchedAt: r.timestampUtc });
        }
      }
      const fallbackTriggered = results.some((r) => r.fallbackUsed);
      onNotify(
        fallbackTriggered
          ? 'Fallback push notification triggered after speaker timeout.'
          : `Dispatched reminder to ${results.length} active endpoint${results.length === 1 ? '' : 's'}.`,
        fallbackTriggered ? 'warning' : 'success'
      );
    } finally {
      setDispatching(false);
    }
  };

  const handlePlayAudio = () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    const ok = speakPrompt(previewPrompt);
    setSpeaking(ok);
    if (!ok) {
      onNotify('Browser speech synthesis is unavailable in this environment.', 'info');
    }
  };

  const runVoiceIntent = async (utterance: string) => {
    if (!utterance.trim() || todayDoses.length === 0) return;
    const match = matchVoiceCommand(utterance, todayDoses);
    if (!match.targetDose || match.intent === 'unknown') {
      setLastVoiceReply(
        'Could not match a command. Try “Mark Levothyroxine taken” or “Snooze 15m”.'
      );
      return;
    }
    if (match.intent === 'snooze') {
      await onVoiceSnooze(match.targetDose, voiceSource);
      const reply = `Snoozed ${match.targetDose.medicationName} for ${profile.snoozeIntervalMin} minutes.`;
      setLastVoiceReply(reply);
      onNotify(reply, 'info');
    } else {
      const res = await onVoiceConfirm(match.targetDose, voiceSource);
      setLastVoiceReply(res.message);
      onNotify(res.message, res.alreadyTaken ? 'info' : 'success');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#102A43]">Voice & Alerts</h1>
        <p className="text-sm text-[#52606D] mt-0.5">
          Manage smart-speaker adapters, test spoken reminders in Private or Standard mode, and verify duplicate-safe voice confirmations.
        </p>
      </div>

      {/* Adapter Architecture Overview + Test Bench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-[#102A43]">
              Spoken reminder preview & dispatcher
            </h2>
            <span className="text-xs text-[#627D98]">
              {profile.privateMode ? 'Private mode active' : 'Standard mode'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="test-dose" className="block text-xs font-medium text-[#52606D] mb-1">
                Today’s dose
              </label>
              <select
                id="test-dose"
                value={selectedDose?.id || ''}
                onChange={(e) => setSelectedDoseId(e.target.value)}
                disabled={todayDoses.length === 0}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
              >
                {todayDoses.length === 0 ? (
                  <option value="">No doses scheduled today</option>
                ) : (
                  todayDoses.map((d) => (
                    <option key={d.id} value={d.id}>
                      {formatClockTime12h(d.scheduledLocalTime)} — {d.medicationName} ({d.status})
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label htmlFor="test-type" className="block text-xs font-medium text-[#52606D] mb-1">
                Prompt type
              </label>
              <select
                id="test-type"
                value={eventType}
                onChange={(e) => setEventType(e.target.value as 'pre_reminder' | 'followup')}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
              >
                <option value="pre_reminder">Pre-reminder alert</option>
                <option value="followup">Follow-up escalation</option>
              </select>
            </div>
          </div>

          <blockquote className="bg-[#F7F9FA] border border-slate-200 rounded-xl p-4 text-sm text-[#102A43] leading-relaxed">
            “{previewPrompt}”
          </blockquote>

          <div className="flex flex-wrap items-center gap-2 mt-auto pt-1">
            <button
              type="button"
              onClick={() => void handleDispatchTest()}
              disabled={!selectedDose || dispatching}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="w-4 h-4" />
              {dispatching ? 'Dispatching...' : 'Dispatch reminder'}
            </button>
            <button
              type="button"
              onClick={handlePlayAudio}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-white border border-slate-300 text-[#102A43] text-sm font-medium hover:bg-slate-50 whitespace-nowrap"
            >
              {speaking ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {speaking ? 'Stop audio' : 'Play audio'}
            </button>
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <Mic className="w-4 h-4 text-[#0F766E]" />
            <h2 className="font-display text-base font-bold text-[#102A43]">
              Test voice confirmation
            </h2>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit">
            <button
              type="button"
              onClick={() => setVoiceSource('alexa')}
              className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium transition-colors ${
                voiceSource === 'alexa' ? 'bg-white text-[#102A43] shadow-sm' : 'text-[#52606D]'
              }`}
            >
              Alexa intent
            </button>
            <button
              type="button"
              onClick={() => setVoiceSource('google_gemini')}
              className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium transition-colors ${
                voiceSource === 'google_gemini' ? 'bg-white text-[#102A43] shadow-sm' : 'text-[#52606D]'
              }`}
            >
              Google Home
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runVoiceIntent(voiceInput);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={voiceInput}
              onChange={(e) => setVoiceInput(e.target.value)}
              placeholder={
                selectedDose
                  ? `Mark ${selectedDose.medicationName} taken`
                  : 'Mark medication taken'
              }
              className="flex-1 min-w-0 min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
            />
            <button
              type="submit"
              disabled={!selectedDose}
              className="px-4 py-2 min-h-[44px] rounded-xl bg-[#102A43] text-white text-sm font-medium hover:bg-[#243B53] disabled:opacity-50 whitespace-nowrap"
            >
              Send
            </button>
          </form>

          {selectedDose && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void runVoiceIntent(`Mark ${selectedDose.medicationName} taken`)}
                className="text-xs font-medium text-[#0F766E] bg-[#0F766E]/5 border border-[#0F766E]/20 rounded-lg px-3 py-2 min-h-[38px] hover:bg-[#0F766E]/10"
              >
                “Mark {selectedDose.medicationName} taken”
              </button>
              <button
                type="button"
                onClick={() => void runVoiceIntent(`Snooze ${selectedDose.medicationName}`)}
                className="text-xs font-medium text-[#334E68] bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 min-h-[38px] hover:bg-slate-100"
              >
                “Snooze {profile.snoozeIntervalMin}m”
              </button>
            </div>
          )}

          {lastVoiceReply && (
            <p className="text-xs text-[#334E68] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 mt-auto">
              Response: {lastVoiceReply}
            </p>
          )}
        </section>
      </div>

      {/* Linked Smart-Home Endpoints */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Volume2 className="w-5 h-5 text-[#0F766E]" />
          <h2 className="font-display text-base font-bold text-[#102A43]">Linked endpoints</h2>
        </div>

        <p className="text-xs text-[#627D98]">
          Store endpoint labels only—no OAuth secrets or raw condition history are sent to speakers. Toggle “Simulate offline” to verify automatic push fallback.
        </p>

        <form onSubmit={(e) => void handleAddDevice(e)} className="grid grid-cols-1 sm:grid-cols-12 gap-3 pb-4 border-b border-slate-100">
          <select
            aria-label="Platform"
            value={platform}
            onChange={(e) => setPlatform(e.target.value as VoicePlatform)}
            className="sm:col-span-3 min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
          >
            <option value="alexa">Amazon Alexa</option>
            <option value="google_gemini">Google Home / Gemini</option>
            <option value="push">Mobile / Browser Push</option>
            <option value="webhook">Home Assistant / Webhook</option>
          </select>
          <input
            type="text"
            maxLength={LIMITS.deviceLabel}
            value={deviceLabel}
            onChange={(e) => setDeviceLabel(e.target.value)}
            placeholder="Label (e.g., Kitchen Speaker)"
            className="sm:col-span-4 min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
          />
          <input
            type="text"
            maxLength={LIMITS.externalId}
            value={externalId}
            onChange={(e) => setExternalId(e.target.value)}
            placeholder="Device / webhook ID"
            className="sm:col-span-3 min-h-[44px] px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
          />
          <button
            type="submit"
            disabled={adding || !deviceLabel.trim()}
            className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        </form>

        {devices.length === 0 ? (
          <p className="text-sm text-[#52606D] py-4 text-center">
            No smart-home speakers configured. Reminders automatically fall back to mobile/browser notifications.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {devices.map((dev) => (
              <div
                key={dev.id}
                className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-sm font-bold text-[#102A43]">{dev.deviceLabel}</span>
                    <span className="text-xs text-[#627D98]">{PLATFORM_LABELS[dev.platform]}</span>
                  </div>
                  <p className="text-xs text-[#627D98] mt-0.5 tabular-nums">
                    <span>{dev.externalId || 'endpoint'}</span>
                    {dev.privateModeOverride && (
                      <>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span>Private mode</span>
                      </>
                    )}
                    {dev.simulateOffline && (
                      <>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span className="text-amber-800 font-medium inline-flex items-center gap-1">
                          <WifiOff className="w-3 h-3" />
                          Simulated offline
                        </span>
                      </>
                    )}
                    {dev.lastDispatchedAt && (
                      <>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span>Last sent {formatUtcTimeInZone(dev.lastDispatchedAt, profile.timezone)}</span>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void onUpdateDevice(dev.id, { isEnabled: !dev.isEnabled })}
                    className={`px-3 py-1.5 min-h-[40px] rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
                      dev.isEnabled
                        ? 'bg-[#0F766E]/10 border-[#0F766E]/30 text-[#0F766E]'
                        : 'bg-white border-slate-200 text-[#627D98]'
                    }`}
                  >
                    {dev.isEnabled ? 'Enabled' : 'Disabled'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void onUpdateDevice(dev.id, { privateModeOverride: !dev.privateModeOverride })
                    }
                    className="px-3 py-1.5 min-h-[40px] rounded-xl border border-slate-200 bg-white text-xs font-medium text-[#334E68] hover:bg-slate-50 whitespace-nowrap"
                  >
                    {dev.privateModeOverride ? 'Private: On' : 'Private: Off'}
                  </button>
                  {dev.platform !== 'push' && (
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdateDevice(dev.id, { simulateOffline: !dev.simulateOffline })
                      }
                      className={`px-3 py-1.5 min-h-[40px] rounded-xl border text-xs font-medium whitespace-nowrap ${
                        dev.simulateOffline
                          ? 'bg-amber-50 border-amber-300 text-amber-900'
                          : 'bg-white border-slate-200 text-[#52606D] hover:bg-slate-50'
                      }`}
                    >
                      {dev.simulateOffline ? 'Restore online' : 'Simulate offline'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void onDeleteDevice(dev.id)}
                    aria-label={`Remove ${dev.deviceLabel}`}
                    className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 text-[#627D98] hover:text-red-700 hover:border-red-200"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Recent Dispatch & Confirmation Events */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <h2 className="font-display text-base font-bold text-[#102A43]">Recent dispatch activity</h2>
        {events.length === 0 ? (
          <p className="text-sm text-[#627D98]">
            Dispatch logs, duplicate confirmations, and fallback alerts will appear here.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {events.slice(0, 15).map((evt) => (
              <div key={evt.id} className="py-3 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#102A43]">{evt.outcome}</p>
                  <p className="text-xs text-[#627D98] mt-0.5">
                    {evt.deviceLabel}
                    <span aria-hidden="true" className="mx-1.5">·</span>
                    <span>{evt.eventType.replace(/_/g, ' ')}</span>
                  </p>
                </div>
                <span className="font-mono text-xs text-[#627D98] tabular-nums shrink-0">
                  {formatUtcTimeInZone(evt.timestampUtc, profile.timezone)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
