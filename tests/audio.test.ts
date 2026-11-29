import { afterEach, describe, expect, it, vi } from "vitest"
import { analyzeLevelFrames } from "../src/audio/analyser"
import { armRelease, createReleaseLatch } from "../src/audio/release"
import {
  alternativesDisagree,
  SegmentAccumulator,
  selectLocalVoice,
  selectBestHindiVoice,
  TIER_PROSODY,
  splitHindiSentences,
  waitForVoices,
} from "../src/audio/speech"
import { encodeWav, parseWavHeader } from "../src/audio/wav"

class MockRecognizer extends EventTarget {
  stopCount = 0
  stop(): void {
    this.stopCount += 1
  }
}

function makeFakeAudioBuffer(opts: {
  sampleRate: number
  durationSec: number
  channels: Float32Array[]
}): AudioBuffer {
  const length = opts.channels[0].length
  return {
    sampleRate: opts.sampleRate,
    duration: opts.durationSec,
    length,
    numberOfChannels: opts.channels.length,
    getChannelData: (idx: number) => opts.channels[idx],
    copyFromChannel: vi.fn(),
    copyToChannel: vi.fn(),
  } as unknown as AudioBuffer
}

function makeMockDecodeContext(buffer: AudioBuffer): BaseAudioContext {
  return {
    decodeAudioData: vi.fn().mockResolvedValue(buffer),
  } as unknown as BaseAudioContext
}

