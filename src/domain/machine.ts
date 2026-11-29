import type {
  AudioBlobRecord,
  CardSnapshot,
  CaseContext,
  ClipDisposition,
  ClipMeta,
  DischargeType,
  FollowUp,
  FrameId,
  Locale,
  Mode,
  ParseInput,
  ParseResult,
  Preset,
  PresetId,
  Quality,
  ReceiptKind,
  ReceiptPayload,
  Repair,
  SessionRecord,
  ShowMeStatus,
  SlotId,
  SpeakerTag,
  Stage,
  Template,
  TemplateId,
  Turn,
  ViewRole,
  VoiceState,
} from "./contracts"

export const LEGAL_FRAME_STATES: Record<FrameId, readonly VoiceState[]> = {
  F1: ["setup"],
  F2: ["setup"],
  F3: ["setup"],
  F4: ["a_ready", "a_listening", "a_review", "a_repair"],
  F5: [
    "b_ready",
    "b_listening",
    "b_review",
    "mic_release",
    "clip_ready",
    "clip_recording",
    "clip_encoding",
    "clip_review",
  ],
  F6: ["nurse_review", "assisted_review", "committing"],
  F7: ["closed"],
}

export const MAX_REPAIR_CYCLES = 2
const SLOT_PRIORITY: readonly SlotId[] = [
  "dose_qty",
  "timing_food",
  "prohibition_or_redflag",
  "frequency",
]
const HEX32_RE = /^[0-9a-f]{32}$/
const LOCAL_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
export const NURSE_ID_STORAGE_KEY = "samajh_nurse_id_demo_v1"

/** Return local calendar date formatted as YYYY-MM-DD (IST-safe across UTC midnight). */
export function getLocalIsoDate(now = new Date()): string {
  const year = String(now.getFullYear()).padStart(4, "0")
  const month = String(now.getMonth() + 1).padStart(2, "0")
  const day = String(now.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function stripControlChars(raw: string): string {
  let out = ""
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i)
    if (code >= 0x20 && code !== 0x7f) {
      out += raw[i]
    }
  }
  return out
}

function sanitizeBounded(raw: string | undefined, maxLen: number): string {
  if (!raw) return ""
  return stripControlChars(raw).slice(0, maxLen)
}

function loadPersistedNurseIdDemo(): string {
  try {
    const raw = globalThis.sessionStorage?.getItem(NURSE_ID_STORAGE_KEY) ?? ""
    return sanitizeBounded(raw, 24).trim()
  } catch {
    return ""
  }
}

function persistNurseIdDemo(value: string): void {
  try {
    const trimmed = sanitizeBounded(value, 24).trim()
    if (trimmed.length > 0) {
      globalThis.sessionStorage?.setItem(NURSE_ID_STORAGE_KEY, trimmed)
    } else {
      globalThis.sessionStorage?.removeItem(NURSE_ID_STORAGE_KEY)
    }
  } catch {
    // Ignore storage failures in sandboxed/private browsing contexts.
  }
}

export interface WardCaseHandoffInput {
  caseId: string
  bedCaseLabel: string
  treatingDoctorDemo: string
  procedureNote?: string
  admissionDate: string
  dischargeDate: string
  assignedTemplateId: TemplateId
}

function sanitizeCaseContextDraft(patch: Partial<CaseContext>): CaseContext {
  const out: CaseContext = {}
  if (patch.caseId !== undefined) out.caseId = sanitizeBounded(patch.caseId, 64)
  if (patch.bedCaseLabel !== undefined) out.bedCaseLabel = sanitizeBounded(patch.bedCaseLabel, 40)
  if (patch.treatingDoctorDemo !== undefined) {
    out.treatingDoctorDemo = sanitizeBounded(patch.treatingDoctorDemo, 40)
  }
  if (patch.procedureNote !== undefined) out.procedureNote = sanitizeBounded(patch.procedureNote, 60)
  if (patch.admissionDate !== undefined) {
    out.admissionDate = LOCAL_DATE_RE.test(patch.admissionDate) ? patch.admissionDate : ""
  }
  if (patch.dischargeDate !== undefined) {
    out.dischargeDate = LOCAL_DATE_RE.test(patch.dischargeDate) ? patch.dischargeDate : ""
  }
  return out
}

