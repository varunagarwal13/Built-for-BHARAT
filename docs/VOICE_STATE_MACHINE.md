# Voice state machine

**File 5 of 8.** One rehearsal has one respondent, one versioned card and one active question. A submitted answer produces a `Turn`. A separate human gesture authorizes a durable record. A script can demonstrate these steps with the microphone disconnected.

## Source of truth

Import domain types from `src/domain/contracts.ts` as specified in DATA_SCHEMA.md. Use `MedicalParser` for `parseMedicalTeachBack`. A `Seed` supplies each `Template`, `ScenarioRule`, `Lexeme`, `Preset` and `ScriptTurn`. A `ParseInput` becomes a `ParseResult` whose `SlotFinding` and `Evidence` values point into raw text using `Span`. A `Repair` links back to a `Turn`. A `HumanReview` and optional `ClipMeta` belong to the `ReceiptPayload`. Dexie writes the resulting `SessionRecord` and optional `AudioBlobRecord` together. The byte-exact declaration snapshot at the end is a drift check, not a second source module.

## Legal frame and state pairs

| FrameId | Route | VoiceState |
|---|---|---|
| F1 | / | setup |
| F2 | /console | setup |
| F3 | /prepare | setup |
| F4 | /teach-back | a_ready, a_listening, a_review, a_repair |
| F5 | /scenario | b_ready, b_listening, b_review, mic_release, clip_ready, clip_recording, clip_encoding, clip_review |
| F6 | /review | nurse_review, assisted_review, committing |
| F7 | /receipt/:sessionId | closed |

The 17 names in this table are exhaustive. Pending device permission, prompt playback, stopping a recognizer, paused segments, an open dialog and a failed save are transient facts in the current state. They never become new VoiceState values or receipt fields.

## Dispatch and ownership

Serialize reducer dispatch. Before starting asynchronous work, reserve its owner synchronously and capture the session ID, revision, stage and a monotonically increasing operation token. Check all four on every callback. A retired callback may free its own resources, but cannot write a turn, set a gate, navigate or affect the new owner's resources. React effects may attach and clean up listeners. Starting input and approving a record require explicit interactions.

One controller arbitrates recognition, TTS/earcons, recording and preview. Keep the user's raw words through script switching. Order finals by recognition run and result index, replacing the same index only within the same run. Keep the final strings intact and join distinct segments with a single space. Partial hypotheses are visual only. Compare available final alternatives for material differences in dose, frequency, negation or action. Set `quality` to `UNRELIABLE` on disagreement. Missing finals give `NO_FINAL`. A tap on “Jawab poora” consumes a snapshot once. No receipt stores interim transcripts.

The revision starts at 1. Turn sequence starts at 1 and increases across revisions. `acceptedA` and `acceptedB` are sequence references. The active question and source must match at parse entry and again before applying its result. Never accept an outcome supplied by a preset, an URL, a view component or an audio callback.

## Transition table

An unlisted input has no effect on the state, mic, evidence or storage. Actions in bold are human controls. A callback row describes a completion of an already authorized operation.

