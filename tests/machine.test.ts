import { describe, expect, it } from "vitest"
import type { ClipMeta, ParseResult, ReceiptPayload, SlotId, VoiceState } from "../src/domain/contracts"
import { parseMedicalTeachBack, SEED } from "../src/domain/parser"
import {
  buildReceiptPayload,
  canApproveAndSeal,
  canSaveAssistedFollowUp,
  createInitialState,
  isLegalFrameState,
  rehearsalReducer,
  type PreparedCommit,
  type RehearsalAction,
  type RehearsalState,
} from "../src/domain/machine"

const SESSION_A = "0123456789abcdef0123456789abcdef"
const SESSION_B = "fedcba9876543210fedcba9876543210"
const SHA_WAV = "a".repeat(64)
const SHA_REC = "b".repeat(64)

function step(state: RehearsalState, action: RehearsalAction): RehearsalState {
  const next = rehearsalReducer(state, action)
  expect(isLegalFrameState(next.frame, next.voiceState)).toBe(true)
  return next
}

function makeClip(speaker: "Elder Self" | "Caregiver Co-Verified" = "Elder Self"): {
  meta: ClipMeta
  wav: Blob
} {
  const wav = new Blob([new Uint8Array(44 + 80000)], { type: "audio/wav" })
  return {
    meta: {
      sha256: SHA_WAV,
      byteLength: wav.size,
      sampleRate: 8000,
      durationMs: 5000,
      mime: "audio/wav",
      speaker,
    },
    wav,
  }
}

function makePrepared(payload: ReceiptPayload, wav: Blob | null = null): PreparedCommit {
  return {
    record: {
      sessionId: payload.sessionId,
      createdAt: payload.createdAt,
      templateId: payload.template.templateId,
      kind: payload.kind,
      payload,
      sha256: SHA_REC,
    },
    audio: wav && payload.clip ? { sessionId: payload.sessionId, sha256: payload.clip.sha256, wav } : null,
  }
}

function startLiveMorning(speaker: "Elder Self" | "Caregiver Co-Verified" = "Elder Self"): RehearsalState {
  const tmpl = SEED.templates.find(t => t.templateId === "morning_tablet")!
  let s = createInitialState()
  s = step(s, { type: "OPEN_CONSOLE", tab: "LIVE" })
  s = step(s, { type: "SELECT_TEMPLATE", template: tmpl, sessionId: SESSION_A })
  s = step(s, { type: "SET_SPEAKER", speaker })
  s = step(s, { type: "SET_LOCALE", locale: "hi-IN" })
  s = step(s, { type: "SET_SPEECH_CONSENT", consented: true })
  s = step(s, {
    type: "START_PRACTICE",
    capabilities: { secureContext: true, speechRecognition: true },
  })
  return s
}

function submitLiveTurn(
  state: RehearsalState,
  stage: "A" | "B",
  raw: string,
  quality: "USABLE" | "NO_FINAL" | "UNRELIABLE" = "USABLE",
  at = "2026-11-28T06:00:00.000Z"
): RehearsalState {
  const token = state.opToken + 10
  const started = step(state, { type: "START_LISTENING", token })
  const ended = step(started, {
    type: "ASR_SEGMENT_ENDED",
    token,
    finalsText: raw,
    endedAt: 1000,
  })
  const subToken = ended.opToken + 1
  const pending = step(ended, { type: "BEGIN_SUBMIT_STAGE", token: subToken })
  const input = { templateId: state.template!.templateId, stage, raw, quality } as const
  const result: ParseResult = parseMedicalTeachBack(input)
  return step(pending, {
    type: "SUBMIT_TURN",
    token: subToken,
    stage,
    input,
    result,
    at,
    asrEndedAt: 1000,
  })
}

