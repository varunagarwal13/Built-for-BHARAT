import type {
  CustomRegimenDose,
  CustomRegimenFrequency,
  CustomRegimenRoute,
  CustomRegimenTiming,
  MedicationChange,
} from "./contracts"

export type DictationParseStatus = "COMPLETE" | "PARTIAL" | "CONFLICT" | "UNRECOGNIZED"

export type DictationConflict =
  | "CONFLICTING_FREQUENCY"
  | "CONFLICTING_TIMING"
  | "CONFLICTING_DOSE"
  | "CONFLICTING_ROUTE"
  | "UNSUPPORTED_FREQUENCY"
  | "UNSUPPORTED_DOSE"

export interface DictatedOrderFields {
  title?: string
  route?: CustomRegimenRoute
  timing?: CustomRegimenTiming
  frequencyPerDay?: CustomRegimenFrequency
  doseUnits?: CustomRegimenDose
  medicationChange?: MedicationChange
  stoppedMedicineNoteEn?: string
  followUpWindowEn?: string
  redFlagWarningEn?: string
  suggestedBedLabel?: string
}

export interface DictatedOrderParseResult {
  status: DictationParseStatus
  normalizedInput: string
  extracted: DictatedOrderFields
  detectedFields: string[]
  missingFields: string[]
  conflicts: DictationConflict[]
}

export const MAX_ORDER_DICTATION_CHARS = 500
const TITLE_MAX_CHARS = 60
const STOPPED_NOTE_MAX_CHARS = 100
const RED_FLAG_MAX_CHARS = 120
const FOLLOW_UP_MAX_CHARS = 60
const BED_LABEL_MAX_CHARS = 40

const PRECOMPOSED_NUKTA_MAP: Record<string, string> = {
  "\u0958": "\u0915", // क़ -> क
  "\u0959": "\u0916", // ख़ -> ख
  "\u095a": "\u0917", // ग़ -> ग
  "\u095b": "\u091c", // ज़ -> ज
  "\u095c": "\u0921", // ड़ -> ड
  "\u095d": "\u0922", // ढ़ -> ढ
  "\u095e": "\u092b", // फ़ -> फ
  "\u095f": "\u092f", // य़ -> य
}

const INVISIBLE_FORMAT_CHARS_RE = /[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]+/g

/**
 * Normalize messy bedside / dictation text safely before deterministic scanning:
 * - clamps raw input to a bounded prefix first (DoS guard)
 * - strips invisible zero-width joiners and Bidi override/isolate format controls
 * - strips ASCII control characters into single spaces
 * - applies Unicode NFC normalization
 * - folds Devanagari digits (०–९) to ASCII (0–9)
 * - folds Devanagari nukta marks (\u093c and precomposed क़–य़)
 * - normalizes curly quotes and en/em dashes
 * - clamps normalized output to 500 UTF-16 chars
 */
export function normalizeDictatedOrderInput(rawText: string): string {
  if (typeof rawText !== "string") return ""
  const prebounded = rawText.slice(0, MAX_ORDER_DICTATION_CHARS * 4)
  const visibleOnly = prebounded.replace(INVISIBLE_FORMAT_CHARS_RE, "")
  const bounded = visibleOnly.slice(0, MAX_ORDER_DICTATION_CHARS)
  const stripped = bounded.replace(/[\u0000-\u001f\u007f]+/g, " ").normalize("NFC")
  let out = ""
  for (let i = 0; i < stripped.length; i++) {
    const ch = stripped[i]
    const code = ch.charCodeAt(0)
    if (code >= 0x0966 && code <= 0x096f) {
      out += String.fromCharCode(code - 0x0966 + 48)
    } else if (code === 0x093c) {
      continue
    } else if (Object.hasOwn(PRECOMPOSED_NUKTA_MAP, ch)) {
      out += PRECOMPOSED_NUKTA_MAP[ch]
    } else if (ch === "\u201c" || ch === "\u201d") {
      out += '"'
    } else if (ch === "\u2018" || ch === "\u2019") {
      out += "'"
    } else if (ch === "\u2013" || ch === "\u2014") {
      out += "-"
    } else {
      out += ch
    }
  }
  return out.replace(/\s+/g, " ").trim().slice(0, MAX_ORDER_DICTATION_CHARS)
}

