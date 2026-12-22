# Medication Intake Tracking System — Technical Specification (v1.0)

> **Medical Disclaimer:** This system is a **reminder and intake-tracking tool only**. It does not prescribe medication, diagnose conditions, provide medical advice, or replace a clinician's instructions. Users must always follow their healthcare provider's prescription and consult their doctor or pharmacist before starting, stopping, or changing any medication schedule.

---

## 1. Scope & Goals (MVP)

Design a reliable, low-friction medication tracking system for people managing chronic conditions (e.g., thyroid disorder, diabetes, hypertension) that:

1. Captures **conditions**, **medications** (name, dose, frequency), and **timing rules** (time-of-day anchors and food relations).
2. Generates a **daily tracking list** showing what is **Upcoming**, **Due**, **Taken**, and **Missed**.
3. Fires timely **smart-home voice reminders** (Alexa, Google Assistant/Gemini, or compatible smart speakers) shortly before each dose and accepts **voice or tap confirmation**.
4. Handles real-world edge cases: timezone changes, schedule edits, duplicate confirmations, missed-dose escalation, and strict health-data privacy.

---

## 2. User Inputs & Time Anchor Mapping

### 2.1 Inputs

* **Condition:** Name (e.g., `Hypothyroidism`, `Type 2 Diabetes`), optional notes.
* **Medication:** Linked condition(s), name (e.g., `Levothyroxine`), dose + unit (e.g., `50 mcg`), frequency (e.g., `daily`, `twice daily`, specific weekdays).
* **Timing:**
  * **Time-of-day anchor:** `early_morning`, `morning`, `afternoon`, `evening`, `night`, `before_bed` (user-configurable local clock times).
  * **Food relation:** `before_food` (e.g., 30–60 min prior), `with_food`, `after_food`, `empty_stomach`, or `anytime`.

### 2.2 Default Anchor Times (Editable per User)

| Anchor | Default Local Time | Example Use Case |
| :--- | :--- | :--- |
| `early_morning` | `06:30` | Thyroid medication on an empty stomach |
| `morning` | `08:30` | Post-breakfast diabetes medication |
| `afternoon` | `13:30` | Midday dose with lunch |
| `evening` | `18:30` | Pre-dinner medication |
| `night` | `21:00` | Post-dinner dose |
| `before_bed` | `22:30` | Basal insulin or bedtime statin |

---

## 3. Data Model

Designed for PostgreSQL (or any relational store) using UUID primary keys, UTC timestamps for events, and explicit IANA timezones for scheduling.

### 3.1 Core Entities

```sql
-- User profile and preferences
users (
  id                  UUID PRIMARY KEY,
  email               TEXT UNIQUE NOT NULL,
  timezone            TEXT NOT NULL,          -- IANA format, e.g. 'Asia/Kolkata'
  anchor_times_json   JSONB NOT NULL,         -- {"early_morning":"06:30", ...}
  reminder_lead_min   INT DEFAULT 10,         -- Fire reminder N min before dose
  snooze_interval_min INT DEFAULT 15,         -- Follow-up interval if unconfirmed
  max_followups       INT DEFAULT 2,          -- Follow-up attempts before marking missed
  consent_accepted_at TIMESTAMPTZ,            -- Explicit health-data & voice consent
  disclaimer_ack_at   TIMESTAMPTZ             -- Medical disclaimer acknowledgment
)

-- Chronic conditions managed by the user
conditions (
  id          UUID PRIMARY KEY,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  notes       TEXT,
  is_active   BOOLEAN DEFAULT TRUE,
  created_at  TIMESTAMPTZ DEFAULT NOW()
)

-- Medication definitions (versioned via effective dates on edits)
medications (
  id              UUID PRIMARY KEY,
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  condition_id    UUID REFERENCES conditions(id) ON DELETE SET NULL,
  name            TEXT NOT NULL,
  dose_amount     TEXT NOT NULL,              -- e.g. '50', '500'
  dose_unit       TEXT NOT NULL,              -- e.g. 'mcg', 'mg', 'units'
  frequency_type  TEXT NOT NULL,              -- 'daily' | 'weekly_days'
  days_of_week    INT[],                      -- 1=Mon..7=Sun (for weekly_days)
  is_active       BOOLEAN DEFAULT TRUE,
  effective_from  DATE NOT NULL,
  effective_until DATE,                       -- Set when replaced by an edit
  created_at      TIMESTAMPTZ DEFAULT NOW()
)

-- Scheduled timing rules per medication (supports multiple doses/day)
medication_schedules (
  id               UUID PRIMARY KEY,
  medication_id    UUID NOT NULL REFERENCES medications(id) ON DELETE CASCADE,
  time_anchor      TEXT NOT NULL,             -- 'early_morning' | 'morning' | 'night' | 'before_bed' | ...
  override_time    TIME,                      -- Optional exact HH:MM overriding anchor
  food_instruction TEXT NOT NULL,             -- 'before_food' | 'with_food' | 'after_food' | 'empty_stomach' | 'anytime'
  lead_minutes     INT                        -- Optional per-dose reminder lead override
)

-- Concrete daily dose instances (source of truth for tracking & idempotency)
dose_logs (
  id                  UUID PRIMARY KEY,
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  medication_id       UUID NOT NULL REFERENCES medications(id),
  schedule_id         UUID NOT NULL REFERENCES medication_schedules(id),
  local_date          DATE NOT NULL,          -- Date in user's timezone
  scheduled_at_utc    TIMESTAMPTZ NOT NULL,   -- Computed UTC trigger timestamp
  timezone_at_gen     TEXT NOT NULL,          -- IANA tz used when generated
  status              TEXT NOT NULL,          -- 'upcoming' | 'due' | 'taken' | 'skipped' | 'missed'
  action_at_utc       TIMESTAMPTZ,            -- When user confirmed or skipped
  action_source       TEXT,                   -- 'app_tap' | 'alexa' | 'google_gemini' | 'system_timeout'
  followup_count      INT DEFAULT 0,
  idempotency_key     TEXT UNIQUE NOT NULL,   -- '{schedule_id}:{local_date}:{scheduled_at_utc}'
  UNIQUE (schedule_id, local_date)
)

-- Linked smart-home endpoints
voice_devices (
  id              UUID PRIMARY KEY,
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform        TEXT NOT NULL,              -- 'alexa' | 'google_gemini' | 'webhook'
  device_label    TEXT NOT NULL,              -- e.g. 'Kitchen Speaker'
  external_id     TEXT NOT NULL,
  oauth_token_enc BYTEA NOT NULL,             -- Encrypted at rest
  is_enabled      BOOLEAN DEFAULT TRUE
)
```