describe("audio hardware release, WAV encoder, analyser, and ASR buffers", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it("enforces 250 ms post-end gap and single stop() on concurrent release calls", async () => {
    vi.useFakeTimers()
    const rec = new MockRecognizer()
    const release = armRelease(rec)

    let resolved = false
    const p1 = release().then(() => {
      resolved = true
    })
    const p2 = release()

    expect(rec.stopCount).toBe(1)

    // Delayed end at t=400ms
    await vi.advanceTimersByTimeAsync(400)
    rec.dispatchEvent(new Event("end"))

    // At t=649ms (249ms after end), latch must still block
    await vi.advanceTimersByTimeAsync(249)
    expect(resolved).toBe(false)

    // At t=650ms (250ms after end), latch resolves
    await vi.advanceTimersByTimeAsync(1)
    await Promise.all([p1, p2])
    expect(resolved).toBe(true)
  })

  it("reuses natural ASR end without calling stop() again", async () => {
    vi.useFakeTimers()
    const rec = new MockRecognizer()
    const latch = createReleaseLatch(rec)

    rec.dispatchEvent(new Event("end"))
    expect(latch.hasEnded()).toBe(true)

    await vi.advanceTimersByTimeAsync(260)
    await latch.release()
    expect(rec.stopCount).toBe(0)
  })

  it("rejects missing recognition end after 2000 ms timeout", async () => {
    vi.useFakeTimers()
    const rec = new MockRecognizer()
    const release = armRelease(rec)

    const expectation = expect(release()).rejects.toThrow("Recognition end missing")
    await vi.advanceTimersByTimeAsync(2000)
    await expectation
    expect(rec.stopCount).toBe(1)
  })

  it("rejects duration outside 4.90-5.25s and empty blobs in encodeWav", async () => {
    const emptyCtx = makeMockDecodeContext(
      makeFakeAudioBuffer({ sampleRate: 16000, durationSec: 5.0, channels: [new Float32Array(80000)] })
    )
    await expect(encodeWav(new Blob([], { type: "audio/webm" }), emptyCtx)).rejects.toThrow(
      "Empty recording"
    )

    const shortBuf = makeFakeAudioBuffer({
      sampleRate: 16000,
      durationSec: 4.14,
      channels: [new Float32Array(Math.round(16000 * 4.14))],
    })
    await expect(
      encodeWav(new Blob([new Uint8Array(100)], { type: "audio/webm" }), makeMockDecodeContext(shortBuf))
    ).rejects.toThrow("Retake five seconds")

    const longBuf = makeFakeAudioBuffer({
      sampleRate: 16000,
      durationSec: 5.26,
      channels: [new Float32Array(Math.round(16000 * 5.26))],
    })
    await expect(
      encodeWav(new Blob([new Uint8Array(100)], { type: "audio/webm" }), makeMockDecodeContext(longBuf))
    ).rejects.toThrow("Retake five seconds")
  })

  it("mixes stereo to mono PCM16, clamps extremes, and writes exact 5s RIFF/WAVE header", async () => {
    const rate = 8000
    const len = Math.round(rate * 4.95) // 4.95s -> zero-pads tail to 5.000s
    const left = new Float32Array(len)
    const right = new Float32Array(len)
    left[0] = 1.5
    right[0] = 1.5 // average clamped to +1 -> 32767
    left[1] = -1.5
    right[1] = -1.5 // average clamped to -1 -> -32768
    left[2] = 0.5
    right[2] = -0.5 // cancels to 0

    const wav = await encodeWav(
      new Blob([new Uint8Array(64)], { type: "audio/webm" }),
      makeMockDecodeContext(makeFakeAudioBuffer({ sampleRate: rate, durationSec: 4.95, channels: [left, right] }))
    )

    expect(wav.type).toBe("audio/wav")
    const bytes = new Uint8Array(await wav.arrayBuffer())
    const header = parseWavHeader(bytes)
    expect(header.sampleRate).toBe(8000)
    expect(header.channels).toBe(1)
    expect(header.bitsPerSample).toBe(16)
    expect(header.byteRate).toBe(16000)
    expect(header.dataSize).toBe(8000 * 2 * 5)
    expect(bytes.byteLength).toBe(44 + 8000 * 2 * 5)

    const view = new DataView(bytes.buffer)
    expect(view.getInt16(44, true)).toBe(32767)
    expect(view.getInt16(46, true)).toBe(-32768)
    expect(view.getInt16(48, true)).toBe(0)
    // Tail zero-padded sample
    expect(view.getInt16(bytes.byteLength - 2, true)).toBe(0)
  })

  it("detects silence and repeated saturation in AnalyserNode frames", () => {
    const quiet = new Float32Array(1024).fill(0.001)
    expect(analyzeLevelFrames([quiet, quiet]).isSilent).toBe(true)

    const good = new Float32Array(1024).fill(0.1)
    const goodRes = analyzeLevelFrames([good, good])
    expect(goodRes.isSilent).toBe(false)
    expect(goodRes.isClipped).toBe(false)

    const clipped = new Float32Array(1024).fill(0.995)
    expect(analyzeLevelFrames([clipped, good, good, good, good]).isClipped).toBe(true)
  })

  it("deduplicates same (runId, resultIndex) finals and flags disagreeing ASR alternatives", () => {
    const acc = new SegmentAccumulator()
    acc.upsertResult(
      1,
      0,
      { isFinal: false, length: 1, 0: { transcript: "do..." } },
      "morning_tablet",
      "A"
    )
    expect(acc.getSnapshotQuality()).toEqual({ raw: "", quality: "NO_FINAL" })

    acc.upsertResult(
      1,
      0,
      { isFinal: true, length: 1, 0: { transcript: "Aadhi goli" } },
      "morning_tablet",
      "A"
    )
    acc.upsertResult(
      1,
      0,
      { isFinal: true, length: 1, 0: { transcript: "Aadhi goli" } },
      "morning_tablet",
      "A"
    )
    expect(acc.getJoinedFinals()).toBe("Aadhi goli")

    expect(
      alternativesDisagree(["Aadhi goli", "Do goli"], "morning_tablet", "A")
    ).toBe(true)
    expect(
      alternativesDisagree(["Abhi nahi loongi", "Abhi loongi"], "morning_tablet", "B")
    ).toBe(true)

    acc.upsertResult(
      2,
      0,
      {
        isFinal: true,
        length: 2,
        0: { transcript: "Do goli" },
        1: { transcript: "Aadhi goli" },
      },
      "morning_tablet",
      "A"
    )
    expect(acc.getSnapshotQuality()).toEqual({
      raw: "Aadhi goli Do goli",
      quality: "UNRELIABLE",
    })
  })

  it("selects strictly local installed TTS voices", () => {
    const voices = [
      { lang: "hi-IN", localService: false, name: "Google Cloud Hindi" },
      { lang: "en-IN", localService: true, name: "Microsoft Heera" },
      { lang: "hi-IN", localService: true, name: "Microsoft Kalpana" },
    ] as unknown as SpeechSynthesisVoice[]

    expect(selectLocalVoice(voices, "hi-IN")?.name).toBe("Microsoft Kalpana")
    expect(selectLocalVoice(voices, "en-IN")?.name).toBe("Microsoft Heera")
    expect(
      selectLocalVoice([{ lang: "hi-IN", localService: false } as SpeechSynthesisVoice], "hi-IN")
    ).toBeNull()
  })
})

