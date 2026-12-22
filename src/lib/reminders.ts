import {
  DoseLog,
  FOOD_SPOKEN,
  ReminderEventType,
  VoiceDevice,
  VoicePlatform,
} from '../types/medication';
import { formatClockTime12h } from './timezone';
import { LIMITS } from './validation';

export interface NotificationPayload {
  dose: DoseLog;
  eventType: 'pre_reminder' | 'followup';
  leadMinutes: number;
  privateMode: boolean;
  spokenPrompt: string;
}

export interface DispatchResult {
  channel: VoicePlatform;
  deviceLabel: string;
  eventType: ReminderEventType;
  ok: boolean;
  outcome: string;
  fallbackUsed: boolean;
  timestampUtc: string;
}

export function buildSpokenPrompt(
  dose: DoseLog,
  privateMode: boolean,
  eventType: 'pre_reminder' | 'followup' = 'pre_reminder',
  leadMinutes = 10
): string {
  if (privateMode) {
    if (eventType === 'followup') {
      return `Gentle reminder: you have an unconfirmed health reminder from ${formatClockTime12h(
        dose.scheduledLocalTime
      )}. Open DoseAnchor or confirm by voice when complete.`.slice(0, LIMITS.spokenPrompt);
    }
    return `You have a scheduled health reminder in ${leadMinutes} minutes. Say 'Mark reminder taken' when you're done.`.slice(
      0,
      LIMITS.spokenPrompt
    );
  }

  const foodPhrase = FOOD_SPOKEN[dose.foodInstruction] || 'as directed';
  if (eventType === 'followup') {
    return `Gentle reminder: you haven't confirmed your ${formatClockTime12h(
      dose.scheduledLocalTime
    )} ${dose.medicationName} (${dose.doseDisplay}) yet. Say 'Mark ${dose.medicationName} taken' when done.`.slice(
      0,
      LIMITS.spokenPrompt
    );
  }

  return `Time to take your medication in ${leadMinutes} minutes: ${dose.medicationName}, ${dose.doseDisplay}, ${foodPhrase}. Say 'Mark ${dose.medicationName} taken' when you're done.`.slice(
    0,
    LIMITS.spokenPrompt
  );
}

export interface NotificationAdapter {
  readonly platform: VoicePlatform;
  send(device: VoiceDevice, payload: NotificationPayload): Promise<DispatchResult>;
}

class AlexaAdapter implements NotificationAdapter {
  readonly platform: VoicePlatform = 'alexa';
  async send(device: VoiceDevice, payload: NotificationPayload): Promise<DispatchResult> {
    const timestampUtc = new Date().toISOString();
    if (device.simulateOffline) {
      return {
        channel: 'alexa',
        deviceLabel: device.deviceLabel,
        eventType: payload.eventType,
        ok: false,
        outcome: 'Speaker unreachable (simulated timeout) — triggering mobile push fallback.',
        fallbackUsed: false,
        timestampUtc,
      };
    }
    return {
      channel: 'alexa',
      deviceLabel: device.deviceLabel,
      eventType: payload.eventType,
      ok: true,
      outcome: `Sent via Alexa Reminders adapter (${device.privateModeOverride || payload.privateMode ? 'Private' : 'Standard'} mode).`,
      fallbackUsed: false,
      timestampUtc,
    };
  }
}

class GoogleGeminiAdapter implements NotificationAdapter {
  readonly platform: VoicePlatform = 'google_gemini';
  async send(device: VoiceDevice, payload: NotificationPayload): Promise<DispatchResult> {
    const timestampUtc = new Date().toISOString();
    if (device.simulateOffline) {
      return {
        channel: 'google_gemini',
        deviceLabel: device.deviceLabel,
        eventType: payload.eventType,
        ok: false,
        outcome: 'Google Home endpoint offline — triggering mobile push fallback.',
        fallbackUsed: false,
        timestampUtc,
      };
    }
    return {
      channel: 'google_gemini',
      deviceLabel: device.deviceLabel,
      eventType: payload.eventType,
      ok: true,
      outcome: `Sent via Google Home / Gemini adapter (${device.privateModeOverride || payload.privateMode ? 'Private' : 'Standard'} mode).`,
      fallbackUsed: false,
      timestampUtc,
    };
  }
}

class WebhookAdapter implements NotificationAdapter {
  readonly platform: VoicePlatform = 'webhook';
  async send(device: VoiceDevice, payload: NotificationPayload): Promise<DispatchResult> {
    const timestampUtc = new Date().toISOString();
    if (device.simulateOffline) {
      return {
        channel: 'webhook',
        deviceLabel: device.deviceLabel,
        eventType: payload.eventType,
        ok: false,
        outcome: 'Webhook returned 503 — triggering mobile push fallback.',
        fallbackUsed: false,
        timestampUtc,
      };
    }
    return {
      channel: 'webhook',
      deviceLabel: device.deviceLabel,
      eventType: payload.eventType,
      ok: true,
      outcome: `Dispatched JSON payload to ${device.externalId || 'Home Assistant'} webhook.`,
      fallbackUsed: false,
      timestampUtc,
    };
  }
}

