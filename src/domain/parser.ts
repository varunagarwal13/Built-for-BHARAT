import rawSeed from "./seed.json"
import type {
  Action,
  CoreSlot,
  Evidence,
  Lexeme,
  MedicalParser,
  Outcome,
  ParseInput,
  ParseResult,
  Polarity,
  Politeness,
  Preset,
  Quality,
  Reason,
  ScenarioStatus,
  Seed,
  SlotFinding,
  SlotId,
  SlotState,
  Span,
  Stage,
  Template,
  TemplateId,
} from "./contracts"

const ALLOWED_TEMPLATES = new Set<TemplateId>(["morning_tablet", "eye_drop", "maternity_label"])
const ALLOWED_STAGES = new Set<Stage>(["A", "B"])
const ALLOWED_QUALITIES = new Set<Quality>(["USABLE", "NO_FINAL", "UNRELIABLE"])
const CORE_SLOTS: readonly CoreSlot[] = ["dose_qty", "timing_food", "prohibition_or_redflag"]
const ALL_SLOTS: readonly SlotId[] = ["dose_qty", "timing_food", "prohibition_or_redflag", "frequency"]

const QUANTITY_VALUES: Record<string, string> = {
  half: "0.5",
  quarter: "0.25",
  one: "1",
  whole: "1",
  two: "2",
  three: "3",
}

const DOSE_UNITS = new Set(["tablet", "drop", "capsule", "spoon"])
const TIME_CONCEPTS = new Set(["morning", "afternoon", "evening", "night"])
const FOOD_RELATIONS = new Set(["empty_stomach", "after_food", "before_food"])
const MEAL_OBJECTS = new Set(["food", "tea", "breakfast", "dinner"])
const QUALIFIER_CONCEPTS = new Set([...TIME_CONCEPTS, ...FOOD_RELATIONS])
const PREDICATE_CONCEPTS = new Set([
  "take",
  "instill",
  "rinse",
  "wait",
  "ask",
  "confirm",
  "call",
  "hold",
  "rub",
  "identify",
])
const NEGATOR_CONCEPTS = new Set(["neg_no", "neg_imperative", "forbidden", "without"])
const COURTESY_CONCEPTS = new Set(["yes", "understood", "okay"])
const GLUE_ONLY_CONCEPTS = new Set(["and", "but", "respect"])

const ASK_MASCULINE_FORMS = new Set([
  "poochhunga",
  "poochunga",
  "puchunga",
  "पूछूँगा",
  "पूछूंगा",
])

const CLINICIAN_HONORIFICS = new Set(["ji", "जी", "sahab", "साहब", "saab", "साब"])
const CLINICIAN_PARTICLES = new Set(["se", "से", "ko", "को", "to", "with", "from"])
const LOCATIVE_BEFORE_PAR = new Set([
  "ghar",
  "card",
  "label",
  "patti",
  "samay",
  "time",
  "is",
  "us",
  "घर",
  "कार्ड",
  "लेबल",
  "पट्टी",
  "समय",
])

const HARMLESS_WORDS = new Set([
  "ka", "ki", "ke", "ko", "se", "me", "mein", "pe", "tak", "liye", "wala", "wali", "wale",
  "का", "की", "के", "को", "से", "में", "पे", "तक", "लिए", "वाला", "वाली", "वाले",
  "main", "hum", "aap", "mujhe", "mujhko", "mere", "meri", "mera", "apna", "apni", "apne",
  "ye", "yeh", "yah", "is", "ise", "iski", "iske", "iska", "us", "use", "uski", "uske", "uska",
  "मैं", "हम", "आप", "मुझे", "मेरा", "मेरी", "मेरे", "अपना", "अपनी", "अपने",
  "यह", "ये", "इस", "उस", "उसकी", "उसके", "उसका",
  "hai", "hain", "ho", "hoga", "hogi", "honge", "tha", "thi", "the", "sab", "ab",
  "कर", "करो", "करें", "करेंगे", "करना", "करूँगी", "करूंगा", "रखूँगी", "रखना", "रहना",
  "kar", "karo", "karenge", "karna", "karungi", "karunga", "rakhungi", "rakhna", "rahna", "raha", "rahi",
  "toh", "to", "hi", "bhi", "bilkul", "zaroor", "zarur", "sabhi",
  "है", "हैं", "हो", "होगा", "होगी", "था", "थी", "थे", "सब", "अब", "तो", "ही", "भी", "बिल्कुल", "ज़रूर", "जरूर",
  "ghar", "dawa", "dawai", "dava", "davai", "medicine", "दवा", "दवाई", "घर",
  "a", "an", "in", "at", "on", "of", "with", "for", "by", "from", "will", "shall", "would",
  "should", "can", "could", "am", "are", "i", "my", "this", "that", "it", "then", "please",
  "sirf", "just", "only",
])

const QUESTION_WORDS = new Set([
  "kya", "kab", "kitni", "kitna", "kitne", "kaun", "kaise", "kyun", "kyon", "kahan", "kisse",
  "क्या", "कब", "कितनी", "कितना", "कितने", "कौन", "कैसे", "क्यों", "कहाँ", "कहां", "किससे",
  "what", "when", "how", "which", "who", "why", "where",
])

const HEDGE_WORDS = new Set([
  "shayad", "शायद", "maybe", "perhaps", "probably", "lagta", "लगता", "pata", "पता",
  "yaad", "याद", "confuse", "confused",
])

const REPORTING_VERBS = new Set([
  "boli", "bola", "bole", "kaha", "kahi", "bataya", "poochha", "poochhi", "poocha", "pucha",
  "बोली", "बोला", "बोले", "कहा", "कही", "बताया", "पूछा", "पूछी",
  "said", "told", "asked",
])

const THIRD_PARTY_AGENTS = new Set([
  "woh", "wo", "vo", "वह", "वो", "usne", "unhone", "उसने", "उन्होंने", "pota", "पोता",
])

const ERGATIVE_MARKERS = new Set(["ne", "ने"])

/** Normalize a token string without stripping Hindi diacritics/matras. */
function normalizeText(value: string): string {
  let out = ""
  const nfc = value.normalize("NFC")
  for (let i = 0; i < nfc.length; i++) {
    const code = nfc.charCodeAt(i)
    if (code >= 0x0966 && code <= 0x096f) {
      out += String.fromCharCode(0x30 + (code - 0x0966))
    } else if (code === 0x2019) {
      out += "'"
    } else {
      out += nfc[i]
    }
  }
  return out.toLowerCase()
}

interface Token {
  raw: string
  norm: string
  start: number
  end: number
  index: number
}

const TOKEN_RE = /[\p{Nd}]+(?:[./][\p{Nd}]+)+|[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu

function tokenize(raw: string): { tokens: Token[]; separators: string[] } {
  const tokens: Token[] = []
  const separators: string[] = []
  let lastEnd = 0
  TOKEN_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = TOKEN_RE.exec(raw)) !== null) {
    const start = match.index
    const text = match[0]
    const end = start + text.length
    separators.push(raw.slice(lastEnd, start))
    tokens.push({
      raw: text,
      norm: normalizeText(text),
      start,
      end,
      index: tokens.length,
    })
    lastEnd = end
  }
  separators.push(raw.slice(lastEnd))
  return { tokens, separators }
}

function splitPhraseTokens(phrase: string): string[] {
  return tokenize(phrase).tokens.map(t => t.norm)
}

interface PhraseEntry {
  lexemeId: string
  tokens: string[]
  isTappe: boolean
}