describe("voice state machine", () => {
  it("reaches all 17 VoiceStates cleanly in live flow with attached clip", () => {
    const visited = new Set<VoiceState>()
    let s = createInitialState()
    visited.add(s.voiceState) // setup

    s = startLiveMorning("Elder Self")
    visited.add(s.voiceState) // a_ready

    // Trigger blocked A -> a_listening -> a_review -> a_repair -> a_ready
    s = step(s, { type: "START_LISTENING", token: 1 })
    visited.add(s.voiceState) // a_listening
    s = step(s, { type: "ASR_SEGMENT_ENDED", token: 1, finalsText: "Haan ji.", endedAt: 100 })
    s = step(s, { type: "BEGIN_SUBMIT_STAGE", token: 2 })
    const badInput = {
      templateId: "morning_tablet" as const,
      stage: "A" as const,
      raw: "Haan ji.",
      quality: "USABLE" as const,
    }
    s = step(s, {
      type: "SUBMIT_TURN",
      token: 2,
      stage: "A",
      input: badInput,
      result: parseMedicalTeachBack(badInput),
      at: "2026-11-28T06:00:00.000Z",
    })
    visited.add(s.voiceState) // a_review

    s = step(s, { type: "START_REPAIR" })
    visited.add(s.voiceState) // a_repair
    expect(s.revision).toBe(2)
    expect(s.repairCycles).toBe(1)
    expect(s.repairs[0]).toMatchObject({
      afterSeq: 1,
      revision: 2,
      target: "whole_answer",
    })

    s = step(s, { type: "RESUME_AFTER_REPAIR" })
    s = submitLiveTurn(s, "A", "Aadhi goli subah khali pet. Double dose nahi loongi.")
    expect(s.acceptedA).toBe(2)

    s = step(s, { type: "ADVANCE_TO_STAGE_B" })
    visited.add(s.voiceState) // b_ready

    s = step(s, { type: "START_LISTENING", token: 30 })
    visited.add(s.voiceState) // b_listening
    s = step(s, {
      type: "ASR_SEGMENT_ENDED",
      token: 30,
      finalsText: "Abhi nahi loongi. Nurse se poochhungi.",
      endedAt: 500,
    })
    s = step(s, { type: "BEGIN_SUBMIT_STAGE", token: 31 })
    const goodB = {
      templateId: "morning_tablet" as const,
      stage: "B" as const,
      raw: "Abhi nahi loongi. Nurse se poochhungi.",
      quality: "USABLE" as const,
    }
    s = step(s, {
      type: "SUBMIT_TURN",
      token: 31,
      stage: "B",
      input: goodB,
      result: parseMedicalTeachBack(goodB),
      at: "2026-11-28T06:01:00.000Z",
      asrEndedAt: 500,
    })
    visited.add(s.voiceState) // b_review

    s = step(s, { type: "ENTER_MIC_RELEASE", token: 40 })
    visited.add(s.voiceState) // mic_release
    s = step(s, { type: "MIC_RELEASE_SUCCEEDED", token: 40, releasedAt: 750 })
    visited.add(s.voiceState) // clip_ready

    s = step(s, { type: "REQUEST_RECORDING", token: 41 })
    s = step(s, { type: "RECORDER_STARTED", token: 41 })
    visited.add(s.voiceState) // clip_recording
    s = step(s, { type: "RECORDER_STOPPING", token: 41 })
    visited.add(s.voiceState) // clip_encoding

    const clip = makeClip("Elder Self")
    s = step(s, { type: "RECORDER_ENCODED", token: 41, meta: clip.meta, wav: clip.wav })
    visited.add(s.voiceState) // clip_review

    // Cannot use clip until end-to-end playback completes
    const deniedUse = step(s, { type: "USE_CLIP" })
    expect(deniedUse.voiceState).toBe("clip_review")

    s = step(s, { type: "CLIP_PLAYBACK_ENDED", sha256: clip.meta.sha256 })
    s = step(s, { type: "USE_CLIP" })
    visited.add(s.voiceState) // nurse_review

    // Cannot seal until both checkboxes are confirmed
    expect(canApproveAndSeal(s).ok).toBe(false)
    s = step(s, { type: "SET_CHECKED_ANSWERS", checked: true })
    expect(canApproveAndSeal(s).ok).toBe(false)
    s = step(s, { type: "SET_CHECKED_CLIP", checked: true })
    expect(canApproveAndSeal(s)).toEqual({ ok: true, kind: "LIVE_REHEARSAL" })

    const payload = buildReceiptPayload(s, "2026-11-28T06:02:00.000Z")
    const prepared = makePrepared(payload, clip.wav)
    s = step(s, { type: "APPROVE_AND_SEAL", token: 50, prepared })
    visited.add(s.voiceState) // committing

    // Navigation/discard is blocked while committing
    expect(step(s, { type: "GO_HOME" }).voiceState).toBe("committing")
    expect(step(s, { type: "DISCARD_DRAFT", targetFrame: "F2" }).voiceState).toBe("committing")

    s = step(s, { type: "COMMIT_SUCCEEDED", token: 50, record: prepared.record, audio: prepared.audio })
    visited.add(s.voiceState) // closed

    // Also visit assisted_review via Nurse help
    let sAssisted = startLiveMorning("Caregiver Co-Verified")
    sAssisted = step(sAssisted, { type: "ENTER_NURSE_HELP" })
    visited.add(sAssisted.voiceState) // assisted_review

    expect(visited.size).toBe(17)
  })

  it("enforces two repair cycle limit and routes failed cycle 2 directly to assisted_review", () => {
    let s = startLiveMorning("Elder Self")

    // Initial failure precedes cycle 1
    s = submitLiveTurn(s, "A", "Do goli subah khali pet. Double dose nahi loongi.")
    expect(s.voiceState).toBe("a_review")
    expect(s.repairCycles).toBe(0)

    // Cycle 1: target is dose_qty conflict -> A passes, B fails
    s = step(s, { type: "START_REPAIR" })
    expect(s.repairCycles).toBe(1)
    expect(s.repairs[0].target).toBe("dose_qty")
    s = step(s, { type: "RESUME_AFTER_REPAIR" })
    s = submitLiveTurn(s, "A", "Aadhi goli subah khali pet. Double dose nahi loongi.")
    expect(s.acceptedA).toBe(2)
    s = step(s, { type: "ADVANCE_TO_STAGE_B" })
    s = submitLiveTurn(s, "B", "Khali pet.")
    expect(s.voiceState).toBe("b_review")
    expect(s.acceptedB).toBeNull()

    // Cycle 2: target is scenario -> A passes, B fails -> routes straight to assisted_review
    s = step(s, { type: "START_REPAIR" })
    expect(s.repairCycles).toBe(2)
    expect(s.repairs[1].target).toBe("scenario")
    expect(s.acceptedA).toBeNull()
    s = step(s, { type: "RESUME_AFTER_REPAIR" })
    s = submitLiveTurn(s, "A", "Aadhi goli subah khali pet. Double dose nahi loongi.")
    s = step(s, { type: "ADVANCE_TO_STAGE_B" })
    s = submitLiveTurn(s, "B", "Khali pet.")

    expect(s.frame).toBe("F6")
    expect(s.voiceState).toBe("assisted_review")
    expect(s.mode).toBe("ASSISTED")
    expect(s.acceptedA).toBeNull()
    expect(s.acceptedB).toBeNull()
    expect(s.turns.length).toBe(5)
    expect(s.repairs.length).toBe(2)
  })

  it("ignores stale operation tokens across ASR, release, recording, and commit", () => {
    let s = startLiveMorning("Elder Self")
    s = step(s, { type: "START_LISTENING", token: 5 })
    // Stale token 4 cannot end token 5
    const staleEnd = step(s, { type: "ASR_SEGMENT_ENDED", token: 4, finalsText: "wrong", endedAt: 10 })
    expect(staleEnd.voiceState).toBe("a_listening")
    expect(staleEnd.pausedSegments).toEqual([])

    // Quiet timeout and segment cap respect matching token
    s = step(s, { type: "LISTENING_QUIET_TIMEOUT", token: 4 })
    expect(s.quietWarning).toBe(false)
    s = step(s, { type: "LISTENING_QUIET_TIMEOUT", token: 5 })
    expect(s.quietWarning).toBe(true)

    s = step(s, { type: "LISTENING_SEGMENT_CAP", token: 5, finalsText: "Aadhi goli" })
    expect(s.voiceState).toBe("a_ready")
    expect(s.segmentCapHit).toBe(true)
    expect(s.pausedSegments).toEqual(["Aadhi goli"])

    // Missing end device failure does not create a turn
    s = step(s, { type: "BEGIN_SUBMIT_STAGE", token: 9 })
    s = step(s, { type: "SUBMIT_FAILED_DEVICE", token: 9, message: "Recognition end missing" })
    expect(s.voiceState).toBe("a_ready")
    expect(s.turns).toHaveLength(0)
    expect(s.captureError).toBe("Recognition end missing")
  })

  it("enforces evaluator demo, assisted follow-up, retry commit, and speaker change resets", () => {
    const preset = SEED.presets.find(p => p.presetId === "full_pass")!
    const tmpl = SEED.templates.find(t => t.templateId === preset.templateId)!
    let s = createInitialState()
    s = step(s, { type: "OPEN_CONSOLE", tab: "EVALUATOR" })
    s = step(s, { type: "SELECT_PRESET", preset, template: tmpl, sessionId: SESSION_A })
    expect(s.mode).toBe("EVALUATOR")

    // Cannot start without speaker
    expect(step(s, { type: "START_PRACTICE" }).frame).toBe("F3")

    s = step(s, { type: "SET_SPEAKER", speaker: "Elder Self" })
    s = step(s, { type: "SET_SPEAKER", speaker: "Caregiver Co-Verified", sessionId: SESSION_B })
    expect(s.sessionId).toBe(SESSION_B)

    s = step(s, { type: "START_PRACTICE" })
    // Evaluator submits turns without speech recognition or consent
    const tA = preset.turns[0]
    s = step(s, { type: "BEGIN_SUBMIT_STAGE", token: 20 })
    s = step(s, {
      type: "SUBMIT_TURN",
      token: 20,
      stage: "A",
      input: { templateId: tmpl.templateId, stage: "A", raw: tA.raw, quality: tA.quality },
      result: parseMedicalTeachBack({ templateId: tmpl.templateId, stage: "A", raw: tA.raw, quality: tA.quality }),
      at: "2026-11-28T06:10:00.000Z",
    })
    s = step(s, { type: "ADVANCE_TO_STAGE_B" })
    const tB = preset.turns[1]
    s = step(s, { type: "BEGIN_SUBMIT_STAGE", token: 21 })
    s = step(s, {
      type: "SUBMIT_TURN",
      token: 21,
      stage: "B",
      input: { templateId: tmpl.templateId, stage: "B", raw: tB.raw, quality: tB.quality },
      result: parseMedicalTeachBack({ templateId: tmpl.templateId, stage: "B", raw: tB.raw, quality: tB.quality }),
      at: "2026-11-28T06:11:00.000Z",
    })
    s = step(s, { type: "REVIEW_DEMO" })
    expect(s.clipDisposition).toBe("SCRIPTED")
    s = step(s, { type: "SET_CHECKED_ANSWERS", checked: true })

    const evalPayload = buildReceiptPayload(s, "2026-11-28T06:12:00.000Z")
    expect(evalPayload.kind).toBe("EVALUATOR_DEMO")
    expect(evalPayload.review.role).toBe("DEMO_REVIEWER")
    expect(evalPayload.speechConsent).toBe(false)
    expect(evalPayload.clipConsent).toBe(false)

    // Test failed commit keeps preparedCommit for idempotent retry
    const prepEval = makePrepared(evalPayload)
    s = step(s, { type: "APPROVE_AND_SEAL", token: 22, prepared: prepEval })
    s = step(s, {
      type: "COMMIT_FAILED",
      token: 22,
      error: { message: "QuotaExceededError", indeterminate: false, conflict: false },
    })
    expect(s.voiceState).toBe("nurse_review")
    expect(s.preparedCommit).toEqual(prepEval)

    // Switching to Nurse help from nurse_review clears gates & preserves presetId origin
    s = step(s, { type: "ENTER_NURSE_HELP" })
    expect(s.voiceState).toBe("assisted_review")
    expect(s.acceptedA).toBeNull()
    expect(s.acceptedB).toBeNull()
    expect(s.presetId).toBe("full_pass")
    expect(canSaveAssistedFollowUp(s, "REEXPLAINED").ok).toBe(true)

    const assistedPayload = buildReceiptPayload(s, "2026-11-28T06:13:00.000Z", "REEXPLAINED")
    expect(assistedPayload.kind).toBe("ASSISTED_FOLLOWUP")
    expect(assistedPayload.presetId).toBe("full_pass")
    expect(assistedPayload.review.role).toBe("COUNSELOR")
  })

  it("orders repair target priority conflict > ambiguous > missing by slot order", () => {
    const tmpl = SEED.templates.find(t => t.templateId === "eye_drop")!
    let s = createInitialState()
    s = step(s, { type: "OPEN_CONSOLE", tab: "LIVE" })
    s = step(s, { type: "SELECT_TEMPLATE", template: tmpl, sessionId: SESSION_A })
    s = step(s, { type: "SET_SPEAKER", speaker: "Elder Self" })
    s = step(s, { type: "SET_SPEECH_CONSENT", consented: true })
    s = step(s, { type: "START_PRACTICE" })

    // "Ek taam" leaves frequency AMBIGUOUS while core slots are MISSING
    s = submitLiveTurn(s, "A", "Ek taam.")
    s = step(s, { type: "START_REPAIR" })
    expect(s.repairs[0].target).toBe("frequency" satisfies SlotId)
  })
})