export interface TermMatch {
  match: string
  start: number
  end: number
}

const TERM_REGEX_CACHE = new Map<string, RegExp>()

function getCompiledTermRegex(pattern: string): RegExp {
  let cached = TERM_REGEX_CACHE.get(pattern)
  if (!cached) {
    cached = new RegExp(
      `(?:^|[^\\p{L}\\p{M}\\p{N}])(${pattern})(?=$|[^\\p{L}\\p{M}\\p{N}])`,
      "giu"
    )
    TERM_REGEX_CACHE.set(pattern, cached)
  }
  cached.lastIndex = 0
  return cached
}

/**
 * Unicode-safe word/phrase boundary matcher (safe on Devanagari base + combining marks).
 * Uses `(?:^|[^\p{L}\p{M}\p{N}])` and `(?=$|[^\p{L}\p{M}\p{N}])` with `/iu` instead of ASCII `\b`.
 */
export function matchTerm(text: string, pattern: string): TermMatch[] {
  if (!text || !pattern) return []
  const re = getCompiledTermRegex(pattern)
  const matches: TermMatch[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    const captured = m[1]
    if (!captured) {
      re.lastIndex += 1
      continue
    }
    const start = m.index + (m[0].length - captured.length)
    matches.push({
      match: captured,
      start,
      end: start + captured.length,
    })
  }
  re.lastIndex = 0
  return matches
}

function maskSpans(text: string, spans: ReadonlyArray<{ start: number; end: number }>): string {
  if (spans.length === 0) return text
  const chars = text.split("")
  for (const s of spans) {
    const lo = Math.max(0, s.start)
    const hi = Math.min(chars.length, s.end)
    for (let i = lo; i < hi; i++) {
      chars[i] = " "
    }
  }
  return chars.join("")
}

function capitalizeSentence(raw: string): string {
  const clean = raw.replace(/\s+/g, " ").trim()
  if (!clean) return ""
  return clean[0].toUpperCase() + clean.slice(1)
}

function clampField(raw: string, maxLen: number): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, maxLen).trim()
}

interface ShorthandRule {
  pattern: string
  frequencyPerDay: CustomRegimenFrequency
  doseUnits: CustomRegimenDose
  timing?: CustomRegimenTiming
}

const SHORTHAND_RULES: readonly ShorthandRule[] = [
  { pattern: "0\\.5\\s*[-+]\\s*0\\s*[-+]\\s*0", frequencyPerDay: 1, doseUnits: 0.5 },
  { pattern: "1\\s*[-+]\\s*0\\s*[-+]\\s*1", frequencyPerDay: 2, doseUnits: 1 },
  { pattern: "1\\s*[-+]\\s*1\\s*[-+]\\s*1", frequencyPerDay: 3, doseUnits: 1 },
  { pattern: "0\\s*[-+]\\s*0\\s*[-+]\\s*1", frequencyPerDay: 1, doseUnits: 1, timing: "BEDTIME" },
  { pattern: "1\\s*[-+]\\s*0\\s*[-+]\\s*0", frequencyPerDay: 1, doseUnits: 1 },
]

interface TimedRule<T> {
  value: T
  pattern: string
}