function resolveReceiptCaseContext(
  draft: CaseContext,
  nurseIdDemo: string
): CaseContext | undefined {
  const out: CaseContext = {}
  const caseId = sanitizeBounded(draft.caseId, 64).trim()
  if (caseId) out.caseId = caseId
  const nurseId = sanitizeBounded(nurseIdDemo, 24).trim()
  if (nurseId) out.nurseIdDemo = nurseId
  const bed = sanitizeBounded(draft.bedCaseLabel, 40).trim()
  if (bed) out.bedCaseLabel = bed
  const doc = sanitizeBounded(draft.treatingDoctorDemo, 40).trim()
  if (doc) out.treatingDoctorDemo = doc
  const proc = sanitizeBounded(draft.procedureNote, 60).trim()
  if (proc) out.procedureNote = proc
  if (draft.admissionDate && LOCAL_DATE_RE.test(draft.admissionDate)) {
    out.admissionDate = draft.admissionDate
  }
  if (draft.dischargeDate && LOCAL_DATE_RE.test(draft.dischargeDate)) {
    out.dischargeDate = draft.dischargeDate
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function caseContextMatches(a: CaseContext | undefined, b: CaseContext | undefined): boolean {
  const keys = [
    "caseId",
    "nurseIdDemo",
    "bedCaseLabel",
    "treatingDoctorDemo",
    "procedureNote",
    "admissionDate",
    "dischargeDate",
  ] as const
  for (const k of keys) {
    if ((a?.[k] ?? undefined) !== (b?.[k] ?? undefined)) return false
  }
  return true
}

export function isLegalFrameState(frame: FrameId, voiceState: VoiceState): boolean {
  return LEGAL_FRAME_STATES[frame].includes(voiceState)
}

/** Build a ParseInput scoped to the active session template (attaching templateOverride for customRegimen cards). */
export function buildSessionParseInput(
  template: Template,
  stage: Stage,
  raw: string,
  quality: Quality
): ParseInput {
  return template.customRegimen
    ? {
      templateId: template.templateId,
      stage,
      raw,
      quality,
      templateOverride: template,
    }
    : {
      templateId: template.templateId,
      stage,
      raw,
      quality,
    }
}

export interface DraftClip {
  meta: ClipMeta
  wav: Blob
}

export interface PreparedCommit {
  record: SessionRecord
  audio: AudioBlobRecord | null
}

export interface CommitError {
  message: string
  indeterminate: boolean
  conflict: boolean
}

export type VerificationStatus = "UNCHECKED" | "VERIFIED" | "FAILED" | "UNSUPPORTED"

export interface RehearsalState {
  frame: FrameId
  voiceState: VoiceState
  consoleTab: "LIVE" | "EVALUATOR"
  viewRole: ViewRole
  nurseIdDemo: string
  handoffTemplateId: TemplateId | null
  handoffTemplate: Template | null
  caseContext: CaseContext
  sessionId: string | null
  mode: Mode | null
  originMode: "LIVE" | "EVALUATOR" | null
  template: Template | null
  presetId: PresetId | null
  speaker: SpeakerTag | null
  locale: Locale
  speechConsent: boolean
  revision: number
  repairCycles: number
  turns: Turn[]
  repairs: Repair[]
  acceptedA: number | null
  acceptedB: number | null
  opToken: number
  activePromptPlayback: boolean
  promptToken: number | null
  activeInputToken: number | null
  activeReleaseToken: number | null
  activeRecorderToken: number | null
  activeCommitToken: number | null
  pendingSubmissionToken: number | null
  quietWarning: boolean
  segmentCapHit: boolean
  pausedSegments: string[]
  asrReleasedAt: number | null
  releaseError: string | null
  captureError: string | null
  clipConsent: boolean
  clipDisposition: ClipDisposition | null
  draftClip: DraftClip | null
  clipListenedEndToEnd: boolean
  checkedAnswers: boolean
  checkedClip: boolean
  dischargeType: DischargeType
  lamaRisksExplained: boolean
  showMeStatus: ShowMeStatus | undefined
  followUp: FollowUp | null
  preparedCommit: PreparedCommit | null
  commitError: CommitError | null
  sealedRecord: SessionRecord | null
  sealedAudio: AudioBlobRecord | null
  verificationStatus: VerificationStatus
  verificationReason: string | null
  notice: string | null
}

export type RehearsalAction =
  | { type: "GO_HOME" }
  | { type: "OPEN_CONSOLE"; tab?: "LIVE" | "EVALUATOR"; notice?: string | null }
  | { type: "SET_CONSOLE_TAB"; tab: "LIVE" | "EVALUATOR" }
  | { type: "SET_VIEW_ROLE"; viewRole: ViewRole }
  | { type: "SET_NURSE_ID_DEMO"; value: string }
  | {
      type: "HANDOFF_CASE_TO_PATIENT"
      wardCase: WardCaseHandoffInput
      template?: Template
      notice?: string | null
    }
  | {
      type: "START_CASE_IN_NURSE_DESK"
      wardCase: WardCaseHandoffInput
      template: Template
      sessionId: string
      notice?: string | null
    }
  | {
    type: "START_PATIENT_HANDOFF_REHEARSAL"
    template: Template
    sessionId: string
  }
  | { type: "UPDATE_CASE_CONTEXT"; patch: Partial<CaseContext> }
  | { type: "SELECT_TEMPLATE"; template: Template; sessionId: string }
  | { type: "SELECT_PRESET"; preset: Preset; template: Template; sessionId: string }
  | { type: "SET_SPEAKER"; speaker: SpeakerTag; sessionId?: string }
  | { type: "SET_LOCALE"; locale: Locale; sessionId?: string }
  | { type: "SET_SPEECH_CONSENT"; consented: boolean }
  | {
    type: "START_PRACTICE"
    capabilities?: { secureContext: boolean; speechRecognition: boolean }
  }
  | { type: "START_PROMPT_PLAYBACK"; token: number }
  | { type: "END_PROMPT_PLAYBACK"; token: number }
  | { type: "START_LISTENING"; token: number }
  | { type: "LISTENING_QUIET_TIMEOUT"; token: number }
  | { type: "LISTENING_SEGMENT_CAP"; token: number; finalsText: string }
  | {
    type: "ASR_SEGMENT_ENDED"
    token: number
    finalsText: string
    preservedText?: string
    endedAt?: number
    error?: string
  }
  | { type: "BEGIN_SUBMIT_STAGE"; token: number }
  | { type: "SUBMIT_FAILED_DEVICE"; token: number; message: string }
  | {
    type: "SUBMIT_TURN"
    token: number
    stage: Stage
    input: ParseInput
    result: ParseResult
    at: string
    asrEndedAt?: number
  }
  | { type: "ADVANCE_TO_STAGE_B" }
  | { type: "START_REPAIR" }
  | { type: "RESUME_AFTER_REPAIR" }
  | { type: "ENTER_MIC_RELEASE"; token: number }
  | { type: "MIC_RELEASE_SUCCEEDED"; token: number; releasedAt: number }
  | { type: "MIC_RELEASE_FAILED"; token: number; error: string }
  | { type: "REVIEW_DEMO" }
  | { type: "REQUEST_RECORDING"; token: number }
  | { type: "RECORDER_STARTED"; token: number }
  | { type: "RECORDER_STOPPING"; token: number }
  | { type: "RECORDER_ENCODED"; token: number; meta: ClipMeta; wav: Blob }
  | { type: "RECORDER_CANCELLED_OR_FAILED"; token: number; error?: string }
  | { type: "CLIP_PLAYBACK_ENDED"; sha256: string }
  | { type: "RETAKE_CLIP" }
  | { type: "USE_CLIP" }
  | { type: "OMIT_CLIP"; disposition: "DECLINED" | "DEVICE_UNAVAILABLE" }
  | { type: "ENTER_NURSE_HELP" }
  | { type: "SET_CHECKED_ANSWERS"; checked: boolean }
  | { type: "SET_CHECKED_CLIP"; checked: boolean }
  | { type: "SET_DISCHARGE_TYPE"; dischargeType: DischargeType }
  | { type: "SET_LAMA_RISKS_EXPLAINED"; checked: boolean }
  | { type: "SET_SHOW_ME_STATUS"; status: ShowMeStatus }
  | { type: "APPROVE_AND_SEAL"; token: number; prepared: PreparedCommit }
  | {
    type: "SELECT_ASSISTED_FOLLOWUP"
    token: number
    followUp: FollowUp
    prepared: PreparedCommit
  }
  | { type: "RETRY_COMMIT"; token: number }
  | { type: "RETURN_TO_REVIEW" }
  | {
    type: "COMMIT_SUCCEEDED"
    token: number
    record: SessionRecord
    audio: AudioBlobRecord | null
  }
  | { type: "COMMIT_FAILED"; token: number; error: CommitError }
  | {
    type: "OPEN_SAVED_RECEIPT"
    record: SessionRecord
    audio: AudioBlobRecord | null
    verificationStatus: VerificationStatus
    verificationReason?: string | null
  }
  | {
    type: "REVERIFY_RECEIPT"
    verificationStatus: VerificationStatus
    verificationReason?: string | null
  }
  | { type: "DISCARD_DRAFT"; targetFrame: "F1" | "F2"; tab?: "LIVE" | "EVALUATOR" }
  | { type: "CLEAR_NOTICE" }

function isSelectedShowMeStatus(
  status: ShowMeStatus | undefined
): status is Exclude<ShowMeStatus, "NOT_REQUIRED"> {
  return (
    status === "OBSERVED_SAFE" ||
    status === "CORRECTED_AT_BEDSIDE" ||
    status === "CAREGIVER_DEMO"
  )
}

function defaultShowMeForTemplate(template: Template | null | undefined): ShowMeStatus | undefined {
  return template?.requiresShowMeCheck === true ? undefined : "NOT_REQUIRED"
}

export function createInitialState(): RehearsalState {
  return {
    frame: "F1",
    voiceState: "setup",
    consoleTab: "LIVE",
    viewRole: "NURSE",
    nurseIdDemo: loadPersistedNurseIdDemo(),
    handoffTemplateId: null,
    handoffTemplate: null,
    caseContext: {},
    sessionId: null,
    mode: null,
    originMode: null,
    template: null,
    presetId: null,
    speaker: null,
    locale: "hi-IN",
    speechConsent: false,
    revision: 1,
    repairCycles: 0,
    turns: [],
    repairs: [],
    acceptedA: null,
    acceptedB: null,
    opToken: 0,
    activePromptPlayback: false,
    promptToken: null,
    activeInputToken: null,
    activeReleaseToken: null,
    activeRecorderToken: null,
    activeCommitToken: null,
    pendingSubmissionToken: null,
    quietWarning: false,
    segmentCapHit: false,
    pausedSegments: [],
    asrReleasedAt: null,
    releaseError: null,
    captureError: null,
    clipConsent: false,
    clipDisposition: null,
    draftClip: null,
    clipListenedEndToEnd: false,
    checkedAnswers: false,
    checkedClip: false,
    dischargeType: "STANDARD",
    lamaRisksExplained: false,
    showMeStatus: "NOT_REQUIRED",
    followUp: null,
    preparedCommit: null,
    commitError: null,
    sealedRecord: null,
    sealedAudio: null,
    verificationStatus: "UNCHECKED",
    verificationReason: null,
    notice: null,
  }
}

function clearDraftEvidence(state: RehearsalState): Partial<RehearsalState> {
  return {
    revision: 1,
    repairCycles: 0,
    turns: [],
    repairs: [],
    acceptedA: null,
    acceptedB: null,
    opToken: state.opToken + 1,
    activePromptPlayback: false,
    promptToken: null,
    activeInputToken: null,
    activeReleaseToken: null,
    activeRecorderToken: null,
    activeCommitToken: null,
    pendingSubmissionToken: null,
    quietWarning: false,
    segmentCapHit: false,
    pausedSegments: [],
    asrReleasedAt: null,
    releaseError: null,
    captureError: null,
    clipConsent: false,
    clipDisposition: null,
    draftClip: null,
    clipListenedEndToEnd: false,
    checkedAnswers: false,
    checkedClip: false,
    dischargeType: "STANDARD",
    lamaRisksExplained: false,
    showMeStatus: defaultShowMeForTemplate(state.template),
    followUp: null,
    preparedCommit: null,
    commitError: null,
    sealedRecord: null,
    sealedAudio: null,
    verificationStatus: "UNCHECKED",
    verificationReason: null,
  }
}

export function chooseRepairTarget(
  template: Template,
  turn: Turn
): { target: Repair["target"]; prompt: string } {
  if (turn.input.stage === "B") {
    return { target: "scenario", prompt: template.scenario.prompt }
  }
  if (turn.result.outcome === "UNCLEAR" || turn.result.reason === "POLITENESS_ONLY") {
    return { target: "whole_answer", prompt: template.teachPrompt }
  }
  for (const desiredState of ["CONFLICT", "AMBIGUOUS", "MISSING"] as const) {
    for (const slotId of SLOT_PRIORITY) {
      if (slotId === "frequency" && desiredState === "MISSING" && template.expected.frequency === null) {
        continue
      }
      if (turn.result.slots[slotId].state === desiredState) {
        return { target: slotId, prompt: template.repairPrompts[slotId] }
      }
    }
  }
  return { target: "whole_answer", prompt: template.teachPrompt }
}

/** Verify whether the current state has valid matching Stage A and B gates in the active revision. */
export function hasEligibleGates(state: RehearsalState, expectedSource: "LIVE" | "EVALUATOR"): boolean {
  if (!state.template || !state.speaker) return false
  if (state.acceptedA === null || state.acceptedB === null) return false
  const turnA = state.turns.find(t => t.seq === state.acceptedA)
  const turnB = state.turns.find(t => t.seq === state.acceptedB)
  if (!turnA || !turnB) return false
  if (turnA.seq >= turnB.seq) return false
  if (turnA.revision !== state.revision || turnB.revision !== state.revision) return false
  if (turnA.source !== expectedSource || turnB.source !== expectedSource) return false
  if (turnA.speaker !== state.speaker || turnB.speaker !== state.speaker) return false
  if (
    turnA.input.templateId !== state.template.templateId ||
    turnB.input.templateId !== state.template.templateId
  ) {
    return false
  }
  if (turnA.input.stage !== "A" || turnA.result.outcome !== "READY") return false
  if (turnB.input.stage !== "B" || turnB.result.outcome !== "GREEN" || turnB.result.scenario !== "PASS") {
    return false
  }
  // Any turn recorded after the accepted B turn invalidates the gate pair.
  if (state.turns.some(t => t.seq > turnB.seq)) return false
  return true
}

export function canApproveAndSeal(
  state: RehearsalState
): { ok: true; kind: "LIVE_REHEARSAL" | "EVALUATOR_DEMO" } | { ok: false; reason: string } {
  if (state.frame !== "F6" || state.voiceState !== "nurse_review") {
    return { ok: false, reason: "Approval is only valid in F6 nurse_review" }
  }
  if (!state.sessionId || !HEX32_RE.test(state.sessionId)) {
    return { ok: false, reason: "Missing valid 32-hex sessionId" }
  }
  if (!state.template || !state.speaker) {
    return { ok: false, reason: "Missing template or speaker" }
  }
  if (!state.checkedAnswers) {
    return { ok: false, reason: "Nurse must confirm answers were checked" }
  }
  if (state.followUp !== null) {
    return { ok: false, reason: "Approved receipt must have null followUp" }
  }
  if (state.dischargeType === "LAMA" && !state.lamaRisksExplained) {
    return { ok: false, reason: "Risks of leaving explained (NABH LAMA) must be checked before sealing" }
  }
  if (state.template.requiresShowMeCheck === true && !isSelectedShowMeStatus(state.showMeStatus)) {
    return {
      ok: false,
      reason: "Show-Me check (AHRQ) observation must be selected before sealing",
    }
  }

  if (state.mode === "LIVE") {
    if (!state.speechConsent) {
      return { ok: false, reason: "Live speech consent required" }
    }
    if (!hasEligibleGates(state, "LIVE")) {
      return { ok: false, reason: "Missing valid current-revision LIVE Stage A and B gates" }
    }
    if (state.clipDisposition === "ATTACHED") {
      if (!state.clipConsent || !state.checkedClip || !state.clipListenedEndToEnd || !state.draftClip) {
        return { ok: false, reason: "Attached clip requires consent, full playback, and nurse check" }
      }
      if (
        state.draftClip.meta.speaker !== state.speaker ||
        state.draftClip.meta.durationMs !== 5000 ||
        state.draftClip.meta.mime !== "audio/wav"
      ) {
        return { ok: false, reason: "Attached clip metadata does not match speaker or WAV spec" }
      }
      return { ok: true, kind: "LIVE_REHEARSAL" }
    }
    if (state.clipDisposition === "DECLINED" || state.clipDisposition === "DEVICE_UNAVAILABLE") {
      if (state.clipConsent || state.checkedClip || state.draftClip !== null) {
        return { ok: false, reason: "Omitted clip must clear clipConsent, checkedClip, and draftClip" }
      }
      return { ok: true, kind: "LIVE_REHEARSAL" }
    }
    return { ok: false, reason: "Invalid clip disposition for LIVE_REHEARSAL" }
  }

  if (state.mode === "EVALUATOR") {
    if (!state.presetId) {
      return { ok: false, reason: "Evaluator receipt requires bound presetId" }
    }
    if (!hasEligibleGates(state, "EVALUATOR")) {
      return { ok: false, reason: "Missing valid current-revision EVALUATOR Stage A and B gates" }
    }
    if (
      state.speechConsent ||
      state.clipConsent ||
      state.checkedClip ||
      state.clipDisposition !== "SCRIPTED" ||
      state.draftClip !== null
    ) {
      return { ok: false, reason: "Evaluator receipt requires SCRIPTED disposition with no clip or consents" }
    }
    return { ok: true, kind: "EVALUATOR_DEMO" }
  }

  return { ok: false, reason: "Unsupported mode for approval" }
}

export function canSaveAssistedFollowUp(
  state: RehearsalState,
  followUp: FollowUp
): { ok: true } | { ok: false; reason: string } {
  if (state.frame !== "F6" || state.voiceState !== "assisted_review" || state.mode !== "ASSISTED") {
    return { ok: false, reason: "Assisted follow-up is only valid in F6 assisted_review" }
  }
  if (!state.sessionId || !HEX32_RE.test(state.sessionId) || !state.template || !state.speaker) {
    return { ok: false, reason: "Missing session identity, template, or speaker" }
  }
  if (
    followUp !== "REEXPLAINED" &&
    followUp !== "CAREGIVER_HELP" &&
    followUp !== "FURTHER_COUNSELING"
  ) {
    return { ok: false, reason: "Invalid follow-up observation" }
  }
  if (
    state.acceptedA !== null ||
    state.acceptedB !== null ||
    state.checkedAnswers ||
    state.checkedClip ||
    state.clipConsent ||
    state.draftClip !== null ||
    state.clipDisposition !== "ASSISTED"
  ) {
    return { ok: false, reason: "Assisted follow-up cannot retain verified gates or audio" }
  }
  return { ok: true }
}

function buildCardSnapshot(template: Template): CardSnapshot {
  const snapshot: CardSnapshot = {
    titleEn: template.title,
  }
  if (template.titleHi) snapshot.titleHi = template.titleHi
  if (template.medicationChange) snapshot.medicationChange = template.medicationChange
  return snapshot
}

function resolveShowMeStatus(state: RehearsalState): ShowMeStatus {
  if (!state.template?.requiresShowMeCheck) return "NOT_REQUIRED"
  if (!isSelectedShowMeStatus(state.showMeStatus)) {
    throw new Error("Show-Me check (AHRQ) observation must be selected before sealing")
  }
  return state.showMeStatus
}

/** Build a ReceiptPayload strictly guarded by the current reducer state and human timestamp. */
export function buildReceiptPayload(
  state: RehearsalState,
  commitAt: string,
  assistedFollowUp?: FollowUp
): ReceiptPayload {
  if (!commitAt.endsWith("Z") || Number.isNaN(Date.parse(commitAt))) {
    throw new TypeError("Commit timestamp must be a valid UTC ISO string ending in Z")
  }
  if (assistedFollowUp !== undefined) {
    const guard = canSaveAssistedFollowUp(state, assistedFollowUp)
    if (!guard.ok) throw new Error(guard.reason)
    return {
      schemaVersion: 1,
      parserVersion: "p1",
      dictionaryVersion: "d1",
      sessionId: state.sessionId!,
      createdAt: commitAt,
      kind: "ASSISTED_FOLLOWUP",
      mode: "ASSISTED",
      presetId: state.originMode === "EVALUATOR" ? state.presetId : null,
      locale: state.locale,
      speaker: state.speaker!,
      template: state.template!,
      revision: state.revision,
      turns: state.turns,
      repairs: state.repairs,
      acceptedA: null,
      acceptedB: null,
      speechConsent: state.speechConsent,
      clipConsent: false,
      clipDisposition: "ASSISTED",
      clip: null,
      review: {
        role: "COUNSELOR",
        at: commitAt,
        checkedAnswers: false,
        checkedClip: false,
        followUp: assistedFollowUp,
      },
      dischargeType: state.dischargeType,
      ...(state.dischargeType === "LAMA" && state.lamaRisksExplained ? { lamaRisksExplained: true } : {}),
      showMeStatus: "NOT_REQUIRED",
      cardSnapshot: buildCardSnapshot(state.template!),
      ...(resolveReceiptCaseContext(state.caseContext, state.nurseIdDemo)
        ? { caseContext: resolveReceiptCaseContext(state.caseContext, state.nurseIdDemo) }
        : {}),
    }
  }

  const guard = canApproveAndSeal(state)
  if (!guard.ok) throw new Error(guard.reason)
  const kind: ReceiptKind = guard.kind
  const role = kind === "LIVE_REHEARSAL" ? "NURSE_REHEARSAL" : "DEMO_REVIEWER"
  return {
    schemaVersion: 1,
    parserVersion: "p1",
    dictionaryVersion: "d1",
    sessionId: state.sessionId!,
    createdAt: commitAt,
    kind,
    mode: state.mode!,
    presetId: kind === "EVALUATOR_DEMO" ? state.presetId : null,
    locale: state.locale,
    speaker: state.speaker!,
    template: state.template!,
    revision: state.revision,
    turns: state.turns,
    repairs: state.repairs,
    acceptedA: state.acceptedA,
    acceptedB: state.acceptedB,
    speechConsent: state.speechConsent,
    clipConsent: state.clipConsent,
    clipDisposition: state.clipDisposition!,
    clip: state.clipDisposition === "ATTACHED" ? state.draftClip!.meta : null,
    review: {
      role,
      at: commitAt,
      checkedAnswers: true,
      checkedClip: state.clipDisposition === "ATTACHED",
      followUp: null,
    },
    dischargeType: state.dischargeType,
    ...(state.dischargeType === "LAMA" ? { lamaRisksExplained: true } : {}),
    showMeStatus: resolveShowMeStatus(state),
    cardSnapshot: buildCardSnapshot(state.template!),
    ...(resolveReceiptCaseContext(state.caseContext, state.nurseIdDemo)
      ? { caseContext: resolveReceiptCaseContext(state.caseContext, state.nurseIdDemo) }
      : {}),
  }
}

function preparedMatchesState(
  state: RehearsalState,
  prepared: PreparedCommit,
  expectedKind: ReceiptKind,
  expectedFollowUp: FollowUp | null
): boolean {
  const { record, audio } = prepared
  const p = record.payload
  const expectedCaseContext = resolveReceiptCaseContext(state.caseContext, state.nurseIdDemo)
  if (
    record.sessionId !== state.sessionId ||
    p.sessionId !== state.sessionId ||
    record.createdAt !== p.createdAt ||
    record.templateId !== p.template.templateId ||
    p.template.templateId !== state.template?.templateId ||
    record.kind !== expectedKind ||
    p.kind !== expectedKind ||
    p.speaker !== state.speaker ||
    p.revision !== state.revision ||
    p.review.followUp !== expectedFollowUp ||
    (p.dischargeType ?? "STANDARD") !== state.dischargeType ||
    !caseContextMatches(p.caseContext, expectedCaseContext)
  ) {
    return false
  }
  if (expectedKind === "ASSISTED_FOLLOWUP") {
    return (
      audio === null &&
      p.acceptedA === null &&
      p.acceptedB === null &&
      !p.review.checkedAnswers &&
      !p.review.checkedClip &&
      p.clip === null &&
      p.clipDisposition === "ASSISTED"
    )
  }
  if (state.template?.requiresShowMeCheck === true && !isSelectedShowMeStatus(state.showMeStatus)) {
    return false
  }
  if (
    p.acceptedA !== state.acceptedA ||
    p.acceptedB !== state.acceptedB ||
    !p.review.checkedAnswers ||
    (state.dischargeType === "LAMA" ? p.lamaRisksExplained !== true : p.lamaRisksExplained !== undefined) ||
    (p.showMeStatus ?? "NOT_REQUIRED") !== resolveShowMeStatus(state)
  ) {
    return false
  }
  if (p.clipDisposition === "ATTACHED") {
    return (
      audio !== null &&
      state.draftClip !== null &&
      p.clip !== null &&
      audio.sessionId === state.sessionId &&
      audio.sha256 === p.clip.sha256 &&
      p.clip.sha256 === state.draftClip.meta.sha256
    )
  }
  return audio === null && p.clip === null
}

function transitionToAssisted(state: RehearsalState): RehearsalState {
  return {
    ...state,
    frame: "F6",
    voiceState: "assisted_review",
    mode: "ASSISTED",
    presetId: state.originMode === "EVALUATOR" ? state.presetId : null,
    acceptedA: null,
    acceptedB: null,
    opToken: state.opToken + 1,
    activePromptPlayback: false,
    promptToken: null,
    activeInputToken: null,
    activeReleaseToken: null,
    activeRecorderToken: null,
    pendingSubmissionToken: null,
    quietWarning: false,
    segmentCapHit: false,
    pausedSegments: [],
    clipConsent: false,
    clipDisposition: "ASSISTED",
    draftClip: null,
    clipListenedEndToEnd: false,
    checkedAnswers: false,
    checkedClip: false,
    dischargeType: "STANDARD",
    lamaRisksExplained: false,
    showMeStatus: "NOT_REQUIRED",
    followUp: null,
    preparedCommit: null,
    commitError: null,
  }
}

export function rehearsalReducer(
  state: RehearsalState,
  action: RehearsalAction
): RehearsalState {
  switch (action.type) {
    case "CLEAR_NOTICE":
      return state.notice === null ? state : { ...state, notice: null }

    case "GO_HOME": {
      if (state.voiceState === "committing") return state
      return {
        ...createInitialState(),
        nurseIdDemo: state.nurseIdDemo,
        frame: "F1",
        voiceState: "setup",
        opToken: state.opToken + 1,
      }
    }

    case "OPEN_CONSOLE": {
      if (state.voiceState === "committing") return state
      if (state.frame !== "F1" && state.frame !== "F2" && state.frame !== "F7") {
        return state
      }
      return {
        ...createInitialState(),
        nurseIdDemo: state.nurseIdDemo,
        frame: "F2",
        voiceState: "setup",
        consoleTab: action.tab ?? state.consoleTab,
        viewRole: "NURSE",
        handoffTemplateId: null,
        handoffTemplate: null,
        caseContext: {},
        opToken: state.opToken + 1,
        notice: action.notice ?? null,
      }
    }

    case "SET_CONSOLE_TAB": {
      if (state.frame !== "F2" || state.voiceState !== "setup") return state
      return { ...state, consoleTab: action.tab }
    }

    case "SET_VIEW_ROLE": {
      if (state.frame !== "F2" || state.voiceState !== "setup") return state
      if (action.viewRole === "NURSE") {
        return {
          ...state,
          viewRole: "NURSE",
          handoffTemplateId: null,
          handoffTemplate: null,
          caseContext: {},
          notice: null,
        }
      }
      return {
        ...state,
        viewRole: "PATIENT",
        consoleTab: "LIVE",
      }
    }

    case "SET_NURSE_ID_DEMO": {
      if (state.voiceState === "committing") return state
      const clean = sanitizeBounded(action.value, 24)
      persistNurseIdDemo(clean)
      return {
        ...state,
        nurseIdDemo: clean,
        preparedCommit: null,
        commitError: null,
      }
    }

    case "HANDOFF_CASE_TO_PATIENT": {
      if (state.frame !== "F2" || state.voiceState !== "setup") return state
      const wc = action.wardCase
      return {
        ...state,
        viewRole: "PATIENT",
        consoleTab: "LIVE",
        handoffTemplateId: wc.assignedTemplateId,
        handoffTemplate: action.template ?? null,
        caseContext: sanitizeCaseContextDraft({
          caseId: wc.caseId,
          bedCaseLabel: wc.bedCaseLabel,
          treatingDoctorDemo: wc.treatingDoctorDemo,
          procedureNote: wc.procedureNote,
          admissionDate: wc.admissionDate,
          dischargeDate: wc.dischargeDate,
        }),
        opToken: state.opToken + 1,
        notice: action.notice ?? null,
      }
    }

    case "START_CASE_IN_NURSE_DESK": {
      if (state.frame !== "F2" || state.voiceState !== "setup") return state
      if (!HEX32_RE.test(action.sessionId)) return state
      if (action.template.templateId !== action.wardCase.assignedTemplateId) return state
      const wc = action.wardCase
      return {
        ...createInitialState(),
        nurseIdDemo: state.nurseIdDemo,
        viewRole: "NURSE",
        handoffTemplateId: null,
        handoffTemplate: null,
        caseContext: sanitizeCaseContextDraft({
          caseId: wc.caseId,
          bedCaseLabel: wc.bedCaseLabel,
          treatingDoctorDemo: wc.treatingDoctorDemo,
          procedureNote: wc.procedureNote,
          admissionDate: wc.admissionDate,
          dischargeDate: wc.dischargeDate,
        }),
        frame: "F3",
        voiceState: "setup",
        consoleTab: "LIVE",
        sessionId: action.sessionId,
        mode: "LIVE",
        originMode: "LIVE",
        template: action.template,
        showMeStatus: defaultShowMeForTemplate(action.template),
        presetId: null,
        opToken: state.opToken + 1,
        notice: action.notice ?? null,
      }
    }

    case "START_PATIENT_HANDOFF_REHEARSAL": {
      if (state.frame !== "F2" || state.voiceState !== "setup") return state
      if (!HEX32_RE.test(action.sessionId)) return state
      return {
        ...createInitialState(),
        nurseIdDemo: state.nurseIdDemo,
        viewRole: "PATIENT",
        handoffTemplateId: state.handoffTemplateId,
        handoffTemplate: state.handoffTemplate,
        caseContext: state.caseContext,
        frame: "F3",
        voiceState: "setup",
        consoleTab: "LIVE",
        sessionId: action.sessionId,
        mode: "LIVE",
        originMode: "LIVE",
        template: action.template,
        showMeStatus: defaultShowMeForTemplate(action.template),
        presetId: null,
        opToken: state.opToken + 1,
      }
    }

    case "SELECT_TEMPLATE": {
      if (state.frame !== "F2" || state.voiceState !== "setup") return state
      if (!HEX32_RE.test(action.sessionId)) return state
      return {
        ...createInitialState(),
        nurseIdDemo: state.nurseIdDemo,
        viewRole: "NURSE",
        handoffTemplateId: null,
        handoffTemplate: null,
        caseContext: {},
        frame: "F3",
        voiceState: "setup",
        consoleTab: "LIVE",
        sessionId: action.sessionId,
        mode: "LIVE",
        originMode: "LIVE",
        template: action.template,
        showMeStatus: defaultShowMeForTemplate(action.template),
        presetId: null,
        opToken: state.opToken + 1,
      }
    }

    case "SELECT_PRESET": {
      if (state.frame !== "F2" || state.voiceState !== "setup") return state
      if (action.preset.templateId !== action.template.templateId) return state
      if (!HEX32_RE.test(action.sessionId)) return state
      return {
        ...createInitialState(),
        nurseIdDemo: state.nurseIdDemo,
        viewRole: "NURSE",
        handoffTemplateId: null,
        handoffTemplate: null,
        caseContext: {},
        frame: "F3",
        voiceState: "setup",
        consoleTab: "EVALUATOR",
        sessionId: action.sessionId,
        mode: "EVALUATOR",
        originMode: "EVALUATOR",
        template: action.template,
        showMeStatus: defaultShowMeForTemplate(action.template),
        presetId: action.preset.presetId,
        opToken: state.opToken + 1,
      }
    }

    case "SET_SPEAKER": {
      if (state.frame !== "F3" || state.voiceState !== "setup") return state
      const nextSessionId =
        action.sessionId && HEX32_RE.test(action.sessionId) ? action.sessionId : state.sessionId
      return {
        ...state,
        ...clearDraftEvidence(state),
        sessionId: nextSessionId,
        speaker: action.speaker,
      }
    }

    case "SET_LOCALE": {
      if (state.frame !== "F3" || state.voiceState !== "setup") return state
      const nextSessionId =
        action.sessionId && HEX32_RE.test(action.sessionId) ? action.sessionId : state.sessionId
      return {
        ...state,
        ...clearDraftEvidence(state),
        sessionId: nextSessionId,
        locale: action.locale,
      }
    }

    case "SET_SPEECH_CONSENT": {
      if (state.frame !== "F3" || state.voiceState !== "setup" || state.mode !== "LIVE") {
        return state
      }
      return { ...state, speechConsent: action.consented }
    }

    case "START_PRACTICE": {
      if (state.frame !== "F3" || state.voiceState !== "setup") return state
      if (!state.sessionId || !state.template || !state.speaker) return state
      if (state.mode === "LIVE") {
        if (!state.speechConsent) return state
        if (
          action.capabilities &&
          (!action.capabilities.secureContext || !action.capabilities.speechRecognition)
        ) {
          return state
        }
      } else if (state.mode === "EVALUATOR") {
        if (!state.presetId) return state
      } else {
        return state
      }
      return {
        ...state,
        frame: "F4",
        voiceState: "a_ready",
        opToken: state.opToken + 1,
        pausedSegments: [],
        showMeStatus: defaultShowMeForTemplate(state.template),
        captureError: null,
        notice: null,
      }
    }

    case "START_PROMPT_PLAYBACK": {
      if (state.voiceState !== "a_ready" && state.voiceState !== "b_ready") return state
      return {
        ...state,
        activePromptPlayback: true,
        promptToken: action.token,
        opToken: Math.max(state.opToken, action.token),
      }
    }

    case "END_PROMPT_PLAYBACK": {
      if (state.promptToken !== action.token) return state
      return {
        ...state,
        activePromptPlayback: false,
        promptToken: null,
      }
    }

    case "START_LISTENING": {
      if (state.mode !== "LIVE") return state
      if (state.voiceState !== "a_ready" && state.voiceState !== "b_ready") return state
      if (state.activePromptPlayback || state.pendingSubmissionToken !== null) return state
      return {
        ...state,
        voiceState: state.voiceState === "a_ready" ? "a_listening" : "b_listening",
        activeInputToken: action.token,
        opToken: Math.max(state.opToken, action.token),
        quietWarning: false,
        segmentCapHit: false,
        captureError: null,
        asrReleasedAt: null,
      }
    }

    case "LISTENING_QUIET_TIMEOUT": {
      if (state.voiceState !== "a_listening" && state.voiceState !== "b_listening") return state
      if (state.activeInputToken !== action.token) return state
      return { ...state, quietWarning: true }
    }

    case "LISTENING_SEGMENT_CAP": {
      if (state.voiceState !== "a_listening" && state.voiceState !== "b_listening") return state
      if (state.activeInputToken !== action.token) return state
      const trimmed = action.finalsText.trim()
      return {
        ...state,
        voiceState: state.voiceState === "a_listening" ? "a_ready" : "b_ready",
        activeInputToken: null,
        segmentCapHit: true,
        pausedSegments: trimmed ? [...state.pausedSegments, trimmed] : state.pausedSegments,
      }
    }

    case "ASR_SEGMENT_ENDED": {
      if (state.voiceState !== "a_listening" && state.voiceState !== "b_listening") return state
      if (state.activeInputToken !== action.token) return state
      const preserved = (action.preservedText ?? action.finalsText).trim()
      const nextSegments = preserved
        ? [...state.pausedSegments, preserved]
        : state.pausedSegments
      return {
        ...state,
        voiceState: state.voiceState === "a_listening" ? "a_ready" : "b_ready",
        activeInputToken: null,
        quietWarning: false,
        pausedSegments: nextSegments,
        asrReleasedAt: action.error ? null : (action.endedAt ?? state.asrReleasedAt),
        captureError: action.error ?? null,
      }
    }

    case "BEGIN_SUBMIT_STAGE": {
      if (
        state.voiceState !== "a_ready" &&
        state.voiceState !== "a_listening" &&
        state.voiceState !== "b_ready" &&
        state.voiceState !== "b_listening"
      ) {
        return state
      }
      if (state.pendingSubmissionToken !== null) return state
      return {
        ...state,
        pendingSubmissionToken: action.token,
        opToken: Math.max(state.opToken, action.token),
        captureError: null,
      }
    }

    case "SUBMIT_FAILED_DEVICE": {
      if (state.pendingSubmissionToken !== action.token) return state
      const readyState: VoiceState =
        state.frame === "F4" ? "a_ready" : state.frame === "F5" ? "b_ready" : state.voiceState
      return {
        ...state,
        voiceState: readyState,
        pendingSubmissionToken: null,
        activeInputToken: null,
        asrReleasedAt: null,
        captureError: action.message,
      }
    }

    case "SUBMIT_TURN": {
      if (state.pendingSubmissionToken !== action.token) return state
      if (!state.template || !state.speaker) return state
      if (state.mode !== "LIVE" && state.mode !== "EVALUATOR") return state
      if (action.input.templateId !== state.template.templateId) return state
      if (action.input.stage !== action.stage) return state

      if (action.stage === "A") {
        if (state.frame !== "F4" || (state.voiceState !== "a_ready" && state.voiceState !== "a_listening")) {
          return state
        }
      } else {
        if (state.frame !== "F5" || (state.voiceState !== "b_ready" && state.voiceState !== "b_listening")) {
          return state
        }
        if (state.acceptedA === null) return state
      }

      const seq = state.turns.length + 1
      const prompt =
        action.stage === "A" ? state.template.teachPrompt : state.template.scenario.prompt
      const turn: Turn = {
        seq,
        revision: state.revision,
        at: action.at,
        source: state.mode,
        speaker: state.speaker,
        prompt,
        input: action.input,
        result: action.result,
      }

      const nextBase: RehearsalState = {
        ...state,
        turns: [...state.turns, turn],
        activeInputToken: null,
        pendingSubmissionToken: null,
        quietWarning: false,
        segmentCapHit: false,
        pausedSegments: [],
        asrReleasedAt: action.asrEndedAt ?? state.asrReleasedAt,
        captureError: null,
      }

      if (action.stage === "A") {
        const passed = action.result.outcome === "READY"
        const clearedAfterA: RehearsalState = {
          ...nextBase,
          acceptedA: passed ? seq : null,
          acceptedB: null,
          clipConsent: false,
          clipDisposition: null,
          draftClip: null,
          clipListenedEndToEnd: false,
          checkedAnswers: false,
          checkedClip: false,
          preparedCommit: null,
        }
        if (!passed && state.repairCycles >= MAX_REPAIR_CYCLES) {
          return transitionToAssisted(clearedAfterA)
        }
        return {
          ...clearedAfterA,
          frame: "F4",
          voiceState: "a_review",
        }
      }

      const passedB = action.result.outcome === "GREEN" && action.result.scenario === "PASS"
      if (!passedB && state.repairCycles >= MAX_REPAIR_CYCLES) {
        return transitionToAssisted({
          ...nextBase,
          acceptedA: null,
          acceptedB: null,
        })
      }
      return {
        ...nextBase,
        frame: "F5",
        voiceState: "b_review",
        acceptedB: passedB ? seq : null,
        preparedCommit: null,
      }
    }

    case "ADVANCE_TO_STAGE_B": {
      if (state.frame !== "F4" || state.voiceState !== "a_review") return state
      if (state.acceptedA === null || !state.template || !state.speaker) return state
      const acceptedTurn = state.turns.find(t => t.seq === state.acceptedA)
      if (
        !acceptedTurn ||
        acceptedTurn.revision !== state.revision ||
        acceptedTurn.result.outcome !== "READY" ||
        state.turns.some(t => t.seq > acceptedTurn.seq)
      ) {
        return state
      }
      return {
        ...state,
        frame: "F5",
        voiceState: "b_ready",
        opToken: state.opToken + 1,
        activePromptPlayback: false,
        promptToken: null,
        activeInputToken: null,
        pendingSubmissionToken: null,
        quietWarning: false,
        segmentCapHit: false,
        pausedSegments: [],
        captureError: null,
      }
    }

    case "START_REPAIR": {
      if (!state.template) return state
      if (state.repairCycles >= MAX_REPAIR_CYCLES) return state
      const fromBlockedReview =
        (state.frame === "F4" && state.voiceState === "a_review" && state.acceptedA === null) ||
        (state.frame === "F5" && state.voiceState === "b_review" && state.acceptedB === null)
      const fromNurseReview = state.frame === "F6" && state.voiceState === "nurse_review"
      if (!fromBlockedReview && !fromNurseReview) return state

      const lastTurn = state.turns[state.turns.length - 1]
      if (!lastTurn) return state
      const nextRevision = state.revision + 1
      const { target, prompt } = fromNurseReview
        ? { target: "whole_answer" as const, prompt: state.template.teachPrompt }
        : chooseRepairTarget(state.template, lastTurn)

      const repair: Repair = {
        afterSeq: lastTurn.seq,
        revision: nextRevision,
        target,
        prompt,
      }

      return {
        ...state,
        frame: "F4",
        voiceState: "a_repair",
        revision: nextRevision,
        repairCycles: state.repairCycles + 1,
        repairs: [...state.repairs, repair],
        acceptedA: null,
        acceptedB: null,
        opToken: state.opToken + 1,
        activePromptPlayback: false,
        promptToken: null,
        activeInputToken: null,
        activeReleaseToken: null,
        activeRecorderToken: null,
        pendingSubmissionToken: null,
        quietWarning: false,
        segmentCapHit: false,
        pausedSegments: [],
        clipConsent: false,
        clipDisposition: null,
        draftClip: null,
        clipListenedEndToEnd: false,
        checkedAnswers: false,
        checkedClip: false,
        dischargeType: "STANDARD",
        lamaRisksExplained: false,
        showMeStatus: defaultShowMeForTemplate(state.template),
        preparedCommit: null,
        commitError: null,
      }
    }

    case "RESUME_AFTER_REPAIR": {
      if (state.frame !== "F4" || state.voiceState !== "a_repair") return state
      return {
        ...state,
        frame: "F4",
        voiceState: "a_ready",
        opToken: state.opToken + 1,
        pausedSegments: [],
        captureError: null,
      }
    }

    case "ENTER_MIC_RELEASE": {
      if (state.frame !== "F5" || state.voiceState !== "b_review" || state.mode !== "LIVE") {
        return state
      }
      if (!hasEligibleGates(state, "LIVE")) return state
      return {
        ...state,
        voiceState: "mic_release",
        activeReleaseToken: action.token,
        opToken: Math.max(state.opToken, action.token),
        releaseError: null,
      }
    }

    case "MIC_RELEASE_SUCCEEDED": {
      if (state.frame !== "F5" || state.voiceState !== "mic_release") return state
      if (state.activeReleaseToken !== action.token) return state
      return {
        ...state,
        voiceState: "clip_ready",
        activeReleaseToken: null,
        asrReleasedAt: action.releasedAt,
        releaseError: null,
        captureError: null,
      }
    }

    case "MIC_RELEASE_FAILED": {
      if (state.frame !== "F5" || state.voiceState !== "mic_release") return state
      if (state.activeReleaseToken !== action.token) return state
      return {
        ...state,
        activeReleaseToken: null,
        asrReleasedAt: null,
        releaseError: action.error,
      }
    }

    case "REVIEW_DEMO": {
      if (state.frame !== "F5" || state.voiceState !== "b_review" || state.mode !== "EVALUATOR") {
        return state
      }
      if (!hasEligibleGates(state, "EVALUATOR")) return state
      return {
        ...state,
        frame: "F6",
        voiceState: "nurse_review",
        clipConsent: false,
        clipDisposition: "SCRIPTED",
        draftClip: null,
        clipListenedEndToEnd: false,
        checkedAnswers: false,
        checkedClip: false,
        dischargeType: "STANDARD",
        lamaRisksExplained: false,
        showMeStatus: defaultShowMeForTemplate(state.template),
        followUp: null,
        preparedCommit: null,
        commitError: null,
      }
    }

    case "REQUEST_RECORDING": {
      if (state.frame !== "F5" || state.voiceState !== "clip_ready" || state.mode !== "LIVE") {
        return state
      }
      if (state.asrReleasedAt === null || state.activeRecorderToken !== null) return state
      return {
        ...state,
        activeRecorderToken: action.token,
        opToken: Math.max(state.opToken, action.token),
        clipConsent: true,
        captureError: null,
      }
    }

    case "RECORDER_STARTED": {
      if (state.frame !== "F5" || state.voiceState !== "clip_ready") return state
      if (state.activeRecorderToken !== action.token) return state
      return {
        ...state,
        voiceState: "clip_recording",
      }
    }

    case "RECORDER_STOPPING": {
      if (state.frame !== "F5" || state.voiceState !== "clip_recording") return state
      if (state.activeRecorderToken !== action.token) return state
      return {
        ...state,
        voiceState: "clip_encoding",
      }
    }

    case "RECORDER_ENCODED": {
      if (state.frame !== "F5" || state.voiceState !== "clip_encoding") return state
      if (state.activeRecorderToken !== action.token) return state
      if (
        action.meta.speaker !== state.speaker ||
        action.meta.durationMs !== 5000 ||
        action.meta.mime !== "audio/wav"
      ) {
        return {
          ...state,
          voiceState: "clip_ready",
          activeRecorderToken: null,
          clipConsent: false,
          draftClip: null,
          captureError: "Recorded clip metadata failed validation",
        }
      }
      return {
        ...state,
        voiceState: "clip_review",
        activeRecorderToken: null,
        draftClip: { meta: action.meta, wav: action.wav },
        clipListenedEndToEnd: false,
        checkedClip: false,
        captureError: null,
      }
    }

    case "RECORDER_CANCELLED_OR_FAILED": {
      if (
        state.frame !== "F5" ||
        (state.voiceState !== "clip_ready" &&
          state.voiceState !== "clip_recording" &&
          state.voiceState !== "clip_encoding")
      ) {
        return state
      }
      if (state.activeRecorderToken !== action.token) return state
      return {
        ...state,
        voiceState: "clip_ready",
        activeRecorderToken: null,
        clipConsent: false,
        draftClip: null,
        clipListenedEndToEnd: false,
        checkedClip: false,
        captureError: action.error ?? null,
      }
    }

    case "CLIP_PLAYBACK_ENDED": {
      if (!state.draftClip || state.draftClip.meta.sha256 !== action.sha256) return state
      if (state.voiceState !== "clip_review" && state.voiceState !== "nurse_review") return state
      return { ...state, clipListenedEndToEnd: true }
    }

    case "RETAKE_CLIP": {
      if (state.frame !== "F5" || state.voiceState !== "clip_review") return state
      return {
        ...state,
        voiceState: "clip_ready",
        opToken: state.opToken + 1,
        clipConsent: false,
        clipDisposition: null,
        draftClip: null,
        clipListenedEndToEnd: false,
        checkedClip: false,
        captureError: null,
      }
    }

    case "USE_CLIP": {
      if (state.frame !== "F5" || state.voiceState !== "clip_review") return state
      if (
        !state.draftClip ||
        !state.clipConsent ||
        !state.clipListenedEndToEnd ||
        state.draftClip.meta.speaker !== state.speaker
      ) {
        return state
      }
      return {
        ...state,
        frame: "F6",
        voiceState: "nurse_review",
        clipDisposition: "ATTACHED",
        checkedAnswers: false,
        checkedClip: false,
        dischargeType: "STANDARD",
        lamaRisksExplained: false,
        showMeStatus: defaultShowMeForTemplate(state.template),
        followUp: null,
        preparedCommit: null,
        commitError: null,
      }
    }

    case "OMIT_CLIP": {
      if (
        state.frame !== "F5" ||
        (state.voiceState !== "mic_release" &&
          state.voiceState !== "clip_ready" &&
          state.voiceState !== "clip_review")
      ) {
        return state
      }
      if (state.mode !== "LIVE" || !hasEligibleGates(state, "LIVE")) return state
      return {
        ...state,
        frame: "F6",
        voiceState: "nurse_review",
        opToken: state.opToken + 1,
        activeReleaseToken: null,
        activeRecorderToken: null,
        clipConsent: false,
        clipDisposition: action.disposition,
        draftClip: null,
        clipListenedEndToEnd: false,
        checkedAnswers: false,
        checkedClip: false,
        dischargeType: "STANDARD",
        lamaRisksExplained: false,
        showMeStatus: defaultShowMeForTemplate(state.template),
        followUp: null,
        preparedCommit: null,
        commitError: null,
      }
    }

    case "ENTER_NURSE_HELP": {
      if (state.frame === "F3" && state.voiceState === "setup") {
        if (!state.speaker || !state.template || !state.sessionId) return state
        return transitionToAssisted(state)
      }
      if (
        state.frame === "F4" ||
        state.frame === "F5" ||
        (state.frame === "F6" && state.voiceState === "nurse_review")
      ) {
        return transitionToAssisted(state)
      }
      return state
    }

    case "SET_CHECKED_ANSWERS": {
      if (state.frame !== "F6" || state.voiceState !== "nurse_review") return state
      return {
        ...state,
        checkedAnswers: action.checked,
        preparedCommit: null,
        commitError: null,
      }
    }

    case "SET_CHECKED_CLIP": {
      if (state.frame !== "F6" || state.voiceState !== "nurse_review") return state
      if (state.clipDisposition !== "ATTACHED" || !state.clipListenedEndToEnd) return state
      return {
        ...state,
        checkedClip: action.checked,
        preparedCommit: null,
        commitError: null,
      }
    }

    case "SET_DISCHARGE_TYPE": {
      if (state.frame !== "F6" || state.voiceState !== "nurse_review") return state
      return {
        ...state,
        dischargeType: action.dischargeType,
        lamaRisksExplained: action.dischargeType === "LAMA" ? state.lamaRisksExplained : false,
        preparedCommit: null,
        commitError: null,
      }
    }

    case "SET_LAMA_RISKS_EXPLAINED": {
      if (state.frame !== "F6" || state.voiceState !== "nurse_review") return state
      if (state.dischargeType !== "LAMA") return state
      return {
        ...state,
        lamaRisksExplained: action.checked,
        preparedCommit: null,
        commitError: null,
      }
    }

    case "SET_SHOW_ME_STATUS": {
      if (state.frame !== "F6" || state.voiceState !== "nurse_review") return state
      if (!state.template?.requiresShowMeCheck || !isSelectedShowMeStatus(action.status)) {
        return state
      }
      return {
        ...state,
        showMeStatus: action.status,
        preparedCommit: null,
        commitError: null,
      }
    }

    case "UPDATE_CASE_CONTEXT": {
      if (
        state.frame !== "F6" ||
        (state.voiceState !== "nurse_review" && state.voiceState !== "assisted_review")
      ) {
        return state
      }
      const nextCaseContext = {
        ...state.caseContext,
        ...sanitizeCaseContextDraft(action.patch),
      }
      return {
        ...state,
        caseContext: nextCaseContext,
        preparedCommit: null,
        commitError: null,
      }
    }

    case "APPROVE_AND_SEAL": {
      const guard = canApproveAndSeal(state)
      if (!guard.ok) return state
      if (!preparedMatchesState(state, action.prepared, guard.kind, null)) return state
      return {
        ...state,
        voiceState: "committing",
        activeCommitToken: action.token,
        opToken: Math.max(state.opToken, action.token),
        preparedCommit: action.prepared,
        commitError: null,
      }
    }

    case "SELECT_ASSISTED_FOLLOWUP": {
      const guard = canSaveAssistedFollowUp(state, action.followUp)
      if (!guard.ok) return state
      if (!preparedMatchesState(state, action.prepared, "ASSISTED_FOLLOWUP", action.followUp)) {
        return state
      }
      return {
        ...state,
        voiceState: "committing",
        followUp: action.followUp,
        activeCommitToken: action.token,
        opToken: Math.max(state.opToken, action.token),
        preparedCommit: action.prepared,
        commitError: null,
      }
    }

    case "RETRY_COMMIT": {
      if (
        state.frame !== "F6" ||
        (state.voiceState !== "nurse_review" && state.voiceState !== "assisted_review") ||
        !state.preparedCommit
      ) {
        return state
      }
      return {
        ...state,
        voiceState: "committing",
        activeCommitToken: action.token,
        opToken: Math.max(state.opToken, action.token),
        commitError: null,
      }
    }

    case "RETURN_TO_REVIEW": {
      if (state.frame !== "F6" || state.voiceState === "committing") return state
      return {
        ...state,
        commitError: null,
      }
    }

    case "COMMIT_SUCCEEDED": {
      if (state.frame !== "F6" || state.voiceState !== "committing") return state
      if (state.activeCommitToken !== action.token) return state
      return {
        ...state,
        frame: "F7",
        voiceState: "closed",
        activeCommitToken: null,
        preparedCommit: null,
        commitError: null,
        sealedRecord: action.record,
        sealedAudio: action.audio,
        verificationStatus: "VERIFIED",
        verificationReason: null,
      }
    }

    case "COMMIT_FAILED": {
      if (state.frame !== "F6" || state.voiceState !== "committing") return state
      if (state.activeCommitToken !== action.token) return state
      return {
        ...state,
        voiceState: state.mode === "ASSISTED" ? "assisted_review" : "nurse_review",
        activeCommitToken: null,
        commitError: action.error,
      }
    }

    case "OPEN_SAVED_RECEIPT": {
      if (state.voiceState === "committing") return state
      return {
        ...createInitialState(),
        frame: "F7",
        voiceState: "closed",
        sessionId: action.record.sessionId,
        mode: action.record.payload.mode,
        template: action.record.payload.template,
        presetId: action.record.payload.presetId,
        speaker: action.record.payload.speaker,
        locale: action.record.payload.locale,
        dischargeType: action.record.payload.dischargeType ?? "STANDARD",
        lamaRisksExplained: Boolean(action.record.payload.lamaRisksExplained),
        showMeStatus: action.record.payload.showMeStatus ?? "NOT_REQUIRED",
        opToken: state.opToken + 1,
        sealedRecord: action.record,
        sealedAudio: action.audio,
        verificationStatus: action.verificationStatus,
        verificationReason: action.verificationReason ?? null,
      }
    }

    case "REVERIFY_RECEIPT": {
      if (state.frame !== "F7" || state.voiceState !== "closed") return state
      return {
        ...state,
        verificationStatus: action.verificationStatus,
        verificationReason: action.verificationReason ?? null,
      }
    }

    case "DISCARD_DRAFT": {
      if (state.voiceState === "committing") return state
      return {
        ...createInitialState(),
        nurseIdDemo: state.nurseIdDemo,
        viewRole: "NURSE",
        handoffTemplateId: null,
        handoffTemplate: null,
        caseContext: {},
        frame: action.targetFrame,
        voiceState: "setup",
        consoleTab: action.tab ?? state.consoleTab,
        opToken: state.opToken + 1,
      }
    }
  }
}
