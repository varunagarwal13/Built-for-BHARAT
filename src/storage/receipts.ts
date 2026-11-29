import type {
  AudioBlobRecord,
  ClipDisposition,
  DischargeType,
  FollowUp,
  Locale,
  Mode,
  PresetId,
  ReceiptKind,
  ReceiptPayload,
  SessionRecord,
  ShowMeStatus,
  SpeakerTag,
  TemplateId,
} from "../domain/contracts"
import { SEED } from "../domain/parser"
import { parseWavHeader } from "../audio/wav"
import type { TeachBackDB } from "./db"
import { canonicalJSON, sha256Hex, sha256Portable } from "./hash"

const HEX32_RE = /^[0-9a-f]{32}$/
const HEX64_RE = /^[0-9a-f]{64}$/
const ISO_UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/
const LOCAL_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const CASE_CONTEXT_KEYS = new Set([
  "caseId",
  "nurseIdDemo",
  "bedCaseLabel",
  "treatingDoctorDemo",
  "procedureNote",
  "admissionDate",
  "dischargeDate",
])

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code < 0x20 || code === 0x7f) return true
  }
  return false
}

const VALID_TEMPLATES = new Set<TemplateId>(["morning_tablet", "eye_drop", "maternity_label"])
const VALID_KINDS = new Set<ReceiptKind>(["LIVE_REHEARSAL", "EVALUATOR_DEMO", "ASSISTED_FOLLOWUP"])
const VALID_MODES = new Set<Mode>(["LIVE", "EVALUATOR", "ASSISTED"])
const VALID_SPEAKERS = new Set<SpeakerTag>(["Elder Self", "Caregiver Co-Verified"])
const VALID_LOCALES = new Set<Locale>(["hi-IN", "en-IN"])
const VALID_PRESETS = new Set<PresetId>(SEED.presets.map(p => p.presetId))
const VALID_DISPOSITIONS = new Set<ClipDisposition>([
  "ATTACHED",
  "DECLINED",
  "DEVICE_UNAVAILABLE",
  "SCRIPTED",
  "ASSISTED",
])
const VALID_FOLLOWUPS = new Set<FollowUp>([
  "REEXPLAINED",
  "CAREGIVER_HELP",
  "FURTHER_COUNSELING",
])
const VALID_DISCHARGE_TYPES = new Set<DischargeType>(["STANDARD", "LAMA"])
const VALID_SHOW_ME_STATUSES = new Set<ShowMeStatus>([
  "OBSERVED_SAFE",
  "CORRECTED_AT_BEDSIDE",
  "CAREGIVER_DEMO",
  "NOT_REQUIRED",
])

export class ReceiptConflictError extends Error {
  constructor(message = "A different receipt already exists for this sessionId") {
    super(message)
    this.name = "ReceiptConflictError"
  }
}

export type ReceiptVerificationResult =
  | { status: "VERIFIED"; record: SessionRecord; audio: AudioBlobRecord | null; fallbackMemory?: boolean }
  | { status: "NOT_FOUND"; reason: string }
  | { status: "UNSUPPORTED"; reason: string; record: SessionRecord }
  | { status: "FAILED"; reason: string; record?: SessionRecord; audio?: AudioBlobRecord | null }

interface SessionFallbackBucket {
  sessions: Map<string, SessionRecord>
  audio: Map<string, AudioBlobRecord>
}

const fallbackStoreByDb = new WeakMap<object, SessionFallbackBucket>()

function getFallbackBucket(db: TeachBackDB): SessionFallbackBucket {
  let bucket = fallbackStoreByDb.get(db)
  if (!bucket) {
    bucket = { sessions: new Map(), audio: new Map() }
    fallbackStoreByDb.set(db, bucket)
  }
  return bucket
}

export function resetSessionReceiptFallback(db?: TeachBackDB): void {
  if (db) {
    fallbackStoreByDb.delete(db)
  }
}

export function hasSessionReceiptFallback(db: TeachBackDB): boolean {
  const bucket = fallbackStoreByDb.get(db)
  return Boolean(bucket && bucket.sessions.size > 0)
}