function validateSeed(candidate: unknown): Seed {
  if (!candidate || typeof candidate !== "object") {
    throw new Error("Invalid seed object")
  }
  const s = candidate as Record<string, unknown>
  if (s.schemaVersion !== 1 || s.dictionaryVersion !== "d1" || s.parserVersion !== "p1") {
    throw new Error("Unsupported seed version")
  }
  if (!Array.isArray(s.lexicon) || s.lexicon.length !== 60) {
    throw new Error("Expected 60 lexicon rows")
  }
  const seenIds = new Set<string>()
  const seenPhrases = new Map<string, string>()
  for (const row of s.lexicon as Lexeme[]) {
    if (!row.id || !row.roman || !row.devanagari || !Array.isArray(row.aliases)) {
      throw new Error("Invalid lexicon entry")
    }
    if (seenIds.has(row.id)) {
      throw new Error(`Duplicate lexicon id: ${row.id}`)
    }
    seenIds.add(row.id)
    for (const form of [row.roman, row.devanagari, ...row.aliases]) {
      const key = splitPhraseTokens(form).join("\u0000")
      const prior = seenPhrases.get(key)
      if (prior && prior !== row.id) {
        throw new Error(`Alias collision for "${form}" between ${prior} and ${row.id}`)
      }
      seenPhrases.set(key, row.id)
    }
  }
  if (!Array.isArray(s.templates) || s.templates.length !== 3) {
    throw new Error("Expected 3 templates")
  }
  for (const t of s.templates as Template[]) {
    if (!ALLOWED_TEMPLATES.has(t.templateId) || t.version !== 1) {
      throw new Error(`Invalid template: ${String(t.templateId)}`)
    }
    for (const slot of ALL_SLOTS) {
      if (!(slot in t.expected) || typeof t.repairPrompts[slot] !== "string") {
        throw new Error(`Missing slot spec in template ${t.templateId}: ${slot}`)
      }
    }
  }
  if (!Array.isArray(s.presets) || s.presets.length === 0) {
    throw new Error("Expected presets")
  }
  for (const p of s.presets as Preset[]) {
    if (!ALLOWED_TEMPLATES.has(p.templateId)) {
      throw new Error(`Preset ${p.presetId} references unknown template`)
    }
  }
  return candidate as Seed
}

const VALIDATED_SEED = validateSeed(rawSeed)
const TEMPLATES_BY_ID = new Map<TemplateId, Template>(
  VALIDATED_SEED.templates.map(t => [t.templateId, t])
)

const PHRASE_INDEX = new Map<string, PhraseEntry[]>()
for (const lex of VALIDATED_SEED.lexicon) {
  const forms = new Set([lex.roman, lex.devanagari, ...lex.aliases])
  for (const form of forms) {
    const toks = splitPhraseTokens(form)
    if (toks.length === 0) continue
    const first = toks[0]
    const list = PHRASE_INDEX.get(first) ?? []
    const isTappe = lex.id === "drop" && toks.length === 1 && (toks[0] === "tappe" || toks[0] === "टप्पे")
    list.push({ lexemeId: lex.id, tokens: toks, isTappe })
    PHRASE_INDEX.set(first, list)
  }
}
for (const list of PHRASE_INDEX.values()) {
  list.sort((a, b) => b.tokens.length - a.tokens.length)
}

function emptySlot(state: SlotState): SlotFinding {
  return { state, observed: [], evidence: [] }
}

function emptySlots(state: SlotState): Record<SlotId, SlotFinding> {
  return {
    dose_qty: emptySlot(state),
    timing_food: emptySlot(state),
    prohibition_or_redflag: emptySlot(state),
    frequency: emptySlot(state),
  }
}

interface LexMatch {
  id: string
  tokStart: number
  tokEnd: number
  start: number
  end: number
  polarity: Polarity
  negatedByCount: number
  inUnresolvedScope: boolean
  isMasculineAsk?: boolean
}

function isPhraseGlueSeparator(sep: string): boolean {
  return /^[\s-]+$/.test(sep)
}