---

## 4. Daily Tracking View (UI Specification)

The daily view is organized chronologically by time anchor so the user can scan the day in under 3 seconds.

### 4.1 Visual States & Actions

| Status | Badge / Color | Condition | Primary Actions |
| :--- | :--- | :--- | :--- |
| **Upcoming** | Neutral gray | Current time < `scheduled_at - lead_min` | `Take early`, `Skip` |
| **Due** | Amber / highlight | Within reminder window or awaiting follow-up | `Mark Taken`, `Snooze 15m`, `Skip` |
| **Taken** | Green checkmark | Confirmed by user (app or voice) | `Undo` (within 30 min window) |
| **Missed** | Red outline | Unconfirmed after `max_followups` + grace period | `Mark Taken Late`, `Add Note` |
| **Skipped** | Muted blue-gray | Explicitly skipped by user | `Undo` |

### 4.2 Daily Card Layout (Minimal Fields)

Each row in the daily list displays:

* **Time** (local, e.g., `06:30 AM`)
* **Medication & Dose** (e.g., `Levothyroxine 50 mcg`)
* **Condition Tag** (e.g., `Thyroid`)
* **Food Instruction Chip** (e.g., `Before food · Empty stomach`)
* **Status & One-Tap Toggle** (`Take` / `Taken at 6:34 AM via Alexa`)

A compact top summary bar shows: **`Taken: 2 / 4` · `Due: 1` · `Missed: 0`**.

---

## 5. Reminder Logic & Escalation Workflow

### 5.1 Daily Generation

* A scheduled job runs at `00:05` in each user's local timezone (and immediately on medication creation/edit) to materialize `dose_logs` for the next 24–48 hours using `INSERT ... ON CONFLICT (schedule_id, local_date) DO NOTHING`.

### 5.2 Reminder State Machine

1. **Pre-Reminder Trigger (`scheduled_at - reminder_lead_min`):**
   * Job scheduler transitions dose `upcoming → due` and dispatches notification to the app (push) and enabled `voice_devices`.
   * **Spoken Prompt Example:**

     > *"Time to take your morning medication in 10 minutes: Levothyroxine, 50 micrograms, on an empty stomach before eating. Say 'Mark Levothyroxine taken' when you're done."*
2. **User Confirmation:**
   * **By Voice:** Assistant sends intent payload with `dose_log_id` (or matches the single active `due` dose) + `idempotency_key` to `POST /v1/doses/{id}/confirm`.
   * **By App Tap:** Client calls the same endpoint with `action_source: "app_tap"`.
   * **Result:** Dose moves to `taken`, pending follow-up jobs are immediately cancelled.
3. **Unconfirmed / Follow-Up Loop:**
   * If still `due` after `snooze_interval_min` (default `15 min`) and `followup_count < max_followups` (default `2`):
     * Increment `followup_count` and send a follow-up prompt (e.g., *"Gentle reminder: you haven't confirmed your 6:30 AM Levothyroxine yet."*).
   * If still unconfirmed after the final follow-up window expires (e.g., 60 min past `scheduled_at` with no response):
     * Transition status `due → missed`, record `action_source: "system_timeout"`, and surface it in the Daily Tracking View and optional end-of-day summary.

---

## 6. Smart-Home & Voice Assistant Integration

### 6.1 Integration Architecture

Use an **adapter pattern** behind a unified `NotificationDispatcher` interface so new appliances can be added without changing reminder logic.

