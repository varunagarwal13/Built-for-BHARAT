export interface LevelAnalysis {
  peakRms: number
  totalFrames: number
  saturatedFrames: number
  isSilent: boolean
  isClipped: boolean
}

export const SILENCE_PEAK_RMS_THRESHOLD = 0.004
export const CLIPPING_SAMPLE_THRESHOLD = 0.99
export const CLIPPING_FRAME_SAMPLE_FRACTION = 0.05
export const CLIPPING_TOTAL_FRAME_FRACTION = 0.2

/** Compute RMS and near-full-scale saturation across captured Float32 frames. */
export function analyzeLevelFrames(frames: readonly Float32Array[]): LevelAnalysis {
  if (frames.length === 0) {
    return {
      peakRms: 0,
      totalFrames: 0,
      saturatedFrames: 0,
      isSilent: true,
      isClipped: false,
    }
  }

  let peakRms = 0
  let saturatedFrames = 0

  for (const frame of frames) {
    if (frame.length === 0) continue
    let sqSum = 0
    let clippedSamples = 0
    for (let i = 0; i < frame.length; i++) {
      const sample = frame[i]
      sqSum += sample * sample
      if (Math.abs(sample) >= CLIPPING_SAMPLE_THRESHOLD) {
        clippedSamples += 1
      }
    }
    const rms = Math.sqrt(sqSum / frame.length)
    if (rms > peakRms) peakRms = rms
    if (clippedSamples / frame.length > CLIPPING_FRAME_SAMPLE_FRACTION) {
      saturatedFrames += 1
    }
  }

  const totalFrames = frames.length
  return {
    peakRms,
    totalFrames,
    saturatedFrames,
    isSilent: peakRms < SILENCE_PEAK_RMS_THRESHOLD,
    isClipped: saturatedFrames / totalFrames >= CLIPPING_TOTAL_FRAME_FRACTION,
  }
}

export interface StreamLevelMonitor {
  stopAndSummarize: () => LevelAnalysis
  getLatestRms: () => number
}

/** Attach an AnalyserNode (fftSize 1024) to an existing recording stream without an audible destination. */
export function startStreamLevelMonitor(
  stream: MediaStream,
  context: AudioContext,
  onSample?: (rms: number) => void
): StreamLevelMonitor {
  const source = context.createMediaStreamSource(stream)
  const analyser = context.createAnalyser()
  analyser.fftSize = 1024
  source.connect(analyser)

  const frames: Float32Array[] = []
  let latestRms = 0
  const buffer = new Float32Array(analyser.fftSize)

  const sampleOnce = () => {
    if (context.state === "closed") return
    analyser.getFloatTimeDomainData(buffer)
    const copy = new Float32Array(buffer)
    frames.push(copy)
    let sq = 0
    for (let i = 0; i < copy.length; i++) sq += copy[i] * copy[i]
    latestRms = Math.sqrt(sq / copy.length)
    onSample?.(latestRms)
  }

  const intervalId = setInterval(sampleOnce, 100)

  return {
    getLatestRms: () => latestRms,
    stopAndSummarize: () => {
      clearInterval(intervalId)
      sampleOnce()
      try {
        source.disconnect()
        analyser.disconnect()
      } catch {
        // Ignore already-disconnected nodes on teardown
      }
      return analyzeLevelFrames(frames)
    },
  }
}