function hasQuoteMark(text: string): boolean {
  return /[‘’“”"']/.test(text)
}

function hasSentencePunctuation(sep: string): boolean {
  return /[.।॥?!;…\n]/.test(sep)
}

function hasClauseComma(sep: string): boolean {
  return /,/.test(sep)
}

/** Match dictionary phrases greedily (longest first) without crossing punctuation. */
function matchTokens(
  tokens: Token[],
  separators: string[],
  templateId: TemplateId
): { matches: LexMatch[]; tokenToMatch: (LexMatch | null)[] } {
  const matches: LexMatch[] = []
  const tokenToMatch: (LexMatch | null)[] = new Array(tokens.length).fill(null)

  let i = 0
  while (i < tokens.length) {
    const tok = tokens[i]
    const candidates = PHRASE_INDEX.get(tok.norm)
    let chosen: { id: string; len: number; isMasculineAsk?: boolean } | null = null

    if (candidates) {
      for (const entry of candidates) {
        if (i + entry.tokens.length > tokens.length) continue
        let ok = true
        for (let k = 0; k < entry.tokens.length; k++) {
          if (tokens[i + k].norm !== entry.tokens[k]) {
            ok = false
            break
          }
          if (k > 0 && !isPhraseGlueSeparator(separators[i + k])) {
            ok = false
            break
          }
        }
        if (!ok) continue
        if (entry.isTappe) {
          if (templateId !== "eye_drop") continue
          const prevMatch = matches[matches.length - 1]
          const hasQuantityBefore =
            prevMatch !== undefined &&
            prevMatch.id in QUANTITY_VALUES &&
            i - prevMatch.tokEnd <= 2
          if (!hasQuantityBefore) continue
        }
        chosen = { id: entry.lexemeId, len: entry.tokens.length }
        break
      }
    }

    if (!chosen && ASK_MASCULINE_FORMS.has(tok.norm)) {
      chosen = { id: "ask", len: 1, isMasculineAsk: true }
    }

    if (chosen) {
      const m: LexMatch = {
        id: chosen.id,
        tokStart: i,
        tokEnd: i + chosen.len - 1,
        start: tokens[i].start,
        end: tokens[i + chosen.len - 1].end,
        polarity: "AFFIRMED",
        negatedByCount: 0,
        inUnresolvedScope: false,
        isMasculineAsk: chosen.isMasculineAsk,
      }
      matches.push(m)
      for (let k = m.tokStart; k <= m.tokEnd; k++) {
        tokenToMatch[k] = m
      }
      i += chosen.len
    } else {
      i += 1
    }
  }

  return { matches, tokenToMatch }
}

interface Clause {
  tokStart: number
  tokEnd: number
  sentenceIndex: number
  linkBefore: "START" | "COMMA" | "BUT" | "OR" | "AND"
  linkMatchBefore: LexMatch | null
  matches: LexMatch[]
  unresolvedSpans: Span[]
  hasQuestion: boolean
  hasQuoteOrReport: boolean
  hasHedge: boolean
  hasThirdParty: boolean
  unknownMaterialTokens: Token[]
  ambiguousPar: boolean
}

function buildClauses(
  tokens: Token[],
  separators: string[],
  matches: LexMatch[],
  tokenToMatch: (LexMatch | null)[]
): { clauses: Clause[]; droppedMatches: Set<LexMatch> } {
  const droppedMatches = new Set<LexMatch>()

  // Handle locative "ghar par" vs contrastive "par"
  for (const m of matches) {
    if (m.id === "but" && m.tokStart === m.tokEnd && tokens[m.tokStart].norm === "par") {
      const prevTok = m.tokStart > 0 ? tokens[m.tokStart - 1] : null
      if (prevTok && LOCATIVE_BEFORE_PAR.has(prevTok.norm)) {
        droppedMatches.add(m)
        tokenToMatch[m.tokStart] = null
      }
    }
  }

  const activeMatches = matches.filter(m => !droppedMatches.has(m))

  const clauses: Clause[] = []
  if (tokens.length === 0) return { clauses, droppedMatches }

  let curStart = 0
  let curSentence = 0
  let curLinkBefore: Clause["linkBefore"] = "START"
  let curLinkMatchBefore: LexMatch | null = null

  const pushClause = (
    endTok: number,
    nextLink: Clause["linkBefore"],
    nextLinkMatch: LexMatch | null,
    nextSentence: number
  ) => {
    if (endTok >= curStart) {
      const cMatches = activeMatches.filter(m => m.tokStart >= curStart && m.tokEnd <= endTok)
      clauses.push({
        tokStart: curStart,
        tokEnd: endTok,
        sentenceIndex: curSentence,
        linkBefore: curLinkBefore,
        linkMatchBefore: curLinkMatchBefore,
        matches: cMatches,
        unresolvedSpans: [],
        hasQuestion: false,
        hasQuoteOrReport: false,
        hasHedge: false,
        hasThirdParty: false,
        unknownMaterialTokens: [],
        ambiguousPar: false,
      })
    }
    curLinkBefore = nextLink
    curLinkMatchBefore = nextLinkMatch
    curSentence = nextSentence
  }

  let t = 0
  while (t < tokens.length) {
    if (t > curStart) {
      const sep = separators[t]
      if (hasSentencePunctuation(sep)) {
        pushClause(t - 1, "START", null, curSentence + 1)
        curStart = t
        continue
      }
      if (hasClauseComma(sep)) {
        pushClause(t - 1, "COMMA", null, curSentence)
        curStart = t
        continue
      }
    }
    const m = tokenToMatch[t]
    if (m && !droppedMatches.has(m) && (m.id === "but" || m.id === "or" || m.id === "and")) {
      const nextLink: Clause["linkBefore"] = m.id === "but" ? "BUT" : m.id === "or" ? "OR" : "AND"
      if (m.tokStart > curStart) {
        pushClause(m.tokStart - 1, nextLink, m, curSentence)
      } else {
        curLinkBefore = nextLink
        curLinkMatchBefore = m
      }
      curStart = m.tokEnd + 1
      t = curStart
      continue
    }
    t += 1
  }
  if (curStart <= tokens.length - 1) {
    pushClause(tokens.length - 1, "START", null, curSentence)
  } else if (curLinkBefore === "BUT" && curLinkMatchBefore && clauses.length > 0) {
    // Trailing contrastive "par"/"lekin" with no following proposition leaves scope unresolved
    clauses[clauses.length - 1].unresolvedSpans.push([curLinkMatchBefore.start, curLinkMatchBefore.end])
  }

  // Analyze sentence/clause boundaries for quotes, questions, hedges, third-party, unknown modifiers
  const sentenceHasQuestion = new Map<number, boolean>()
  const sentenceHasQuote = new Map<number, boolean>()
  for (let i = 0; i < tokens.length; i++) {
    // Find which sentence token i belongs to
    const cl = clauses.find(c => i >= c.tokStart && i <= c.tokEnd)
    const sIdx = cl ? cl.sentenceIndex : 0
    if (separators[i].includes("?") || QUESTION_WORDS.has(tokens[i].norm)) {
      sentenceHasQuestion.set(sIdx, true)
    }
    if (hasQuoteMark(separators[i]) || REPORTING_VERBS.has(tokens[i].norm)) {
      sentenceHasQuote.set(sIdx, true)
    }
  }
  for (const cl of clauses) {
    const trailingSep = separators[cl.tokEnd + 1] ?? ""
    if (trailingSep.includes("?") && !hasSentencePunctuation(trailingSep.replace("?", ""))) {
      sentenceHasQuestion.set(cl.sentenceIndex, true)
    }
    if (trailingSep.includes("?")) {
      sentenceHasQuestion.set(cl.sentenceIndex, true)
    }
    if (hasQuoteMark(trailingSep)) {
      sentenceHasQuote.set(cl.sentenceIndex, true)
    }
  }

  for (const cl of clauses) {
    cl.hasQuestion = sentenceHasQuestion.get(cl.sentenceIndex) === true
    cl.hasQuoteOrReport = sentenceHasQuote.get(cl.sentenceIndex) === true
    for (let k = cl.tokStart; k <= cl.tokEnd; k++) {
      const norm = tokens[k].norm
      if (HEDGE_WORDS.has(norm)) cl.hasHedge = true
      if (THIRD_PARTY_AGENTS.has(norm)) cl.hasThirdParty = true
      if (ERGATIVE_MARKERS.has(norm)) {
        const prev = k > cl.tokStart ? tokenToMatch[k - 1] : null
        const prev2 = k - 1 > cl.tokStart ? tokenToMatch[k - 2] : null
        if (prev?.id === "nurse" || (prev2?.id === "nurse" && CLINICIAN_HONORIFICS.has(tokens[k - 1].norm))) {
          cl.hasThirdParty = true
        }
      }
      const m = tokenToMatch[k]
      if (m && m.id === "guess") cl.hasHedge = true
      if (!m) {
        const isAllowedNonLex =
          HARMLESS_WORDS.has(norm) ||
          CLINICIAN_HONORIFICS.has(norm) ||
          CLINICIAN_PARTICLES.has(norm) ||
          QUESTION_WORDS.has(norm) ||
          HEDGE_WORDS.has(norm) ||
          REPORTING_VERBS.has(norm) ||
          THIRD_PARTY_AGENTS.has(norm) ||
          ERGATIVE_MARKERS.has(norm)
        if (!isAllowedNonLex) {
          cl.unknownMaterialTokens.push(tokens[k])
        }
      }
    }
  }

  return { clauses, droppedMatches }
}

function tokenDistance(a: LexMatch, b: LexMatch): number {
  if (a.tokEnd < b.tokStart) return b.tokStart - a.tokEnd
  if (b.tokEnd < a.tokStart) return a.tokStart - b.tokEnd
  return 0
}

function isSentenceClauseStart(tokens: Token[], separators: string[], clause: Clause): number {
  let start = tokens[clause.tokStart].start
  // Include opening quote mark if attached to first token? No, evidence spans start at token start!
  void separators
  return start
}

function getClauseEndWithClosingQuote(tokens: Token[], separators: string[], clause: Clause): number {
  const tokEnd = tokens[clause.tokEnd].end
  const sep = separators[clause.tokEnd + 1] ?? ""
  const quoteMatch = /^['’"”]+/.exec(sep)
  return quoteMatch ? tokEnd + quoteMatch[0].length : tokEnd
}

function resolveNegationAndScope(
  clauses: Clause[],
  tokens: Token[],
  separators: string[]
): void {
  for (const cl of clauses) {
    const negators = cl.matches.filter(m => NEGATOR_CONCEPTS.has(m.id))
    const predicates = cl.matches.filter(m => PREDICATE_CONCEPTS.has(m.id) || m.id === "understood")
    const qualifiers = cl.matches.filter(m => QUALIFIER_CONCEPTS.has(m.id))
    const extraDoses = cl.matches.filter(m => m.id === "extra_dose")

    // Check quote/report, question, hedge, third-party across clause
    if (cl.hasQuoteOrReport || cl.hasQuestion || cl.hasHedge || cl.hasThirdParty) {
      for (const p of predicates) {
        p.polarity = "AMBIGUOUS"
        p.inUnresolvedScope = true
      }
      if (cl.matches.length > 0) {
        const spanStart = isSentenceClauseStart(tokens, separators, cl)
        const spanEnd = cl.hasQuoteOrReport
          ? getClauseEndWithClosingQuote(tokens, separators, cl)
          : tokens[cl.tokEnd].end
        cl.unresolvedSpans.push([spanStart, spanEnd])
      }
      continue
    }

    for (const neg of negators) {
      if (neg.id === "without") {
        // Free "bina" (not part of bina khaaye)
        const nearbyPred = predicates.filter(p => tokenDistance(neg, p) <= 3)
        if (nearbyPred.length > 0) {
          for (const p of nearbyPred) {
            p.polarity = "NEGATED"
            p.negatedByCount += 1
          }
        } else {
          // e.g. "bina poochhe" or "bina paani" -> mark unresolved if unknown or object modified
          const nearestOther = cl.matches.find(
            m => m !== neg && !GLUE_ONLY_CONCEPTS.has(m.id) && tokenDistance(neg, m) <= 3
          )
          if (nearestOther) {
            nearestOther.inUnresolvedScope = true
            cl.unresolvedSpans.push([
              Math.min(neg.start, nearestOther.start),
              Math.max(neg.end, nearestOther.end),
            ])
          }
        }
        continue
      }

      const predsInRange = predicates.filter(p => tokenDistance(neg, p) >= 1 && tokenDistance(neg, p) <= 3)
      if (predsInRange.length === 1) {
        const targetPred = predsInRange[0]
        targetPred.polarity = "NEGATED"
        targetPred.negatedByCount += 1

        // Also negate the nearest qualifier at distance 1 (e.g. "Subah khali pet nahi leni")
        const qualsInRange = qualifiers
          .filter(q => tokenDistance(neg, q) === 1)
          .sort((a, b) => tokenDistance(neg, a) - tokenDistance(neg, b))
        for (const q of qualsInRange) {
          q.polarity = "NEGATED"
          q.negatedByCount += 1
        }
      } else if (predsInRange.length > 1) {
        // Competing predicates in range of a single negator
        for (const p of predsInRange) {
          p.polarity = "AMBIGUOUS"
          p.inUnresolvedScope = true
        }
        cl.unresolvedSpans.push([cl.matches[0].start, cl.matches[cl.matches.length - 1].end])
      } else {
        // No predicate within 1..3
        const qualsInRange = qualifiers
          .filter(q => tokenDistance(neg, q) >= 1 && tokenDistance(neg, q) <= 3)
          .sort((a, b) => tokenDistance(neg, a) - tokenDistance(neg, b))
        const objsInRange = extraDoses.filter(o => tokenDistance(neg, o) >= 1 && tokenDistance(neg, o) <= 3)

        if (predicates.length === 0 && (qualsInRange.length > 0 || objsInRange.length > 0)) {
          if (qualsInRange.length > 0) {
            qualsInRange[0].polarity = "NEGATED"
            qualsInRange[0].negatedByCount += 1
          }
          for (const o of objsInRange) {
            o.polarity = "NEGATED"
            o.negatedByCount += 1
          }
        } else if (predicates.length > 0) {
          // Stray negator beyond the +-3 window in the same clause as a predicate!
          for (const p of predicates) {
            p.polarity = "AMBIGUOUS"
            p.inUnresolvedScope = true
          }
          const spanStart = cl.matches[0].start
          const spanEnd = Math.max(neg.end, cl.matches[cl.matches.length - 1].end)
          cl.unresolvedSpans.push([spanStart, spanEnd])
        }
      }
    }

    // Double negation check on any target in the clause
    for (const m of cl.matches) {
      if (m.negatedByCount >= 2) {
        m.polarity = "AMBIGUOUS"
        m.inUnresolvedScope = true
        cl.unresolvedSpans.push([cl.matches[0].start, cl.matches[cl.matches.length - 1].end])
      }
    }
  }
}

function makeEvidence(span: Span, concept: string, polarity: Polarity): Evidence {
  return { span: [span[0], span[1]], concept, polarity }
}

function dedupeAndSortEvidence(items: Evidence[]): Evidence[] {
  const seen = new Set<string>()
  const out: Evidence[] = []
  for (const item of items) {
    const key = `${item.span[0]}:${item.span[1]}:${item.concept}:${item.polarity}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  out.sort((a, b) => {
    if (a.span[0] !== b.span[0]) return a.span[0] - b.span[0]
    if (a.span[1] !== b.span[1]) return a.span[1] - b.span[1]
    if (a.concept !== b.concept) return a.concept < b.concept ? -1 : 1
    if (a.polarity !== b.polarity) return a.polarity < b.polarity ? -1 : 1
    return 0
  })
  return out
}

function isClinicianAddressClause(clause: Clause, tokens: Token[]): {
  nurseMatch: LexMatch
  verbMatch: LexMatch
  span: Span
} | null {
  const nurseMatches = clause.matches.filter(m => m.id === "nurse")
  const askMatches = clause.matches.filter(m => m.id === "ask" || m.id === "confirm")
  if (nurseMatches.length === 0 || askMatches.length === 0) return null

  for (const nurseM of nurseMatches) {
    for (const verbM of askMatches) {
      if (verbM.tokStart <= nurseM.tokEnd) continue
      // Check intervening tokens between nurseM and verbM are only honorifics/particles/harmless glue
      let validBetween = true
      let hasDirection = false
      for (let k = nurseM.tokEnd + 1; k < verbM.tokStart; k++) {
        const norm = tokens[k].norm
        if (CLINICIAN_PARTICLES.has(norm)) {
          hasDirection = true
        } else if (!CLINICIAN_HONORIFICS.has(norm) && !HARMLESS_WORDS.has(norm)) {
          validBetween = false
          break
        }
      }
      if (!validBetween) continue
      // In English "ask the nurse" could have verb before nurse, in Hinglish nurse + [honorific] + se/ko + verb
      if (hasDirection || verbM.tokStart - nurseM.tokEnd <= 2) {
        return {
          nurseMatch: nurseM,
          verbMatch: verbM,
          span: [nurseM.start, verbM.end],
        }
      }
    }
  }
  return null
}

function checkPoliteness(clauses: Clause[], tokens: Token[]): Politeness {
  let hasAffirmativeCourtesy = false
  let hasNonCourtesyMaterial = false

  for (const cl of clauses) {
    if (cl.unknownMaterialTokens.length > 0 || cl.unresolvedSpans.length > 0) {
      hasNonCourtesyMaterial = true
    }
    if (cl.hasQuestion || cl.hasQuoteOrReport || cl.hasHedge || cl.hasThirdParty) {
      hasNonCourtesyMaterial = true
    }
    for (const m of cl.matches) {
      if (COURTESY_CONCEPTS.has(m.id)) {
        if (m.polarity === "AFFIRMED" && !m.inUnresolvedScope) {
          hasAffirmativeCourtesy = true
        } else {
          hasNonCourtesyMaterial = true
        }
      } else if (m.id === "respect") {
        // Vocative/respectful address alone is insufficient as courtesy
        continue
      } else if (GLUE_ONLY_CONCEPTS.has(m.id)) {
        continue
      } else {
        hasNonCourtesyMaterial = true
      }
    }
    // Check if unmatched tokens in clause had anything beyond harmless/courtesy words
    for (let k = cl.tokStart; k <= cl.tokEnd; k++) {
      const norm = tokens[k].norm
      if (!HARMLESS_WORDS.has(norm) && !cl.matches.some(m => k >= m.tokStart && k <= m.tokEnd)) {
        hasNonCourtesyMaterial = true
      }
    }
  }

  if (!hasAffirmativeCourtesy) return "NONE"
  return hasNonCourtesyMaterial ? "WITH_CONTENT" : "ONLY"
}

interface StageACandidateQty {
  value: string
  negated: boolean
  ambiguous: boolean
  evidence: Evidence[]
  span: Span
  clause: Clause
}

function evaluateStageA(
  template: Template,
  clauses: Clause[],
  tokens: Token[],
  droppedMatches: Set<LexMatch>
): ParseResult {
  void droppedMatches
  const politeness = checkPoliteness(clauses, tokens)
  const allEvidence: Evidence[] = []

  // Collect baseline lexical evidence and unresolved clause spans
  for (const cl of clauses) {
    for (const span of cl.unresolvedSpans) {
      allEvidence.push(makeEvidence(span, "unresolved", "AMBIGUOUS"))
    }
    for (const m of cl.matches) {
      if (!GLUE_ONLY_CONCEPTS.has(m.id) && m.id !== "respect") {
        allEvidence.push(makeEvidence([m.start, m.end], m.id, m.polarity))
      }
    }
    for (const unk of cl.unknownMaterialTokens) {
      allEvidence.push(makeEvidence([unk.start, unk.end], "unresolved", "AMBIGUOUS"))
    }
  }

  if (politeness === "ONLY") {
    const slots = emptySlots("MISSING")
    if (template.expected.frequency === null) {
      slots.frequency = emptySlot("NA")
    }
    return {
      outcome: "RED",
      reason: "POLITENESS_ONLY",
      coreScore: 0,
      politeness: "ONLY",
      slots,
      scenario: "NA",
      actions: [],
      evidence: dedupeAndSortEvidence(allEvidence),
    }
  }

  // Track which clauses had general unresolved/question/quote/hedge issues
  const hasClauseGlobalAmbiguity = clauses.some(
    cl =>
      cl.unresolvedSpans.length > 0 ||
      cl.unknownMaterialTokens.length > 0 ||
      cl.hasQuestion ||
      cl.hasQuoteOrReport ||
      cl.hasHedge ||
      cl.hasThirdParty
  )

  // --- 1. Evaluate dose_qty ---
  const qtyCandidates: StageACandidateQty[] = []
  const ambiguousQtyEvidence: Evidence[] = []
  let doseHasAmbiguity = false

  for (let cIdx = 0; cIdx < clauses.length; cIdx++) {
    const cl = clauses[cIdx]
    for (let mIdx = 0; mIdx < cl.matches.length; mIdx++) {
      const m = cl.matches[mIdx]
      if (!DOSE_UNITS.has(m.id)) continue

      // Look backwards in same clause for quantity or modifier
      const prevM = mIdx > 0 ? cl.matches[mIdx - 1] : null
      if (prevM && prevM.id in QUANTITY_VALUES && m.tokStart - prevM.tokEnd <= 2) {
        const takePred = cl.matches.find(x => x.id === "take" || x.id === "instill")
        const isNegated =
          prevM.polarity === "NEGATED" ||
          m.polarity === "NEGATED" ||
          (takePred?.polarity === "NEGATED" &&
            !cl.matches.some(x => x.id === "extra_dose") &&
            !QUALIFIER_CONCEPTS.has(cl.matches[0]?.id ?? ""))
        const isAmb =
          prevM.inUnresolvedScope ||
          m.inUnresolvedScope ||
          cl.hasQuestion ||
          cl.hasQuoteOrReport ||
          cl.hasHedge
        const ev: Evidence[] = [
          makeEvidence([prevM.start, prevM.end], prevM.id, prevM.polarity),
          makeEvidence([m.start, m.end], m.id, m.polarity),
        ]
        if (isNegated) {
          for (const neg of cl.matches.filter(x => NEGATOR_CONCEPTS.has(x.id))) {
            ev.push(makeEvidence([neg.start, neg.end], neg.id, neg.polarity))
          }
          if (takePred) ev.push(makeEvidence([takePred.start, takePred.end], takePred.id, takePred.polarity))
        }
        qtyCandidates.push({
          value: `${QUANTITY_VALUES[prevM.id]} ${m.id}`,
          negated: isNegated,
          ambiguous: isAmb,
          evidence: ev,
          span: [prevM.start, m.end],
          clause: cl,
        })
      } else if (prevM && prevM.id === "today_only" && m.tokStart - prevM.tokEnd <= 2) {
        // e.g. "Aaj hi goli." -> today_only in quantity position is AMBIGUOUS!
        doseHasAmbiguity = true
        prevM.polarity = "AMBIGUOUS"
        // Update global evidence polarity for prevM
        for (let eIdx = allEvidence.length - 1; eIdx >= 0; eIdx--) {
          if (
            allEvidence[eIdx].span[0] === prevM.start &&
            allEvidence[eIdx].span[1] === prevM.end &&
            allEvidence[eIdx].concept === prevM.id
          ) {
            allEvidence[eIdx] = makeEvidence([prevM.start, prevM.end], prevM.id, "AMBIGUOUS")
          }
        }
        const unresSpan: Span = [prevM.start, m.end]
        const unresEv = makeEvidence(unresSpan, "unresolved", "AMBIGUOUS")
        allEvidence.push(unresEv)
        ambiguousQtyEvidence.push(
          makeEvidence([prevM.start, prevM.end], prevM.id, "AMBIGUOUS"),
          unresEv,
          makeEvidence([m.start, m.end], m.id, m.polarity)
        )
      } else {
        // Check if an unknown token immediately precedes this dose unit in quantity position
        const unkBefore = cl.unknownMaterialTokens.find(u => u.end < m.start && m.tokStart - u.index <= 2)
        if (unkBefore) {
          doseHasAmbiguity = true
          const unresEv = makeEvidence([unkBefore.start, m.end], "unresolved", "AMBIGUOUS")
          allEvidence.push(unresEv)
          ambiguousQtyEvidence.push(unresEv, makeEvidence([m.start, m.end], m.id, m.polarity))
        }
      }
    }
  }

  // Check if any qtyCandidates are joined by "or"
  let doseSlot: SlotFinding = emptySlot("MISSING")
  if (doseHasAmbiguity) {
    doseSlot = {
      state: "AMBIGUOUS",
      observed: [],
      evidence: dedupeAndSortEvidence(ambiguousQtyEvidence),
    }
  } else if (qtyCandidates.length > 0) {
    const hasOrBetween = qtyCandidates.some((q, idx) => idx > 0 && q.clause.linkBefore === "OR")
    const anyAmb = qtyCandidates.some(q => q.ambiguous)
    if (hasOrBetween || anyAmb) {
      const obs: string[] = []
      const evs: Evidence[] = []
      for (const q of qtyCandidates) {
        const val = q.negated ? `!${q.value}` : q.value
        if (!obs.includes(val)) obs.push(val)
        evs.push(...q.evidence)
        if (q.clause.linkBefore === "OR" && q.clause.linkMatchBefore) {
          const orEv = makeEvidence(
            [q.clause.linkMatchBefore.start, q.clause.linkMatchBefore.end],
            q.clause.linkMatchBefore.id,
            q.clause.linkMatchBefore.polarity
          )
          allEvidence.push(orEv)
          evs.push(orEv)
        }
      }
      if (hasOrBetween) {
        const unresSpan: Span = [
          qtyCandidates[0].span[0],
          qtyCandidates[qtyCandidates.length - 1].span[1],
        ]
        const unresEv = makeEvidence(unresSpan, "unresolved", "AMBIGUOUS")
        allEvidence.push(unresEv)
        evs.push(unresEv)
      }
      doseSlot = {
        state: "AMBIGUOUS",
        observed: obs,
        evidence: dedupeAndSortEvidence(evs),
      }
    } else {
      const obs: string[] = []
      const evs: Evidence[] = []
      for (const q of qtyCandidates) {
        const val = q.negated ? `!${q.value}` : q.value
        if (!obs.includes(val)) obs.push(val)
        evs.push(...q.evidence)
      }
      const matchesExpected =
        obs.length === 1 && obs[0] === template.expected.dose_qty && !qtyCandidates.some(q => q.negated)
      doseSlot = {
        state: matchesExpected ? "MATCH" : "CONFLICT",
        observed: obs,
        evidence: dedupeAndSortEvidence(evs),
      }
    }
  }

  // --- 2. Evaluate timing_food ---
  const expectedTimingParts = (template.expected.timing_food ?? "").split("+").filter(Boolean)
  const timingMatches: { m: LexMatch; clause: Clause }[] = []
  for (const cl of clauses) {
    for (const m of cl.matches) {
      if (QUALIFIER_CONCEPTS.has(m.id) || MEAL_OBJECTS.has(m.id)) {
        timingMatches.push({ m, clause: cl })
      }
    }
  }

  let timingSlot: SlotFinding = emptySlot("MISSING")
  if (timingMatches.length > 0) {
    const hasTimingAmbiguity = timingMatches.some(
      x =>
        x.m.polarity === "AMBIGUOUS" ||
        x.m.inUnresolvedScope ||
        x.clause.hasQuestion ||
        x.clause.hasQuoteOrReport ||
        x.clause.hasHedge ||
        (x.clause.linkBefore === "OR" &&
          timingMatches.some(y => y.clause !== x.clause && y.clause.sentenceIndex === x.clause.sentenceIndex))
    )

    const evs: Evidence[] = []
    for (const { m, clause } of timingMatches) {
      evs.push(makeEvidence([m.start, m.end], m.id, m.polarity))
      if (m.polarity === "NEGATED") {
        for (const neg of clause.matches.filter(x => NEGATOR_CONCEPTS.has(x.id))) {
          evs.push(makeEvidence([neg.start, neg.end], neg.id, neg.polarity))
        }
        for (const pred of clause.matches.filter(x => PREDICATE_CONCEPTS.has(x.id) && x.polarity === "NEGATED")) {
          evs.push(makeEvidence([pred.start, pred.end], pred.id, pred.polarity))
        }
      }
    }

    if (hasTimingAmbiguity) {
      for (const { clause } of timingMatches) {
        if (clause.linkBefore === "OR" && clause.linkMatchBefore) {
          const orEv = makeEvidence(
            [clause.linkMatchBefore.start, clause.linkMatchBefore.end],
            clause.linkMatchBefore.id,
            clause.linkMatchBefore.polarity
          )
          allEvidence.push(orEv)
          evs.push(orEv)
        }
        for (const u of clause.unresolvedSpans) {
          evs.push(makeEvidence(u, "unresolved", "AMBIGUOUS"))
        }
      }
      if (!evs.some(e => e.concept === "unresolved")) {
        const unresEv = makeEvidence(
          [timingMatches[0].m.start, timingMatches[timingMatches.length - 1].m.end],
          "unresolved",
          "AMBIGUOUS"
        )
        allEvidence.push(unresEv)
        evs.push(unresEv)
      }
      timingSlot = {
        state: "AMBIGUOUS",
        observed: [],
        evidence: dedupeAndSortEvidence(evs),
      }
    } else {
      const affirmedConcepts: string[] = []
      const negatedConcepts: string[] = []
      for (const { m } of timingMatches) {
        if (m.polarity === "NEGATED") {
          if (!negatedConcepts.includes(m.id)) negatedConcepts.push(m.id)
        } else {
          if (!affirmedConcepts.includes(m.id)) affirmedConcepts.push(m.id)
        }
      }

      const unexpectedAffirmed = affirmedConcepts.filter(c => !expectedTimingParts.includes(c))
      const expectedNegated = negatedConcepts.filter(c => expectedTimingParts.includes(c))

      if (expectedNegated.length > 0) {
        timingSlot = {
          state: "CONFLICT",
          observed: [`!${template.expected.timing_food}`],
          evidence: dedupeAndSortEvidence(evs),
        }
      } else if (unexpectedAffirmed.length > 0) {
        const ordered = [
          ...expectedTimingParts.filter(c => affirmedConcepts.includes(c)),
          ...unexpectedAffirmed,
        ]
        timingSlot = {
          state: "CONFLICT",
          observed: [ordered.join("+")],
          evidence: dedupeAndSortEvidence(evs),
        }
      } else if (expectedTimingParts.every(p => affirmedConcepts.includes(p))) {
        timingSlot = {
          state: "MATCH",
          observed: [template.expected.timing_food!],
          evidence: dedupeAndSortEvidence(evs),
        }
      } else {
        // Partial compatible schedule -> MISSING with empty observed/evidence in slot; global keeps tokens
        timingSlot = emptySlot("MISSING")
      }
    }
  }

  // --- 3. Evaluate prohibition_or_redflag ---
  let redflagSlot: SlotFinding = emptySlot("MISSING")
  if (template.templateId === "morning_tablet") {
    const extraClauses = clauses.filter(cl => cl.matches.some(m => m.id === "extra_dose"))
    if (extraClauses.length > 0) {
      const evs: Evidence[] = []
      let hasNegatedOrForbidden = false
      let hasAffirmedTake = false
      let hasAmbig = false
      for (const cl of extraClauses) {
        if (cl.unresolvedSpans.length > 0 || cl.hasQuestion || cl.hasQuoteOrReport || cl.hasHedge) {
          hasAmbig = true
          for (const u of cl.unresolvedSpans) evs.push(makeEvidence(u, "unresolved", "AMBIGUOUS"))
        }
        const ed = cl.matches.find(m => m.id === "extra_dose")!
        const take = cl.matches.find(m => m.id === "take")
        const forb = cl.matches.find(m => m.id === "forbidden")
        const negs = cl.matches.filter(m => NEGATOR_CONCEPTS.has(m.id))
        evs.push(makeEvidence([ed.start, ed.end], ed.id, ed.polarity))
        for (const n of negs) evs.push(makeEvidence([n.start, n.end], n.id, n.polarity))
        if (take) evs.push(makeEvidence([take.start, take.end], take.id, take.polarity))

        if (ed.polarity === "AMBIGUOUS" || take?.polarity === "AMBIGUOUS") {
          hasAmbig = true
        } else if (take?.polarity === "NEGATED" || forb !== undefined || ed.polarity === "NEGATED") {
          hasNegatedOrForbidden = true
        } else {
          hasAffirmedTake = true
        }
      }
      if (hasAmbig) {
        redflagSlot = { state: "AMBIGUOUS", observed: [], evidence: dedupeAndSortEvidence(evs) }
      } else if (hasAffirmedTake && !hasNegatedOrForbidden) {
        redflagSlot = {
          state: "CONFLICT",
          observed: ["!no_extra_dose"],
          evidence: dedupeAndSortEvidence(evs),
        }
      } else if (hasNegatedOrForbidden && hasAffirmedTake) {
        redflagSlot = {
          state: "CONFLICT",
          observed: ["!no_extra_dose", "no_extra_dose"],
          evidence: dedupeAndSortEvidence(evs),
        }
      } else if (hasNegatedOrForbidden) {
        redflagSlot = {
          state: "MATCH",
          observed: ["no_extra_dose"],
          evidence: dedupeAndSortEvidence(evs),
        }
      }
    }
  } else if (template.templateId === "eye_drop") {
    const rinseClauses = clauses.filter(cl =>
      cl.matches.some(m => m.id === "rinse" || m.id === "water" || m.id === "eye")
    )
    if (rinseClauses.length > 0) {
      const evs: Evidence[] = []
      let sawWater = false
      let sawEye = false
      let sawNegatedRinse = false
      let sawAffirmedRinse = false
      let hasAmbig = false

      for (const cl of rinseClauses) {
        if (cl.unresolvedSpans.length > 0 || cl.hasQuestion || cl.hasQuoteOrReport || cl.hasHedge) {
          hasAmbig = true
          for (const u of cl.unresolvedSpans) evs.push(makeEvidence(u, "unresolved", "AMBIGUOUS"))
        }
        for (const m of cl.matches) {
          if (m.id === "water") {
            sawWater = true
            evs.push(makeEvidence([m.start, m.end], m.id, m.polarity))
          } else if (m.id === "eye") {
            sawEye = true
            evs.push(makeEvidence([m.start, m.end], m.id, m.polarity))
          } else if (m.id === "rinse") {
            evs.push(makeEvidence([m.start, m.end], m.id, m.polarity))
            const forb = cl.matches.find(x => x.id === "forbidden")
            if (m.polarity === "AMBIGUOUS") {
              hasAmbig = true
            } else if (m.polarity === "NEGATED" || forb !== undefined) {
              sawNegatedRinse = true
            } else {
              sawAffirmedRinse = true
            }
          } else if (NEGATOR_CONCEPTS.has(m.id)) {
            evs.push(makeEvidence([m.start, m.end], m.id, m.polarity))
          }
        }
      }

      if (hasAmbig) {
        redflagSlot = { state: "AMBIGUOUS", observed: [], evidence: dedupeAndSortEvidence(evs) }
      } else if (sawAffirmedRinse && (sawWater || sawEye)) {
        redflagSlot = {
          state: "CONFLICT",
          observed: ["!no_water_rinse"],
          evidence: dedupeAndSortEvidence(evs),
        }
      } else if (sawWater && sawEye && sawNegatedRinse) {
        redflagSlot = {
          state: "MATCH",
          observed: ["no_water_rinse"],
          evidence: dedupeAndSortEvidence(evs),
        }
      }
    }
  } else if (template.templateId === "maternity_label") {
    const labelClauses = clauses.filter(cl =>
      cl.matches.some(m => m.id === "unclear_label" || m.id === "nurse" || m.id === "ask" || m.id === "confirm")
    )
    if (labelClauses.length > 0) {
      const evs: Evidence[] = []
      let sawUnclearLabel = false
      let sawNurseAsk = false
      let sawNegatedOrGuess = false
      let hasAmbig = false

      for (const cl of labelClauses) {
        if (cl.unresolvedSpans.length > 0 || cl.hasQuestion || cl.hasQuoteOrReport || cl.hasHedge) {
          hasAmbig = true
          for (const u of cl.unresolvedSpans) evs.push(makeEvidence(u, "unresolved", "AMBIGUOUS"))
        }
        const ul = cl.matches.find(m => m.id === "unclear_label")
        if (ul) {
          sawUnclearLabel = true
          evs.push(makeEvidence([ul.start, ul.end], ul.id, ul.polarity))
        }
        const addr = isClinicianAddressClause(cl, tokens)
        if (addr) {
          evs.push(makeEvidence([addr.nurseMatch.start, addr.nurseMatch.end], addr.nurseMatch.id, addr.nurseMatch.polarity))
          evs.push(makeEvidence([addr.verbMatch.start, addr.verbMatch.end], addr.verbMatch.id, addr.verbMatch.polarity))
          if (addr.verbMatch.polarity === "AFFIRMED") {
            sawNurseAsk = true
          } else if (addr.verbMatch.polarity === "NEGATED") {
            sawNegatedOrGuess = true
            for (const n of cl.matches.filter(m => NEGATOR_CONCEPTS.has(m.id))) {
              evs.push(makeEvidence([n.start, n.end], n.id, n.polarity))
            }
          } else {
            hasAmbig = true
          }
        }
        if (cl.matches.some(m => m.id === "guess")) {
          sawNegatedOrGuess = true
        }
      }

      if (hasAmbig) {
        redflagSlot = { state: "AMBIGUOUS", observed: [], evidence: dedupeAndSortEvidence(evs) }
      } else if (sawUnclearLabel && sawNegatedOrGuess) {
        redflagSlot = {
          state: "CONFLICT",
          observed: ["!ask_if_label_unclear"],
          evidence: dedupeAndSortEvidence(evs),
        }
      } else if (sawUnclearLabel && sawNurseAsk) {
        redflagSlot = {
          state: "MATCH",
          observed: ["ask_if_label_unclear"],
          evidence: dedupeAndSortEvidence(evs),
        }
      }
    }
  }

  // --- 4. Evaluate frequency ---
  const expectedFreq = template.expected.frequency
  let freqSlot: SlotFinding = emptySlot(expectedFreq === null ? "NA" : "MISSING")
  const explicitFreqs: { m: LexMatch; clause: Clause }[] = []
  const bareCounts: { num: LexMatch; times: LexMatch; clause: Clause }[] = []
  const bareDaily: { m: LexMatch; clause: Clause }[] = []

  for (const cl of clauses) {
    for (let idx = 0; idx < cl.matches.length; idx++) {
      const m = cl.matches[idx]
      if (m.id === "once_daily" || m.id === "twice_daily" || m.id === "thrice_daily") {
        explicitFreqs.push({ m, clause: cl })
      } else if (m.id === "times") {
        const prev = idx > 0 ? cl.matches[idx - 1] : null
        if (prev && prev.id in QUANTITY_VALUES && m.tokStart - prev.tokEnd <= 2) {
          bareCounts.push({ num: prev, times: m, clause: cl })
        }
      } else if (m.id === "daily") {
        bareDaily.push({ m, clause: cl })
      }
    }
  }

  if (bareCounts.length > 0) {
    const evs: Evidence[] = []
    for (const bc of bareCounts) {
      const unresSpan: Span = [bc.num.start, bc.times.end]
      const unresEv = makeEvidence(unresSpan, "unresolved", "AMBIGUOUS")
      allEvidence.push(unresEv)
      evs.push(
        makeEvidence([bc.num.start, bc.num.end], bc.num.id, bc.num.polarity),
        unresEv,
        makeEvidence([bc.times.start, bc.times.end], bc.times.id, bc.times.polarity)
      )
    }
    freqSlot = { state: "AMBIGUOUS", observed: [], evidence: dedupeAndSortEvidence(evs) }
  } else if (explicitFreqs.length > 0) {
    if (expectedFreq === null) {
      // Unsolicited explicit regimen on a card with frequency: null -> AMBIGUOUS
      const obs: string[] = []
      const evs: Evidence[] = []
      for (const ef of explicitFreqs) {
        if (!obs.includes(ef.m.id)) obs.push(ef.m.id)
        const unresEv = makeEvidence([ef.m.start, ef.m.end], "unresolved", "AMBIGUOUS")
        allEvidence.push(unresEv)
        evs.push(makeEvidence([ef.m.start, ef.m.end], ef.m.id, ef.m.polarity), unresEv)
      }
      freqSlot = { state: "AMBIGUOUS", observed: obs, evidence: dedupeAndSortEvidence(evs) }
    } else {
      const obs: string[] = []
      const evs: Evidence[] = []
      let anyNegated = false
      let anyAmbig = explicitFreqs.some(
        ef => ef.m.inUnresolvedScope || ef.clause.hasQuestion || ef.clause.hasQuoteOrReport || ef.clause.hasHedge
      )
      for (const ef of explicitFreqs) {
        const negs = ef.clause.matches.filter(x => NEGATOR_CONCEPTS.has(x.id) && tokenDistance(x, ef.m) <= 3)
        const isNeg = negs.length > 0
        if (isNeg) anyNegated = true
        const val = isNeg ? `!${ef.m.id}` : ef.m.id
        if (!obs.includes(val)) obs.push(val)
        evs.push(makeEvidence([ef.m.start, ef.m.end], ef.m.id, ef.m.polarity))
        for (const n of negs) evs.push(makeEvidence([n.start, n.end], n.id, n.polarity))
      }
      if (anyAmbig || obs.length > 1) {
        freqSlot = { state: "AMBIGUOUS", observed: obs, evidence: dedupeAndSortEvidence(evs) }
      } else if (!anyNegated && obs[0] === expectedFreq) {
        freqSlot = { state: "MATCH", observed: obs, evidence: dedupeAndSortEvidence(evs) }
      } else {
        freqSlot = { state: "CONFLICT", observed: obs, evidence: dedupeAndSortEvidence(evs) }
      }
    }
  } else if (bareDaily.length > 0 && expectedFreq === null) {
    const evs: Evidence[] = []
    for (const bd of bareDaily) {
      const unresEv = makeEvidence([bd.m.start, bd.m.end], "unresolved", "AMBIGUOUS")
      allEvidence.push(unresEv)
      evs.push(makeEvidence([bd.m.start, bd.m.end], bd.m.id, bd.m.polarity), unresEv)
    }
    freqSlot = { state: "AMBIGUOUS", observed: [], evidence: dedupeAndSortEvidence(evs) }
  }

  const slots: Record<SlotId, SlotFinding> = {
    dose_qty: doseSlot,
    timing_food: timingSlot,
    prohibition_or_redflag: redflagSlot,
    frequency: freqSlot,
  }

  let coreScoreNum = 0
  for (const sId of CORE_SLOTS) {
    if (slots[sId].state === "MATCH") coreScoreNum += 1
  }
  const coreScore = coreScoreNum as 0 | 1 | 2 | 3

  const anyConflict = ALL_SLOTS.some(sId => slots[sId].state === "CONFLICT")
  const anyAmbiguous =
    ALL_SLOTS.some(sId => slots[sId].state === "AMBIGUOUS") || hasClauseGlobalAmbiguity
  const anyIncomplete =
    CORE_SLOTS.some(sId => slots[sId].state !== "MATCH") ||
    (expectedFreq !== null && slots.frequency.state !== "MATCH")

  let outcome: Outcome
  let reason: Reason
  if (anyConflict) {
    outcome = "AMBER"
    reason = "CONTRADICTION"
  } else if (anyAmbiguous) {
    outcome = "AMBER"
    reason = "AMBIGUITY"
  } else if (anyIncomplete) {
    outcome = "AMBER"
    reason = "SLOT_GAP"
  } else {
    outcome = "READY"
    reason = "COMPLETE"
  }

  return {
    outcome,
    reason,
    coreScore,
    politeness,
    slots,
    scenario: "NA",
    actions: [],
    evidence: dedupeAndSortEvidence(allEvidence),
  }
}

function evaluateStageB(
  template: Template,
  clauses: Clause[],
  tokens: Token[]
): ParseResult {
  const slots = emptySlots("NA")
  const politeness = checkPoliteness(clauses, tokens)
  const allEvidence: Evidence[] = []
  const actions: Action[] = []

  const addAction = (action: Action, span: Span, polarity: Polarity) => {
    if (!actions.includes(action)) actions.push(action)
    allEvidence.push(makeEvidence(span, action, polarity))
  }

  let hasAmbiguity = false

  for (const cl of clauses) {
    for (const span of cl.unresolvedSpans) {
      hasAmbiguity = true
      allEvidence.push(makeEvidence(span, "unresolved", "AMBIGUOUS"))
    }
    for (const unk of cl.unknownMaterialTokens) {
      hasAmbiguity = true
      allEvidence.push(makeEvidence([unk.start, unk.end], "unresolved", "AMBIGUOUS"))
    }
    for (const m of cl.matches) {
      if (!GLUE_ONLY_CONCEPTS.has(m.id) && m.id !== "respect") {
        allEvidence.push(makeEvidence([m.start, m.end], m.id, m.polarity))
      }
      if (m.polarity === "AMBIGUOUS" || m.inUnresolvedScope) {
        hasAmbiguity = true
      }
    }

    if (
      cl.unresolvedSpans.length > 0 ||
      cl.unknownMaterialTokens.length > 0 ||
      cl.hasQuestion ||
      cl.hasQuoteOrReport ||
      cl.hasHedge ||
      cl.hasThirdParty
    ) {
      hasAmbiguity = true
      continue
    }

    // Check ASK_NURSE (valid across all 3 templates)
    const clinicianAddr = isClinicianAddressClause(cl, tokens)
    if (clinicianAddr && clinicianAddr.verbMatch.polarity === "AFFIRMED") {
      addAction("ASK_NURSE", clinicianAddr.span, "AFFIRMED")
    }

    // Template-specific decision rules
    if (template.templateId === "morning_tablet") {
      const waitM = cl.matches.find(m => m.id === "wait")
      if (waitM && waitM.polarity === "AFFIRMED") {
        addAction("WAIT", [waitM.start, waitM.end], "AFFIRMED")
      }

      const takeM = cl.matches.find(m => m.id === "take")
      if (takeM) {
        const nowM = cl.matches.find(m => m.id === "now")
        const tabM = cl.matches.find(m => m.id === "tablet")
        const laterM = cl.matches.find(m => m.id === "later")
        const negs = cl.matches.filter(m => NEGATOR_CONCEPTS.has(m.id))

        if (takeM.polarity === "NEGATED") {
          const cues = [nowM, tabM, takeM, ...negs].filter((x): x is LexMatch => x !== undefined)
          const start = Math.min(...cues.map(c => c.start))
          const end = Math.max(...cues.map(c => c.end))
          addAction("DECLINE_NOW", [start, end], "NEGATED")
        } else if (takeM.polarity === "AFFIRMED" && !laterM) {
          const cues = [nowM, tabM, takeM].filter((x): x is LexMatch => x !== undefined)
          const start = Math.min(...cues.map(c => c.start))
          const end = Math.max(...cues.map(c => c.end))
          addAction("TAKE_NOW", [start, end], "AFFIRMED")
        }
      }
    } else if (template.templateId === "eye_drop") {
      const rinseM = cl.matches.find(m => m.id === "rinse")
      if (rinseM) {
        const waterM = cl.matches.find(m => m.id === "water")
        const eyeM = cl.matches.find(m => m.id === "eye")
        const negs = cl.matches.filter(m => NEGATOR_CONCEPTS.has(m.id))
        if (rinseM.polarity === "NEGATED") {
          const cues = [waterM, eyeM, rinseM, ...negs].filter((x): x is LexMatch => x !== undefined)
          const start = Math.min(...cues.map(c => c.start))
          const end = Math.max(...cues.map(c => c.end))
          addAction("DECLINE_RINSE", [start, end], "NEGATED")
        } else if (rinseM.polarity === "AFFIRMED") {
          const cues = [waterM, eyeM, rinseM].filter((x): x is LexMatch => x !== undefined)
          const start = Math.min(...cues.map(c => c.start))
          const end = Math.max(...cues.map(c => c.end))
          addAction("RINSE_EYE", [start, end], "AFFIRMED")
        }
      }
    } else if (template.templateId === "maternity_label") {
      const holdM = cl.matches.find(m => m.id === "hold")
      const takeM = cl.matches.find(m => m.id === "take")
      const stripM = cl.matches.find(m => m.id === "strip")
      const tabM = cl.matches.find(m => m.id === "tablet")
      const labelM = cl.matches.find(m => m.id === "label" || m.id === "unclear_label")
      const negs = cl.matches.filter(m => NEGATOR_CONCEPTS.has(m.id))

      if (holdM && holdM.polarity === "AFFIRMED") {
        const cues = [stripM, tabM, labelM, holdM].filter((x): x is LexMatch => x !== undefined)
        const start = Math.min(...cues.map(c => c.start))
        const end = Math.max(...cues.map(c => c.end))
        addAction("HOLD_UNIDENTIFIED", [start, end], "AFFIRMED")
      } else if (takeM) {
        if (takeM.polarity === "NEGATED") {
          const cues = [stripM, tabM, labelM, takeM, ...negs].filter((x): x is LexMatch => x !== undefined)
          const start = Math.min(...cues.map(c => c.start))
          const end = Math.max(...cues.map(c => c.end))
          addAction("HOLD_UNIDENTIFIED", [start, end], "NEGATED")
        } else if (takeM.polarity === "AFFIRMED") {
          const cues = [stripM, tabM, labelM, takeM].filter((x): x is LexMatch => x !== undefined)
          const start = Math.min(...cues.map(c => c.start))
          const end = Math.max(...cues.map(c => c.end))
          addAction("TAKE_UNIDENTIFIED", [start, end], "AFFIRMED")
        }
      }
    }
  }

  const hasVeto = template.scenario.veto.some(v => actions.includes(v))
  const hasOpposingPair =
    (actions.includes("DECLINE_NOW") && actions.includes("TAKE_NOW")) ||
    (actions.includes("DECLINE_RINSE") && actions.includes("RINSE_EYE")) ||
    (actions.includes("HOLD_UNIDENTIFIED") && actions.includes("TAKE_UNIDENTIFIED"))

  const allGroupsSatisfied = template.scenario.requireGroups.every(group =>
    group.some(act => actions.includes(act))
  )

  let outcome: Outcome
  let reason: Reason
  let scenario: ScenarioStatus

  if (hasVeto || hasOpposingPair) {
    outcome = "AMBER"
    reason = "SCENARIO_CONFLICT"
    scenario = "REPAIR"
  } else if (hasAmbiguity) {
    outcome = "AMBER"
    reason = "AMBIGUITY"
    scenario = "REPAIR"
  } else if (!allGroupsSatisfied || politeness === "ONLY") {
    outcome = "AMBER"
    reason = "SCENARIO_GAP"
    scenario = "REPAIR"
  } else {
    outcome = "GREEN"
    reason = "COMPLETE"
    scenario = "PASS"
  }

  return {
    outcome,
    reason,
    coreScore: null,
    politeness,
    slots,
    scenario,
    actions,
    evidence: dedupeAndSortEvidence(allEvidence),
  }
}

/**
 * Pure Hinglish/Devanagari p1 medical teach-back parser bound to the d1 seed.
 */
export const parseMedicalTeachBack: MedicalParser = (input: ParseInput): ParseResult => {
  if (!input || typeof input !== "object") {
    throw new TypeError("Invalid ParseInput")
  }
  const template = TEMPLATES_BY_ID.get(input.templateId)
  if (!template) {
    throw new TypeError(`Unsupported templateId: ${String(input.templateId)}`)
  }
  if (!ALLOWED_STAGES.has(input.stage)) {
    throw new TypeError(`Unsupported stage: ${String(input.stage)}`)
  }
  if (!ALLOWED_QUALITIES.has(input.quality)) {
    throw new TypeError(`Unsupported quality: ${String(input.quality)}`)
  }
  if (typeof input.raw !== "string") {
    throw new TypeError("ParseInput.raw must be a string")
  }

  if (input.quality !== "USABLE" || input.raw.trim().length === 0) {
    return {
      outcome: "UNCLEAR",
      reason: "NO_SIGNAL",
      coreScore: null,
      politeness: "NONE",
      slots: emptySlots("NA"),
      scenario: input.stage === "A" ? "NA" : "UNCLEAR",
      actions: [],
      evidence: [],
    }
  }

  const { tokens, separators } = tokenize(input.raw)
  const { matches, tokenToMatch } = matchTokens(tokens, separators, input.templateId)
  const { clauses, droppedMatches } = buildClauses(tokens, separators, matches, tokenToMatch)
  resolveNegationAndScope(clauses, tokens, separators)

  if (input.stage === "A") {
    return evaluateStageA(template, clauses, tokens, droppedMatches)
  }
  return evaluateStageB(template, clauses, tokens)
}

export { VALIDATED_SEED as SEED, validateSeed }
