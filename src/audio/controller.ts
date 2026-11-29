import type { ClipMeta, Earcon, Locale, Quality, SpeakerTag, Stage, TemplateId } from "../domain/contracts"
import { sha256Hex } from "../storage/hash"
import { startStreamLevelMonitor, type LevelAnalysis } from "./analyser"
import { playEarcon } from "./earcons"
import { createReleaseLatch, type ReleaseLatch } from "./release"
import {
  getSpeechRecognitionConstructor,
  SegmentAccumulator,
  selectLocalVoice,
  selectBestHindiVoice,
  splitHindiSentences,
  waitForVoices,
  TIER_PROSODY,
  type SpeechRecognitionEventLike,
  type SpeechRecognitionLike,
} from "./speech"
import { encodeWav } from "./wav"

export type AudioOwner = "IDLE" | "OUTPUT" | "ASR" | "RELEASE" | "RECORDING"

const QUIET_PROMPT_MS = 12_000
const SEGMENT_CAP_MS = 30_000
const OUTPUT_DRAIN_GAP_MS = 250
const STOP_WATCHDOG_MS = 1_200
const ERROR_END_WATCHDOG_MS = 450
const RECORDER_DURATION_MS = 5_000
const RECORDER_STARTUP_TIMEOUT_MS = 4_000

export const LIVE_MIC_FALLBACK_HINT =
  "Live mic unavailable — dictate here with Wispr Flow or type"

export function computeTtsWatchdogMs(text: string): number {
  return Math.min(15_000, Math.max(4_000, text.length * 110 + 2_500))
}

const CANDIDATE_RECORDING_MIMES = [
  "audio/webm;codecs=opus",
  "audio/mp4",
  "audio/webm",
  "audio/ogg;codecs=opus",
] as const

export function pickSupportedRecorderMime(): string | undefined {
  if (typeof globalThis.MediaRecorder === "undefined") return undefined
  const isSupported = globalThis.MediaRecorder.isTypeSupported?.bind(globalThis.MediaRecorder)
  if (!isSupported) return undefined
  for (const mime of CANDIDATE_RECORDING_MIMES) {
    if (isSupported(mime)) return mime
  }
  return undefined
}

export interface RecognitionRunCallbacks {
  onInterim?: (text: string) => void
  onFinalsChanged?: (joined: string) => void
  onQuietTimeout?: () => void
  onSegmentCap?: (finalsText: string) => void
  onEnded?: (info: { finalsText: string; preservedText?: string; endedAt: number; error?: string }) => void
}

export interface RecordCallbacks {
  onPreparing?: () => void
  onStarted?: () => void
  onLevel?: (rms: number) => void
  onEncoding?: () => void
}

export interface RecordedClipResult {
  meta: ClipMeta
  wav: Blob
  analysis: LevelAnalysis
}

/**
 * Single imperative hardware/audio controller mediating TTS, earcons, Web Speech ASR,
 * release latches, MediaRecorder + shared AnalyserNode, and WAV preview playback.
 */
export class AudioController {
  private owner: AudioOwner = "IDLE"
  private generation = 0
  private lastOutputFinishedAt = 0
  private lastAsrEndedAt: number | null = null

  private activeRecognition: SpeechRecognitionLike | null = null
  private activeLatch: ReleaseLatch | null = null
  private activeAsrRunId = 0
  private accumulator = new SegmentAccumulator()
  private quietTimer: ReturnType<typeof setTimeout> | null = null
  private capTimer: ReturnType<typeof setTimeout> | null = null
  private stopWatchdogTimer: ReturnType<typeof setTimeout> | null = null
  private errorEndWatchdogTimer: ReturnType<typeof setTimeout> | null = null
  private activeAsrForceFinish: ((forcedError?: string) => void) | null = null

  private activeStream: MediaStream | null = null
  private activeRecorder: MediaRecorder | null = null
  private activeAudioCtx: AudioContext | null = null
  private activePreviewAudio: HTMLAudioElement | null = null
  private activePreviewUrl: string | null = null
  private activeOutputAbort: AbortController | null = null
  private lifecycleCleanup: (() => void) | null = null

  getOwner(): AudioOwner {
    return this.owner
  }

  getGeneration(): number {
    return this.generation
  }

  getLastAsrEndedAt(): number | null {
    return this.lastAsrEndedAt
  }

  resetSessionBuffers(): void {
    this.accumulator.reset()
    this.lastAsrEndedAt = null
  }

