import type { Locale, ParseResult, Quality, Stage, TemplateId } from "../domain/contracts"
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

const SLOT_IDS = ["dose_qty", "timing_food", "prohibition_or_redflag", "frequency"] as const

const CONCEPT_GROUPS: ReadonlyArray<readonly string[]> = [
  ["half", "quarter", "one", "whole", "two", "three"],
  ["tablet", "drop", "capsule", "spoon"],
  ["morning", "afternoon", "evening", "night"],
  ["empty_stomach", "after_food", "before_food", "food"],
  ["once_daily", "twice_daily", "thrice_daily", "excess_daily"],
]

export interface ReconciledAlternativesResult {
  primary: string
  disagrees: boolean
  promoted: boolean
}

function getResultSignature(parsed: ParseResult): string {
  const negs = parsed.evidence
    .filter(e => e.concept === "neg_no" || e.concept === "neg_imperative" || e.concept === "forbidden")
    .map(e => e.concept)
    .join(",")
  const slotSig = SLOT_IDS.map(s => `${s}:${parsed.slots[s].state}:${parsed.slots[s].observed.join("|")}`).join(";")
  return `${parsed.outcome}#${parsed.reason}#${parsed.actions.join(",")}#${negs}#${slotSig}`
}

function hasUnresolvedSignal(parsed: ParseResult): boolean {
  if (parsed.reason === "AMBIGUITY") return true
  if (SLOT_IDS.some(s => parsed.slots[s].state === "AMBIGUOUS")) return true
  return parsed.evidence.some(e => e.concept === "unresolved" || e.polarity === "AMBIGUOUS")
}

function hasHardClinicalConflict(parsed: ParseResult): boolean {
  if (parsed.reason === "CONTRADICTION" || parsed.reason === "SCENARIO_CONFLICT") return true
  return SLOT_IDS.some(s => parsed.slots[s].state === "CONFLICT")
}

function getNegationSignature(parsed: ParseResult): string {
  const items = parsed.evidence
    .filter(
      e =>
        e.concept === "neg_no" ||
        e.concept === "neg_imperative" ||
        e.concept === "forbidden" ||
        e.concept === "without" ||
        e.polarity === "NEGATED"
    )
    .map(e => `${e.concept}:${e.polarity}`)
    .sort()
  return items.join("|")
}

function isCompatibleForPromotion(ambig: ParseResult, clean: ParseResult): boolean {
  if (hasHardClinicalConflict(ambig) || hasHardClinicalConflict(clean)) return false
  if (hasUnresolvedSignal(clean)) return false
  if (getNegationSignature(ambig) !== getNegationSignature(clean)) return false

  for (const s of SLOT_IDS) {
    const aSlot = ambig.slots[s]
    const cSlot = clean.slots[s]
    if (aSlot.state === "MATCH") {
      if (cSlot.state !== "MATCH" || aSlot.observed.join("|") !== cSlot.observed.join("|")) {
        return false
      }
    }
  }

  for (const act of ambig.actions) {
    if (!clean.actions.includes(act)) return false
  }
  const cleanActionSet = new Set(clean.actions)
  if (
    (cleanActionSet.has("TAKE_NOW") && ambig.actions.some(a => a === "DECLINE_NOW" || a === "WAIT")) ||
    (cleanActionSet.has("RINSE_EYE") && ambig.actions.includes("DECLINE_RINSE")) ||
    (cleanActionSet.has("TAKE_UNIDENTIFIED") && ambig.actions.includes("HOLD_UNIDENTIFIED"))
  ) {
    return false
  }

  const cleanConceptPol = new Map<string, string>()
  for (const ev of clean.evidence) {
    if (ev.concept === "unresolved") continue
    const prior = cleanConceptPol.get(ev.concept)
    if (!prior) {
      cleanConceptPol.set(ev.concept, ev.polarity)
    } else if (prior !== ev.polarity) {
      cleanConceptPol.set(ev.concept, "MIXED")
    }
  }

  for (const ev of ambig.evidence) {
    if (ev.concept === "unresolved" || ev.polarity === "AMBIGUOUS") continue
    const cPol = cleanConceptPol.get(ev.concept)
    if (cPol !== ev.polarity) {
      return false
    }
  }

  // Ensure clean alternative does not swap or contradict a semantic group value
  const ambigConcepts = new Set(
    ambig.evidence.filter(e => e.concept !== "unresolved").map(e => e.concept)
  )
  const cleanConcepts = new Set(cleanConceptPol.keys())
  for (const group of CONCEPT_GROUPS) {
    const aInGroup = group.filter(c => ambigConcepts.has(c))
    const cInGroup = group.filter(c => cleanConcepts.has(c))
    if (aInGroup.length > 0 && aInGroup.some(c => !cleanConcepts.has(c))) {
      return false
    }
    if (aInGroup.length > 0 && cInGroup.some(c => !aInGroup.includes(c))) {
      return false
    }
  }

  return true
}