class PushAdapter implements NotificationAdapter {
  readonly platform: VoicePlatform = 'push';
  async send(device: VoiceDevice, payload: NotificationPayload): Promise<DispatchResult> {
    const timestampUtc = new Date().toISOString();
    let outcome = 'Delivered in-app & push notification.';
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification('DoseAnchor Reminder', { body: payload.spokenPrompt });
        outcome = 'Delivered browser push notification.';
      } catch {
        outcome = 'Delivered in-app notification (browser push unavailable).';
      }
    }
    return {
      channel: 'push',
      deviceLabel: device.deviceLabel || 'Mobile / Browser Fallback',
      eventType: payload.eventType,
      ok: true,
      outcome,
      fallbackUsed: false,
      timestampUtc,
    };
  }
}

export class NotificationDispatcher {
  private readonly adapters: Record<VoicePlatform, NotificationAdapter> = {
    alexa: new AlexaAdapter(),
    google_gemini: new GoogleGeminiAdapter(),
    webhook: new WebhookAdapter(),
    push: new PushAdapter(),
  };

  async dispatch(
    devices: VoiceDevice[],
    dose: DoseLog,
    options: {
      eventType: 'pre_reminder' | 'followup';
      leadMinutes: number;
      globalPrivateMode: boolean;
    }
  ): Promise<DispatchResult[]> {
    const enabledDevices = devices.filter((d) => d.isEnabled);
    const results: DispatchResult[] = [];
    let anySpeakerFailed = false;
    let pushDelivered = false;

    for (const device of enabledDevices) {
      const effectivePrivate = options.globalPrivateMode || device.privateModeOverride;
      const prompt = buildSpokenPrompt(dose, effectivePrivate, options.eventType, options.leadMinutes);
      const adapter = this.adapters[device.platform];
      const res = await adapter.send(device, {
        dose,
        eventType: options.eventType,
        leadMinutes: options.leadMinutes,
        privateMode: effectivePrivate,
        spokenPrompt: prompt,
      });
      results.push(res);
      if (device.platform === 'push' && res.ok) pushDelivered = true;
      if (!res.ok) anySpeakerFailed = true;
    }

    // Fallback guarantee: never silently drop a reminder if no device succeeded or any smart speaker failed.
    if ((!pushDelivered && anySpeakerFailed) || enabledDevices.length === 0) {
      const fallbackPrompt = buildSpokenPrompt(
        dose,
        options.globalPrivateMode,
        options.eventType,
        options.leadMinutes
      );
      const fallbackRes = await this.adapters.push.send(
        {
          id: 'fallback_push',
          ownerId: dose.ownerId,
          platform: 'push',
          deviceLabel: 'Fallback Push Notification',
          externalId: 'apns-fcm-browser',
          isEnabled: true,
          simulateOffline: false,
          privateModeOverride: options.globalPrivateMode,
          lastDispatchedAt: '',
        },
        {
          dose,
          eventType: options.eventType,
          leadMinutes: options.leadMinutes,
          privateMode: options.globalPrivateMode,
          spokenPrompt: fallbackPrompt,
        }
      );
      results.push({
        ...fallbackRes,
        eventType: 'fallback_push',
        fallbackUsed: true,
        outcome: anySpeakerFailed
          ? 'Automatic fallback activated after smart-home speaker timeout.'
          : 'Delivered via default push fallback (no smart speakers enabled).',
      });
    }

    return results;
  }
}

export const notificationDispatcher = new NotificationDispatcher();

export function speakPrompt(text: string): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.96;
    utterance.pitch = 1;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function stopSpeaking(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore cleanup errors
    }
  }
}

/**
 * Parses a natural spoken confirmation phrase (e.g. "Mark Levothyroxine taken", "Snooze 15m")
 * and matches it to the best active dose log.
 */
export function matchVoiceCommand(
  utterance: string,
  doses: DoseLog[]
): { intent: 'confirm' | 'snooze' | 'unknown'; targetDose: DoseLog | null } {
  const normalized = utterance.toLowerCase().trim();
  const isSnooze = normalized.includes('snooze') || normalized.includes('remind later') || normalized.includes('wait');
  const isConfirm =
    normalized.includes('taken') ||
    normalized.includes('took') ||
    normalized.includes('done') ||
    normalized.includes('confirm') ||
    normalized.includes('log');

  const intent: 'confirm' | 'snooze' | 'unknown' = isSnooze ? 'snooze' : isConfirm ? 'confirm' : 'unknown';

  const namedMatch = doses.find((d) =>
    normalized.includes(d.medicationName.toLowerCase().split(' ')[0])
  );
  if (namedMatch) return { intent, targetDose: namedMatch };

  const activeDue = doses.filter((d) => d.status === 'due');
  if (activeDue.length === 1) return { intent, targetDose: activeDue[0] };

  const nextUpcoming = doses.find((d) => d.status === 'upcoming');
  return { intent, targetDose: activeDue[0] || nextUpcoming || doses[0] || null };
}
