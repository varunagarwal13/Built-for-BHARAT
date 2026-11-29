import type { Evidence, ParseResult, Polarity } from "../domain/contracts"

const TOKEN_RE = /[\p{Nd}]+(?:[./][\p{Nd}]+)+|[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu
const SENTENCE_BREAK_RE = /[.।॥?!;…\n]/
const CLAUSE_COMMA_RE = /,/

const NEGATOR_CONCEPTS = new Set(["neg_no", "neg_imperative", "forbidden", "without"])
const CLAUSE_LINK_CONCEPTS = new Set(["and", "but", "or"])
const COMPOSITE_CONCEPTS = new Set([
  "unresolved",
  "DECLINE_NOW",
  "TAKE_NOW",
  "WAIT",
  "ASK_NURSE",
  "DECLINE_RINSE",
  "RINSE_EYE",
  "HOLD_UNIDENTIFIED",
  "TAKE_UNIDENTIFIED",
])

interface RawToken {
  raw: string
  start: number
  end: number
  index: number
}

export interface ScopeSegment {
  id: string
  index: number
  clauseIndex: number
  tokStart: number
  tokEnd: number
  raw: string
  start: number
  end: number
  evidence: Evidence | null
  hasUnresolvedWrap: boolean
  isNegator: boolean
  clauseBreakAfter: boolean
}

export interface NegationArc {
  id: string
  clauseIndex: number
  fromSegmentIndex: number
  toSegmentIndex: number
  distance: number
  kind: "IN_SCOPE_NEGATED" | "STRAY_OR_AMBIGUOUS"
  label: string
}

export interface ScopeInspection {
  segments: ScopeSegment[]
  arcs: NegationArc[]
  summaryNotes: string[]
}

function tokenizeDisplay(raw: string): { tokens: RawToken[]; separators: string[] } {
  const tokens: RawToken[] = []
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
      start,
      end,
      index: tokens.length,
    })
    lastEnd = end
  }
  separators.push(raw.slice(lastEnd))
  return { tokens, separators }
}

function findTightestLexicalMatch(
  tok: RawToken,
  lexicalEvidence: readonly Evidence[]
): Evidence | null {
  let best: Evidence | null = null
  let bestOverlap = -1
  let bestLen = Number.POSITIVE_INFINITY

  for (const ev of lexicalEvidence) {
    const overlap = Math.min(tok.end, ev.span[1]) - Math.max(tok.start, ev.span[0])
    if (overlap <= 0) continue
    const len = ev.span[1] - ev.span[0]
    if (overlap > bestOverlap || (overlap === bestOverlap && len < bestLen)) {
      best = ev
      bestOverlap = overlap
      bestLen = len
    }
  }
  return best
}

function segmentDistance(a: ScopeSegment, b: ScopeSegment): number {
  if (a.tokEnd < b.tokStart) return b.tokStart - a.tokEnd
  if (b.tokEnd < a.tokStart) return a.tokStart - b.tokEnd
  return 0
}

function hasBreakPunctuation(sep: string): boolean {
  return SENTENCE_BREAK_RE.test(sep) || CLAUSE_COMMA_RE.test(sep)
}

/**
 * Inspect ParseResult evidence strictly against raw string tokens without duplicating parser rules.
 * All concept identities and polarities come directly from ParseResult.evidence.
 */
