export interface ReleaseLatchOptions {
  timeoutMs?: number
  minGapMs?: number
  now?: () => number
}

export interface ReleaseLatch {
  release: () => Promise<number>
  hasEnded: () => boolean
  getEndedAt: () => number | undefined
}

/**
 * Attach the recognition end latch synchronously before start() and enforce the
 * 250 ms post-end hardware release interval.
 */
export function createReleaseLatch(
  recognition: EventTarget & { stop(): void },
  options: ReleaseLatchOptions = {}
): ReleaseLatch {
  const timeoutMs = options.timeoutMs ?? 2000
  const minGapMs = options.minGapMs ?? 250
  const now = options.now ?? (() => performance.now())

  let endedAt: number | undefined
  let requested = false
  let pendingPromise: Promise<number> | null = null

  const ended = new Promise<void>((resolve) => {
    recognition.addEventListener(
      "end",
      () => {
        endedAt = now()
        resolve()
      },
      { once: true }
    )
  })

  const release = (): Promise<number> => {
    if (pendingPromise) return pendingPromise
    pendingPromise = (async () => {
      if (!requested && endedAt === undefined) {
        requested = true
        recognition.stop()
      }
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        await Promise.race([
          ended,
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error("Recognition end missing")), timeoutMs)
          }),
        ])
      } finally {
        clearTimeout(timer)
      }
      const remaining = Math.max(0, minGapMs - (now() - endedAt!))
      if (remaining > 0) {
        await new Promise<void>(r => setTimeout(r, Math.ceil(remaining)))
      }
      return endedAt!
    })()
    return pendingPromise
  }

  return {
    release,
    hasEnded: () => endedAt !== undefined,
    getEndedAt: () => endedAt,
  }
}

/** Reference release barrier matching ARCHITECTURE.md. */
export function armRelease(
  recognition: EventTarget & { stop(): void }
): () => Promise<void> {
  const latch = createReleaseLatch(recognition)
  return async () => {
    await latch.release()
  }
}