/** Synchronous per-record structural and canonical SHA-256 verification for KPIs and lists. */
export function verifyReceiptSync(
  record: unknown
): { ok: true } | { ok: false; reason: string } {
  const shape = validateSessionRecord(record)
  if (!shape.ok) {
    return { ok: false, reason: shape.reason }
  }
  const r = record as SessionRecord
  try {
    const canonical = canonicalJSON(r.payload)
    const computedSha = sha256Portable(new TextEncoder().encode(canonical))
    if (computedSha !== r.sha256) {
      return { ok: false, reason: "Integrity check failed: payload digest mismatch" }
    }
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "Canonical serialization failed",
    }
  }
}

function isValidTimestamp(ts: unknown): ts is string {
  return typeof ts === "string" && ISO_UTC_RE.test(ts) && !Number.isNaN(Date.parse(ts))
}

function isValidLocalCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !LOCAL_DATE_RE.test(value)) return false
  const [y, m, d] = value.split("-").map(Number)
  const parsed = new Date(Date.UTC(y, m - 1, d))
  return (
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() === m - 1 &&
    parsed.getUTCDate() === d
  )
}

function hasUnsafePrototypeKeys(obj: object): boolean {
  return (
    Object.hasOwn(obj, "__proto__") ||
    Object.hasOwn(obj, "constructor") ||
    Object.hasOwn(obj, "prototype")
  )
}

