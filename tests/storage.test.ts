import "fake-indexeddb/auto"
import { createHash } from "node:crypto"
import { afterEach, describe, expect, it, vi } from "vitest"
import { encodeWav } from "../src/audio/wav"
import { createInitialState, rehearsalReducer, buildReceiptPayload } from "../src/domain/machine"
import { parseMedicalTeachBack, SEED } from "../src/domain/parser"
import {
  buildDictionaryCsv,
  buildDictionaryTxt,
  canonicalJSON,
  generateSessionId,
  getReceiptFilename,
  getWavFilename,
  listSavedReceipts,
  loadAndVerifyReceipt,
  prepareReceiptCommit,
  ReceiptConflictError,
  saveReceiptAtomically,
  sha256Hex,
  sha256Portable,
  TeachBackDB,
  verifyStoredReceipt,
} from "../src/storage"

function nodeSha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex")
}

async function createSampleWav(): Promise<{ wav: Blob; sampleRate: number }> {
  const sampleRate = 8000
  const buf = new Float32Array(sampleRate * 5)
  for (let i = 0; i < buf.length; i++) buf[i] = Math.sin(i * 0.1) * 0.25
  const mockCtx = {
    decodeAudioData: vi.fn().mockResolvedValue({
      sampleRate,
      duration: 5.0,
      length: buf.length,
      numberOfChannels: 1,
      getChannelData: () => buf,
    }),
  } as unknown as BaseAudioContext
  const wav = await encodeWav(new Blob([new Uint8Array(32)], { type: "audio/webm" }), mockCtx)
  return { wav, sampleRate }
}