describe("TTS voice ranking, prosody, and acoustic helpers", () => {
  it("selectBestHindiVoice prefers Microsoft Swara Online (Natural) over Microsoft Hemant (Tier 1 > Tier 2)", () => {
    const voices = [
      { lang: "hi-IN", name: "Microsoft Hemant", localService: true },
      { lang: "hi-IN", name: "Microsoft Swara Online (Natural)", localService: false },
      { lang: "en-US", name: "Google US English", localService: false },
    ] as unknown as SpeechSynthesisVoice[]
    const result = selectBestHindiVoice(voices)
    expect(result.tier).toBe(1)
    expect(result.voice?.name).toBe("Microsoft Swara Online (Natural)")
  })

  it("selectBestHindiVoice prefers Google हिन्दी (online) over Microsoft Hemant (SAPI5)", () => {
    const voices = [
      { lang: "hi-IN", name: "Microsoft Hemant", localService: true },
      { lang: "hi-IN", name: "Google हिन्दी", localService: false },
    ] as unknown as SpeechSynthesisVoice[]
    const result = selectBestHindiVoice(voices)
    expect(result.tier).toBe(1)
    expect(result.voice?.name).toBe("Google हिन्दी")
  })

  it("selectBestHindiVoice skips known harsh SAPI5 (Hemant) in Tier 2 when no Tier 1 exists", () => {
    const voices = [
      { lang: "hi-IN", name: "Microsoft Hemant", localService: true },
      { lang: "hi-IN", name: "Microsoft Heera", localService: true },
    ] as unknown as SpeechSynthesisVoice[]
    const result = selectBestHindiVoice(voices)
    expect(result.tier).toBe(2)
    expect(result.voice?.name).toBe("Microsoft Heera")
  })

  it("selectBestHindiVoice falls back to Tier 3 en-IN when no Hindi voice exists", () => {
    const voices = [
      { lang: "en-IN", name: "Microsoft Heera", localService: true },
      { lang: "en-US", name: "Google US English", localService: false },
    ] as unknown as SpeechSynthesisVoice[]
    const result = selectBestHindiVoice(voices)
    expect(result.tier).toBe(3)
    expect(result.voice?.lang).toBe("en-IN")
  })

  it("selectBestHindiVoice returns { voice: null, tier: 3 } for empty voice list", () => {
    const result = selectBestHindiVoice([])
    expect(result.tier).toBe(3)
    expect(result.voice).toBeNull()
  })

  it("TIER_PROSODY: Tier 1 rate=0.93, Tier 2/3 rate=0.98 (never below 0.93 to avoid SAPI5 artefacts)", () => {
    expect(TIER_PROSODY[1].rate).toBe(0.93)
    expect(TIER_PROSODY[2].rate).toBe(0.98)
    expect(TIER_PROSODY[3].rate).toBe(0.98)
    // All tiers must have rate >= 0.93
    for (const tier of [1, 2, 3] as const) {
      expect(TIER_PROSODY[tier].rate).toBeGreaterThanOrEqual(0.93)
      expect(TIER_PROSODY[tier].pitch).toBeGreaterThan(0)
      expect(TIER_PROSODY[tier].volume).toBeGreaterThan(0)
    }
  })

  it("splitHindiSentences splits on danda (।) and question mark boundaries", () => {
    const result = splitHindiSentences("सुबह एक गोली लें। रात को भी एक गोली लें। ठीक है?")
    expect(result).toHaveLength(3)
    expect(result[0]).toBe("सुबह एक गोली लें।")
    expect(result[1]).toBe("रात को भी एक गोली लें।")
    expect(result[2]).toBe("ठीक है?")
  })

  it("splitHindiSentences returns single-element array when no sentence boundary found", () => {
    const result = splitHindiSentences("सुबह एक गोली लें")
    expect(result).toHaveLength(1)
    expect(result[0]).toBe("सुबह एक गोली लें")
  })

  it("splitHindiSentences filters empty strings from blank input", () => {
    expect(splitHindiSentences("")).toHaveLength(0)
    expect(splitHindiSentences("   ")).toHaveLength(0)
  })

  it("waitForVoices resolves immediately when speechSynthesis is absent (non-browser env)", async () => {
    // In Vitest (Node), globalThis.speechSynthesis is undefined — must resolve to []
    const voices = await waitForVoices(100)
    expect(Array.isArray(voices)).toBe(true)
    expect(voices).toHaveLength(0)
  })

  it("waitForVoices resolves immediately when voices already loaded", async () => {
    const fakeVoice = { lang: "hi-IN", name: "FakeVoice", localService: true } as SpeechSynthesisVoice
    const fakeSynth = {
      getVoices: () => [fakeVoice],
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }
    const original = globalThis.speechSynthesis
    Object.defineProperty(globalThis, "speechSynthesis", { value: fakeSynth, configurable: true })
    try {
      const voices = await waitForVoices(100)
      expect(voices).toHaveLength(1)
      expect(voices[0].name).toBe("FakeVoice")
      // Should NOT have called addEventListener since voices were already available
      expect(fakeSynth.addEventListener).not.toHaveBeenCalled()
    } finally {
      Object.defineProperty(globalThis, "speechSynthesis", { value: original, configurable: true })
    }
  })
})
