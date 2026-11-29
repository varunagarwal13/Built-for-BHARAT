import { afterEach, describe, expect, it, vi } from "vitest"
import { analyzeLevelFrames } from "../src/audio/analyser"
import { armRelease, createReleaseLatch } from "../src/audio/release"
import { alternativesDisagree, SegmentAccumulator, selectLocalVoice } from "../src/audio/speech"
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