export function inspectNegationScope(raw: string, result: ParseResult): ScopeInspection {
  if (!raw || raw.trim().length === 0 || result.outcome === "UNCLEAR") {
    return { segments: [], arcs: [], summaryNotes: [] }
  }

  const { tokens, separators } = tokenizeDisplay(raw)
  if (tokens.length === 0) {
    return { segments: [], arcs: [], summaryNotes: [] }
  }

  const lexicalEvidence: Evidence[] = []
  const compositeEvidence: Evidence[] = []
  for (const ev of result.evidence) {
    if (COMPOSITE_CONCEPTS.has(ev.concept)) {
      compositeEvidence.push(ev)
    } else {
      lexicalEvidence.push(ev)
    }
  }

  const unresolvedSpans = compositeEvidence.filter(
    ev => ev.concept === "unresolved" || ev.polarity === "AMBIGUOUS"
  )

  const segments: ScopeSegment[] = []
  let clauseIndex = 0
  let i = 0

  while (i < tokens.length) {
    if (i > 0 && hasBreakPunctuation(separators[i])) {
      if (segments.length > 0) {
        segments[segments.length - 1].clauseBreakAfter = true
      }
      clauseIndex += 1
    }

    const tok = tokens[i]
    const ev = findTightestLexicalMatch(tok, lexicalEvidence)

    let tokEnd = i
    if (ev) {
      while (
        tokEnd + 1 < tokens.length &&
        tokens[tokEnd + 1].end <= ev.span[1] &&
        !hasBreakPunctuation(separators[tokEnd + 1]) &&
        findTightestLexicalMatch(tokens[tokEnd + 1], lexicalEvidence) === ev
      ) {
        tokEnd += 1
      }
    }

    const segStart = tokens[i].start
    const segEnd = tokens[tokEnd].end
    const isLink = ev !== null && CLAUSE_LINK_CONCEPTS.has(ev.concept)
    if (isLink && segments.length > 0 && segments[segments.length - 1].clauseIndex === clauseIndex) {
      segments[segments.length - 1].clauseBreakAfter = true
      clauseIndex += 1
    }

    const hasUnresolvedWrap = unresolvedSpans.some(
      u => Math.min(segEnd, u.span[1]) - Math.max(segStart, u.span[0]) > 0
    )

    const segIndex = segments.length
    segments.push({
      id: `seg-${segIndex}-${segStart}-${segEnd}`,
      index: segIndex,
      clauseIndex,
      tokStart: i,
      tokEnd,
      raw: raw.slice(segStart, segEnd),
      start: segStart,
      end: segEnd,
      evidence: ev,
      hasUnresolvedWrap,
      isNegator: ev !== null && NEGATOR_CONCEPTS.has(ev.concept),
      clauseBreakAfter: false,
    })

    if (isLink) {
      segments[segments.length - 1].clauseBreakAfter = true
      clauseIndex += 1
    }

    i = tokEnd + 1
  }

  const clauses = new Map<number, ScopeSegment[]>()
  for (const seg of segments) {
    const list = clauses.get(seg.clauseIndex) ?? []
    list.push(seg)
    clauses.set(seg.clauseIndex, list)
  }

  const arcs: NegationArc[] = []
  const seenArcKeys = new Set<string>()
  const summaryNotes: string[] = []

  for (const [cIdx, cSegs] of clauses.entries()) {
    const negators = cSegs.filter(s => s.isNegator)
    const ambiguousTargets = cSegs.filter(
      s => !s.isNegator && s.evidence?.polarity === "AMBIGUOUS"
    )
    const negatedTargets = cSegs.filter(
      s => !s.isNegator && s.evidence?.polarity === "NEGATED"
    )
    const hasUnresolvedClause =
      cSegs.some(s => s.hasUnresolvedWrap) || ambiguousTargets.length > 0

    for (const target of negatedTargets) {
      if (negators.length === 0) continue
      const inRangeNegators = negators
        .map(neg => ({ neg, dist: segmentDistance(neg, target) }))
        .sort((a, b) => a.dist - b.dist)
      const nearest = inRangeNegators[0]
      if (!nearest) continue
      const key = `${nearest.neg.index}->${target.index}`
      if (seenArcKeys.has(key)) continue
      seenArcKeys.add(key)

      const withinThree = nearest.dist >= 1 && nearest.dist <= 3
      arcs.push({
        id: `arc-${key}`,
        clauseIndex: cIdx,
        fromSegmentIndex: nearest.neg.index,
        toSegmentIndex: target.index,
        distance: nearest.dist,
        kind: withinThree ? "IN_SCOPE_NEGATED" : "STRAY_OR_AMBIGUOUS",
        label: withinThree ? `Δ${nearest.dist} IN SCOPE` : `Δ${nearest.dist} >±3`,
      })
    }

    if (negators.length > 0 && ambiguousTargets.length > 0) {
      const doubleNeg = negators.length >= 2
      for (const target of ambiguousTargets) {
        const sortedNegs = negators
          .map(neg => ({ neg, dist: segmentDistance(neg, target) }))
          .sort((a, b) => a.dist - b.dist)
        const picks = doubleNeg ? sortedNegs : sortedNegs.slice(0, 1)
        for (const { neg, dist } of picks) {
          const key = `${neg.index}->${target.index}`
          if (seenArcKeys.has(key)) continue
          seenArcKeys.add(key)
          const label = doubleNeg
            ? "DOUBLE NEG"
            : dist > 3
              ? `Δ${dist} STRAY (>±3)`
              : "AMBIGUOUS"
          arcs.push({
            id: `arc-${key}`,
            clauseIndex: cIdx,
            fromSegmentIndex: neg.index,
            toSegmentIndex: target.index,
            distance: dist,
            kind: "STRAY_OR_AMBIGUOUS",
            label,
          })
        }
      }
    }

    if (hasUnresolvedClause) {
      if (negators.length >= 2 && ambiguousTargets.length > 0) {
        summaryNotes.push(
          `Clause ${cIdx + 1}: double negation inside one clause forced AMBIGUOUS (${ambiguousTargets.map(t => `"${t.raw}"`).join(", ")}).`
        )
      } else if (negators.length > 0 && ambiguousTargets.some(t => negators.every(n => segmentDistance(n, t) > 3))) {
        summaryNotes.push(
          `Clause ${cIdx + 1}: negator outside ±3 token scope — held AMBIGUOUS instead of guessing.`
        )
      } else if (negators.length === 0) {
        summaryNotes.push(
          `Clause ${cIdx + 1}: question, hedge, alternative, or reported speech blocked auto-scoring.`
        )
      } else {
        summaryNotes.push(
          `Clause ${cIdx + 1}: competing predicates in scope — held AMBIGUOUS for human repair.`
        )
      }
    }
  }

  return { segments, arcs, summaryNotes }
}

export function formatPolarityTag(polarity: Polarity): string {
  if (polarity === "NEGATED") return "NEG"
  if (polarity === "AMBIGUOUS") return "AMBIG"
  return "AFF"
}