// Longest multi-word phrases ordered first so substrings never double-match or false-conflict.
const FREQUENCY_RULES: readonly TimedRule<CustomRegimenFrequency | "UNSUPPORTED">[] = [
  {
    value: "UNSUPPORTED",
    pattern:
      "(?:4|four|5|five|6|six)\\s*(?:times?(?:\\s+(?:daily|a\\s+day))?|x(?:\\s*(?:/\\s*day|a\\s+day|daily))?|baar|बार)|qid|दिन\\s+में\\s+(?:4|चार)\\s+बार|(?:4|चार)\\s+बार",
  },
  {
    value: 3,
    pattern:
      "thrice\\s+(?:daily|a\\s+day)|three\\s+times\\s+(?:daily|a\\s+day)|3\\s*times\\s+(?:daily|a\\s+day)|3x\\s*(?:/\\s*day|a\\s+day|daily)|din\\s+mein\\s+(?:3|teen)\\s+baar|din\\s+me\\s+(?:3|teen)\\s+baar|roz\\s+(?:3|teen)\\s+baar|दिन\\s+में\\s+(?:तीन|3)\\s+बार|रोज\\s+(?:तीन|3)\\s+बार|thrice|three\\s+times|3\\s*times|3x|tds|tid|तीन\\s+बार|3\\s+बार",
  },
  {
    value: 2,
    pattern:
      "twice\\s+(?:daily|a\\s+day)|two\\s+times\\s+(?:daily|a\\s+day)|2\\s*times\\s+(?:daily|a\\s+day)|2x\\s*(?:/\\s*day|a\\s+day|daily)|din\\s+mein\\s+(?:2|do)\\s+baar|din\\s+me\\s+(?:2|do)\\s+baar|roz\\s+(?:2|do)\\s+baar|subah\\s+aur\\s+shaam|subah\\s+shaam|morning\\s+and\\s+evening|दिन\\s+में\\s+(?:दो|2)\\s+बार|रोज\\s+(?:दो|2)\\s+बार|सुबह\\s+और\\s+शाम|सुबह\\s+शाम|twice|two\\s+times|2\\s*times|2x|bd|bid|दो\\s+बार|2\\s+बार",
  },
  {
    value: 1,
    pattern:
      "once\\s+(?:daily|a\\s+day)|one\\s+time\\s+(?:daily|a\\s+day)|1\\s*time\\s+(?:daily|a\\s+day)|1x\\s*(?:/\\s*day|a\\s+day|daily)|din\\s+mein\\s+(?:1|ek)\\s+baar|din\\s+me\\s+(?:1|ek)\\s+baar|roz\\s+(?:ek|1)\\s+baar|दिन\\s+में\\s+(?:एक|1)\\s+बार|रोज\\s+(?:एक|1)\\s+बार|every\\s+day|everyday|once|one\\s+time|1\\s*time|1x|od|qd|daily|ek\\s+baar|एक\\s+बार|1\\s+बार|roz|रोज",
  },
]

const TIMING_RULES: readonly TimedRule<CustomRegimenTiming>[] = [
  {
    value: "AFTER_FOOD",
    pattern:
      "after\\s+(?:food|meals?|dinner|breakfast|lunch)|with\\s+(?:food|meals?)|khane\\s+ke\\s+baad|khaane\\s+ke\\s+baad|bhojan\\s+ke\\s+baad|nashte\\s+ke\\s+baad|खाने\\s+के\\s+बाद|भोजन\\s+के\\s+बाद|नाश्ते\\s+के\\s+बाद|pc",
  },
  {
    value: "BEDTIME",
    pattern:
      "at\\s+bedtime|bed\\s*time|at\\s+night|before\\s+(?:sleep|sleeping|bed)|raat\\s+ko|raat\\s+mein|sone\\s+se\\s+pehle|sote\\s+samay|रात\\s+को|रात\\s+में|सोने\\s+से\\s+पहले|सोते\\s+समय|hs",
  },
  {
    value: "BEFORE_FOOD",
    pattern:
      "(?:on\\s+)?empty\\s+stomach|before\\s+(?:food|meals?|breakfast)|khali\\s+pet|khaali\\s+pet|bhookhe\\s+pet|nihar\\s+munh|bina\\s+khaaye|bina\\s+khaye|khane\\s+se\\s+pehle|khaane\\s+se\\s+pehle|nashte\\s+se\\s+pehle|खाली\\s+पेट|भूखे\\s+पेट|खाने\\s+से\\s+पहले|नाश्ते\\s+से\\s+पहले|बिना\\s+खाए|ac",
  },
]