| From | Input and guard | To and effects |
|---|---|---|
| F1/setup | **Start teach-back** or **Try a Recorded Request** | F2/setup with the corresponding list. Dictionary dialog stays on F1. |
| F2/setup | Choose a card or an input-only preset | F3/setup. Bind the selected template/version and optional presetId. Fresh ID, blank speaker selection, no consent, no turns. |
| F3/setup | **Start practice** with SpeakerTag chosen and locale set | LIVE needs explicit speechConsent, secure context and recognition support. EVALUATOR needs its bound preset. F4/a_ready. Setup itself never opens the mic. |
| a_ready or b_ready | **Sawaal sunein** in a free output slot | Same state. Speak only the current prompt. On end return output control. A cancelled or hung TTS engine cannot turn on the mic. |
| a_ready or b_ready | **Bolna shuru karein** or **Aur bolna hai** in LIVE | Reserve input, check quiet output and release of any previous ASR run, then start recognition with the specified locale. Enter a_listening or b_listening, respectively. Failed acquisition returns to the corresponding ready state with retry/help. |
| a_listening or b_listening | Interim/final event | Same state. Buffer final segments only. No parse, dose display or navigation. At 12 seconds of quiet offer more time/help. At 30 seconds stop the capture segment and preserve finals. |
| a_listening or b_listening | **Rokein** or natural ASR end | Stop once if still active. On the matching end return to a_ready or b_ready with all final segments. **Aur bolna hai** adds to this unsubmitted answer. |
| a_listening, a_ready, b_listening or b_ready | **Jawab poora** in LIVE | Freeze submission intent, drain the matching run through its end, then submit once. For a run already ended use its latch. Empty finals yield UNCLEAR. A missing end after 2 seconds is a device failure. Return to the relevant ready state with no accepted turn from that operation. |
| a_ready or b_ready | **Run sample answer** in EVALUATOR | Take the ScriptTurn for precisely this stage and preset. Use a local voice if available. End, error, skip or an 8-second playback watchdog consumes the same single-use token. Submit the fixed raw string and quality. Recognition and getUserMedia remain unused. |
| A submitted | Matching snapshot and current revision | Parse, append Turn with stage A, enter a_review. READY sets acceptedA to seq. Other outcomes leave acceptedA null. Always clear acceptedB and invalidate any previous clip or review checks. Show its result only after submission. |
| a_review | **Agla sawaal** with acceptedA from A/READY | F5/b_ready with a fresh empty buffer and exactly the template's scenario prompt. The A answer cannot be replayed into B. |
| B submitted | Current acceptedA, matching respondent/source and revision | Parse independently, append Turn with stage B, enter b_review. GREEN with scenario PASS sets acceptedB. All other results leave acceptedB null. A passed scenario still needs human review. |
| a_review or b_review | **Dobara samjhaayein** after a blocked result, with repair attempts available | F4/a_repair. Write Repair with the triggering afterSeq, the new revision and its targeted prompt. Invalidate both gates, draft audio, consent to store that audio, and all human review checks. |
| a_repair | **Phir se batayein** after the nurse has explained the target | F4/a_ready with clean buffers. Use the broad teachPrompt again. The targeted exchange is teaching, and cannot count as the new full answer. |
| b_review | **Prepare reminder**, LIVE, A and B both eligible | F5/mic_release. Check the most recent ASR end and the ≥250 ms hardware interval. A validated earlier end can satisfy the interval. No getUserMedia yet. |
| mic_release | Confirmed release and current token | F5/clip_ready. Show the recording consent and reminderPrompt. A release error stays in mic_release with retry of the actual latch, omission and help. A timeout never stands in for end. |
| b_review | **Review demo**, EVALUATOR with current A and B | F6/nurse_review with SCRIPTED, null clip, both consents false and both human checks initially false. No simulated voice Blob. |
| clip_ready | **Record five seconds** in LIVE after release | Reserve the recorder and request one stream. While permission/start is pending stay in clip_ready and expose cancel. Arm handlers before calling start(). At the recorder's start event enter clip_recording and start the 5,000 ms clock. A late grant after cancellation immediately stops its tracks. |
| clip_recording | Five seconds since start event | Request stop once. Enter clip_encoding. Collect nonempty chunks through final dataavailable and stop. Release tracks and decode complete bytes. No ASR, TTS or audible mic monitoring. |
| clip_encoding | Current, complete take passes File 3 audio and WAV checks | F5/clip_review, draft WAV available for playback. Decode failure, early track loss, invalid duration, silence or persistent saturation → clip_ready with reason and retry/omit. |
| clip_ready, clip_recording or clip_encoding | **Cancel recording**, route departure or hidden tab during acquisition/capture/encoding | Retire token, discard bytes, stop any granted tracks, reset clipConsent. Explicit cancel → clip_ready. Navigation proceeds only through the exit rules below. |
| clip_review | **Play clip**, **Stop playback**, **Record again**, or **Use this clip** | Play/stop stays. Retake → clip_ready, retire old Blob URL and review flags. Use → F6/nurse_review only after an uninterrupted end-to-end listen of this exact WAV. Set ATTACHED and bind the clip to the same speaker. |
| mic_release, clip_ready or clip_review | **Continue without clip** → **Decline recording** or **Device unavailable** | F6/nurse_review with DECLINED or DEVICE_UNAVAILABLE, clip null, clipConsent false. **Go back** returns to safe F5 preparation; a failed release must still meet its guard before recording. |
| nurse_review | **Re-teach** before commit | F4/a_repair with new revision. Retain history and create a Repair; clear both references, previous draft clip and human checks. |
| F3/setup after speaker selection or any F4/F5 question/clip state or nurse_review | **Nurse help**, including a hardware failure | Retire input/output, preserve completed turn sources and preset origin, drop audio and both references. F6/assisted_review in ASSISTED. Never create a synthetic transcript for the conversation. |
| nurse_review | **Approve & Seal** with the current eligible review | F6/committing. Freeze one payload, timestamp and consented Blob. A second tap cannot start another write. |
| assisted_review | One human tap on the chosen observed follow-up | F6/committing with ASSISTED_FOLLOWUP. No verified flags, accepted references or audio. Storage failure returns to the assisted panel. |
| committing | Transaction commits and verified readback succeeds | F7/closed with exact SessionRecord. A LIVE_REHEARSAL may show its human seal. EVALUATOR_DEMO and ASSISTED_FOLLOWUP have distinct wording. Sound the seal cue only for an approved receipt. |
| committing | Transaction aborts, readback fails or an existing ID conflicts | F6/nurse_review or F6/assisted_review according to kind. Keep a frozen attempt for retry, label indeterminate readback explicitly. **Retry save** checks the stored ID and digest, then reuses the exact commit. **Return to review** unlocks controls; an existing different record cannot be overwritten. |
| closed | **Verify again**, export or replay | F7/closed. Recompute the payload and clip digests, disable WAV/playback on mismatch. **New rehearsal** → F2/setup, **Home** → F1/setup. |