/** Validate receipt shape, version, enums, duplicated envelope fields, and semantic invariants. */
export function validateSessionRecord(
  record: unknown
): { ok: true } | { ok: false; status: "UNSUPPORTED" | "FAILED"; reason: string } {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    return { ok: false, status: "FAILED", reason: "Record is not an object" }
  }
  if (hasUnsafePrototypeKeys(record)) {
    return { ok: false, status: "FAILED", reason: "Record contains disallowed prototype key" }
  }
  const r = record as Partial<SessionRecord>
  if (!r.payload || typeof r.payload !== "object" || Array.isArray(r.payload)) {
    return { ok: false, status: "FAILED", reason: "Missing receipt payload" }
  }
  if (hasUnsafePrototypeKeys(r.payload)) {
    return { ok: false, status: "FAILED", reason: "Payload contains disallowed prototype key" }
  }
  const p = r.payload as Partial<ReceiptPayload>

  if (p.schemaVersion !== 1 || p.parserVersion !== "p1" || p.dictionaryVersion !== "d1") {
    return { ok: false, status: "UNSUPPORTED", reason: "Version unsupported" }
  }
  if (typeof r.sessionId !== "string" || !HEX32_RE.test(r.sessionId) || r.sessionId !== p.sessionId) {
    return { ok: false, status: "FAILED", reason: "Envelope sessionId mismatch" }
  }
  if (!isValidTimestamp(r.createdAt) || r.createdAt !== p.createdAt) {
    return { ok: false, status: "FAILED", reason: "Envelope createdAt mismatch" }
  }
  if (
    !p.template ||
    typeof p.template !== "object" ||
    Array.isArray(p.template) ||
    !VALID_TEMPLATES.has(p.template.templateId) ||
    p.template.version !== 1
  ) {
    return { ok: false, status: "FAILED", reason: "Invalid template reference" }
  }
  if (r.templateId !== p.template.templateId) {
    return { ok: false, status: "FAILED", reason: "Envelope templateId mismatch" }
  }
  if (!r.kind || !VALID_KINDS.has(r.kind) || r.kind !== p.kind) {
    return { ok: false, status: "FAILED", reason: "Envelope kind mismatch" }
  }
  if (typeof r.sha256 !== "string" || !HEX64_RE.test(r.sha256)) {
    return { ok: false, status: "FAILED", reason: "Invalid payload sha256 format" }
  }
  if (!p.mode || !VALID_MODES.has(p.mode)) {
    return { ok: false, status: "FAILED", reason: "Invalid mode" }
  }
  if (!p.speaker || !VALID_SPEAKERS.has(p.speaker)) {
    return { ok: false, status: "FAILED", reason: "Invalid speaker tag" }
  }
  if (!p.locale || !VALID_LOCALES.has(p.locale)) {
    return { ok: false, status: "FAILED", reason: "Invalid locale" }
  }
  if (!Number.isSafeInteger(p.revision) || (p.revision ?? 0) < 1) {
    return { ok: false, status: "FAILED", reason: "Invalid revision" }
  }
  if (!Array.isArray(p.turns) || !Array.isArray(p.repairs)) {
    return { ok: false, status: "FAILED", reason: "Missing turns or repairs arrays" }
  }
  if (!p.clipDisposition || !VALID_DISPOSITIONS.has(p.clipDisposition)) {
    return { ok: false, status: "FAILED", reason: "Invalid clipDisposition" }
  }
  if (!p.review || typeof p.review !== "object" || !isValidTimestamp(p.review.at)) {
    return { ok: false, status: "FAILED", reason: "Invalid human review record" }
  }
  if (p.presetId !== null && (p.presetId === undefined || !VALID_PRESETS.has(p.presetId))) {
    return { ok: false, status: "FAILED", reason: "Invalid presetId" }
  }
  if (p.dischargeType !== undefined && !VALID_DISCHARGE_TYPES.has(p.dischargeType)) {
    return { ok: false, status: "FAILED", reason: "Invalid dischargeType" }
  }
  if (p.lamaRisksExplained !== undefined && typeof p.lamaRisksExplained !== "boolean") {
    return { ok: false, status: "FAILED", reason: "Invalid lamaRisksExplained" }
  }
  if (p.lamaRisksExplained === true && p.dischargeType !== "LAMA") {
    return { ok: false, status: "FAILED", reason: "lamaRisksExplained requires LAMA dischargeType" }
  }
  if (p.dischargeType === "LAMA" && p.kind !== "ASSISTED_FOLLOWUP" && p.lamaRisksExplained !== true) {
    return { ok: false, status: "FAILED", reason: "LAMA discharge requires confirmed risk explanation" }
  }
  if (p.showMeStatus !== undefined && !VALID_SHOW_ME_STATUSES.has(p.showMeStatus)) {
    return { ok: false, status: "FAILED", reason: "Invalid showMeStatus" }
  }
  if (p.cardSnapshot !== undefined) {
    if (!p.cardSnapshot || typeof p.cardSnapshot !== "object" || Array.isArray(p.cardSnapshot)) {
      return { ok: false, status: "FAILED", reason: "Invalid cardSnapshot" }
    }
    if (hasUnsafePrototypeKeys(p.cardSnapshot)) {
      return { ok: false, status: "FAILED", reason: "Invalid cardSnapshot prototype key" }
    }
    const snap = p.cardSnapshot as Record<string, unknown>
    for (const key of ["titleHi", "titleEn", "medicationChange"] as const) {
      if (snap[key] !== undefined && typeof snap[key] !== "string") {
        return { ok: false, status: "FAILED", reason: `Invalid cardSnapshot.${key}` }
      }
    }
  }
  if (p.caseContext !== undefined) {
    if (!p.caseContext || typeof p.caseContext !== "object" || Array.isArray(p.caseContext)) {
      return { ok: false, status: "FAILED", reason: "Invalid caseContext" }
    }
    if (hasUnsafePrototypeKeys(p.caseContext)) {
      return { ok: false, status: "FAILED", reason: "Invalid caseContext prototype key" }
    }
    const cc = p.caseContext as Record<string, unknown>
    for (const key of Object.keys(cc)) {
      if (!CASE_CONTEXT_KEYS.has(key)) {
        return { ok: false, status: "FAILED", reason: `Invalid caseContext.${key}` }
      }
    }
    const checkBoundedText = (key: string, min: number, max: number): string | null => {
      const val = cc[key]
      if (val === undefined) return null
      if (
        typeof val !== "string" ||
        val.trim().length < min ||
        val.length > max ||
        hasControlChars(val)
      ) {
        return `Invalid caseContext.${key}`
      }
      return null
    }
    const textErr =
      checkBoundedText("caseId", 1, 64) ??
      checkBoundedText("nurseIdDemo", 1, 24) ??
      checkBoundedText("bedCaseLabel", 1, 40) ??
      checkBoundedText("treatingDoctorDemo", 1, 40) ??
      checkBoundedText("procedureNote", 1, 60)
    if (textErr) {
      return { ok: false, status: "FAILED", reason: textErr }
    }
    for (const dateKey of ["admissionDate", "dischargeDate"] as const) {
      const dv = cc[dateKey]
      if (dv !== undefined && !isValidLocalCalendarDate(dv)) {
        return { ok: false, status: "FAILED", reason: `Invalid caseContext.${dateKey}` }
      }
    }
    if (
      typeof cc.admissionDate === "string" &&
      typeof cc.dischargeDate === "string" &&
      cc.dischargeDate < cc.admissionDate
    ) {
      return { ok: false, status: "FAILED", reason: "Invalid caseContext date order" }
    }
  }

  // Validate contiguous 1-based turn sequence, repair entries, and raw string round-tripping
  for (let i = 0; i < p.repairs.length; i++) {
    const rep = p.repairs[i]
    if (!rep || typeof rep !== "object" || Array.isArray(rep)) {
      return { ok: false, status: "FAILED", reason: `Invalid repair entry at index ${i}` }
    }
  }
  for (let i = 0; i < p.turns.length; i++) {
    const t = p.turns[i]
    if (
      !t ||
      typeof t !== "object" ||
      Array.isArray(t) ||
      t.seq !== i + 1 ||
      !t.input ||
      typeof t.input !== "object" ||
      typeof t.input.raw !== "string" ||
      !isValidTimestamp(t.at) ||
      t.input.templateId !== p.template.templateId ||
      !t.result ||
      typeof t.result !== "object" ||
      Array.isArray(t.result)
    ) {
      return { ok: false, status: "FAILED", reason: `Invalid turn sequence at index ${i}` }
    }
  }

  // Kind-specific invariants
  if (p.kind === "LIVE_REHEARSAL") {
    if (
      p.mode !== "LIVE" ||
      !p.speechConsent ||
      p.review.role !== "NURSE_REHEARSAL" ||
      !p.review.checkedAnswers ||
      p.review.followUp !== null ||
      typeof p.acceptedA !== "number" ||
      typeof p.acceptedB !== "number" ||
      p.acceptedA >= p.acceptedB
    ) {
      return { ok: false, status: "FAILED", reason: "LIVE_REHEARSAL invariants failed" }
    }
    const tA = p.turns.find(t => t.seq === p.acceptedA)
    const tB = p.turns.find(t => t.seq === p.acceptedB)
    if (
      !tA ||
      !tB ||
      tA.revision !== p.revision ||
      tB.revision !== p.revision ||
      tA.source !== "LIVE" ||
      tB.source !== "LIVE" ||
      tA.speaker !== p.speaker ||
      tB.speaker !== p.speaker ||
      tA.result.outcome !== "READY" ||
      tB.result.outcome !== "GREEN" ||
      tB.result.scenario !== "PASS" ||
      p.turns.some(t => t.seq > tB.seq)
    ) {
      return { ok: false, status: "FAILED", reason: "LIVE_REHEARSAL gates invalid or superseded" }
    }
    if (p.clipDisposition === "ATTACHED") {
      if (
        !p.clipConsent ||
        !p.review.checkedClip ||
        !p.clip ||
        typeof p.clip !== "object" ||
        Array.isArray(p.clip) ||
        typeof p.clip.sha256 !== "string" ||
        !HEX64_RE.test(p.clip.sha256) ||
        p.clip.durationMs !== 5000 ||
        p.clip.mime !== "audio/wav" ||
        p.clip.speaker !== p.speaker
      ) {
        return { ok: false, status: "FAILED", reason: "ATTACHED clip metadata invalid" }
      }
    } else if (
      (p.clipDisposition !== "DECLINED" && p.clipDisposition !== "DEVICE_UNAVAILABLE") ||
      p.clipConsent ||
      p.review.checkedClip ||
      p.clip !== null
    ) {
      return { ok: false, status: "FAILED", reason: "Omitted LIVE clip invariants failed" }
    }
  } else if (p.kind === "EVALUATOR_DEMO") {
    if (
      p.mode !== "EVALUATOR" ||
      !p.presetId ||
      p.speechConsent ||
      p.clipConsent ||
      p.clipDisposition !== "SCRIPTED" ||
      p.clip !== null ||
      p.review.role !== "DEMO_REVIEWER" ||
      !p.review.checkedAnswers ||
      p.review.checkedClip ||
      p.review.followUp !== null ||
      typeof p.acceptedA !== "number" ||
      typeof p.acceptedB !== "number" ||
      p.acceptedA >= p.acceptedB
    ) {
      return { ok: false, status: "FAILED", reason: "EVALUATOR_DEMO invariants failed" }
    }
    const boundPreset = SEED.presets.find(pr => pr.presetId === p.presetId)
    if (!boundPreset || boundPreset.templateId !== p.template.templateId) {
      return { ok: false, status: "FAILED", reason: "Preset does not match template" }
    }
    const tA = p.turns.find(t => t.seq === p.acceptedA)
    const tB = p.turns.find(t => t.seq === p.acceptedB)
    if (
      !tA ||
      !tB ||
      tA.revision !== p.revision ||
      tB.revision !== p.revision ||
      tA.source !== "EVALUATOR" ||
      tB.source !== "EVALUATOR" ||
      tA.result.outcome !== "READY" ||
      tB.result.outcome !== "GREEN" ||
      tB.result.scenario !== "PASS"
    ) {
      return { ok: false, status: "FAILED", reason: "EVALUATOR_DEMO gates invalid" }
    }
  } else if (p.kind === "ASSISTED_FOLLOWUP") {
    if (
      p.mode !== "ASSISTED" ||
      p.review.role !== "COUNSELOR" ||
      !p.review.followUp ||
      !VALID_FOLLOWUPS.has(p.review.followUp) ||
      p.review.checkedAnswers ||
      p.review.checkedClip ||
      p.acceptedA !== null ||
      p.acceptedB !== null ||
      p.clipConsent ||
      p.clipDisposition !== "ASSISTED" ||
      p.clip !== null
    ) {
      return { ok: false, status: "FAILED", reason: "ASSISTED_FOLLOWUP invariants failed" }
    }
  }

  return { ok: true }
}

