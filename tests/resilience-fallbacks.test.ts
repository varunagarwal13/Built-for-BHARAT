import { afterEach, describe, expect, it, vi } from "vitest"
import { analyzeLevelFrames, SILENCE_PEAK_RMS_THRESHOLD } from "../src/audio/analyser"
import { AudioController, computeTtsWatchdogMs, LIVE_MIC_FALLBACK_HINT } from "../src/audio/controller"
import type { SessionRecord } from "../src/domain/contracts"
import { MAX_PARSER_INPUT_CHARS, normalizeIndicUtterance, parseMedicalTeachBack, SEED } from "../src/domain/parser"
import { buildReceiptPayload, createInitialState, rehearsalReducer } from "../src/domain/machine"
import { renderFamilyCardBlob } from "../src/lib/dischargeCardCanvas"
import {
  buildWardShiftAuditCsv,
  canonicalJSON,
  computeWardShiftAuditKpis,
  loadAndVerifyReceipt,
  listSavedReceipts,
  prepareReceiptCommit,
  resetSessionReceiptFallback,
  saveReceiptAtomically,
  sha256Hex,
  verifyReceiptSync,
  type TeachBackDB,
} from "../src/storage"

function buildSampleSealedPayload(sessionId: string) {
  const tmpl = SEED.templates.find(t => t.templateId === "eye_drop")!
  const rawA = "Ek boond subah aur shaam, din mein do baar. Paani se aankh mat dhona."
  const rawB = "Paani se aankh nahi dhoongi. Nurse se poochhungi."
  const preset = SEED.presets[0]
  void preset
  let s = createInitialState()
  s = rehearsalReducer(s, { type: "OPEN_CONSOLE", tab: "LIVE" })
  s = rehearsalReducer(s, { type: "SELECT_TEMPLATE", template: tmpl, sessionId })
  s = rehearsalReducer(s, { type: "SET_SPEAKER", speaker: "Elder Self" })
  s = rehearsalReducer(s, { type: "SET_SPEECH_CONSENT", consented: true })
  s = rehearsalReducer(s, { type: "START_PRACTICE" })
  s = rehearsalReducer(s, { type: "BEGIN_SUBMIT_STAGE", token: 1 })
  s = rehearsalReducer(s, {
    type: "SUBMIT_TURN",
    token: 1,
    stage: "A",
    input: { templateId: "eye_drop", stage: "A", raw: rawA, quality: "USABLE" },
    result: parseMedicalTeachBack({ templateId: "eye_drop", stage: "A", raw: rawA, quality: "USABLE" }),
    at: "2026-11-29T05:00:00.000Z",
  })
  s = rehearsalReducer(s, { type: "ADVANCE_TO_STAGE_B" })
  s = rehearsalReducer(s, { type: "BEGIN_SUBMIT_STAGE", token: 2 })
  s = rehearsalReducer(s, {
    type: "SUBMIT_TURN",
    token: 2,
    stage: "B",
    input: { templateId: "eye_drop", stage: "B", raw: rawB, quality: "USABLE" },
    result: parseMedicalTeachBack({ templateId: "eye_drop", stage: "B", raw: rawB, quality: "USABLE" }),
    at: "2026-11-29T05:00:25.000Z",
  })
  s = rehearsalReducer(s, { type: "ENTER_MIC_RELEASE", token: 3 })
  s = rehearsalReducer(s, { type: "MIC_RELEASE_SUCCEEDED", token: 3, releasedAt: 1000 })
  s = rehearsalReducer(s, { type: "OMIT_CLIP", disposition: "DECLINED" })
  s = rehearsalReducer(s, { type: "SET_DISCHARGE_TYPE", dischargeType: "LAMA" })
  s = rehearsalReducer(s, { type: "SET_LAMA_RISKS_EXPLAINED", checked: true })
  s = rehearsalReducer(s, { type: "SET_SHOW_ME_STATUS", status: "CORRECTED_AT_BEDSIDE" })
  s = rehearsalReducer(s, { type: "SET_CHECKED_ANSWERS", checked: true })
  return buildReceiptPayload(s, "2026-11-29T05:00:40.000Z")
}