const ROUTE_RULES: readonly TimedRule<CustomRegimenRoute>[] = [
  {
    value: "INHALER",
    pattern: "inhalers?|puffs?|पफ|इनहेलर",
  },
  {
    value: "DROPS",
    pattern: "eye\\s+drops?|ear\\s+drops?|drops?|boondein|boond|बूंदें|बूंद|ड्रॉप्स|ड्रॉप",
  },
  {
    value: "TABLET",
    pattern: "tablets?|tabs?|goliyan|goliyaan|goli|capsules?|caps?|गोलियाँ|गोलियां|गोली|कैप्सूल",
  },
]

const UNIT_NOUNS_PATTERN =
  "(?:tablets?|tabs?|goli|goliyan|goliyaan|capsules?|caps?|drops?|boond|boondein|puffs?|गोली|गोलियाँ|गोलियां|कैप्सूल|बूंद|बूंदें|पफ)"

const DOSE_RULES: readonly TimedRule<CustomRegimenDose | "UNSUPPORTED">[] = [
  {
    value: 0.5,
    pattern: `(?:half|0\\.5(?!\\s*(?:mg|mcg|ml|gm|g|iu|%))|1\\/2|aadhi|aadha|आधी|आधा|½)(?:\\s*${UNIT_NOUNS_PATTERN})?`,
  },
  {
    value: "UNSUPPORTED",
    pattern: `(?:[3-9]|\\d{2,}|three|four|five|teen|char|तीन|चार)\\s*${UNIT_NOUNS_PATTERN}`,
  },
  {
    value: 2,
    pattern: `(?:2|two|do|दो)\\s*${UNIT_NOUNS_PATTERN}`,
  },
  {
    value: 1,
    pattern: `(?:1|one|ek|एक)\\s*${UNIT_NOUNS_PATTERN}`,
  },
]

const CORE_MISSING_ORDER = ["route", "timing", "frequencyPerDay", "doseUnits"] as const

const TITLE_BOUNDARY_RE = new RegExp(
  [
    ",",
    ";",
    "।",
    "\\.(?!\\d)",
    "(?:^|[^\\p{L}\\p{M}\\p{N}])(?:0\\.5\\s*[-+]\\s*0\\s*[-+]\\s*0|1\\s*[-+]\\s*0\\s*[-+]\\s*1|1\\s*[-+]\\s*1\\s*[-+]\\s*1|0\\s*[-+]\\s*0\\s*[-+]\\s*1|1\\s*[-+]\\s*0\\s*[-+]\\s*0)(?=$|[^\\p{L}\\p{M}\\p{N}])",
    `(?:^|[^\\p{L}\\p{M}\\p{N}])(?:half|0\\.5|1\\/2|aadhi|aadha|आधी|आधा|1|one|ek|एक|2|two|do|दो)\\s*${UNIT_NOUNS_PATTERN}(?=$|[^\\p{L}\\p{M}\\p{N}])`,
    "(?:^|[^\\p{L}\\p{M}\\p{N}])(?:once|twice|thrice|one\\s+time|two\\s+times|three\\s+times|daily|od|bd|tds|bid|tid|qid|roz|din\\s+mein|एक\\s+बार|दो\\s+बार|तीन\\s+बार|रोज|after\\s+(?:food|meals?|dinner|breakfast)|before\\s+(?:food|meals?|breakfast|sleep)|empty\\s+stomach|bed\\s*time|at\\s+night|khali\\s+pet|khane\\s+ke\\s+baad|raat\\s+ko|sone\\s+se\\s+pehle|खाली\\s+पेट|खाने\\s+के\\s+बाद|रात\\s+को|सोने\\s+से\\s+पहले|stop\\s+old|discontinue\\s+old|follow[\\s-]?up|red[\\s-]*flag|bed\\s+(?:no\\.?\\s*)?\\d+)(?=$|[^\\p{L}\\p{M}\\p{N}])",
  ].join("|"),
  "iu"
)