/** Freeze and hash canonical SessionRecord + optional AudioBlobRecord BEFORE opening Dexie tx. */
export async function prepareReceiptCommit(
  payload: ReceiptPayload,
  wavBlob: Blob | null
): Promise<{ record: SessionRecord; audio: AudioBlobRecord | null }> {
  const canonical = canonicalJSON(payload)
  const payloadBytes = new TextEncoder().encode(canonical)
  const sha256 = await sha256Hex(payloadBytes)

  const record: SessionRecord = {
    sessionId: payload.sessionId,
    createdAt: payload.createdAt,
    templateId: payload.template.templateId,
    kind: payload.kind,
    payload,
    sha256,
  }

  const shapeCheck = validateSessionRecord(record)
  if (!shapeCheck.ok) {
    throw new Error(shapeCheck.reason)
  }

  let audio: AudioBlobRecord | null = null
  if (payload.clipDisposition === "ATTACHED") {
    if (!wavBlob || !payload.clip) {
      throw new Error("ATTACHED disposition requires a WAV Blob and ClipMeta")
    }
    const wavBytes = new Uint8Array(await wavBlob.arrayBuffer())
    const wavSha = await sha256Hex(wavBytes)
    const header = parseWavHeader(wavBytes)
    if (
      wavSha !== payload.clip.sha256 ||
      wavBytes.byteLength !== payload.clip.byteLength ||
      header.sampleRate !== payload.clip.sampleRate
    ) {
      throw new Error("WAV bytes do not match ClipMeta")
    }
    audio = {
      sessionId: payload.sessionId,
      sha256: wavSha,
      wav: wavBlob,
    }
  } else if (wavBlob !== null) {
    throw new Error("Audio blob provided without ATTACHED disposition")
  }

  return { record, audio }
}

