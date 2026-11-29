import type { Earcon } from "../domain/contracts"

const PEAK_GAIN = 0.05
const RAMP_SEC = 0.008

interface ToneStep {
  freqHz: number
  durationSec: number
}

function getToneSteps(kind: Earcon, matched?: boolean): ToneStep[] {
  if (kind === "MIC_LIVE") {
    return [{ freqHz: 600, durationSec: 0.065 }]
  }
  if (kind === "SLOT_RESULT") {
    return matched
      ? [
          { freqHz: 500, durationSec: 0.065 },
          { freqHz: 650, durationSec: 0.065 },
        ]
      : [
          { freqHz: 400, durationSec: 0.065 },
          { freqHz: 300, durationSec: 0.065 },
        ]
  }
  return [
    { freqHz: 520, durationSec: 0.055 },
    { freqHz: 660, durationSec: 0.055 },
    { freqHz: 780, durationSec: 0.055 },
  ]
}

/** Synthesize a short, low-gain Web Audio earcon. Never throws if AudioContext is blocked. */
export async function playEarcon(
  kind: Earcon,
  options: { matched?: boolean; context?: AudioContext; signal?: AbortSignal } = {}
): Promise<void> {
  if (options.signal?.aborted) return
  const AudioCtx =
    typeof globalThis.AudioContext !== "undefined"
      ? globalThis.AudioContext
      : (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!options.context && !AudioCtx) return

  const ownsContext = !options.context
  let ctx: AudioContext
  try {
    ctx = options.context ?? new AudioCtx!()
    if (ctx.state === "suspended") {
      await ctx.resume()
    }
  } catch {
    return
  }

  if (options.signal?.aborted) {
    if (ownsContext) await ctx.close().catch(() => undefined)
    return
  }

  const steps = getToneSteps(kind, options.matched)
  const totalSec = steps.reduce((acc, step) => acc + step.durationSec, 0)
  const startAt = ctx.currentTime

  try {
    let offset = 0
    const activeOscillators: OscillatorNode[] = []
    for (const step of steps) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = "sine"
      osc.frequency.setValueAtTime(step.freqHz, startAt + offset)

      const t0 = startAt + offset
      const tEnd = t0 + step.durationSec
      gain.gain.setValueAtTime(0, t0)
      gain.gain.linearRampToValueAtTime(PEAK_GAIN, t0 + RAMP_SEC)
      gain.gain.setValueAtTime(PEAK_GAIN, Math.max(t0 + RAMP_SEC, tEnd - RAMP_SEC))
      gain.gain.linearRampToValueAtTime(0, tEnd)

      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t0)
      osc.stop(tEnd)
      activeOscillators.push(osc)
      offset += step.durationSec
    }

    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, Math.ceil(totalSec * 1000) + 15)
      options.signal?.addEventListener(
        "abort",
        () => {
          clearTimeout(timer)
          for (const osc of activeOscillators) {
            try {
              osc.stop()
              osc.disconnect()
            } catch {
              // Ignore already-stopped oscillator on abort
            }
          }
          resolve()
        },
        { once: true }
      )
    })
  } catch {
    // Autoplay denial leaves visual cues active without failing transitions.
  } finally {
    if (ownsContext) {
      await ctx.close().catch(() => undefined)
    }
  }
}
