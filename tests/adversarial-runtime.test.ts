import { afterEach, describe, expect, it, vi } from "vitest"
import { analyzeLevelFrames } from "../src/audio/analyser"
import { AudioController } from "../src/audio/controller"
import { playEarcon } from "../src/audio/earcons"
import { encodeWav, parseWavHeader } from "../src/audio/wav"

describe("Audio Lifecycle, Race Safety & WAV Boundary Certification", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("1. classifies silent (0.0 RMS), near-silent (<0.004 RMS), and clipped (1.0) buffers while keeping valid RIFF/WAVE headers", async () => {
    const sampleRate = 16000
    const length = sampleRate * 5

    for (const [amp, expectedSilent, expectedClipped] of [
      [0.0, true, false],
      [0.003, true, false],
      [0.2, false, false],
      [1.0, false, true],
    ] as const) {
      const samples = new Float32Array(length)
      for (let i = 0; i < length; i++) {
        samples[i] = amp === 0 ? 0 : i % 2 === 0 ? amp : -amp
      }
      const analysis = analyzeLevelFrames([samples])
      expect(analysis.isSilent).toBe(expectedSilent)
      expect(analysis.isClipped).toBe(expectedClipped)

      const fakeCtx = {
        decodeAudioData: async () => ({
          duration: 5.0,
          sampleRate,
          numberOfChannels: 1,
          length,
          getChannelData: () => samples,
        }),
      } as unknown as BaseAudioContext
      const wavBlob = await encodeWav(new Blob([new Uint8Array(16)], { type: "audio/webm" }), fakeCtx)
      const header = parseWavHeader(new Uint8Array(await wavBlob.arrayBuffer()))
      expect(header.sampleRate).toBe(sampleRate)
      expect(header.channels).toBe(1)
      expect(header.bitsPerSample).toBe(16)
      expect(header.dataOffset).toBe(44)
      expect(header.dataSize).toBe(sampleRate * 2 * 5)
    }
  })

  it("2. cancels speakLocalPrompt cleanly during waitForVoices hydration without ghost synth.speak or stuck OUTPUT owner", async () => {
    const listeners = new Map<string, Set<EventListener>>()
    let spokeCount = 0
    let cancelCount = 0

    vi.stubGlobal("speechSynthesis", {
      getVoices: () => [],
      addEventListener: (ev: string, fn: EventListener) => {
        if (!listeners.has(ev)) listeners.set(ev, new Set())
        listeners.get(ev)!.add(fn)
      },
      removeEventListener: (ev: string, fn: EventListener) => {
        listeners.get(ev)?.delete(fn)
      },
      speak: () => {
        spokeCount += 1
      },
      cancel: () => {
        cancelCount += 1
      },
    })
    vi.stubGlobal(
      "SpeechSynthesisUtterance",
      class {
        text: string
        voice: unknown = null
        lang = "hi-IN"
        rate = 1
        pitch = 1
        volume = 1
        onend: (() => void) | null = null
        onerror: (() => void) | null = null
        constructor(text: string) {
          this.text = text
        }
      }
    )

    const ctrl = new AudioController()
    const speakPromise = ctrl.speakLocalPrompt("Sawaal test?", "hi-IN", { watchdogMs: 100 })
    expect(ctrl.getOwner()).toBe("OUTPUT")

    ctrl.teardown()
    expect(ctrl.getOwner()).toBe("IDLE")

    // Delayed voices hydration arriving post-teardown must NOT trigger speech or hijack owner
    const voice = { name: "Microsoft Swara Natural", lang: "hi-IN", localService: true } as SpeechSynthesisVoice
    ;(globalThis.speechSynthesis as unknown as { getVoices: () => SpeechSynthesisVoice[] }).getVoices = () => [voice]
    for (const fn of listeners.get("voiceschanged") ?? []) {
      fn(new Event("voiceschanged"))
    }

    const res = await speakPromise
    expect(res).toEqual({ spoken: false, completedSafely: false })
    expect(spokeCount).toBe(0)
    expect(cancelCount).toBeGreaterThanOrEqual(1)
    expect(ctrl.getOwner()).toBe("IDLE")
  })

  it("3. aborts scheduled earcons immediately and pauses preview + revokes blob: URLs on teardown", async () => {
    let oscAbortStops = 0
    const fakeCtx = {
      state: "running",
      currentTime: 0,
      destination: {},
      createOscillator: () => ({
        type: "sine",
        frequency: { setValueAtTime: () => {} },
        connect: () => {},
        start: () => {},
        stop: () => {
          oscAbortStops += 1
        },
        disconnect: () => {},
      }),
      createGain: () => ({
        gain: { setValueAtTime: () => {}, linearRampToValueAtTime: () => {} },
        connect: () => {},
      }),
      close: async () => {},
    } as unknown as AudioContext

    const ac = new AbortController()
    const earconPromise = playEarcon("RECEIPT_SEALED", { context: fakeCtx, signal: ac.signal })
    setTimeout(() => ac.abort(), 5)
    await earconPromise
    // 3 tones * (1 scheduled stop(tEnd) + 1 abort stop())
    expect(oscAbortStops).toBe(6)

    const revoked: string[] = []
    let paused = false
    let clearedSrc = false
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: () => "blob:http://localhost:3000/test-wav-id",
      revokeObjectURL: (u: string) => {
        revoked.push(u)
      },
    })
    vi.stubGlobal(
      "Audio",
      class extends EventTarget {
        src: string
        constructor(url: string) {
          super()
          this.src = url
        }
        play = async () => {}
        pause = () => {
          paused = true
        }
        set srcProp(v: string) {
          this.src = v
        }
      }
    )
    const OriginalAudio = globalThis.Audio
    vi.stubGlobal(
      "Audio",
      class extends OriginalAudio {
        pause() {
          paused = true
          super.pause()
        }
        override addEventListener(type: string, listener: EventListenerOrEventListenerObject, opts?: boolean | AddEventListenerOptions) {
          super.addEventListener(type, listener, opts)
        }
      }
    )

    const ctrl = new AudioController()
    await ctrl.playPreview(new Blob([new Uint8Array(64)], { type: "audio/wav" }))
    const previewAudio = (ctrl as unknown as { activePreviewAudio: HTMLAudioElement | null }).activePreviewAudio
    ctrl.teardown()
    if (previewAudio) {
      clearedSrc = previewAudio.src === ""
    }
    expect(paused).toBe(true)
    expect(clearedSrc).toBe(true)
    expect(revoked).toEqual(["blob:http://localhost:3000/test-wav-id"])
    expect(ctrl.getOwner()).toBe("IDLE")
  })
})