/** Verify a stored SessionRecord and optional AudioBlobRecord against canonical hash and WAV RIFF rules. */
export async function verifyStoredReceipt(
  record: SessionRecord | undefined,
  audio: AudioBlobRecord | undefined | null
): Promise<ReceiptVerificationResult> {
  if (!record) {
    return { status: "NOT_FOUND", reason: "Receipt unavailable." }
  }
  const shape = validateSessionRecord(record)
  if (!shape.ok) {
    if (shape.status === "UNSUPPORTED") {
      return { status: "UNSUPPORTED", reason: shape.reason, record }
    }
    return { status: "FAILED", reason: shape.reason, record, audio: audio ?? null }
  }

  let computedSha: string
  try {
    const canonical = canonicalJSON(record.payload)
    computedSha = await sha256Hex(new TextEncoder().encode(canonical))
  } catch (err) {
    return {
      status: "FAILED",
      reason: err instanceof Error ? err.message : "Canonical serialization failed",
      record,
      audio: audio ?? null,
    }
  }
  if (computedSha !== record.sha256) {
    return { status: "FAILED", reason: "Integrity check failed: payload digest mismatch", record, audio: audio ?? null }
  }

  const expectsAudio = record.payload.clipDisposition === "ATTACHED" && record.payload.clip !== null
  if (expectsAudio) {
    if (!audio) {
      return { status: "FAILED", reason: "Integrity check failed: missing attached WAV", record, audio: null }
    }
    if (audio.sessionId !== record.sessionId || audio.sha256 !== record.payload.clip!.sha256) {
      return { status: "FAILED", reason: "Integrity check failed: audio metadata mismatch", record, audio }
    }
    try {
      const wavBytes = new Uint8Array(await audio.wav.arrayBuffer())
      const header = parseWavHeader(wavBytes)
      const wavSha = await sha256Hex(wavBytes)
      if (
        wavBytes.byteLength !== record.payload.clip!.byteLength ||
        header.sampleRate !== record.payload.clip!.sampleRate ||
        wavSha !== record.payload.clip!.sha256
      ) {
        return { status: "FAILED", reason: "Integrity check failed: WAV digest or size mismatch", record, audio }
      }
    } catch (err) {
      return {
        status: "FAILED",
        reason: err instanceof Error ? err.message : "Integrity check failed: invalid WAV bytes",
        record,
        audio,
      }
    }
  } else if (audio) {
    return { status: "FAILED", reason: "Integrity check failed: unexpected attached WAV", record, audio }
  }

  return { status: "VERIFIED", record, audio: audio ?? null }
}