describe("storage, canonical JSON, SHA-256, dictionary export, and Dexie verification", () => {
  const openDbs: TeachBackDB[] = []

  afterEach(async () => {
    vi.restoreAllMocks()
    while (openDbs.length > 0) {
      const db = openDbs.pop()!
      await db.delete()
    }
  })

  it("matches Node crypto SHA-256 across empty, abc, Devanagari, block padding boundaries, and WAV bytes", async () => {
    const enc = new TextEncoder()
    const abcBytes = enc.encode("abc")
    expect(sha256Portable(abcBytes)).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    )

    const inputs: Uint8Array[] = [
      new Uint8Array(0),
      abcBytes,
      enc.encode("आधी गोली सुबह खाली पेट"),
      new Uint8Array(55).fill(0x61),
      new Uint8Array(56).fill(0x61),
      new Uint8Array(64).fill(0x62),
      new Uint8Array(65).fill(0x63),
      new Uint8Array(119).fill(0x64),
      new Uint8Array(120).fill(0x65),
      new Uint8Array(128).fill(0x66),
    ]
    const { wav } = await createSampleWav()
    inputs.push(new Uint8Array(await wav.arrayBuffer()))

    for (const bytes of inputs) {
      expect(sha256Portable(bytes)).toBe(nodeSha256(bytes))
    }
  })

  it("falls back to sha256Portable when crypto.subtle is absent or rejects", async () => {
    const bytes = new TextEncoder().encode("Haan ji, आधी goli")
    const expected = nodeSha256(bytes)

    const cryptoSpy = vi.spyOn(globalThis, "crypto", "get").mockReturnValue({
      getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto),
    } as Crypto)
    expect(await sha256Hex(bytes)).toBe(expected)
    cryptoSpy.mockRestore()

    const subtleReject = vi.spyOn(globalThis, "crypto", "get").mockReturnValue({
      getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto),
      subtle: {
        digest: vi.fn().mockRejectedValue(new DOMException("Insecure origin", "NotSupportedError")),
      },
    } as unknown as Crypto)
    expect(await sha256Hex(bytes)).toBe(expected)
    subtleReject.mockRestore()
  })

  it("serializes canonicalJSON identically regardless of key insertion order", () => {
    const a = { b: 2, a: [true, null, "नमस्ते", { z: 1, m: 0 }] }
    const b = { a: [true, null, "नमस्ते", { m: 0, z: 1 }], b: 2 }
    expect(canonicalJSON(a)).toBe(canonicalJSON(b))
    expect(() => canonicalJSON({ bad: undefined })).toThrow()
    expect(() => canonicalJSON({ bad: Number.NaN })).toThrow()
  })

  it("exports 60-entry CSV and TXT dictionaries with authorized doctor aliases on nurse", () => {
    const csv = buildDictionaryCsv()
    const csvLines = csv.trimEnd().split("\n")
    expect(csvLines).toHaveLength(61)
    expect(csvLines[0]).toBe("id,roman,devanagari,aliases")
    const nurseRow = csvLines.find(line => line.startsWith("nurse,"))
    expect(nurseRow).toBeDefined()
    expect(nurseRow).toContain("doctor")
    expect(nurseRow).toContain("डॉक्टर")
    expect(nurseRow).toContain("डाक्टर")

    const txt = buildDictionaryTxt()
    expect(txt.endsWith("\n")).toBe(true)
    expect(txt.slice(0, -1).split("\n")).toHaveLength(60)
  })

  it("commits LIVE_REHEARSAL + attached WAV atomically, supports idempotent retry, and detects tampering", async () => {
    const db = new TeachBackDB(`test-db-${generateSessionId()}`)
    openDbs.push(db)
    const { wav, sampleRate } = await createSampleWav()
    const wavSha = await sha256Hex(new Uint8Array(await wav.arrayBuffer()))
    const sessionId = generateSessionId()
    const tmpl = SEED.templates.find(t => t.templateId === "morning_tablet")!

    let s = createInitialState()
    s = rehearsalReducer(s, { type: "OPEN_CONSOLE", tab: "LIVE" })
    s = rehearsalReducer(s, { type: "SELECT_TEMPLATE", template: tmpl, sessionId })
    s = rehearsalReducer(s, { type: "SET_SPEAKER", speaker: "Elder Self" })
    s = rehearsalReducer(s, { type: "SET_SPEECH_CONSENT", consented: true })
    s = rehearsalReducer(s, { type: "START_PRACTICE" })

    const rawA = "Aadhi goli subah khali pet. Double dose nahi loongi."
    s = rehearsalReducer(s, { type: "BEGIN_SUBMIT_STAGE", token: 10 })
    s = rehearsalReducer(s, {
      type: "SUBMIT_TURN",
      token: 10,
      stage: "A",
      input: { templateId: "morning_tablet", stage: "A", raw: rawA, quality: "USABLE" },
      result: parseMedicalTeachBack({ templateId: "morning_tablet", stage: "A", raw: rawA, quality: "USABLE" }),
      at: "2026-11-28T06:00:00.000Z",
      asrEndedAt: 100,
    })
    s = rehearsalReducer(s, { type: "ADVANCE_TO_STAGE_B" })
    const rawB = "Abhi nahi loongi. Nurse se poochhungi."
    s = rehearsalReducer(s, { type: "BEGIN_SUBMIT_STAGE", token: 11 })
    s = rehearsalReducer(s, {
      type: "SUBMIT_TURN",
      token: 11,
      stage: "B",
      input: { templateId: "morning_tablet", stage: "B", raw: rawB, quality: "USABLE" },
      result: parseMedicalTeachBack({ templateId: "morning_tablet", stage: "B", raw: rawB, quality: "USABLE" }),
      at: "2026-11-28T06:01:00.000Z",
      asrEndedAt: 200,
    })
    s = rehearsalReducer(s, { type: "ENTER_MIC_RELEASE", token: 12 })
    s = rehearsalReducer(s, { type: "MIC_RELEASE_SUCCEEDED", token: 12, releasedAt: 500 })
    s = rehearsalReducer(s, { type: "REQUEST_RECORDING", token: 13 })
    s = rehearsalReducer(s, { type: "RECORDER_STARTED", token: 13 })
    s = rehearsalReducer(s, { type: "RECORDER_STOPPING", token: 13 })
    s = rehearsalReducer(s, {
      type: "RECORDER_ENCODED",
      token: 13,
      meta: {
        sha256: wavSha,
        byteLength: wav.size,
        sampleRate,
        durationMs: 5000,
        mime: "audio/wav",
        speaker: "Elder Self",
      },
      wav,
    })
    s = rehearsalReducer(s, { type: "CLIP_PLAYBACK_ENDED", sha256: wavSha })
    s = rehearsalReducer(s, { type: "USE_CLIP" })
    s = rehearsalReducer(s, { type: "SET_CHECKED_ANSWERS", checked: true })
    s = rehearsalReducer(s, { type: "SET_CHECKED_CLIP", checked: true })

    const payload = buildReceiptPayload(s, "2026-11-28T06:02:00.000Z")
    const prepared = await prepareReceiptCommit(payload, wav)

    expect(getReceiptFilename(prepared.record)).toBe(`teachback-LIVE_REHEARSAL-${sessionId}.json`)
    expect(getWavFilename(sessionId)).toBe(`reminder-${sessionId}.wav`)

    const firstSave = await saveReceiptAtomically(db, prepared)
    expect(firstSave.status).toBe("VERIFIED")

    // Idempotent retry succeeds cleanly
    const retrySave = await saveReceiptAtomically(db, prepared)
    expect(retrySave.status).toBe("VERIFIED")

    // Conflicting payload under same sessionId rejects without overwriting
    const alteredPayload = {
      ...payload,
      createdAt: "2026-11-28T06:03:00.000Z",
      review: { ...payload.review, at: "2026-11-28T06:03:00.000Z" },
    }
    const conflicting = await prepareReceiptCommit(alteredPayload, wav)
    await expect(saveReceiptAtomically(db, conflicting)).rejects.toThrow(ReceiptConflictError)

    const listed = await listSavedReceipts(db)
    expect(listed).toHaveLength(1)
    expect(listed[0].sha256).toBe(prepared.record.sha256)

    // Tamper checks
    const tamperedSpeaker = structuredClone(prepared.record)
    tamperedSpeaker.payload.speaker = "Caregiver Co-Verified"
    expect((await verifyStoredReceipt(tamperedSpeaker, prepared.audio)).status).toBe("FAILED")

    const flippedBytes = new Uint8Array(await wav.arrayBuffer())
    flippedBytes[50] ^= 0xff
    const badAudio = {
      sessionId,
      sha256: wavSha,
      wav: new Blob([flippedBytes], { type: "audio/wav" }),
    }
    expect((await verifyStoredReceipt(prepared.record, badAudio)).status).toBe("FAILED")

    const missingAudio = await verifyStoredReceipt(prepared.record, null)
    expect(missingAudio.status).toBe("FAILED")

    const unknownVer = structuredClone(prepared.record) as unknown as { payload: { schemaVersion: number } }
    unknownVer.payload.schemaVersion = 99
    expect((await verifyStoredReceipt(unknownVer as typeof prepared.record, prepared.audio)).status).toBe(
      "UNSUPPORTED"
    )

    expect((await loadAndVerifyReceipt(db, "f".repeat(32))).status).toBe("NOT_FOUND")
  })
})
