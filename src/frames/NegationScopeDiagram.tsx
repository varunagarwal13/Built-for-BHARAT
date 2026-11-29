import { Fragment, useLayoutEffect, useMemo, useRef, useState } from "react"
import { motion, useReducedMotion } from "motion/react"
import type { ParseResult } from "../domain/contracts"
import { cn } from "@/lib/utils"
import {
  formatPolarityTag,
  inspectNegationScope,
  type NegationArc,
  type ScopeInspection,
  type ScopeSegment,
} from "../lib/scopeInspector"

interface MeasuredArc {
  arc: NegationArc
  sameRow: boolean
  x1: number
  y1: number
  x2: number
  y2: number
  cx: number
  apexY: number
}

function ScopeFindingsList({
  inspection,
  className,
}: {
  inspection: ScopeInspection
  className?: string
}) {
  if (inspection.arcs.length === 0 && inspection.summaryNotes.length === 0) {
    return null
  }
  return (
    <ul
      aria-label="Negation scope findings"
      className={cn("space-y-1.5 border-t border-[#D8E2EF] pt-2 text-xs text-[#07164D]", className)}
    >
      {inspection.arcs.map(arc => {
        const fromSeg = inspection.segments[arc.fromSegmentIndex]
        const toSeg = inspection.segments[arc.toSegmentIndex]
        return (
          <li
            key={`note-${arc.id}`}
            data-scope-arc-summary={arc.kind}
            className={cn(
              "evidence flex flex-wrap items-center gap-2 border-l-2 pl-2",
              arc.kind === "IN_SCOPE_NEGATED" ? "border-[#DC2626]" : "border-[#D97706]"
            )}
          >
            <span lang="hi-IN" className="font-semibold text-[#07164D]">
              “{fromSeg?.raw}” → “{toSeg?.raw}”
            </span>
            <span className="font-semibold text-[#07164D]/85">({arc.label})</span>
          </li>
        )
      })}
      {inspection.summaryNotes.map((note, idx) => (
        <li key={`clause-note-${idx}`} className="border-l-2 border-[#D97706] pl-2 font-semibold text-[#07164D]">
          {note}
        </li>
      ))}
    </ul>
  )
}

