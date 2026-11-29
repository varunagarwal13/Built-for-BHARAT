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