A repair cycle starts with re-teaching and ends when its new full A fails or its new A passes but B fails. Count each cycle once. The initial unsuccessful answer precedes cycle one. After cycle two fails, route to assisted_review with both acceptance references cleared; the counselor still decides whether and what to save. Choose the target in order of a conflicting slot, ambiguous slot, missing required slot, then whole_answer. Within a tie use dose_qty, timing_food, prohibition_or_redflag, frequency. Use scenario for a B failure; use whole_answer for courtesy-only or unusable A. Log the actual targeted prompt. Keep earlier prompts and observed answers visible at F6.

## Ownership during failures

- Arm the recognizer's end latch **before** start(). Stop once, observe the corresponding end, and allow ≥250 ms from its timestamp before any recorder acquisition. If natural end happened earlier, reuse that timestamp. No meter may call getUserMedia during ASR. NotReadableError still requires releasing resources and offering retry/omission.
- Gate output as well as input. TTS, replay and synthesized earcons release the output slot and drain for 250 ms before input. If a prompt has no trustworthy completion after cancellation, keep capture off. A text-only evaluator can proceed. A retired synthesis completion cannot submit a second answer.
- Reuse the recorder's single stream for AnalyserNode, without an audible destination. Track stop, exception, tab hide and late permissions all have one idempotent cleanup path. A failed capture preserves passed A/B and offers a retake or a documented omission.
- A denied mic in A/B offers retry, a new evaluator rehearsal, or counselor follow-up. Changing speaker, locale, template or switching to another preset discards the old draft and starts a new ID. Browser Back and a direct route run the same guards as the buttons. Refresh clears unsaved state. A receipt deep link must read and verify the stored record.
- F3–F6 exit confirmation silences all active resources immediately. **Keep practicing** restores the safe idle question or clip preparation; an interrupted take is discarded. **Discard rehearsal** → F2. Block departure while the commit resolves. Never restore a listening or recording owner from URL or persistence.

## Human decision and readback

Check the following predicates in the reducer and again immediately before constructing the payload. No result animation, earcon, elapsed-time callback or route mount can dispatch approval.

