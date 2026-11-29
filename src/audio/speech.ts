import type { Locale, Quality, Stage, TemplateId } from "../domain/contracts"
import { parseMedicalTeachBack } from "../domain/parser"

export interface SpeechRecognitionAlternativeLike {
  transcript: string
  confidence?: number
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean
  length: number
  [index: number]: SpeechRecognitionAlternativeLike | undefined
}

export interface SpeechRecognitionEventLike extends Event {
  resultIndex?: number
  results: ArrayLike<SpeechRecognitionResultLike>
}

export interface SpeechRecognitionLike extends EventTarget {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives?: number
  start(): void
  stop(): void
  abort?: () => void
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionLike

export function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  const w = globalThis as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor
    webkitSpeechRecognition?: SpeechRecognitionConstructor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export function detectSpeechCapabilities(): {
  secureContext: boolean
  speechRecognition: boolean
  mediaRecorder: boolean
  speechSynthesis: boolean
} {
  const secureContext =
    typeof globalThis.isSecureContext === "boolean" ? globalThis.isSecureContext : false
  const speechRecognition = getSpeechRecognitionConstructor() !== null
  const mediaRecorder =
    typeof globalThis.MediaRecorder !== "undefined" &&
    typeof globalThis.navigator?.mediaDevices?.getUserMedia === "function"
  const speechSynthesis = typeof globalThis.speechSynthesis !== "undefined"
  return { secureContext, speechRecognition, mediaRecorder, speechSynthesis }
}

/**
 * Compare up to 3 final ASR alternatives for material disagreement in dose, timing,
 * frequency, negation, or scenario action without choosing a preferred hypothesis.
 */
export function alternativesDisagree(
  alternatives: readonly string[],
  templateId: TemplateId,
  stage: Stage
): boolean {
  const unique = Array.from(new Set(alternatives.map(a => a.trim()).filter(Boolean)))
  if (unique.length <= 1) return false

  const signature = (raw: string): string => {
    const parsed = parseMedicalTeachBack({ templateId, stage, raw, quality: "USABLE" })
    const negs = parsed.evidence
      .filter(e => e.concept === "neg_no" || e.concept === "neg_imperative" || e.concept === "forbidden")
      .map(e => e.concept)
      .join(",")
    const slotSig = (["dose_qty", "timing_food", "prohibition_or_redflag", "frequency"] as const)
      .map(s => `${s}:${parsed.slots[s].state}:${parsed.slots[s].observed.join("|")}`)
      .join(";")
    return `${parsed.outcome}#${parsed.reason}#${parsed.actions.join(",")}#${negs}#${slotSig}`
  }

  const firstSig = signature(unique[0])
  for (let i = 1; i < unique.length; i++) {
    if (signature(unique[i]) !== firstSig) return true
  }
  return false
}

export interface StoredFinalSegment {
  runId: number
  resultIndex: number
  primary: string
  alternatives: string[]
  disagrees: boolean
}

/** Index finals by (runId, resultIndex) so repeated engine events never duplicate a phrase. */
export class SegmentAccumulator {
  private segments = new Map<string, StoredFinalSegment>()
  private orderedKeys: string[] = []
  private interimText = ""

  upsertResult(
    runId: number,
    resultIndex: number,
    result: SpeechRecognitionResultLike,
    templateId: TemplateId,
    stage: Stage
  ): void {
    const alts: string[] = []
    const count = Math.min(3, result.length ?? 0)
    for (let i = 0; i < count; i++) {
      const t = result[i]?.transcript?.trim() ?? ""
      if (t) alts.push(t)
    }
    const primary = alts[0] ?? ""
    if (!result.isFinal) {
      this.interimText = primary
      return
    }
    if (!primary) return
    const key = `${runId}:${resultIndex}`
    if (!this.segments.has(key)) {
      this.orderedKeys.push(key)
    }
    this.segments.set(key, {
      runId,
      resultIndex,
      primary,
      alternatives: alts,
      disagrees: alternativesDisagree(alts, templateId, stage),
    })
    this.interimText = ""
  }

  clearInterim(): void {
    this.interimText = ""
  }

  getInterim(): string {
    return this.interimText
  }

  getJoinedFinals(): string {
    return this.orderedKeys
      .map(k => this.segments.get(k)?.primary ?? "")
      .filter(Boolean)
      .join(" ")
  }

  getCombinedPreservedText(): string {
    return [this.getJoinedFinals(), this.interimText.trim()].filter(Boolean).join(" ").trim()
  }

  hasAnyDisagreement(): boolean {
    for (const k of this.orderedKeys) {
      if (this.segments.get(k)?.disagrees) return true
    }
    return false
  }

  getSnapshotQuality(): { raw: string; quality: Quality } {
    const raw = this.getJoinedFinals()
    if (!raw.trim()) {
      return { raw, quality: "NO_FINAL" }
    }
    if (this.hasAnyDisagreement()) {
      return { raw, quality: "UNRELIABLE" }
    }
    return { raw, quality: "USABLE" }
  }