export function NegationScopeDiagram({
  raw,
  result,
  variant = "full",
  className,
}: {
  raw: string
  result: ParseResult
  variant?: "full" | "summary"
  className?: string
}) {
  const prefersReduced = useReducedMotion()
  const inspection = useMemo(() => inspectNegationScope(raw, result), [raw, result])
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [svgSize, setSvgSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 })
  const [measuredArcs, setMeasuredArcs] = useState<MeasuredArc[]>([])

  useLayoutEffect(() => {
    if (variant !== "full") {
      return
    }
    const root = containerRef.current
    if (!root || inspection.segments.length === 0) {
      setMeasuredArcs([])
      setSvgSize({ width: 0, height: 0 })
      return
    }

    const measure = () => {
      const rootRect = root.getBoundingClientRect()
      if (rootRect.width <= 0 || rootRect.height <= 0) return

      const nodeMap = new Map<number, DOMRect>()
      const els = root.querySelectorAll<HTMLElement>("[data-scope-seg]")
      els.forEach(el => {
        const idxAttr = el.getAttribute("data-scope-seg")
        if (idxAttr === null) return
        const idx = Number(idxAttr)
        if (!Number.isNaN(idx)) {
          nodeMap.set(idx, el.getBoundingClientRect())
        }
      })

      const computed: MeasuredArc[] = []
      inspection.arcs.forEach((arc, arcOrder) => {
        const fromRect = nodeMap.get(arc.fromSegmentIndex)
        const toRect = nodeMap.get(arc.toSegmentIndex)
        if (!fromRect || !toRect) return

        const x1 = fromRect.left - rootRect.left + fromRect.width / 2
        const y1 = fromRect.top - rootRect.top - 2
        const x2 = toRect.left - rootRect.left + toRect.width / 2
        const y2 = toRect.top - rootRect.top - 2
        const sameRow = Math.abs(fromRect.top - toRect.top) < 18
        const spanDx = Math.abs(x2 - x1)
        const archLift = Math.min(24, Math.max(12, 12 + (arcOrder % 2) * 8 + spanDx * 0.025))
        const topAnchor = Math.min(y1, y2)
        const apexY = Math.max(4, topAnchor - archLift)
        const cx = (x1 + x2) / 2

        computed.push({
          arc,
          sameRow,
          x1,
          y1,
          x2,
          y2,
          cx,
          apexY,
        })
      })

      setSvgSize({ width: rootRect.width, height: rootRect.height })
      setMeasuredArcs(computed)
    }

    measure()
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => measure()) : null
    observer?.observe(root)
    return () => observer?.disconnect()
  }, [inspection, variant])

  if (!raw || raw.trim().length === 0) {
    return (
      <div
        data-scope-diagram="empty"
        className={cn(
          "rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#F8FAFD] px-3 py-2.5 text-xs text-[#07164D]/85",
          className
        )}
      >
        Enter or dictate Hindi / Hinglish text to inspect clause splits and the ±3 negation token window.
      </div>
    )
  }

  if (result.outcome === "UNCLEAR") {
    return (
      <div
        data-scope-diagram="unclear"
        className={cn(
          "rounded-[var(--radius-inset)] border border-[#D8E2EF] border-l-4 border-l-[#D97706] bg-[#F8FAFD] px-3 py-2.5 text-xs font-semibold text-[#07164D]",
          className
        )}
      >
        Signal marked UNCLEAR — parser refuses clause scoring or negation resolution on unreliable input.
      </div>
    )
  }

  if (variant === "summary") {
    const hasFindings = inspection.arcs.length > 0 || inspection.summaryNotes.length > 0
    return (
      <div data-scope-diagram="summary" className={cn("space-y-2", className)}>
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
          <span className="font-bold text-[#07164D]">±3 Negation scope</span>
          <span className="evidence text-[#07164D]/85">
            {inspection.arcs.length > 0
              ? `${inspection.arcs.length} link${inspection.arcs.length === 1 ? "" : "s"}`
              : "No active negator"}
          </span>
        </div>

        {hasFindings ? (
          <ScopeFindingsList inspection={inspection} className="border-t-0 pt-0" />
        ) : (
          <p className="text-xs text-[#07164D]/85">
            No negation modifier active within ±3 tokens.
          </p>
        )}
      </div>
    )
  }

  const renderChipTone = (seg: ScopeSegment) => {
    if (seg.isNegator) {
      return "border-[#DC2626] bg-[#FFFFFF] text-[#07164D]"
    }
    if (seg.evidence?.polarity === "NEGATED") {
      return "border-[#DC2626] bg-[#DC2626]/15 text-[#07164D]"
    }
    if (seg.evidence?.polarity === "AMBIGUOUS" || seg.hasUnresolvedWrap) {
      return "border-[#D97706] bg-[#D97706]/15 text-[#07164D]"
    }
    if (seg.evidence) {
      return "border-[#0E3AD9]/35 bg-[#DCE9FC] text-[#07164D]"
    }
    return "border-[#D8E2EF] bg-[#F8FAFD] text-[#07164D]/85"
  }

  return (
    <div data-scope-diagram="active" className={cn("space-y-3", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-bold text-[#07164D]">Clause &amp; ±3 Negation Scope Lens</span>
        <div className="evidence flex flex-wrap items-center gap-3 text-[11px] font-semibold text-[#07164D]/85">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-full bg-[#DC2626]" aria-hidden="true" />
            <span>≤3 tok in scope</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-full bg-[#D97706]" aria-hidden="true" />
            <span>&gt;±3 / ambiguous</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-full bg-[#0E3AD9]" aria-hidden="true" />
            <span>Matched concept</span>
          </span>
        </div>
      </div>

      <div
        ref={containerRef}
        className="relative max-w-full overflow-x-clip rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#FFFFFF] px-3 pt-8 pb-3"
      >
        {/* Restrained thin connector strictly for same-row endpoints; labels live only in ScopeFindingsList */}
        {svgSize.width > 0 && measuredArcs.some(a => a.sameRow) && (
          <svg
            aria-hidden="true"
            width={svgSize.width}
            height={svgSize.height}
            viewBox={`0 0 ${svgSize.width} ${svgSize.height}`}
            className="pointer-events-none absolute inset-0 z-10 overflow-visible"
          >
            {measuredArcs
              .filter(m => m.sameRow)
              .map(m => {
                const stroke = m.arc.kind === "IN_SCOPE_NEGATED" ? "#DC2626" : "#D97706"
                const dash = m.arc.kind === "STRAY_OR_AMBIGUOUS" ? "4 3" : undefined
                const d = `M ${m.x1.toFixed(1)} ${m.y1.toFixed(1)} Q ${m.cx.toFixed(1)} ${m.apexY.toFixed(1)} ${m.x2.toFixed(1)} ${m.y2.toFixed(1)}`
                return (
                  <g key={m.arc.id} data-scope-arc={m.arc.kind}>
                    {prefersReduced ? (
                      <path
                        d={d}
                        fill="none"
                        stroke={stroke}
                        strokeWidth={1.5}
                        strokeDasharray={dash}
                      />
                    ) : (
                      <motion.path
                        d={d}
                        fill="none"
                        stroke={stroke}
                        strokeWidth={1.5}
                        strokeDasharray={dash}
                        initial={{ pathLength: 0.25, opacity: 0.65 }}
                        animate={{ pathLength: 1, opacity: 1 }}
                        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                      />
                    )}
                    <circle cx={m.x1} cy={m.y1} r={2.25} fill={stroke} />
                    <circle cx={m.x2} cy={m.y2} r={2.25} fill={stroke} />
                  </g>
                )
              })}
          </svg>
        )}

        <div className="relative z-0 flex flex-wrap items-end gap-x-2 gap-y-5">
          {inspection.segments.map((seg, idx) => {
            const tag = seg.isNegator
              ? `${seg.evidence!.concept}`
              : seg.evidence
                ? `${seg.evidence.concept} · ${formatPolarityTag(seg.evidence.polarity)}`
                : seg.hasUnresolvedWrap
                  ? "unresolved"
                  : `tok ${seg.tokStart}`

            return (
              <Fragment key={seg.id}>
                <span
                  data-scope-seg={seg.index}
                  className={cn(
                    "inline-flex max-w-full flex-col rounded-[var(--radius-inset)] border px-2 py-1 text-left",
                    renderChipTone(seg)
                  )}
                >
                  <span className="evidence text-[10px] font-semibold leading-tight text-[#07164D]/85">
                    {tag}
                  </span>
                  <span lang="hi-IN" className="text-sm font-semibold leading-snug text-[#07164D]">
                    {seg.raw}
                  </span>
                </span>
                {seg.clauseBreakAfter && idx < inspection.segments.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="evidence self-center px-0.5 text-xs font-semibold text-[#07164D]/55"
                  >
                    /
                  </span>
                )}
              </Fragment>
            )
          })}
        </div>
      </div>

      <ScopeFindingsList inspection={inspection} />
    </div>
  )
}