| ReceiptKind | Required human intent and current evidence |
|---|---|
| LIVE_REHEARSAL | LIVE, explicit speechConsent, same speaker/card/revision, acceptedA then acceptedB in source LIVE with A/READY and B/GREEN/PASS and no superseding turn. NURSE_REHEARSAL, checkedAnswers true, followUp null. ATTACHED requires clipConsent, same-speaker ClipMeta, completed listen and checkedClip true. DECLINED or DEVICE_UNAVAILABLE requires null clip, clipConsent false and checkedClip false. |
| EVALUATOR_DEMO | EVALUATOR, valid presetId bound to this template, source EVALUATOR for both current gates in order, DEMO_REVIEWER, checkedAnswers true, checkedClip false, followUp null. SCRIPTED, null clip, both consents false. |
| ASSISTED_FOLLOWUP | ASSISTED, COUNSELOR, one of REEXPLAINED / CAREGIVER_HELP / FURTHER_COUNSELING, checkedAnswers and checkedClip false, acceptedA and acceptedB null, ASSISTED disposition, null clip and clipConsent false. Preserve earlier speechConsent and presetId where applicable. |

Use the human action time for review.at and createdAt. Hash the canonical payload and optional WAV outside the Dexie transaction. Add both records atomically. An identical retry verifies existing bytes; a different record under the same ID is a conflict. A failed readback can leave a written record. Reconcile that ID before attempting a second write. Make a new rehearsal for changed evidence after a successful write. The app only claims a local content-integrity check.

## Earcons

| Earcon | Trigger and suppression |
|---|---|
| MIC_LIVE | 600 Hz for 65 ms before capture. Wait for the cue and quiet gap, then arm input. Use the visual “Listening” status once the input actually starts. |
| SLOT_RESULT | After ASR end and final parsing, two 65 ms tones: 400→300 Hz for repair or 500→650 Hz for a match. Display the written result. Suppress during acquired input/output. |
| RECEIPT_SEALED | 520→660→780 Hz, 55 ms each, after successful approved readback; assisted follow-up uses text confirmation. |

Use an 8 ms gain envelope and peak gain 0.05. Audio blocked by autoplay or muted by the user leaves every control and status usable.

## Frozen TypeScript declaration snapshot

Compare this block with the first TypeScript block in DATA_SCHEMA.md before building. Import the single domain module in the application.