const DRUG_STRENGTH_RE =
  /(?:^|[^\p{L}\p{M}\p{N}])\d+(?:\.\d+)?\s*(?:mg|mcg|ug|ml|gm|g|iu|%)(?=$|[^\p{L}\p{M}\p{N}])/iu

const STOP_CLAUSE_RE =
  /(?:^|[^\p{L}\p{M}\p{N}])((?:(?:stop|discontinue|avoid)\s+(?:the\s+)?(?:old|prior|previous)\s+(?:[^,;.।\n]|\.(?=\d)){1,160}?|(?:purani|pehle\s+wali|पुरानी|पहले\s+वाली)\s+(?:[^,;.।\n]|\.(?=\d)){1,160}?(?:band(?:\s*karen|\s*karein|\s*karo|\s*karna)?|chhod(?:\s*den|\s*do)?|बंद(?:\s*करें|\s*करो|\s*करना)?)))(?=$|[,;.।]|\s+(?:follow[\s-]?up|red[\s-]*flag|warning|bed(?:\s+no\.?)?\s*\d+))/giu

const FOLLOW_CLAUSE_RE =
  /(?:^|[^\p{L}\p{M}\p{N}])((?:follow[\s-]?up(?:\s+(?:in|after|within|at|on))?\s+|(?:opd|clinic)\s+review(?:\s+(?:in|after|within))?\s+|review\s+(?:in|after|within)\s+)[^,;.।]{1,100}?)(?=$|[,;.।]|\s+(?:red[\s-]*flag|warning|stop\s+old|bed(?:\s+no\.?)?\s*\d+))/iu

const RED_CLAUSE_RE =
  /(?:^|[^\p{L}\p{M}\p{N}])((?:(?:red[\s-]*flags?(?:\s+warning)?|warning)\s*[:\-]?\s*[^,;.।]{1,140}|(?:return\s+(?:urgently|immediately)|seek\s+care)\s+(?:if|for)\s+[^,;.।]{1,140}))(?=$|[,;.।]|\s+(?:follow[\s-]?up|bed(?:\s+no\.?)?\s*\d+))/iu