/**
 * Reconcile up to 3 final ASR alternatives:
 * - Preserves 100% of dose/timing/food/negation disagreements (`disagrees: true`).
 * - Promotes a clean alternative ONLY when `alt[0]` has unresolved/AMBIGUOUS noise
 *   and the clean alternative resolves with ZERO slot/polarity contradiction.
 */
export function reconcileAlternatives(
  alternatives: readonly string[],
  templateId: TemplateId,
  stage: Stage
): ReconciledAlternativesResult {
  const unique = Array.from(new Set(alternatives.map(a => a.trim()).filter(Boolean)))
  if (unique.length === 0) {
    return { primary: "", disagrees: false, promoted: false }
  }
  if (unique.length === 1) {
    return { primary: unique[0], disagrees: false, promoted: false }
  }

  const parsed = unique.map(raw => ({
    raw,
    res: parseMedicalTeachBack({ templateId, stage, raw, quality: "USABLE" }),
  }))

  const sig0 = getResultSignature(parsed[0].res)
  let allSame = true
  for (let i = 1; i < parsed.length; i++) {
    if (getResultSignature(parsed[i].res) !== sig0) {
      allSame = false
      break
    }
  }
  if (allSame) {
    return { primary: unique[0], disagrees: false, promoted: false }
  }

  const p0 = parsed[0].res
  if (hasUnresolvedSignal(p0) && !hasHardClinicalConflict(p0)) {
    const cleanCandidates = parsed.slice(1).filter(p => !hasUnresolvedSignal(p.res) && !hasHardClinicalConflict(p.res))
    if (cleanCandidates.length > 0) {
      const target = cleanCandidates[0]
      const targetSig = getResultSignature(target.res)
      const allCompatibleWithTarget = parsed.every(entry => {
        if (getResultSignature(entry.res) === targetSig) return true
        if (hasUnresolvedSignal(entry.res) && !hasHardClinicalConflict(entry.res)) {
          return isCompatibleForPromotion(entry.res, target.res)
        }
        return false
      })
      if (allCompatibleWithTarget) {
        return { primary: target.raw, disagrees: false, promoted: true }
      }
    }
  }

  return { primary: unique[0], disagrees: true, promoted: false }
}

/**
 * Compare up to 3 final ASR alternatives for material disagreement in dose, timing,
 * frequency, negation, or scenario action without promoting conflicting hypotheses.
 */
export function alternativesDisagree(
  alternatives: readonly string[],
  templateId: TemplateId,
  stage: Stage
): boolean {
  return reconcileAlternatives(alternatives, templateId, stage).disagrees
}

function normalizeOverlapWord(word: string): string {
  return word
    .normalize("NFC")
    .replace(/[\u200c\u200d\u093c]/g, "")
    .replace(/\u0901/g, "\u0902")
    .toLowerCase()
}