```ts
export type FrameId = "F1" | "F2" | "F3" | "F4" | "F5" | "F6" | "F7"
export type VoiceState =
  | "setup" | "a_ready" | "a_listening" | "a_review" | "a_repair"
  | "b_ready" | "b_listening" | "b_review" | "mic_release"
  | "clip_ready" | "clip_recording" | "clip_encoding" | "clip_review"
  | "nurse_review" | "assisted_review" | "committing" | "closed"
export type Mode = "LIVE" | "EVALUATOR" | "ASSISTED"
export type SpeakerTag = "Elder Self" | "Caregiver Co-Verified"
export type Locale = "hi-IN" | "en-IN"
export type Stage = "A" | "B"
export type TemplateId = "morning_tablet" | "eye_drop" | "maternity_label"
export type PresetId = "politeness" | "dose_conflict" | "negation_trap" | "full_pass" | "noisy"
export type CoreSlot = "dose_qty" | "timing_food" | "prohibition_or_redflag"
export type SlotId = CoreSlot | "frequency"
export type SlotState = "MATCH" | "MISSING" | "CONFLICT" | "AMBIGUOUS" | "NA"
export type Quality = "USABLE" | "NO_FINAL" | "UNRELIABLE"
export type Outcome = "RED" | "AMBER" | "UNCLEAR" | "READY" | "GREEN"
export type Politeness = "NONE" | "ONLY" | "WITH_CONTENT"
export type Polarity = "AFFIRMED" | "NEGATED" | "AMBIGUOUS"
export type ScenarioStatus = "NA" | "PASS" | "REPAIR" | "UNCLEAR"
export type Reason =
  | "NO_SIGNAL" | "POLITENESS_ONLY" | "CONTRADICTION" | "AMBIGUITY"
  | "SLOT_GAP" | "SCENARIO_GAP" | "SCENARIO_CONFLICT" | "COMPLETE"
export type Action =
  | "DECLINE_NOW" | "TAKE_NOW" | "WAIT" | "ASK_NURSE"
  | "DECLINE_RINSE" | "RINSE_EYE" | "HOLD_UNIDENTIFIED" | "TAKE_UNIDENTIFIED"
export type FollowUp = "REEXPLAINED" | "CAREGIVER_HELP" | "FURTHER_COUNSELING"
export type ReceiptKind = "LIVE_REHEARSAL" | "EVALUATOR_DEMO" | "ASSISTED_FOLLOWUP"
export type ClipDisposition = "ATTACHED" | "DECLINED" | "DEVICE_UNAVAILABLE" | "SCRIPTED" | "ASSISTED"
export type Earcon = "MIC_LIVE" | "SLOT_RESULT" | "RECEIPT_SEALED"

export interface Lexeme {
  id: string
  roman: string
  devanagari: string
  aliases: string[]
}
export interface ScenarioRule {
  prompt: string
  requireGroups: Action[][]
  veto: Action[]
}
export interface Template {
  templateId: TemplateId
  version: 1
  title: string
  provenance: "SYNTHETIC_RECONSTRUCTION"
  order: string
  teachPrompt: string
  expected: Record<SlotId, string | null>
  repairPrompts: Record<SlotId, string>
  scenario: ScenarioRule
  reminderPrompt: string
}
export interface ScriptTurn {
  stage: Stage
  raw: string
  quality: Quality
}
export interface Preset {
  presetId: PresetId
  templateId: TemplateId
  title: string
  turns: ScriptTurn[]
}
export interface Seed {
  schemaVersion: 1
  dictionaryVersion: "d1"
  parserVersion: "p1"
  lexicon: Lexeme[]
  templates: Template[]
  presets: Preset[]
}
// Half-open UTF-16 offsets into the exact original raw string.
export type Span = [start: number, end: number]
export interface Evidence {
  span: Span
  concept: string
  polarity: Polarity
}
export interface SlotFinding {
  state: SlotState
  observed: string[]
  evidence: Evidence[]
}
export interface ParseInput {
  templateId: TemplateId
  stage: Stage
  raw: string
  quality: Quality
}
export interface ParseResult {
  outcome: Outcome
  reason: Reason
  coreScore: 0 | 1 | 2 | 3 | null
  politeness: Politeness
  slots: Record<SlotId, SlotFinding>
  scenario: ScenarioStatus
  actions: Action[]
  evidence: Evidence[]
}
export type MedicalParser = (input: ParseInput) => ParseResult
export interface Turn {
  seq: number
  revision: number
  at: string
  source: "LIVE" | "EVALUATOR"
  speaker: SpeakerTag
  prompt: string
  input: ParseInput
  result: ParseResult
}
export interface Repair {
  afterSeq: number
  revision: number
  target: SlotId | "scenario" | "whole_answer"
  prompt: string
}
export interface ClipMeta {
  sha256: string
  byteLength: number
  sampleRate: number
  durationMs: 5000
  mime: "audio/wav"
  speaker: SpeakerTag
}
export interface HumanReview {
  role: "NURSE_REHEARSAL" | "DEMO_REVIEWER" | "COUNSELOR"
  at: string
  checkedAnswers: boolean
  checkedClip: boolean
  followUp: FollowUp | null
}
export interface ReceiptPayload {
  schemaVersion: 1
  parserVersion: "p1"
  dictionaryVersion: "d1"
  sessionId: string
  createdAt: string
  kind: ReceiptKind
  mode: Mode
  presetId: PresetId | null
  locale: Locale
  speaker: SpeakerTag
  template: Template
  revision: number
  turns: Turn[]
  repairs: Repair[]
  acceptedA: number | null
  acceptedB: number | null
  speechConsent: boolean
  clipConsent: boolean
  clipDisposition: ClipDisposition
  clip: ClipMeta | null
  review: HumanReview
}
export interface SessionRecord {
  sessionId: string
  createdAt: string
  templateId: TemplateId
  kind: ReceiptKind
  payload: ReceiptPayload
  sha256: string
}
export interface AudioBlobRecord {
  sessionId: string
  sha256: string
  wav: Blob
}
```
