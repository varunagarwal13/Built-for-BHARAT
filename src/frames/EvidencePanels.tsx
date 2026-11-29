import { useState } from "react"
import { AlertTriangle, CheckCircle2, ChevronRight, CircleDashed, HelpCircle, ShieldAlert, XCircle } from "lucide-react"
import type {
  Evidence,
  HumanReview,
  ParseResult,
  Politeness,
  ReceiptKind,
  SlotId,
  SlotState,
  Template,
  Turn,
} from "../domain/contracts"
import { cn } from "@/lib/utils"
import { NegationScopeDiagram } from "./NegationScopeDiagram"

const SLOT_ORDER: readonly SlotId[] = [
  "dose_qty",
  "timing_food",
  "prohibition_or_redflag",
  "frequency",
]

const SLOT_LABELS: Record<SlotId, string> = {
  dose_qty: "Dose & unit",
  timing_food: "Timing & food",
  prohibition_or_redflag: "Precaution / red flag",
  frequency: "Daily frequency",
}

const SLOT_STATE_LABELS: Record<SlotState, string> = {
  MATCH: "Matched",
  MISSING: "Missing",
  CONFLICT: "Conflict",
  AMBIGUOUS: "Unclear",
  NA: "Not applicable",
}

const POLITENESS_LABELS: Record<Politeness, string> = {
  NONE: "No acknowledgment",
  ONLY: "Acknowledgment only",
  WITH_CONTENT: "Acknowledgment + content",
}

const COURTESY_CONCEPTS = new Set(["yes", "understood", "okay"])

function sliceText(raw: string, ev: Evidence): string {
  return raw.slice(ev.span[0], ev.span[1])
}

/** Render raw text with highlighted spans strictly via plain text nodes (never HTML injection). */
export function HighlightedTranscript({
  raw,
  evidence,
  lang = "hi-IN",
  className,
}: {
  raw: string
  evidence: readonly Evidence[]
  lang?: string
  className?: string
}) {
  if (!raw) {
    return <span className="italic text-[#07164D]/80">(No final speech captured)</span>
  }
  const sorted = [...evidence]
    .filter(e => e.span[0] >= 0 && e.span[1] > e.span[0] && e.span[1] <= raw.length)
    .sort((a, b) => a.span[0] - b.span[0] || a.span[1] - b.span[1])

  const segments: Array<{ text: string; polarity: Evidence["polarity"] | null; concept?: string }> = []
  let cursor = 0
  for (const ev of sorted) {
    if (ev.span[0] < cursor) continue
    if (ev.span[0] > cursor) {
      segments.push({ text: raw.slice(cursor, ev.span[0]), polarity: null })
    }
    segments.push({
      text: raw.slice(ev.span[0], ev.span[1]),
      polarity: ev.polarity,
      concept: ev.concept,
    })
    cursor = ev.span[1]
  }
  if (cursor < raw.length) {
    segments.push({ text: raw.slice(cursor), polarity: null })
  }

  return (
    <p
      lang={lang}
      className={cn(
        "evidence leading-[1.6] text-[#07164D]",
        className
      )}
    >
      {segments.map((seg, idx) => {
        if (!seg.polarity) return <span key={idx}>{seg.text}</span>
        const markClass =
          seg.polarity === "NEGATED"
            ? "rounded-[var(--radius-inset)] bg-[#DC2626]/15 px-1 font-semibold text-[#07164D] underline decoration-[#DC2626] decoration-2 underline-offset-2"
            : seg.polarity === "AMBIGUOUS"
              ? "rounded-[var(--radius-inset)] bg-[#D97706]/15 px-1 font-semibold text-[#07164D] underline decoration-[#D97706] decoration-wavy underline-offset-2"
              : "rounded-[var(--radius-inset)] bg-[#DCE9FC] px-1 font-semibold text-[#07164D]"
        return (
          <mark key={idx} className={markClass} title={`${seg.concept} (${seg.polarity})`}>
            {seg.text}
          </mark>
        )
      })}
    </p>
  )
}