  reset(): void {
    this.segments.clear()
    this.orderedKeys = []
    this.interimText = ""
  }
}

// ---------------------------------------------------------------------------
// New acoustic-polish helpers (added for warm Hindi TTS on 60+ elder devices)
// ---------------------------------------------------------------------------

/** SAPI5 voices known to sound harsh/robotic — deprioritised in Tier 2. */
const HARSH_SAPI5_NAMES = /hemant|kalpana/i

/** Voice quality tier returned by selectBestHindiVoice. */
export type VoiceTier = 1 | 2 | 3

/**
 * Rank available voices into three tiers for warm Hindi speech:
 *   Tier 1 — Neural / Natural / Online / Google voices (best quality)
 *   Tier 2 — Local hi-IN, excluding known harsh SAPI5 voices
 *   Tier 3 — en-IN fallback (better than silent)
 *
 * Returns `{ voice: null, tier: 3 }` when no suitable voice is found so the
 * caller can still apply Tier-3 prosody to whatever the browser picks.
 */
export function selectBestHindiVoice(voices: readonly SpeechSynthesisVoice[]): {
  voice: SpeechSynthesisVoice | null
  tier: VoiceTier
} {
  // Tier 1: Neural/Natural/Online/Google voices for hi or hi-IN
  const tier1 =
    voices.find(
      v =>
        /hi[-_]?in?/i.test(v.lang) &&
        /natural|neural|online|google|swara|lekha|neerja/i.test(v.name)
    ) ??
    voices.find(
      v =>
        /^hi/i.test(v.lang) &&
        /natural|neural|online|google|swara|lekha|neerja/i.test(v.name)
    )
  if (tier1) return { voice: tier1, tier: 1 }

  // Tier 2: Local hi-IN / hi voices, deprioritise known harsh SAPI5
  const hiVoices = voices.filter(v => /hi[-_]?in?/i.test(v.lang) || /^hi$/i.test(v.lang))
  const softLocal =
    hiVoices.find(v => !HARSH_SAPI5_NAMES.test(v.name)) ?? hiVoices[0] ?? null
  if (softLocal) return { voice: softLocal, tier: 2 }

  // Tier 3: en-IN fallback
  const enIn = voices.find(v => /en[-_]?in/i.test(v.lang))
  return { voice: enIn ?? null, tier: 3 }
}

/** Prosody settings keyed by voice tier — rate ≥ 0.93 to avoid SAPI5 artefacts. */
export const TIER_PROSODY: Record<VoiceTier, { rate: number; pitch: number; volume: number }> = {
  1: { rate: 0.93, pitch: 1.0, volume: 0.92 },
  2: { rate: 0.98, pitch: 0.98, volume: 0.88 },
  3: { rate: 0.98, pitch: 0.98, volume: 0.88 },
}

/**
 * Split Hindi text at sentence boundaries (।  ?  .) so the browser can emit a
 * natural breath pause between chunks rather than rushing the whole prompt.
 */
export function splitHindiSentences(text: string): string[] {
  return text
    .split(/(?<=[।?.])/)
    .map(s => s.trim())
    .filter(Boolean)
}

/**
 * Await voice-list hydration for up to `timeoutMs` milliseconds (default 350).
 * On Windows Chrome/Edge the synchronous `getVoices()` returns `[]` on first
 * call; this function waits for the `voiceschanged` event before resolving.
 * Always resolves — never hangs — even when `speechSynthesis` is absent.
 */
export function waitForVoices(timeoutMs = 350): Promise<SpeechSynthesisVoice[]> {
  const ss = globalThis.speechSynthesis
  if (!ss) return Promise.resolve([])
  const current = ss.getVoices()
  if (current.length > 0) return Promise.resolve(current)
  return new Promise(resolve => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const handler = () => {
      clearTimeout(timer)
      resolve(ss.getVoices())
    }
    timer = setTimeout(() => {
      ss.removeEventListener("voiceschanged", handler)
      resolve(ss.getVoices())
    }, timeoutMs)
    ss.addEventListener("voiceschanged", handler, { once: true })
  })
}

// ---------------------------------------------------------------------------
// Legacy selector — kept for backward compatibility with existing tests
// ---------------------------------------------------------------------------

/** Select strictly an installed local voice (localService === true), preferring hi-IN then en-IN. */
export function selectLocalVoice(
  voices: readonly SpeechSynthesisVoice[],
  locale: Locale
): SpeechSynthesisVoice | null {
  const localOnly = voices.filter(v => v.localService === true)
  if (localOnly.length === 0) return null

  const normalized = locale.toLowerCase()
  const exact = localOnly.find(v => v.lang.toLowerCase() === normalized)
  if (exact) return exact

  const hiIn = localOnly.find(v => v.lang.toLowerCase() === "hi-in")
  if (hiIn) return hiIn
  const hiPrefix = localOnly.find(v => v.lang.toLowerCase().startsWith("hi"))
  if (hiPrefix) return hiPrefix
  const enIn = localOnly.find(v => v.lang.toLowerCase() === "en-in")
  if (enIn) return enIn
  const enPrefix = localOnly.find(v => v.lang.toLowerCase().startsWith("en"))
  return enPrefix ?? localOnly[0]
}