  /** Cancel active speech/earcon/preview output and bump generation to retire pending callbacks. */
  cancelOutput(): void {
    this.generation += 1
    this.activeOutputAbort?.abort()
    this.activeOutputAbort = null
    if (typeof globalThis.speechSynthesis !== "undefined") {
      try {
        globalThis.speechSynthesis.cancel()
      } catch {
        // Ignore synthesis cancel failures on headless platforms.
      }
    }
    this.stopPreview()
    if (this.owner === "OUTPUT") {
      this.owner = "IDLE"
    }
  }

  /** Speak text with warm Hindi voice selection, tier-aware prosody, and sentence-split pauses.
   *  Falls back gracefully (spoken=false, completedSafely=true) when no voice or synth is available.
   */
  async speakLocalPrompt(
    text: string,
    locale: Locale,
    options: { watchdogMs?: number } = {}
  ): Promise<{ spoken: boolean; completedSafely: boolean }> {
    if (this.owner !== "IDLE") {
      throw new Error(`Cannot start prompt playback while owner is ${this.owner}`)
    }
    const synth = typeof globalThis.speechSynthesis !== "undefined" ? globalThis.speechSynthesis : null
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
      return { spoken: false, completedSafely: true }
    }

    const gen = ++this.generation
    this.owner = "OUTPUT"
    const abortCtrl = new AbortController()
    this.activeOutputAbort = abortCtrl
    const watchdogMs = options.watchdogMs ?? computeTtsWatchdogMs(text)
    const INTER_SENTENCE_GAP_MS = 160