const BED_CLAUSE_RE =
  /(?:^|[^\p{L}\p{M}\p{N}])(bed(?:\s*(?:no\.?|number|#))?\s+(?!time\b)(?:[a-z0-9-]*\d[a-z0-9-]*(?:\s+(?:[a-z]|ward(?:\s+[a-z0-9]+)?|icu))?|[a-z]{1,4}\d+))(?=$|[,;.।]|[^\p{L}\p{M}\p{N}])/iu

function extractOptionalClauses(text: string): {
  medicationChange: MedicationChange
  stoppedMedicineNoteEn: string
  followUpWindowEn?: string
  redFlagWarningEn?: string
  suggestedBedLabel?: string
  stopSpans: TermMatch[]
  bedSpans: TermMatch[]
  followUpSpans: TermMatch[]
} {
  let medicationChange: MedicationChange = "NEW"
  let stoppedMedicineNoteEn = ""
  const stopSpans: TermMatch[] = []

  STOP_CLAUSE_RE.lastIndex = 0
  let sm: RegExpExecArray | null
  while ((sm = STOP_CLAUSE_RE.exec(text)) !== null) {
    const clause = sm[1]?.trim()
    if (!clause) continue
    const start = sm.index + (sm[0].length - sm[1].length)
    stopSpans.push({ match: clause, start, end: start + clause.length })
    if (!stoppedMedicineNoteEn) {
      medicationChange = "STOP_OLD_MED"
      stoppedMedicineNoteEn = clampField(capitalizeSentence(clause), STOPPED_NOTE_MAX_CHARS)
    }
  }
  STOP_CLAUSE_RE.lastIndex = 0

  if (medicationChange === "NEW") {
    const doseChangedHits = matchTerm(
      text,
      "dose\\s+changed|changed\\s+dose|(?:reduced|decreased|increased)\\s+dose|dose\\s+(?:reduced|decreased|increased)|डोज\\s+बदला|खुराक\\s+बदली"
    )
    if (doseChangedHits.length > 0) {
      medicationChange = "DOSE_CHANGED"
    }
  }

  // Follow-up window (e.g. "follow up in 7 days", "OPD review in 48 hours")
  let followUpWindowEn: string | undefined
  const followUpSpans: TermMatch[] = []
  const fm = FOLLOW_CLAUSE_RE.exec(text)
  if (fm && fm[1]) {
    const cleanFollow = clampField(capitalizeSentence(fm[1]), FOLLOW_UP_MAX_CHARS)
    if (cleanFollow) {
      followUpWindowEn = cleanFollow
      const start = fm.index + (fm[0].length - fm[1].length)
      followUpSpans.push({ match: fm[1], start, end: start + fm[1].length })
    }
  }

  // Red-flag warning clause
  let redFlagWarningEn: string | undefined
  const rm = RED_CLAUSE_RE.exec(text)
  if (rm && rm[1]) {
    const strippedLead = rm[1].replace(/^(?:red[\s-]*flags?(?:\s+warning)?|warning)\s*[:\-]?\s*/iu, "")
    const cleanRed = clampField(capitalizeSentence(strippedLead || rm[1]), RED_FLAG_MAX_CHARS)
    if (cleanRed) {
      redFlagWarningEn = cleanRed
    }
  }

  // Suggested Bed / Case label (guarded against false match on "bed time" and trailing dosing words)
  let suggestedBedLabel: string | undefined
  const bedSpans: TermMatch[] = []
  const bm = BED_CLAUSE_RE.exec(text)
  if (bm && bm[1]) {
    const cleanBed = clampField(capitalizeSentence(bm[1]), BED_LABEL_MAX_CHARS)
    if (cleanBed) {
      suggestedBedLabel = cleanBed
      const start = bm.index + (bm[0].length - bm[1].length)
      bedSpans.push({ match: bm[1], start, end: start + bm[1].length })
    }
  }

  return {
    medicationChange,
    stoppedMedicineNoteEn,
    followUpWindowEn,
    redFlagWarningEn,
    suggestedBedLabel,
    stopSpans,
    bedSpans,
    followUpSpans,
  }
}

function extractLeadingTitle(text: string): string | undefined {
  if (!text) return undefined
  const boundary = TITLE_BOUNDARY_RE.exec(text)
  const slice = boundary ? text.slice(0, boundary.index) : text
  const cleaned = clampField(slice, TITLE_MAX_CHARS).replace(/^[-:,;.\s]+|[-:,;.\s]+$/g, "")
  if (cleaned.length < 3) return undefined
  return cleaned
}

/**
 * Pure, deterministic Indian clinical discharge order extractor.
 * Never invents missing dosing fields, resolves conflicts fail-closed, and bounds untrusted text at 500 chars.
 */
export function parseDictatedWardOrder(rawText: string): DictatedOrderParseResult {
  const normalizedInput = normalizeDictatedOrderInput(rawText)
  if (!normalizedInput) {
    return {
      status: "UNRECOGNIZED",
      normalizedInput: "",
      extracted: {},
      detectedFields: [],
      missingFields: [...CORE_MISSING_ORDER],
      conflicts: [],
    }
  }

  const conflicts: DictationConflict[] = []
  const clauseMeta = extractOptionalClauses(normalizedInput)

  // Mask optional bed / stop-old / follow-up clauses before regimen scanning so old stopped meds or bed numbers do not leak into dose/frequency.
  let workingText = maskSpans(normalizedInput, [
    ...clauseMeta.stopSpans,
    ...clauseMeta.bedSpans,
    ...clauseMeta.followUpSpans,
  ])

  const freqSet = new Set<CustomRegimenFrequency>()
  const doseSet = new Set<CustomRegimenDose>()
  const timingSet = new Set<CustomRegimenTiming>()
  const routeSet = new Set<CustomRegimenRoute>()
  let sawUnsupportedFreq = false
  let sawUnsupportedDose = false
  let sawShorthand = false

  // 1. Scan & mask Indian shorthands FIRST (1-0-1, 1-1-1, 0-0-1, 1-0-0, 0.5-0-0)
  const shorthandSpans: TermMatch[] = []
  for (const rule of SHORTHAND_RULES) {
    const hits = matchTerm(workingText, rule.pattern)
    for (const h of hits) {
      shorthandSpans.push(h)
      sawShorthand = true
      freqSet.add(rule.frequencyPerDay)
      doseSet.add(rule.doseUnits)
      if (rule.timing) {
        timingSet.add(rule.timing)
      }
    }
  }
  workingText = maskSpans(workingText, shorthandSpans)

  // 2. Scan Route across masked regimen text
  for (const rule of ROUTE_RULES) {
    if (matchTerm(workingText, rule.pattern).length > 0) {
      routeSet.add(rule.value)
    }
  }

  // 3. Scan & mask Frequency BEFORE Dose so frequency numbers never collide with dose units
  let freqWorkingText = workingText
  for (let i = 0; i < FREQUENCY_RULES.length; i++) {
    const rule = FREQUENCY_RULES[i]
    const hits = matchTerm(freqWorkingText, rule.pattern)
    if (hits.length > 0) {
      if (rule.value === "UNSUPPORTED") {
        sawUnsupportedFreq = true
      } else {
        freqSet.add(rule.value)
      }
      if (i < FREQUENCY_RULES.length - 1) {
        freqWorkingText = maskSpans(freqWorkingText, hits)
      }
    }
  }

  // 4. Scan Dose Units on frequency-masked text
  let doseWorkingText = freqWorkingText
  for (let i = 0; i < DOSE_RULES.length; i++) {
    const rule = DOSE_RULES[i]
    const hits = matchTerm(doseWorkingText, rule.pattern)
    if (hits.length > 0) {
      if (rule.value === "UNSUPPORTED") {
        sawUnsupportedDose = true
      } else {
        doseSet.add(rule.value)
      }
      if (i < DOSE_RULES.length - 1) {
        doseWorkingText = maskSpans(doseWorkingText, hits)
      }
    }
  }

  // 5. Scan Timing across regimen text (mask longest-first so compound phrases cannot double-match)
  let timingWorkingText = workingText
  for (let i = 0; i < TIMING_RULES.length; i++) {
    const rule = TIMING_RULES[i]
    const hits = matchTerm(timingWorkingText, rule.pattern)
    if (hits.length > 0) {
      timingSet.add(rule.value)
      if (i < TIMING_RULES.length - 1) {
        timingWorkingText = maskSpans(timingWorkingText, hits)
      }
    }
  }

  // Resolve conflicts fail-closed
  let route: CustomRegimenRoute | undefined
  if (routeSet.size > 1) {
    conflicts.push("CONFLICTING_ROUTE")
  } else if (routeSet.size === 1) {
    route = Array.from(routeSet)[0]
  }

  let frequencyPerDay: CustomRegimenFrequency | undefined
  if (freqSet.size > 1) {
    conflicts.push("CONFLICTING_FREQUENCY")
  } else if (sawUnsupportedFreq && freqSet.size === 0) {
    conflicts.push("UNSUPPORTED_FREQUENCY")
  } else if (sawUnsupportedFreq && freqSet.size > 0) {
    conflicts.push("CONFLICTING_FREQUENCY")
  } else if (freqSet.size === 1) {
    frequencyPerDay = Array.from(freqSet)[0]
  }

  let doseUnits: CustomRegimenDose | undefined
  if (doseSet.size > 1) {
    conflicts.push("CONFLICTING_DOSE")
  } else if (sawUnsupportedDose && doseSet.size === 0) {
    conflicts.push("UNSUPPORTED_DOSE")
  } else if (sawUnsupportedDose && doseSet.size > 0) {
    conflicts.push("CONFLICTING_DOSE")
  } else if (doseSet.size === 1) {
    doseUnits = Array.from(doseSet)[0]
  }

  let timing: CustomRegimenTiming | undefined
  if (timingSet.size > 1) {
    conflicts.push("CONFLICTING_TIMING")
  } else if (timingSet.size === 1) {
    timing = Array.from(timingSet)[0]
  }

  const hasDrugStrength = DRUG_STRENGTH_RE.test(normalizedInput)
  const hasAnyClinicalSignal =
    sawShorthand ||
    routeSet.size > 0 ||
    freqSet.size > 0 ||
    sawUnsupportedFreq ||
    doseSet.size > 0 ||
    sawUnsupportedDose ||
    timingSet.size > 0 ||
    hasDrugStrength ||
    clauseMeta.medicationChange !== "NEW" ||
    Boolean(clauseMeta.followUpWindowEn) ||
    Boolean(clauseMeta.redFlagWarningEn) ||
    Boolean(clauseMeta.suggestedBedLabel)

  if (!hasAnyClinicalSignal) {
    return {
      status: "UNRECOGNIZED",
      normalizedInput,
      extracted: {},
      detectedFields: [],
      missingFields: [...CORE_MISSING_ORDER],
      conflicts: [],
    }
  }

  // Default to TABLET only when oral dosing/timing/shorthand was detected and no DROPS/INHALER/conflict was seen
  if (
    route === undefined &&
    !conflicts.includes("CONFLICTING_ROUTE") &&
    (sawShorthand ||
      freqSet.size > 0 ||
      doseSet.size > 0 ||
      timingSet.size > 0 ||
      clauseMeta.medicationChange !== "NEW")
  ) {
    route = "TABLET"
  }

  const title = extractLeadingTitle(normalizedInput)

  const extracted: DictatedOrderFields = {
    ...(title !== undefined ? { title } : {}),
    ...(route !== undefined ? { route } : {}),
    ...(timing !== undefined ? { timing } : {}),
    ...(frequencyPerDay !== undefined ? { frequencyPerDay } : {}),
    ...(doseUnits !== undefined ? { doseUnits } : {}),
    medicationChange: clauseMeta.medicationChange,
    stoppedMedicineNoteEn: clauseMeta.stoppedMedicineNoteEn,
    ...(clauseMeta.followUpWindowEn !== undefined
      ? { followUpWindowEn: clauseMeta.followUpWindowEn }
      : {}),
    ...(clauseMeta.redFlagWarningEn !== undefined
      ? { redFlagWarningEn: clauseMeta.redFlagWarningEn }
      : {}),
    ...(clauseMeta.suggestedBedLabel !== undefined
      ? { suggestedBedLabel: clauseMeta.suggestedBedLabel }
      : {}),
  }

  const detectedFields: string[] = []
  if (extracted.title !== undefined) detectedFields.push("title")
  if (extracted.route !== undefined) detectedFields.push("route")
  if (extracted.timing !== undefined) detectedFields.push("timing")
  if (extracted.frequencyPerDay !== undefined) detectedFields.push("frequencyPerDay")
  if (extracted.doseUnits !== undefined) detectedFields.push("doseUnits")
  if (extracted.medicationChange !== "NEW") detectedFields.push("medicationChange")
  if (extracted.stoppedMedicineNoteEn) detectedFields.push("stoppedMedicineNoteEn")
  if (extracted.followUpWindowEn !== undefined) detectedFields.push("followUpWindowEn")
  if (extracted.redFlagWarningEn !== undefined) detectedFields.push("redFlagWarningEn")
  if (extracted.suggestedBedLabel !== undefined) detectedFields.push("suggestedBedLabel")

  const missingFields = CORE_MISSING_ORDER.filter(f => extracted[f] === undefined)

  const status: DictationParseStatus =
    conflicts.length > 0
      ? "CONFLICT"
      : missingFields.length === 0
        ? "COMPLETE"
        : "PARTIAL"

  return {
    status,
    normalizedInput,
    extracted,
    detectedFields,
    missingFields,
    conflicts,
  }
}