function scanOverlapWords(text: string): Array<{ norm: string; start: number; end: number }> {
  const out: Array<{ norm: string; start: number; end: number }> = []
  const re = /[\p{L}\p{M}\p{N}\u200c\u200d]+/gu
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    const norm = normalizeOverlapWord(m[0])
    if (norm) {
      out.push({ norm, start: m.index, end: m.index + m[0].length })
    }
  }
  return out
}

/**
 * Deduplicate Android Chrome duplicate/overlapping `isFinal` segments at boundary joins
 * while never merging across terminal punctuation or suppressing single-word/hostile repeats.
 */
export function mergeFinalSegments(segments: readonly string[]): string {
  let acc = ""
  for (const rawSeg of segments) {
    const seg = rawSeg.trim()
    if (!seg) continue
    if (!acc) {
      acc = seg
      continue
    }

    // Never merge across terminal sentence punctuation
    if (/[.।॥?!]$/.test(acc)) {
      acc = `${acc} ${seg}`
      continue
    }

    // Compare against the trailing sentence clause of `acc`
    const punctRe = /[.।॥?!]/g
    let lastPunctEnd = 0
    let pm: RegExpExecArray | null
    while ((pm = punctRe.exec(acc)) !== null) {
      lastPunctEnd = pm.index + pm[0].length
    }
    const prefixStable = acc.slice(0, lastPunctEnd)
    const trailingRaw = acc.slice(lastPunctEnd).trim()
    if (!trailingRaw) {
      acc = `${acc} ${seg}`
      continue
    }

    const trailingWords = scanOverlapWords(trailingRaw)
    const segWords = scanOverlapWords(seg)
    if (trailingWords.length < 2 || segWords.length < 2) {
      acc = `${acc} ${seg}`
      continue
    }

    // 1. Exact duplicate or progressive prefix expansion of trailing multi-word clause
    if (segWords.length >= trailingWords.length) {
      let isPrefixExpansion = true
      for (let i = 0; i < trailingWords.length; i++) {
        if (trailingWords[i].norm !== segWords[i].norm) {
          isPrefixExpansion = false
          break
        }
      }
      if (isPrefixExpansion) {
        acc = prefixStable ? `${prefixStable.trimEnd()} ${seg}` : seg
        continue
      }
    }

    // 2. Multi-word suffix/prefix overlap (k >= 2 words) at boundary join
    const maxK = Math.min(trailingWords.length, segWords.length)
    let matchedK = 0
    for (let k = maxK; k >= 2; k--) {
      let ok = true
      const offset = trailingWords.length - k
      for (let i = 0; i < k; i++) {
        if (trailingWords[offset + i].norm !== segWords[i].norm) {
          ok = false
          break
        }
      }
      if (ok) {
        matchedK = k
        break
      }
    }
    if (matchedK >= 2) {
      const cutPos = segWords[matchedK - 1].end
      const remainder = seg.slice(cutPos).replace(/^[,\s]+/, "").trim()
      if (remainder) {
        acc = `${acc} ${remainder}`
      }
      continue
    }

    acc = `${acc} ${seg}`
  }
  return acc
}

export interface StoredFinalSegment {
  runId: number
  resultIndex: number
  primary: string
  alternatives: string[]
  disagrees: boolean
  promoted?: boolean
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
    const rawPrimary = alts[0] ?? ""
    if (!result.isFinal) {
      this.interimText = rawPrimary
      return
    }
    if (!rawPrimary) return
    const key = `${runId}:${resultIndex}`
    if (!this.segments.has(key)) {
      this.orderedKeys.push(key)
    }
    const reconciled = reconcileAlternatives(alts, templateId, stage)
    this.segments.set(key, {
      runId,
      resultIndex,
      primary: reconciled.primary || rawPrimary,
      alternatives: alts,
      disagrees: reconciled.disagrees,
      promoted: reconciled.promoted,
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
    return mergeFinalSegments(
      this.orderedKeys.map(k => this.segments.get(k)?.primary ?? "")
    )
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