describe("clinical reliability & air-gapped failure fallbacks", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it("1. matches WebCrypto SHA-256 bit-for-bit on Devanagari + NABH receipts when crypto.subtle is undefined", async () => {
    const payload = {
      ...buildSampleSealedPayload("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"),
      cardSnapshot: {
        titleHi: "आँख की दवाई (ड्रॉप)",
        titleEn: "Eye-drop card · वार्ड 4",
        medicationChange: "STOP_OLD_MED" as const,
      },
    }
    const encoded = new TextEncoder().encode(canonicalJSON(payload))
    const webCryptoHex = await sha256Hex(encoded)

    const origCrypto = globalThis.crypto
    vi.stubGlobal("crypto", { getRandomValues: origCrypto.getRandomValues.bind(origCrypto), subtle: undefined })
    const portableHex = await sha256Hex(encoded)

    expect(portableHex).toMatch(/^[0-9a-f]{64}$/)
    expect(portableHex).toBe(webCryptoHex)
  })

  it("2. fails closed cleanly in <50ms on 5,000-char garbage input, unknown templateId, and curly quotes", () => {
    expect(MAX_PARSER_INPUT_CHARS).toBe(2000)

    const garbage = "lorem ipsum ".repeat(450)
    expect(garbage.length).toBeGreaterThan(5000)
    const t0 = performance.now()
    const longRes = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: garbage,
      quality: "USABLE",
    })
    const elapsedMs = performance.now() - t0
    expect(elapsedMs).toBeLessThan(50)
    expect(longRes.outcome).not.toBe("GREEN")
    expect(longRes.outcome).not.toBe("READY")

    const unknownRes = parseMedicalTeachBack({
      templateId: "unknown_corrupted_protocol" as unknown as "morning_tablet",
      stage: "B",
      raw: "Abhi nahi loongi. Nurse se poochhungi.",
      quality: "USABLE",
    })
    expect(unknownRes.outcome).toBe("AMBER")
    expect(unknownRes.reason).toBe("SLOT_GAP")
    expect(unknownRes.outcome).not.toBe("GREEN")

    // Curly quotes, zero-width joiners, and multi-line Wispr Flow pastes fold cleanly without breaking parser
    expect(normalizeIndicUtterance("“Aadhi\u200c goli”\n‘subah’.")).toBe('"aadhi goli" \'subah\'.')

    const cleanWisprPaste = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "Aadhi\u200c goli\nsub\u200dah khali pet.\nDouble dose nahi loongi.",
      quality: "USABLE",
    })
    expect(cleanWisprPaste.outcome).toBe("READY")
    expect(cleanWisprPaste.coreScore).toBe(3)

    // Curly-quoted reported speech still fails closed (never false READY/GREEN)
    const reportedQuote = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "B",
      raw: "Doctor boli “abhi loongi”.",
      quality: "USABLE",
    })
    expect(reportedQuote.outcome).toBe("AMBER")
  })

  it("3. enforces rms < 0.004 silence guard, dynamic TTS watchdog formula, 1200ms stop watchdog, and OUTPUT->Prepare race fix", async () => {
    expect(SILENCE_PEAK_RMS_THRESHOLD).toBe(0.004)
    const borderQuiet = new Float32Array(1024).fill(0.0035)
    expect(analyzeLevelFrames([borderQuiet]).isSilent).toBe(true)
    const audible = new Float32Array(1024).fill(0.01)
    expect(analyzeLevelFrames([audible]).isSilent).toBe(false)

    // TTS watchdog formula clamps [4000, 15000]
    expect(computeTtsWatchdogMs("Hi")).toBe(4000)
    expect(computeTtsWatchdogMs("A".repeat(40))).toBe(40 * 110 + 2500)
    expect(computeTtsWatchdogMs("A".repeat(300))).toBe(15000)

    vi.useFakeTimers()
    class StuckStopRecognizer extends EventTarget {
      lang = "hi-IN"
      interimResults = true
      continuous = true
      maxAlternatives = 3
      abortCalled = false
      start() {
        const res = Object.assign([{ transcript: "aadhi goli", confidence: 0.9 }], {
          isFinal: false,
          length: 1,
        })
        const ev = new Event("result") as Event & { resultIndex: number; results: unknown[] }
        ev.resultIndex = 0
        ev.results = [res]
        this.dispatchEvent(ev)
      }
      stop() {
        // Deliberately omit dispatching "end" to simulate stuck Chromium Web Speech engine
      }
      abort() {
        this.abortCalled = true
      }
    }

    let instance: StuckStopRecognizer | null = null
    vi.stubGlobal(
      "SpeechRecognition",
      class extends StuckStopRecognizer {
        constructor() {
          super()
          instance = this
        }
      }
    )

    const ctrl = new AudioController()
    let endedInfo: { finalsText: string; preservedText?: string; error?: string } | null = null
    const startPromise = ctrl.startRecognition({
      locale: "hi-IN",
      templateId: "morning_tablet",
      stage: "A",
      callbacks: {
        onEnded: info => {
          endedInfo = info
        },
      },
    })
    await vi.advanceTimersByTimeAsync(600)
    await startPromise
    expect(ctrl.getOwner()).toBe("ASR")

    ctrl.stopRecognitionOnce()
    await vi.advanceTimersByTimeAsync(1200)

    expect(instance).not.toBeNull()
    expect(ctrl.getOwner()).toBe("IDLE")
    expect(endedInfo).not.toBeNull()
    expect(endedInfo!.preservedText).toBe("aadhi goli")
    expect(endedInfo!.error).toBe(LIVE_MIC_FALLBACK_HINT)

    // Simulate OUTPUT -> confirmHardwareRelease P1 race cleanup
    vi.stubGlobal("SpeechRecognition", class extends EventTarget {
      lang = "hi-IN"
      interimResults = true
      continuous = true
      start() {}
      stop() {
        setTimeout(() => this.dispatchEvent(new Event("end")), 10)
      }
    })
    const ctrl2 = new AudioController()
    const run2 = ctrl2.startRecognition({
      locale: "hi-IN",
      templateId: "morning_tablet",
      stage: "A",
    })
    await vi.advanceTimersByTimeAsync(600)
    await run2
    ctrl2.stopRecognitionOnce()
    await vi.advanceTimersByTimeAsync(20)
    // Put controller into OUTPUT (earcon playing) without resolving before calling confirmHardwareRelease
    const cuePromise = ctrl2.playCue("SLOT_RESULT", true)
    const releasePromise = ctrl2.confirmHardwareRelease()
    await vi.advanceTimersByTimeAsync(350)
    await Promise.all([cuePromise, releasePromise])
    expect(ctrl2.getOwner()).toBe("IDLE")
  })

  it("4. isolates tampered/corrupted records in CSV and KPIs without inflating firstPassGreenPct", async () => {
    const r1 = (await prepareReceiptCommit(buildSampleSealedPayload("11111111111111111111111111111111"), null))
      .record
    const r2 = (await prepareReceiptCommit(buildSampleSealedPayload("22222222222222222222222222222222"), null))
      .record

    // Tamper r3 (still claims acceptedB / zero repairs = fake GREEN, corrupted SHA)
    const rTampered = structuredClone(
      (await prepareReceiptCommit(buildSampleSealedPayload("33333333333333333333333333333333"), null)).record
    )
    rTampered.sha256 = "f".repeat(64)

    expect(verifyReceiptSync(r1).ok).toBe(true)
    expect(verifyReceiptSync(rTampered).ok).toBe(false)
    expect(verifyReceiptSync({ sessionId: "bad" } as unknown as SessionRecord).ok).toBe(false)

    const kpis = computeWardShiftAuditKpis([r1, rTampered, r2])
    // 2 valid first-pass out of 3 total -> 66.7% (NOT 100%)
    expect(kpis.firstPassGreenPct).toBe(66.7)
    // Tampered LAMA row excluded from validated LAMA count
    expect(kpis.lamaCount).toBe(2)

    const csv = buildWardShiftAuditCsv([r1, rTampered, r2])
    expect(csv).toContain("VERIFIED")
    expect(csv).toContain("TAMPERED")
    expect(csv).toContain("TAMPERED_UNVERIFIABLE")
  })

  it("5. falls back cleanly to session-scoped in-memory store when IndexedDB throws SecurityError / QuotaExceededError", async () => {
    const blockedDb = {
      transaction: async () => {
        throw new DOMException("IndexedDB quota/access error", "SecurityError")
      },
      sessions: {
        get: async () => {
          throw new DOMException("SecurityError", "SecurityError")
        },
        orderBy: () => ({
          reverse: () => ({
            toArray: async () => {
              throw new DOMException("SecurityError", "SecurityError")
            },
          }),
        }),
      },
      audioBlobs: {
        get: async () => {
          throw new DOMException("SecurityError", "SecurityError")
        },
      },
    } as unknown as TeachBackDB

    resetSessionReceiptFallback(blockedDb)
    const prepared = await prepareReceiptCommit(
      buildSampleSealedPayload("44444444444444444444444444444444"),
      null
    )

    const saved = await saveReceiptAtomically(blockedDb, prepared)
    expect(saved.status).toBe("VERIFIED")
    if (saved.status === "VERIFIED") {
      expect(saved.fallbackMemory).toBe(true)
    }

    const loaded = await loadAndVerifyReceipt(blockedDb, prepared.record.sessionId)
    expect(loaded.status).toBe("VERIFIED")

    const listed = await listSavedReceipts(blockedDb)
    expect(listed).toHaveLength(1)
    expect(listed[0].sessionId).toBe(prepared.record.sessionId)

    const csv = buildWardShiftAuditCsv(listed)
    expect(csv).toContain("VERIFIED")
    expect(csv).toContain("44444444444444444444444444444444")
    resetSessionReceiptFallback(blockedDb)
  })

  it("6. falls back to canvas.toDataURL when canvas.toBlob returns null and survives stalled document.fonts.ready", async () => {
    vi.useFakeTimers()
    const record = (
      await prepareReceiptCommit(buildSampleSealedPayload("55555555555555555555555555555555"), null)
    ).record

    const tinyPngDataUrl =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
    const fakeCtx = {
      font: "",
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      textBaseline: "top",
      textAlign: "left",
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillText: vi.fn(),
      measureText: (t: string) => ({ width: t.length * 8 }),
    }
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: () => fakeCtx,
      toBlob: (cb: (b: Blob | null) => void) => cb(null),
      toDataURL: () => tinyPngDataUrl,
    }
    vi.stubGlobal("document", {
      fonts: { ready: new Promise<void>(() => undefined) },
      createElement: () => fakeCanvas,
    })

    const blobPromise = renderFamilyCardBlob(record)
    await vi.advanceTimersByTimeAsync(1500)
    const blob = await blobPromise
    expect(blob.type).toBe("image/png")
    expect(blob.size).toBeGreaterThan(20)
  })
})