    try {
      // Reserve OUTPUT ownership BEFORE awaiting voices so teardown/cancel/ASR during hydration aborts cleanly.
      const voices = await Promise.race([
        waitForVoices(350),
        new Promise<SpeechSynthesisVoice[]>(resolve => {
          if (abortCtrl.signal.aborted) {
            resolve([])
            return
          }
          abortCtrl.signal.addEventListener("abort", () => resolve([]), { once: true })
        }),
      ])
      if (abortCtrl.signal.aborted || gen !== this.generation) {
        return { spoken: false, completedSafely: false }
      }

      // Try tiered Hindi voice selection; fall back to legacy local-only selector
      const { voice: bestVoice, tier } = selectBestHindiVoice(voices)
      const voice = bestVoice ?? selectLocalVoice(voices, locale)
      if (!voice) {
        return { spoken: false, completedSafely: true }
      }
      const prosody = TIER_PROSODY[tier]
      const chunks = splitHindiSentences(text)

      try {
        synth.cancel()
      } catch {
        // Ignore
      }

      const speakChunk = (chunk: string): Promise<{ spoken: boolean; completedSafely: boolean }> =>
        new Promise((resolve) => {
          if (abortCtrl.signal.aborted) {
            resolve({ spoken: false, completedSafely: false })
            return
          }
          let settled = false
          let timer: ReturnType<typeof setTimeout> | undefined
          const finish = (spoken: boolean, completedSafely: boolean) => {
            if (settled) return
            settled = true
            if (timer !== undefined) clearTimeout(timer)
            resolve({ spoken, completedSafely })
          }

          const utter = new SpeechSynthesisUtterance(chunk)
          utter.voice = voice
          utter.lang = voice.lang || locale
          utter.rate = prosody.rate
          utter.pitch = prosody.pitch
          utter.volume = prosody.volume
          utter.onend = () => {
            this.lastOutputFinishedAt = performance.now()
            finish(true, gen === this.generation)
          }
          utter.onerror = () => {
            this.lastOutputFinishedAt = performance.now()
            finish(false, true)
          }
          abortCtrl.signal.addEventListener(
            "abort",
            () => {
              try { synth.cancel() } catch { /* Ignore */ }
              finish(false, false)
            },
            { once: true }
          )
          timer = setTimeout(() => {
            try { synth.cancel() } catch { /* Ignore */ }
            this.lastOutputFinishedAt = performance.now()
            finish(true, true)
          }, watchdogMs)

          try {
            synth.speak(utter)
          } catch {
            finish(false, true)
          }
        })

      let overallSpoken = false
      let overallSafe = true

      for (let i = 0; i < chunks.length; i++) {
        if (abortCtrl.signal.aborted || gen !== this.generation) {
          overallSafe = false
          break
        }
        const result = await speakChunk(chunks[i])
        if (result.spoken) overallSpoken = true
        if (!result.completedSafely) {
          overallSafe = false
          break
        }
        // Inter-sentence breath pause (skipped after last chunk)
        if (i < chunks.length - 1 && !abortCtrl.signal.aborted) {
          await new Promise<void>(r => {
            const t = setTimeout(r, INTER_SENTENCE_GAP_MS)
            abortCtrl.signal.addEventListener("abort", () => { clearTimeout(t); r() }, { once: true })
          })
        }
      }

      return { spoken: overallSpoken, completedSafely: overallSafe }
    } finally {
      if (this.activeOutputAbort === abortCtrl) {
        this.activeOutputAbort = null
      }
      if (this.owner === "OUTPUT") {
        this.owner = "IDLE"
      }
    }
  }

  async playCue(kind: Earcon, matched?: boolean): Promise<void> {
    if (this.owner !== "IDLE") return
    const abortCtrl = new AbortController()
    this.activeOutputAbort = abortCtrl
    this.owner = "OUTPUT"
    try {
      await playEarcon(kind, { matched, signal: abortCtrl.signal })
      this.lastOutputFinishedAt = performance.now()
    } finally {
      if (this.activeOutputAbort === abortCtrl) {
        this.activeOutputAbort = null
      }
      if (this.owner === "OUTPUT") {
        this.owner = "IDLE"
      }
    }
  }

  private clearAsrTimers(): void {
    if (this.quietTimer !== null) {
      clearTimeout(this.quietTimer)
      this.quietTimer = null
    }
    if (this.capTimer !== null) {
      clearTimeout(this.capTimer)
      this.capTimer = null
    }
    if (this.stopWatchdogTimer !== null) {
      clearTimeout(this.stopWatchdogTimer)
      this.stopWatchdogTimer = null
    }
    if (this.errorEndWatchdogTimer !== null) {
      clearTimeout(this.errorEndWatchdogTimer)
      this.errorEndWatchdogTimer = null
    }
  }

  private async ensureQuietOutputGap(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) return
    const elapsed = performance.now() - this.lastOutputFinishedAt
    const waitMs = Math.max(0, OUTPUT_DRAIN_GAP_MS - elapsed)
    if (waitMs > 0) {
      await new Promise<void>(r => {
        const timer = setTimeout(r, Math.ceil(waitMs))
        signal?.addEventListener(
          "abort",
          () => {
            clearTimeout(timer)
            r()
          },
          { once: true }
        )
      })
    }
  }

  /** Reserve ASR ownership, drain output, play MIC_LIVE, and start recognition with armed end latch. */
  async startRecognition(params: {
    locale: Locale
    templateId: TemplateId
    stage: Stage
    appendToExisting?: boolean
    callbacks?: RecognitionRunCallbacks
  }): Promise<number> {
    if (this.owner !== "IDLE") {
      throw new Error(`Microphone/output busy (${this.owner})`)
    }
    const Ctor = getSpeechRecognitionConstructor()
    if (!Ctor) {
      throw new Error("Speech recognition is not supported in this browser")
    }

    this.stopPreview()
    const gen = ++this.generation
    this.owner = "ASR"
    const abortCtrl = new AbortController()
    this.activeOutputAbort = abortCtrl

    try {
      if (!params.appendToExisting) {
        this.accumulator.reset()
      }
      await this.ensureQuietOutputGap(abortCtrl.signal)
      if (abortCtrl.signal.aborted || gen !== this.generation) {
        throw new Error("Recognition start cancelled")
      }

      // Play MIC_LIVE cue before opening ASR
      await playEarcon("MIC_LIVE", { signal: abortCtrl.signal })
      this.lastOutputFinishedAt = performance.now()
      await this.ensureQuietOutputGap(abortCtrl.signal)
      if (abortCtrl.signal.aborted || gen !== this.generation) {
        throw new Error("Recognition start cancelled")
      }
      if (this.activeOutputAbort === abortCtrl) {
        this.activeOutputAbort = null
      }

      const recognition = new Ctor()
      recognition.lang = params.locale
      recognition.interimResults = true
      recognition.continuous = true
      if ("maxAlternatives" in recognition) {
        recognition.maxAlternatives = 3
      }

      const runId = ++this.activeAsrRunId
      const latch = createReleaseLatch(recognition, { timeoutMs: STOP_WATCHDOG_MS })
      this.activeRecognition = recognition
      this.activeLatch = latch

      const armQuietTimer = () => {
        if (this.quietTimer !== null) clearTimeout(this.quietTimer)
        this.quietTimer = setTimeout(() => {
          if (gen === this.generation && this.owner === "ASR") {
            params.callbacks?.onQuietTimeout?.()
          }
        }, QUIET_PROMPT_MS)
      }

      armQuietTimer()
      this.capTimer = setTimeout(() => {
        if (gen !== this.generation || this.owner !== "ASR") return
        this.stopRecognitionOnce()
        params.callbacks?.onSegmentCap?.(this.accumulator.getJoinedFinals())
      }, SEGMENT_CAP_MS)

      let lastError: string | undefined
      let finalized = false

      const finishRun = (forcedError?: string) => {
        if (finalized) return
        finalized = true
        this.clearAsrTimers()
        if (this.activeAsrForceFinish === finishRun) {
          this.activeAsrForceFinish = null
        }
        if (forcedError) {
          try {
            recognition.abort?.() ?? recognition.stop()
          } catch {
            // Ignore hardware abort error on stuck recognition session
          }
        }
        if (this.activeRecognition === recognition) {
          this.activeRecognition = null
        }
        if (forcedError && this.activeLatch === latch) {
          this.activeLatch = null
        }
        if (this.owner === "ASR") {
          this.owner = "IDLE"
        }
        if (gen !== this.generation) return
        const resolvedError = forcedError ?? lastError
        const endedAt = latch.getEndedAt() ?? performance.now()
        if (!resolvedError) {
          this.lastAsrEndedAt = endedAt
        } else {
          this.lastAsrEndedAt = null
        }
        params.callbacks?.onEnded?.({
          finalsText: this.accumulator.getJoinedFinals(),
          preservedText: this.accumulator.getCombinedPreservedText(),
          endedAt,
          error: resolvedError,
        })
      }
      this.activeAsrForceFinish = finishRun

      recognition.addEventListener("result", (ev: Event) => {
        if (gen !== this.generation || finalized) return
        armQuietTimer()
        const speechEv = ev as SpeechRecognitionEventLike
        const startIdx = speechEv.resultIndex ?? 0
        for (let i = startIdx; i < speechEv.results.length; i++) {
          const res = speechEv.results[i]
          if (!res) continue
          this.accumulator.upsertResult(runId, i, res, params.templateId, params.stage)
        }
        const interim = this.accumulator.getInterim()
        if (interim) params.callbacks?.onInterim?.(interim)
        params.callbacks?.onFinalsChanged?.(this.accumulator.getJoinedFinals())
      })

      recognition.addEventListener("error", (ev: Event) => {
        if (gen !== this.generation || finalized) return
        const errName = (ev as Event & { error?: string }).error ?? "speech-error"
        lastError =
          errName === "network" ||
          errName === "not-allowed" ||
          errName === "audio-capture" ||
          errName === "no-speech" ||
          errName === "aborted"
            ? LIVE_MIC_FALLBACK_HINT
            : errName
        if (this.errorEndWatchdogTimer !== null) clearTimeout(this.errorEndWatchdogTimer)
        this.errorEndWatchdogTimer = setTimeout(() => {
          finishRun(lastError)
        }, ERROR_END_WATCHDOG_MS)
      })

      recognition.addEventListener(
        "end",
        () => {
          finishRun()
        },
        { once: true }
      )

      recognition.start()
      return gen
    } catch (err) {
      if (this.activeOutputAbort === abortCtrl) {
        this.activeOutputAbort = null
      }
      this.clearAsrTimers()
      this.activeAsrForceFinish = null
      this.activeRecognition = null
      this.activeLatch = null
      if (this.owner === "ASR") {
        this.owner = "IDLE"
      }
      throw err
    }
  }

  stopRecognitionOnce(): void {
    if (this.quietTimer !== null) {
      clearTimeout(this.quietTimer)
      this.quietTimer = null
    }
    if (this.capTimer !== null) {
      clearTimeout(this.capTimer)
      this.capTimer = null
    }
    if (!this.activeRecognition) return
    if (this.stopWatchdogTimer !== null) {
      clearTimeout(this.stopWatchdogTimer)
    }
    const forceFinish = this.activeAsrForceFinish
    this.stopWatchdogTimer = setTimeout(() => {
      forceFinish?.(LIVE_MIC_FALLBACK_HINT)
    }, STOP_WATCHDOG_MS)
    try {
      this.activeRecognition.stop()
    } catch {
      forceFinish?.(LIVE_MIC_FALLBACK_HINT)
    }
  }

  /** Wait for ASR end latch + 250 ms release interval, then return frozen snapshot once. */
  async finishAndDrainRecognition(): Promise<{
    raw: string
    quality: Quality
    endedAt: number
  }> {
    this.clearAsrTimers()
    const latch = this.activeLatch
    if (latch) {
      this.owner = "RELEASE"
      try {
        const endedAt = await latch.release()
        this.lastAsrEndedAt = endedAt
      } finally {
        this.activeRecognition = null
        if (this.owner === "RELEASE") {
          this.owner = "IDLE"
        }
      }
    } else if (this.lastAsrEndedAt === null) {
      throw new Error("No validated recognition end timestamp")
    }
    const snap = this.accumulator.getSnapshotQuality()
    return {
      raw: snap.raw,
      quality: snap.quality,
      endedAt: this.lastAsrEndedAt!,
    }
  }

  /** Verify or wait for the 250 ms post-ASR hardware release interval without opening getUserMedia. */
  async confirmHardwareRelease(): Promise<number> {
    if (this.owner === "OUTPUT") {
      this.cancelOutput()
    }
    if (this.owner !== "IDLE" && this.owner !== "ASR") {
      throw new Error(`Cannot verify mic release while owner is ${this.owner}`)
    }
    if (this.activeLatch) {
      this.owner = "RELEASE"
      try {
        const endedAt = await this.activeLatch.release()
        this.lastAsrEndedAt = endedAt
        return endedAt
      } finally {
        this.activeRecognition = null
        this.activeLatch = null
        if (this.owner === "RELEASE") {
          this.owner = "IDLE"
        }
      }
    }
    if (this.lastAsrEndedAt === null) {
      throw new Error("Recognition end missing")
    }
    const remaining = Math.max(0, 250 - (performance.now() - this.lastAsrEndedAt))
    if (remaining > 0) {
      await new Promise<void>(r => setTimeout(r, Math.ceil(remaining)))
    }
    return this.lastAsrEndedAt
  }

  /**
   * Acquire one getUserMedia stream after confirmed release, record 5,000 ms strictly from
   * the recorder `start` event, monitor RMS/saturation with a shared AnalyserNode, and encode mono PCM16 WAV.
   */
  async recordFiveSeconds(
    speaker: SpeakerTag,
    callbacks: RecordCallbacks = {}
  ): Promise<RecordedClipResult> {
    if (this.owner !== "IDLE") {
      throw new Error(`Audio device busy (${this.owner})`)
    }
    if (this.lastAsrEndedAt === null) {
      throw new Error("Microphone release gate has not completed")
    }
    const elapsedSinceEnd = performance.now() - this.lastAsrEndedAt
    if (elapsedSinceEnd < 250) {
      await new Promise<void>(r => setTimeout(r, Math.ceil(250 - elapsedSinceEnd)))
    }
    if (!globalThis.navigator?.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      throw new Error("Audio recording is unsupported in this browser")
    }

    const gen = ++this.generation
    this.owner = "RECORDING"
    callbacks.onPreparing?.()

    let stream: MediaStream | null = null
    let audioCtx: AudioContext | null = null
    const monitorRef: { current: ReturnType<typeof startStreamLevelMonitor> | null } = { current: null }
    let recorder: MediaRecorder | null = null
    let stopTimer: ReturnType<typeof setTimeout> | null = null
    let startupTimer: ReturnType<typeof setTimeout> | null = null

    try {
      stream = await globalThis.navigator.mediaDevices.getUserMedia({ audio: true })
      if (gen !== this.generation) {
        // Superseded while permission dialog was open: immediately stop late-granted tracks!
        stream.getTracks().forEach(t => t.stop())
        throw new Error("Recording cancelled before start")
      }
      this.activeStream = stream

      const AudioCtx =
        typeof globalThis.AudioContext !== "undefined"
          ? globalThis.AudioContext
          : (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AudioCtx) {
        throw new Error("Web Audio API unavailable")
      }
      audioCtx = new AudioCtx()
      if (audioCtx.state === "suspended") {
        await audioCtx.resume()
      }
      this.activeAudioCtx = audioCtx

      const mime = pickSupportedRecorderMime()
      try {
        recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream)
      } catch {
        recorder = new MediaRecorder(stream)
      }
      this.activeRecorder = recorder

      const chunks: Blob[] = []
      let startedAt = 0
      let trackEndedEarly = false

      const audioTracks = stream.getAudioTracks()
      if (audioTracks.length === 0) {
        throw new Error("No audio input track available")
      }
      for (const track of audioTracks) {
        track.addEventListener(
          "ended",
          () => {
            if (recorder && recorder.state === "recording") {
              trackEndedEarly = true
              try {
                recorder.stop()
              } catch {
                // Ignore
              }
            }
          },
          { once: true }
        )
      }

      const stoppedContainer = await new Promise<Blob>((resolve, reject) => {
        let settled = false
        const fail = (err: Error) => {
          if (settled) return
          settled = true
          if (stopTimer !== null) clearTimeout(stopTimer)
          if (startupTimer !== null) clearTimeout(startupTimer)
          reject(err)
        }

        recorder!.addEventListener("dataavailable", (ev: BlobEvent) => {
          if (ev.data && ev.data.size > 0) {
            chunks.push(ev.data)
          }
        })

        recorder!.addEventListener("error", () => {
          fail(new Error("Recorder hardware error"))
        })

        recorder!.addEventListener(
          "start",
          () => {
            if (startupTimer !== null) {
              clearTimeout(startupTimer)
              startupTimer = null
            }
            if (gen !== this.generation) {
              try {
                recorder!.stop()
              } catch {
                // Ignore
              }
              fail(new Error("Recording cancelled"))
              return
            }
            startedAt = performance.now()
            monitorRef.current = startStreamLevelMonitor(stream!, audioCtx!, callbacks.onLevel)
            callbacks.onStarted?.()
            stopTimer = setTimeout(() => {
              if (recorder && recorder.state === "recording") {
                try {
                  recorder.stop()
                } catch {
                  fail(new Error("Failed to stop recorder"))
                }
              }
            }, RECORDER_DURATION_MS)
          },
          { once: true }
        )

        recorder!.addEventListener(
          "stop",
          () => {
            if (stopTimer !== null) clearTimeout(stopTimer)
            if (startupTimer !== null) clearTimeout(startupTimer)
            if (settled) return
            settled = true
            if (gen !== this.generation) {
              reject(new Error("Recording cancelled"))
              return
            }
            if (trackEndedEarly) {
              reject(new Error("Microphone track ended before 5 seconds"))
              return
            }
            const elapsedMs = performance.now() - startedAt
            if (startedAt === 0 || elapsedMs < 4750) {
              reject(new Error("Incomplete five-second capture"))
              return
            }
            if (chunks.length === 0) {
              reject(new Error("Zero-byte recording"))
              return
            }
            const resolvedType = recorder!.mimeType || chunks[0]?.type || mime || "audio/webm"
            const container = new Blob(chunks, { type: resolvedType })
            if (container.size === 0) {
              reject(new Error("Zero-byte recording"))
              return
            }
            resolve(container)
          },
          { once: true }
        )

        startupTimer = setTimeout(() => {
          fail(new Error("Recorder startup timed out"))
        }, RECORDER_STARTUP_TIMEOUT_MS)

        recorder!.start()
      })

      const analysis = monitorRef.current
        ? monitorRef.current.stopAndSummarize()
        : {
            peakRms: 0,
            totalFrames: 0,
            saturatedFrames: 0,
            isSilent: true,
            isClipped: false,
          }
      monitorRef.current = null

      // Release stream tracks before decoding and encoding
      stream.getTracks().forEach(t => t.stop())
      this.activeStream = null
      this.activeRecorder = null

      if (analysis.isSilent) {
        throw new Error("Clip sounds silent — re-record closer or continue without clip")
      }
      if (analysis.isClipped) {
        throw new Error("Audio distorted/saturated — please retake slightly farther from the microphone")
      }

      callbacks.onEncoding?.()
      const wav = await encodeWav(stoppedContainer, audioCtx)
      if (gen !== this.generation) {
        throw new Error("Recording cancelled during encoding")
      }

      const wavBytes = new Uint8Array(await wav.arrayBuffer())
      const view = new DataView(wavBytes.buffer)
      const sampleRate = view.getUint32(24, true)
      const sha256 = await sha256Hex(wavBytes)

      return {
        meta: {
          sha256,
          byteLength: wavBytes.byteLength,
          sampleRate,
          durationMs: 5000,
          mime: "audio/wav",
          speaker,
        },
        wav,
        analysis,
      }
    } finally {
      if (stopTimer !== null) clearTimeout(stopTimer)
      if (startupTimer !== null) clearTimeout(startupTimer)
      monitorRef.current?.stopAndSummarize()
      if (recorder && recorder.state === "recording") {
        try {
          recorder.stop()
        } catch {
          // Ignore
        }
      }
      if (stream) {
        stream.getTracks().forEach(t => t.stop())
      }
      if (this.activeStream) {
        this.activeStream.getTracks().forEach(t => t.stop())
        this.activeStream = null
      }
      this.activeRecorder = null
      if (audioCtx) {
        await audioCtx.close().catch(() => undefined)
      }
      this.activeAudioCtx = null
      if (this.owner === "RECORDING") {
        this.owner = "IDLE"
      }
    }
  }

  /** Play a WAV Blob cleanly via an HTMLAudioElement and revoke previous URLs. */
  async playPreview(wav: Blob, callbacks: { onEnded?: () => void; onError?: (err: string) => void } = {}): Promise<void> {
    this.stopPreview()
    const url = URL.createObjectURL(wav)
    this.activePreviewUrl = url
    const audio = new Audio(url)
    this.activePreviewAudio = audio

    audio.addEventListener(
      "ended",
      () => {
        if (this.activePreviewAudio === audio) {
          this.stopPreview()
          callbacks.onEnded?.()
        }
      },
      { once: true }
    )
    audio.addEventListener(
      "error",
      () => {
        if (this.activePreviewAudio === audio) {
          this.stopPreview()
          callbacks.onError?.("Unable to play audio clip")
        }
      },
      { once: true }
    )

    try {
      await audio.play()
    } catch {
      if (this.activePreviewAudio === audio) {
        this.stopPreview()
        callbacks.onError?.("Playback blocked by browser")
      }
    }
  }

  stopPreview(): void {
    if (this.activePreviewAudio) {
      try {
        this.activePreviewAudio.pause()
        this.activePreviewAudio.src = ""
      } catch {
        // Ignore
      }
      this.activePreviewAudio = null
    }
    if (this.activePreviewUrl) {
      URL.revokeObjectURL(this.activePreviewUrl)
      this.activePreviewUrl = null
    }
  }

  /** Attach pagehide / visibilitychange cleanup; returns an unbind function. */
  attachLifecycleGuards(onInterrupted?: () => void): () => void {
    this.lifecycleCleanup?.()
    if (typeof globalThis.window === "undefined" || typeof globalThis.document === "undefined") {
      return () => undefined
    }
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        this.teardown()
        onInterrupted?.()
      }
    }
    const handlePageHide = () => {
      this.teardown()
      onInterrupted?.()
    }
    document.addEventListener("visibilitychange", handleVisibility)
    window.addEventListener("pagehide", handlePageHide)
    const cleanup = () => {
      document.removeEventListener("visibilitychange", handleVisibility)
      window.removeEventListener("pagehide", handlePageHide)
      this.lifecycleCleanup = null
    }
    this.lifecycleCleanup = cleanup
    return cleanup
  }

  /** Immediately retire tokens, stop recognition/recorder/streams/TTS/preview, and release AudioContext. */
  teardown(): void {
    this.generation += 1
    this.clearAsrTimers()
    this.activeOutputAbort?.abort()
    this.activeOutputAbort = null

    if (typeof globalThis.speechSynthesis !== "undefined") {
      try {
        globalThis.speechSynthesis.cancel()
      } catch {
        // Ignore
      }
    }
    if (this.activeRecognition) {
      try {
        this.activeRecognition.abort?.() ?? this.activeRecognition.stop()
      } catch {
        // Ignore
      }
      this.activeRecognition = null
    }
    this.activeLatch = null

    if (this.activeRecorder && this.activeRecorder.state === "recording") {
      try {
        this.activeRecorder.stop()
      } catch {
        // Ignore
      }
    }
    this.activeRecorder = null

    if (this.activeStream) {
      this.activeStream.getTracks().forEach(t => t.stop())
      this.activeStream = null
    }
    if (this.activeAudioCtx) {
      void this.activeAudioCtx.close().catch(() => undefined)
      this.activeAudioCtx = null
    }
    this.stopPreview()
    this.owner = "IDLE"
  }
}