```
[Reminder Scheduler]
        │
        ▼
[NotificationDispatcher]
   ├── AlexaAdapter         (Alexa Proactive Events / Reminders API + Custom Skill)
   ├── GoogleGeminiAdapter  (Google Home / Assistant Routines & App Actions / SDK)
   ├── PushAdapter          (APNs / FCM mobile fallback)
   └── WebhookAdapter       (Home Assistant / MQTT / smart lights or displays)
```

### 6.2 Platform Specifics

* **Amazon Alexa:**
  * Account linking via OAuth 2.0.
  * **Outbound:** Create time-anchored alerts using the **Alexa Reminders API** (or Proactive Events).
  * **Inbound:** Custom Alexa Skill intent (`ConfirmDoseIntent`, `SnoozeDoseIntent`) calls the backend webhook with the user's linked token and medication name/slot.
* **Google Gemini / Google Home:**
  * OAuth 2.0 account linking with Google Home / Assistant extension.
  * **Outbound:** Trigger push broadcast/reminder to designated home speakers or mobile Gemini surface.
  * **Inbound:** Voice intent routed to `POST /v1/integrations/google/webhook` to confirm or snooze the active dose.
* **Fallback Guarantee:**
  * If a smart-home API returns a timeout/5xx or the user's speaker is offline, automatically fall back to mobile push notification (APNs/FCM) so a dose reminder is never silently dropped.

---

## 7. Reliability & Edge-Case Decisions

### 7.1 Timezone Handling & Travel

* Store all event timestamps (`scheduled_at_utc`, `action_at_utc`) in **UTC**, and store each user's **IANA timezone** (e.g., `Asia/Kolkata`, `America/New_York`).
* When the app detects a timezone change:
  * Prompt the user: *"You're now in \[Zone\]. Keep your medication times anchored to local time, or keep your home schedule?"*
  * Recompute **only future** `upcoming` `dose_logs`; never retroactively alter past `taken` or `missed` logs.

### 7.2 Editing Medications Safely

* Never overwrite historical `medication` records in place.
* On edit (dose or timing change):
  * Set `effective_until = today` on the old version (preserving history accuracy).
  * Insert a new version with `effective_from = today` (or tomorrow if today's dose was already taken).
  * Cancel pending reminder jobs for replaced `upcoming` doses and regenerate from the new schedule.

### 7.3 Preventing Duplicate Logs (Idempotency)

* **Database constraint:** `UNIQUE (schedule_id, local_date)` on `dose_logs` ensures only one log exists per scheduled dose per day.
* **Atomic state transition:** Confirmation updates use a conditional write:

  ```sql
  UPDATE dose_logs
  SET status = 'taken', action_at_utc = NOW(), action_source = :source
  WHERE id = :dose_id AND status IN ('upcoming', 'due', 'missed')
  RETURNING *;
  ```
* **Duplicate response handling:** If the user taps the app *and* confirms on Alexa seconds later, the second request receives HTTP `200 OK` with `"already_taken": true` and a friendly message (*"Already logged at 6:34 AM via app"*), preventing double-counting or confusing errors.

---

## 8. Privacy, Security & Data Governance

Medication lists and chronic conditions are **sensitive health data** (treated under GDPR special category data, HIPAA-aligned safeguards, and India's DPDP Act principles).

* **Storage & Encryption:**
  * Data stored in a dedicated, encrypted relational database (AES-256 at rest) in a region compliant with user residency.
  * All API and smart-home webhook traffic enforced over **TLS 1.3**.
  * OAuth tokens for Alexa/Google stored separately and encrypted with envelope encryption (KMS).
* **Access Control:**
  * **Only the authenticated user** can view or modify their conditions, medications, and logs.
  * Smart-home adapters receive **minimal payload scope**: spoken medication name/instruction only when triggering a reminder; no full condition history is sent to third-party voice platforms unless explicitly enabled.
  * Support personnel have **zero default access** to raw health records (strict RBAC + audit logs for any consented support action).
* **User Consent (Required Before Activation):**
  1. **Health Data Processing Consent:** Explicit opt-in to store condition and medication data for scheduling and history.
  2. **Smart-Home Voice Disclosure:** Explicit opt-in acknowledging that spoken reminders announce medication names aloud on shared home speakers (with an option to use **Private Mode**, e.g., *"You have a scheduled health reminder"* instead of reading the drug name).
  3. **Data Rights:** One-click export (JSON/CSV) and permanent account/data deletion (`DELETE /v1/account`).

---

## 9. Medical Disclaimer (Required UI Placement)

Display the following notice during **onboarding** (requiring acknowledgment) and persistently in **Settings / About**:

> **Important:** This application only helps you remember and track medications based on the schedule you enter. It does **not** provide medical advice, verify drug interactions, or replace a doctor's prescription. Always consult your physician or pharmacist before making any changes to your medication, dosage, or timing. If you miss a dose and are unsure what to do, contact your healthcare provider or follow your medication's official patient leaflet.