/**
 * Commit frozen SessionRecord + optional AudioBlobRecord atomically using add(), supporting
 * idempotent retry for identical payload/digest and rejecting conflicting IDs, then verify readback.
 * Falls back cleanly to a session-scoped in-memory store if IndexedDB is blocked or over quota.
 */
export async function saveReceiptAtomically(
  db: TeachBackDB,
  prepared: { record: SessionRecord; audio: AudioBlobRecord | null }
): Promise<ReceiptVerificationResult> {
  const { record, audio } = prepared
  const expectedCanonical = canonicalJSON(record.payload)
  const bucket = getFallbackBucket(db)

  const checkFallbackConflict = () => {
    const existingSession = bucket.sessions.get(record.sessionId)
    const existingAudio = bucket.audio.get(record.sessionId)
    if (existingSession) {
      let existingCanonical = ""
      try {
        existingCanonical = canonicalJSON(existingSession.payload)
      } catch {
        throw new ReceiptConflictError("Existing record under sessionId is malformed")
      }
      const samePayload =
        existingSession.sha256 === record.sha256 && existingCanonical === expectedCanonical
      const sameAudioMeta = audio
        ? existingAudio !== undefined &&
        existingAudio.sha256 === audio.sha256 &&
        existingAudio.wav.size === audio.wav.size
        : existingAudio === undefined
      if (!samePayload || !sameAudioMeta) {
        throw new ReceiptConflictError("Conflicting record already exists under this sessionId")
      }
      return true
    }
    if (existingAudio) {
      throw new ReceiptConflictError("Unexpected orphan audio blob exists under this sessionId")
    }
    return false
  }

  try {
    await db.transaction("rw", db.sessions, db.audioBlobs, async () => {
      const existingSession = await db.sessions.get(record.sessionId)
      const existingAudio = await db.audioBlobs.get(record.sessionId)

      if (existingSession) {
        let existingCanonical = ""
        try {
          existingCanonical = canonicalJSON(existingSession.payload)
        } catch {
          throw new ReceiptConflictError("Existing record under sessionId is malformed")
        }
        const samePayload =
          existingSession.sha256 === record.sha256 && existingCanonical === expectedCanonical
        const sameAudioMeta = audio
          ? existingAudio !== undefined &&
          existingAudio.sha256 === audio.sha256 &&
          existingAudio.wav.size === audio.wav.size
          : existingAudio === undefined
        if (!samePayload || !sameAudioMeta) {
          throw new ReceiptConflictError("Conflicting record already exists under this sessionId")
        }
        return
      }

      if (existingAudio) {
        throw new ReceiptConflictError("Unexpected orphan audio blob exists under this sessionId")
      }
      if (audio) {
        await db.audioBlobs.add(audio)
      }
      await db.sessions.add(record)
    })

    // Full readback verification outside write transaction before sealed UI display
    return await loadAndVerifyReceipt(db, record.sessionId)
  } catch (err) {
    if (err instanceof ReceiptConflictError) {
      throw err
    }
    const alreadyExists = checkFallbackConflict()
    if (!alreadyExists) {
      bucket.sessions.set(record.sessionId, record)
      if (audio) {
        bucket.audio.set(record.sessionId, audio)
      }
    }
    const verified = await verifyStoredReceipt(
      bucket.sessions.get(record.sessionId),
      bucket.audio.get(record.sessionId) ?? null
    )
    if (verified.status === "VERIFIED") {
      return { ...verified, fallbackMemory: true }
    }
    return verified
  }
}

