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
export type MedicationChange = "NEW" | "DOSE_CHANGED" | "STOP_OLD_MED"
export type DischargeType = "STANDARD" | "LAMA"
export type ShowMeStatus =
  | "OBSERVED_SAFE"
  | "CORRECTED_AT_BEDSIDE"
  | "CAREGIVER_DEMO"
  | "NOT_REQUIRED"
export type ReceiptKind = "LIVE_REHEARSAL" | "EVALUATOR_DEMO" | "ASSISTED_FOLLOWUP"
export type ClipDisposition = "ATTACHED" | "DECLINED" | "DEVICE_UNAVAILABLE" | "SCRIPTED" | "ASSISTED"
export type Earcon = "MIC_LIVE" | "SLOT_RESULT" | "RECEIPT_SEALED"
export type ViewRole = "NURSE" | "PATIENT"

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
export interface BilingualNote {
  hi: string
  en: string
}
export type CustomRegimenRoute = "TABLET" | "DROPS" | "INHALER"
export type CustomRegimenTiming = "BEFORE_FOOD" | "AFTER_FOOD" | "BEDTIME"
export type CustomRegimenFrequency = 1 | 2 | 3
export type CustomRegimenDose = 0.5 | 1 | 2
export interface CustomRegimen {
  route: CustomRegimenRoute
  timing: CustomRegimenTiming
  frequencyPerDay: CustomRegimenFrequency
  doseUnits: CustomRegimenDose
}
export interface Template {
  templateId: TemplateId
  version: 1
  title: string
  titleHi?: string
  provenance: "SYNTHETIC_RECONSTRUCTION"
  order: string
  teachPrompt: string
  expected: Record<SlotId, string | null>
  repairPrompts: Record<SlotId, string>
  scenario: ScenarioRule
  reminderPrompt: string
  medicationChange?: MedicationChange
  stoppedMedicineNote?: BilingualNote
  redFlagWarning?: BilingualNote
  wardHelpline?: string
  followUpWindow?: BilingualNote
  requiresShowMeCheck?: boolean
  customRegimen?: CustomRegimen
}
export type DischargeCard = Template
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
  templateOverride?: Template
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
export interface CardSnapshot {
  titleHi?: string
  titleEn?: string
  medicationChange?: string
}
export interface CaseContext {
  caseId?: string
  nurseIdDemo?: string
  bedCaseLabel?: string
  treatingDoctorDemo?: string
  procedureNote?: string
  admissionDate?: string
  dischargeDate?: string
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
  dischargeType?: DischargeType
  lamaRisksExplained?: boolean
  showMeStatus?: ShowMeStatus
  cardSnapshot?: CardSnapshot
  caseContext?: CaseContext
}
export type TeachBackReceipt = ReceiptPayload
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