function SlotStateBadge({ state }: { state: SlotState }) {
  const icon =
    state === "MATCH" ? (
      <CheckCircle2 className="size-4 shrink-0 text-[#059669]" aria-hidden="true" />
    ) : state === "CONFLICT" ? (
      <XCircle className="size-4 shrink-0 text-[#DC2626]" aria-hidden="true" />
    ) : state === "AMBIGUOUS" ? (
      <AlertTriangle className="size-4 shrink-0 text-[#D97706]" aria-hidden="true" />
    ) : state === "MISSING" ? (
      <CircleDashed className="size-4 shrink-0 text-[#07164D]/85" aria-hidden="true" />
    ) : (
      <HelpCircle className="size-4 shrink-0 text-[#07164D]/85" aria-hidden="true" />
    )

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs font-semibold text-[#07164D]",
        state === "CONFLICT" && "border-l-2 border-[#DC2626] pl-2",
        state === "AMBIGUOUS" && "border-l-2 border-[#D97706] pl-2"
      )}
    >
      {icon}
      <span>{SLOT_STATE_LABELS[state]}</span>
    </span>
  )
}

export function LiveSlotDiff({
  template,
  result,
  raw,
  stage,
  showTurn1VerifiedNote = true,
  isSealed = false,
  showTechnicalEvidence = false,
}: {
  template: Template
  result: ParseResult
  raw: string
  stage: "A" | "B"
  showTurn1VerifiedNote?: boolean
  isSealed?: boolean
  showTechnicalEvidence?: boolean
}) {
  const isUnclear = result.outcome === "UNCLEAR"
  const scoreLabel = isUnclear
    ? "No reliable final answer"
    : stage === "B"
      ? result.scenario === "PASS"
        ? isSealed
          ? "Scenario passed"
          : "Scenario passed · review pending"
        : showTechnicalEvidence
          ? `Scenario ${result.reason.toLowerCase().replace(/_/g, " ")}`
          : "Scenario needs follow-up"
      : result.outcome === "READY"
        ? "3 of 3 · scenario next"
        : `${result.coreScore ?? 0} of 3`

  return (
    <section aria-label="Live Slot-Diff" className="space-y-3 text-[#07164D]">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#D8E2EF] pb-2">
        <h3 className="text-sm font-bold tracking-tight text-[#07164D]">Live Slot-Diff</h3>
        <span className="evidence text-xs font-semibold text-[#07164D]">{scoreLabel}</span>
      </div>

      {isUnclear && (
        <div className="flex items-center gap-2 border-l-4 border-[#D97706] bg-[#EEF4FF] px-3 py-2 text-sm font-semibold text-[#07164D]">
          <ShieldAlert className="size-4 shrink-0 text-[#D97706]" aria-hidden="true" />
          <span>Signal unclear — cannot assess clinical slots from this signal</span>
        </div>
      )}

      {stage === "B" && (
        <div className="space-y-3">
          {!isUnclear && (
            <div className="space-y-3 border-b border-[#D8E2EF] pb-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-[#07164D]">Stage B Scenario Actions</div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#07164D]">
                  {result.scenario === "PASS" ? (
                    <CheckCircle2 className="size-4 text-[#0E3AD9]" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="size-4 text-[#D97706]" aria-hidden="true" />
                  )}
                  <span>{result.scenario === "PASS" ? "Required decisions met" : "Needs scenario repair"}</span>
                </span>
              </div>

              {showTechnicalEvidence && (
                <>
                  <div className="flex flex-wrap gap-3">
                    {result.actions.length > 0 ? (
                      result.actions.map(action => {
                        const isVeto = template.scenario.veto.includes(action)
                        return (
                          <span
                            key={action}
                            className={cn(
                              "evidence inline-flex items-center gap-1.5 border-l-2 pl-2 text-xs font-semibold text-[#07164D]",
                              isVeto ? "border-[#DC2626]" : "border-[#0E3AD9]"
                            )}
                          >
                            {isVeto ? (
                              <XCircle className="size-3.5 shrink-0 text-[#DC2626]" aria-hidden="true" />
                            ) : (
                              <CheckCircle2 className="size-3.5 shrink-0 text-[#0E3AD9]" aria-hidden="true" />
                            )}
                            <span>{action}</span>
                          </span>
                        )
                      })
                    ) : (
                      <span className="evidence text-xs text-[#07164D]/85">None detected</span>
                    )}
                  </div>

                  <div className="divide-y divide-[#D8E2EF] border-t border-[#D8E2EF] text-xs">
                    {template.scenario.requireGroups.map((group, idx) => {
                      const satisfied = group.some(req => result.actions.includes(req))
                      return (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-3 py-2"
                        >
                          <span className="evidence font-semibold text-[#07164D]">{group.join(" | ")}</span>
                          <span className="inline-flex items-center gap-1 font-semibold text-[#07164D]">
                            {satisfied ? (
                              <CheckCircle2 className="size-3.5 shrink-0 text-[#059669]" aria-hidden="true" />
                            ) : (
                              <CircleDashed className="size-3.5 shrink-0 text-[#D97706]" aria-hidden="true" />
                            )}
                            <span>{satisfied ? "Matched" : "Missing"}</span>
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {showTurn1VerifiedNote && (
            <p className="text-xs font-semibold text-[#07164D]/85">
              Stage A clinical slots verified in Turn #1
            </p>
          )}
        </div>
      )}

      {stage === "A" && (
        <div>
          {/* Desktop 22/28/28/22% column header */}
          <div className="hidden border-b border-[#07164D]/25 pb-2 text-xs font-bold text-[#07164D]/85 md:grid md:grid-cols-[22fr_28fr_28fr_22fr] md:gap-4">
            <span>Item</span>
            <span>Expected</span>
            <span>Observed</span>
            <span>Result</span>
          </div>

          <div className="divide-y divide-[#D8E2EF] border-b border-[#D8E2EF]">
            {SLOT_ORDER.filter(slotId => {
              if (slotId !== "frequency") return true
              const finding = result.slots[slotId]
              return (
                template.expected.frequency !== null ||
                finding.state !== "NA" ||
                finding.observed.length > 0 ||
                finding.evidence.length > 0
              )
            }).map(slotId => {
              const finding = result.slots[slotId]
              const expectedVal = template.expected[slotId]
              const isConflict = finding.state === "CONFLICT"

              return (
                <div
                  key={slotId}
                  className={cn(
                    "py-3",
                    isConflict && "border-l-[3px] border-l-[#DC2626] pl-3"
                  )}
                >
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-[22fr_28fr_28fr_22fr] md:items-start md:gap-4">
                    <div>
                      <div className="text-sm font-bold text-[#07164D]">{SLOT_LABELS[slotId]}</div>
                      {slotId === "frequency" && (
                        <div className="text-xs text-[#07164D]/85">(separate from 3-slot score)</div>
                      )}
                    </div>

                    <div className="text-xs text-[#07164D]">
                      <span className="font-semibold text-[#07164D]/85 md:hidden">Expected: </span>
                      <span className="evidence">{expectedVal ?? "Unspecified on card"}</span>
                    </div>

                    <div className="text-xs text-[#07164D]">
                      <span className="font-semibold text-[#07164D]/85 md:hidden">Observed: </span>
                      <span className="evidence font-semibold">
                        {finding.observed.length > 0 ? finding.observed.join(", ") : "—"}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-[#07164D]/85 md:hidden">Result: </span>
                      <SlotStateBadge state={finding.state} />
                    </div>
                  </div>

                  {finding.evidence.length > 0 && (
                    <p className="evidence mt-1.5 text-xs font-normal text-[#07164D]/85">
                      {finding.evidence
                        .map(ev =>
                          showTechnicalEvidence
                            ? `“${sliceText(raw, ev)}” · ${ev.concept} (${ev.polarity})`
                            : `“${sliceText(raw, ev)}”`
                        )
                        .join("   ")}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}

export function PolitenessMeter({
  result,
  raw,
}: {
  result: ParseResult
  raw: string
}) {
  const isUnclear = result.outcome === "UNCLEAR"
  const label = isUnclear ? "Not assessed" : POLITENESS_LABELS[result.politeness]
  const courtesyQuotes = result.evidence
    .filter(ev => COURTESY_CONCEPTS.has(ev.concept))
    .map(ev => sliceText(raw, ev))

  return (
    <section
      aria-label="Politeness Meter"
      className={cn(
        "border-b border-[#D8E2EF] pb-3 text-[#07164D]",
        !isUnclear && result.politeness === "ONLY" && "border-l-[3px] border-l-[#DC2626] pl-3"
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold tracking-tight text-[#07164D]">Politeness Meter</h3>
        <span className="evidence text-xs font-semibold text-[#07164D]">{label}</span>
      </div>
      {courtesyQuotes.length > 0 && (
        <p className="mt-1.5 text-xs text-[#07164D]/85">
          Courtesy heard: <span className="evidence font-semibold">“{courtesyQuotes.join(" · ")}”</span>
        </p>
      )}
    </section>
  )
}

export function ParserEvidenceStrip({
  template,
  raw,
  result,
  review,
  receiptKind,
  isAssisted,
}: {
  template: Template
  raw: string
  result: ParseResult
  review?: HumanReview | null
  receiptKind?: ReceiptKind | null
  isAssisted?: boolean
}) {
  const [openStop, setOpenStop] = useState<number | null>(null)
  const toggleStop = (idx: number) => setOpenStop(prev => (prev === idx ? null : idx))

  const stops = [
    { id: 0, label: "Raw" },
    { id: 1, label: "60-Word Phonetic + Negation" },
    { id: 2, label: "Politeness/Conflict Gate" },
    { id: 3, label: "Nurse Seal" },
  ]

  return (
    <details className="group border-t border-[#D8E2EF] pt-2 text-[#07164D]">
      <summary className="inline-flex min-h-12 cursor-pointer list-none items-center gap-2 text-xs font-bold tracking-tight text-[#07164D] select-none hover:text-[#0E3AD9]">
        <ChevronRight
          aria-hidden="true"
          className="size-4 shrink-0 text-[#0E3AD9] transition-transform duration-150 group-open:rotate-90"
        />
        <span>Parser Evidence Strip</span>
      </summary>

      <section aria-label="Parser Evidence Strip" className="mt-2 space-y-2 pb-1 text-[#07164D]">
        <div className="evidence flex flex-wrap items-center gap-1.5 text-xs">
          {stops.map((stop, idx) => (
            <span key={stop.id} className="inline-flex items-center gap-1.5">
              <button
                type="button"
                aria-expanded={openStop === stop.id}
                onClick={() => toggleStop(stop.id)}
                className={cn(
                  "min-h-12 rounded-[var(--control-radius)] border px-2.5 py-1.5 text-left text-xs font-semibold transition-colors duration-[140ms]",
                  openStop === stop.id
                    ? "border-[#0E3AD9] bg-[#0E3AD9] text-[#FFFFFF]"
                    : "border-[#D8E2EF] bg-[#F8FAFD] text-[#07164D] hover:bg-[#EEF4FF]"
                )}
              >
                {stop.label}
              </button>
              {idx < stops.length - 1 && (
                <span aria-hidden="true" className="font-semibold text-[#07164D]/80">
                  →
                </span>
              )}
            </span>
          ))}
        </div>

        {openStop === 0 && (
          <div className="mt-3 border-l-2 border-[#0E3AD9] bg-[#F8FAFD] p-3 text-sm">
            <div className="mb-1 text-xs font-semibold text-[#07164D]/85">Verbatim final transcript</div>
            <p lang="hi-IN" className="evidence text-[#07164D]">
              {raw || "(Empty)"}
            </p>
          </div>
        )}

        {openStop === 1 && (
          <div className="mt-3 space-y-4 border-l-2 border-[#0E3AD9] bg-[#F8FAFD] p-3 text-xs">
            <NegationScopeDiagram raw={raw} result={result} />

            <div className="space-y-2 border-t border-[#D8E2EF] pt-3">
              <div className="font-semibold text-[#07164D]/85">
                Raw slices, mapped 60-word dictionary concepts &amp; polarity
              </div>
              {result.evidence.length === 0 ? (
                <p className="text-[#07164D]/85">No lexicon or action spans matched.</p>
              ) : (
                <ul className="divide-y divide-[#D8E2EF]">
                  {result.evidence.map((ev, i) => (
                    <li key={i} className="evidence flex flex-wrap items-center gap-2 py-1.5">
                      <span lang="hi-IN" className="font-semibold text-[#07164D]">
                        {sliceText(raw, ev)}
                      </span>
                      <span className="text-[#07164D]/85">→</span>
                      <span className="font-semibold text-[#0E3AD9]">{ev.concept}</span>
                      <span className="text-[#07164D]">({ev.polarity})</span>
                      <span className="text-[#07164D]/85">
                        [{ev.span[0]}, {ev.span[1]}]
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {openStop === 2 && (
          <div className="mt-3 border-l-2 border-[#0E3AD9] bg-[#F8FAFD] p-3 text-xs text-[#07164D]">
            <div className="grid gap-1.5 sm:grid-cols-2">
              <div>
                <span className="font-semibold text-[#07164D]/85">Outcome: </span>
                <span className="evidence font-semibold">{result.outcome}</span>
              </div>
              <div>
                <span className="font-semibold text-[#07164D]/85">Reason: </span>
                <span className="evidence font-semibold">{result.reason}</span>
              </div>
              <div>
                <span className="font-semibold text-[#07164D]/85">Politeness: </span>
                <span className="evidence">{POLITENESS_LABELS[result.politeness]}</span>
              </div>
              <div>
                <span className="font-semibold text-[#07164D]/85">Scenario: </span>
                <span className="evidence">{result.scenario}</span>
              </div>
            </div>
            <div className="mt-2">
              <span className="font-semibold text-[#07164D]/85">Required Stage B groups: </span>
              <span className="evidence">
                {template.scenario.requireGroups.map(g => g.join(" | ")).join("  AND  ")}
              </span>
            </div>
          </div>
        )}

        {openStop === 3 && (
          <div className="mt-3 border-l-2 border-[#0E3AD9] bg-[#F8FAFD] p-3 text-xs text-[#07164D]">
            {isAssisted || receiptKind === "ASSISTED_FOLLOWUP" ? (
              <p className="font-semibold text-[#07164D]">
                Counselor observation · comprehension unverified
                {review ? ` (${review.role} · ${review.at} · ${review.followUp ?? "FOLLOWUP"})` : ""}
              </p>
            ) : review ? (
              <div className="space-y-1">
                <div>
                  <span className="font-semibold text-[#07164D]/85">Receipt kind: </span>
                  <span className="evidence font-semibold">{receiptKind}</span>
                </div>
                <div>
                  <span className="font-semibold text-[#07164D]/85">Role: </span>
                  <span className="evidence">{review.role}</span>
                </div>
                <div>
                  <span className="font-semibold text-[#07164D]/85">Reviewed at: </span>
                  <span className="evidence">{review.at}</span>
                </div>
              </div>
            ) : (
              <p className="text-[#07164D]/85">Pending human review at F6.</p>
            )}
          </div>
        )}
      </section>
    </details>
  )
}

export function TurnEvidenceCard({
  turn,
  template,
  currentRevision,
  review,
  receiptKind,
  isAssisted,
  isSealed = false,
  showTechnicalEvidence = false,
}: {
  turn: Turn
  template: Template
  currentRevision: number
  review?: HumanReview | null
  receiptKind?: ReceiptKind | null
  isAssisted?: boolean
  isSealed?: boolean
  showTechnicalEvidence?: boolean
}) {
  const isEarlier = turn.revision < currentRevision

  return (
    <article className="space-y-4 py-6 first:pt-0 last:pb-0 text-[#07164D]">
      {/* Turn attribution bar */}
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[#D8E2EF] pb-2">
        <div className="flex flex-wrap items-baseline gap-3 text-xs font-semibold text-[#07164D]">
          <span className="evidence text-sm font-semibold text-[#07164D]">
            Turn #{turn.seq} · Stage {turn.input.stage}
          </span>
          <span>{turn.source === "EVALUATOR" ? "Scripted demo" : "Live speech"}</span>
          <span>·</span>
          <span>{turn.speaker}</span>
          {isEarlier && (
            <span className="border-l-2 border-[#D97706] pl-2 font-semibold text-[#07164D]">
              Earlier attempt (rev {turn.revision})
            </span>
          )}
        </div>
        <span className="evidence text-xs text-[#07164D]/85">{turn.at}</span>
      </div>

      {/* 1. Verbatim answer first */}
      <div className="space-y-2 border-l-[3px] border-[#0E3AD9] pl-4">
        <div className="text-xs font-semibold text-[#07164D]/85">
          Prompt: <span lang="hi-IN" className="text-[#07164D]">{turn.prompt}</span>
        </div>
        <HighlightedTranscript
          raw={turn.input.raw}
          evidence={turn.result.evidence}
          className="text-base sm:text-lg"
        />
      </div>

      {/* 2. Aligned slot findings + politeness recap */}
      <LiveSlotDiff
        template={template}
        result={turn.result}
        raw={turn.input.raw}
        stage={turn.input.stage}
        isSealed={isSealed}
        showTechnicalEvidence={showTechnicalEvidence}
      />
      <PolitenessMeter result={turn.result} raw={turn.input.raw} />

      {/* 3. On-demand technical parser evidence strip (Judge only) */}
      {showTechnicalEvidence && (
        <ParserEvidenceStrip
          template={template}
          raw={turn.input.raw}
          result={turn.result}
          review={review}
          receiptKind={receiptKind}
          isAssisted={isAssisted}
        />
      )}
    </article>
  )
}