export async function loadAndVerifyReceipt(
  db: TeachBackDB,
  sessionId: string
): Promise<ReceiptVerificationResult> {
  let record: SessionRecord | undefined
  let audio: AudioBlobRecord | undefined
  try {
    ;[record, audio] = await Promise.all([
      db.sessions.get(sessionId),
      db.audioBlobs.get(sessionId),
    ])
  } catch {
    record = undefined
    audio = undefined
  }

  if (!record) {
    const bucket = getFallbackBucket(db)
    const fallbackRec = bucket.sessions.get(sessionId)
    const fallbackAud = bucket.audio.get(sessionId) ?? null
    if (fallbackRec) {
      const verified = await verifyStoredReceipt(fallbackRec, fallbackAud)
      return verified.status === "VERIFIED" ? { ...verified, fallbackMemory: true } : verified
    }
  }

  return verifyStoredReceipt(record, audio)
}

export async function listSavedReceipts(db: TeachBackDB): Promise<SessionRecord[]> {
  let diskRows: SessionRecord[] = []
  try {
    diskRows = await db.sessions.orderBy("createdAt").reverse().toArray()
  } catch {
    diskRows = []
  }

  const bucket = getFallbackBucket(db)
  if (bucket.sessions.size === 0) {
    return diskRows
  }

  const merged = new Map<string, SessionRecord>()
  for (const row of diskRows) {
    if (row?.sessionId) merged.set(row.sessionId, row)
  }
  for (const row of bucket.sessions.values()) {
    if (!merged.has(row.sessionId)) {
      merged.set(row.sessionId, row)
    }
  }
  return Array.from(merged.values()).sort((a, b) =>
    String(b?.createdAt ?? "").localeCompare(String(a?.createdAt ?? ""))
  )
}
