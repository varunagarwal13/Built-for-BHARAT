import { useMemo, useState } from "react"
import { ChevronRight, Eraser, Keyboard, ShieldAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { Outcome, Quality, Stage, TemplateId } from "../domain/contracts"
import { parseMedicalTeachBack, SEED } from "../domain/parser"
import { cn } from "@/lib/utils"
import { HighlightedTranscript, LiveSlotDiff, PolitenessMeter } from "./EvidencePanels"
import { NegationScopeDiagram } from "./NegationScopeDiagram"

interface SandboxProbeChip {
  id: string
  label: string
  templateId: TemplateId
  stage: Stage
  quality: Quality
  raw: string
}

const QUICK_PROBES: readonly SandboxProbeChip[] = [
  {
    id: "dist3_pass",
    label: "Distance 3 pass (d=3)",
    templateId: "morning_tablet",
    stage: "B",
    quality: "USABLE",
    raw: "Abhi loongi toh bilkul nahi. Rukungi.",
  },
  {
    id: "dist4_stray",
    label: "Distance 4 stray (>±3)",
    templateId: "morning_tablet",
    stage: "B",
    quality: "USABLE",
    raw: "Abhi loongi toh main bilkul nahi. Rukungi.",
  },
]

const EXTRA_PROBES: readonly SandboxProbeChip[] = [
  {
    id: "politeness",
    label: "Politeness trap (0/3)",
    templateId: "morning_tablet",
    stage: "A",
    quality: "USABLE",
    raw: "Haan ji, sab samajh gayi. Theek hai beta.",
  },
  {
    id: "negated_fasting",
    label: "±3 Negated fasting",
    templateId: "morning_tablet",
    stage: "A",
    quality: "USABLE",
    raw: "Aadhi goli. Subah khali pet nahi leni. Double dose nahi loongi.",
  },
  {
    id: "double_neg",
    label: "Double negation trap",
    templateId: "eye_drop",
    stage: "B",
    quality: "USABLE",
    raw: "Aankh mat nahi dhoongi. Nurse se poochhungi.",
  },
  {
    id: "devanagari_pass",
    label: "Devanagari 3/3 pass",
    templateId: "morning_tablet",
    stage: "A",
    quality: "USABLE",
    raw: "आधी गोली सुबह निहार मुंह। डबल डोज़ नहीं लूँगी।",
  },
  {
    id: "reported_quote",
    label: "Reported quote trap",
    templateId: "morning_tablet",
    stage: "B",
    quality: "USABLE",
    raw: "Doctor boli ‘abhi loongi’.",
  },
]

const TEMPLATE_OPTION_LABELS: Record<TemplateId, string> = {
  morning_tablet: "Morning tablet · Card",
  eye_drop: "Eye-drop · Card",
  maternity_label: "Maternity · Card",
}

function outcomeStyle(outcome: Outcome): { border: string; badge: string; label: string } {
  switch (outcome) {
    case "GREEN":
      return {
        border: "border-l-[#059669]",
        badge: "border border-[#059669] bg-[#FFFFFF] text-[#07164D]",
        label: "GREEN · SCENARIO PASS",
      }
    case "READY":
      return {
        border: "border-l-[#0E3AD9]",
        badge: "bg-[#0E3AD9] text-[#FFFFFF]",
        label: "READY · 3 OF 3 STAGE A",
      }
    case "RED":
      return {
        border: "border-l-[#DC2626]",
        badge: "border border-[#DC2626] bg-[#DC2626]/15 text-[#07164D]",
        label: "RED · POLITENESS ONLY",
      }
    case "AMBER":
      return {
        border: "border-l-[#D97706]",
        badge: "border border-[#D97706] bg-[#FFE066] text-[#07164D]",
        label: "AMBER · REPAIR NEEDED",
      }
    case "UNCLEAR":
      return {
        border: "border-l-[#D97706]",
        badge: "border border-[#D97706] bg-[#D97706]/15 text-[#07164D]",
        label: "UNCLEAR · UNSCORED",
      }
  }
}

export function WisprParserSandbox() {
  const [templateId, setTemplateId] = useState<TemplateId>("morning_tablet")
  const [stage, setStage] = useState<Stage>("A")
  const [quality, setQuality] = useState<Quality>("USABLE")
  const [raw, setRaw] = useState("Aadhi goli. Subah khali pet nahi leni. Double dose nahi loongi.")
  const [activeProbeId, setActiveProbeId] = useState<string | null>("negated_fasting")

  const activeTemplate = useMemo(
    () => SEED.templates.find(t => t.templateId === templateId) ?? SEED.templates[0],
    [templateId]
  )

  const { result, elapsedMs } = useMemo(() => {
    const t0 = typeof performance !== "undefined" ? performance.now() : 0
    const parsed = parseMedicalTeachBack({ templateId, stage, raw, quality })
    const t1 = typeof performance !== "undefined" ? performance.now() : 0
    return {
      result: parsed,
      elapsedMs: Math.max(0.01, t1 - t0),
    }
  }, [templateId, stage, raw, quality])

  const badge = outcomeStyle(result.outcome)
  const expectedPrompt = stage === "A" ? activeTemplate.order : activeTemplate.scenario.prompt

  const applyProbe = (probe: SandboxProbeChip) => {
    setTemplateId(probe.templateId)
    setStage(probe.stage)
    setQuality(probe.quality)
    setRaw(probe.raw)
    setActiveProbeId(probe.id)
  }

  return (
    <section
      aria-label="Live Wispr Flow parser sandbox"
      data-sandbox="wispr-flow"
      className="pt-2"
    >
      <div className="surface-sheet divide-y divide-[#D8E2EF]">
        <div aria-hidden="true" className="h-[3px] bg-[#EEF4FF]">
          <div className="h-full w-20 bg-[#0E3AD9]" />
        </div>

        {/* Context strip */}
        <div className="surface-context flex flex-wrap items-baseline justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="min-w-0 space-y-1">
            <h2 className="text-lg font-bold tracking-tight text-[#07164D] sm:text-xl">
              Dictate with Wispr Flow or test edge cases
            </h2>
            <p className="text-sm text-[#07164D]/85">
              Fictional text. Type, paste or dictate with your own input tool.
            </p>
          </div>

          <div
            data-sandbox-timing="true"
            className="evidence shrink-0 rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#07164D] tabular-nums"
          >
            Parsed locally in {elapsedMs.toFixed(2)} ms · p1/d1
          </div>
        </div>

        {/* Primary compact controls (tested initial surface only) */}
        <div className="flex flex-wrap items-center gap-2 bg-[#FFFFFF] px-4 py-3 sm:px-6" role="group" aria-label="Primary parser checks">
          <Button
            type="button"
            variant={stage === "A" ? "default" : "outline"}
            aria-pressed={stage === "A"}
            onClick={() => {
              setStage("A")
              setActiveProbeId(null)
            }}
            className={cn(
              "min-h-12 rounded-[var(--control-radius)] px-3.5 text-xs font-semibold transition-colors duration-[140ms]",
              stage === "A"
                ? "bg-[#07164D] text-[#FFFFFF] hover:bg-[#07164D]/90"
                : "border-[#D8E2EF] bg-[#FFFFFF] text-[#07164D] hover:bg-[#EEF4FF]"
            )}
          >
            Stage A · Teach-back
          </Button>

          {QUICK_PROBES.map(probe => {
            const selected = activeProbeId === probe.id
            return (
              <Button
                key={probe.id}
                type="button"
                variant="outline"
                aria-pressed={selected}
                onClick={() => applyProbe(probe)}
                className={cn(
                  "min-h-12 rounded-[var(--control-radius)] px-3.5 text-xs font-semibold transition-colors duration-[140ms]",
                  selected
                    ? "border-[#0E3AD9] bg-[#DCE9FC] text-[#07164D]"
                    : "border-[#D8E2EF] bg-[#FFFFFF] text-[#07164D] hover:bg-[#EEF4FF]"
                )}
              >
                {probe.label}
              </Button>
            )
          })}
        </div>

        {/* Two-column compact proof body: left editor, right outcome + in-flow scope */}
        <div className="grid grid-cols-1 gap-4 bg-[#FFFFFF] p-4 md:grid-cols-2 sm:p-6">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="wispr-sandbox-input"
                className="inline-flex items-center gap-1.5 text-sm font-bold text-[#07164D]"
              >
                <Keyboard className="size-4 text-[#0E3AD9]" aria-hidden="true" />
                <span>Spoken or dictated text (hi-IN / Hinglish)</span>
              </label>
              <span className="evidence text-xs text-[#07164D]/85 tabular-nums">
                {raw.length} / 400
              </span>
            </div>

            <textarea
              id="wispr-sandbox-input"
              aria-label="Spoken or dictated text (hi-IN / Hinglish)"
              lang="hi-IN"
              rows={3}
              maxLength={400}
              value={raw}
              onChange={e => {
                setRaw(e.target.value)
                setActiveProbeId(null)
              }}
              placeholder="Focus here and press your Wispr Flow shortcut, or type e.g. Aadhi goli subah khali pet..."
              aria-describedby="wispr-sandbox-help"
              className="w-full rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#FFFFFF] p-3 text-base text-[#07164D] outline-none placeholder:text-[#07164D]/55 focus:border-[#0E3AD9] focus:ring-2 focus:ring-[#0E3AD9]/20"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p id="wispr-sandbox-help" className="text-xs text-[#07164D]/85">
                {activeTemplate.title} · {stage === "A" ? "Teach-back" : "Scenario"} ({quality})
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setRaw("")
                  setActiveProbeId(null)
                }}
                className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-3 text-xs font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
              >
                <Eraser className="size-3.5" aria-hidden="true" />
                <span>Clear sandbox text</span>
              </Button>
            </div>
          </div>

          <div className="min-w-0 space-y-3 border-t border-[#D8E2EF] pt-3 md:border-t-0 md:border-l md:pt-0 md:pl-4">
            {quality === "UNRELIABLE" && (
              <div className="flex items-center gap-2 border-l-4 border-[#D97706] bg-[#EEF4FF] px-3 py-2 text-xs font-semibold text-[#07164D]">
                <ShieldAlert className="size-4 shrink-0 text-[#D97706]" aria-hidden="true" />
                <span>Simulated UNRELIABLE capture — partial matches suppressed.</span>
              </div>
            )}

            <div className={cn("flex flex-wrap items-center justify-between gap-2 border-l-4 bg-[#EEF4FF] px-3 py-2.5", badge.border)}>
              <span className={cn("evidence rounded-[var(--radius-inset)] px-2 py-1 text-xs font-semibold", badge.badge)}>
                {badge.label}
              </span>
              <span className="evidence text-xs font-semibold text-[#07164D]">
                Reason: {result.reason}
              </span>
            </div>

            <NegationScopeDiagram raw={raw} result={result} variant="summary" />
          </div>
        </div>

        {/* Closed-by-default native disclosure for remaining selectors, Stage B, probes & slot inspection */}
        <details className="group bg-[#F8FAFD] px-4 py-2 sm:px-6">
          <summary className="inline-flex min-h-12 cursor-pointer list-none items-center gap-2 text-sm font-bold text-[#07164D] select-none hover:text-[#0E3AD9]">
            <ChevronRight
              aria-hidden="true"
              className="size-4 shrink-0 text-[#0E3AD9] transition-transform duration-150 group-open:rotate-90"
            />
            <span>Parser details</span>
          </summary>

          <div className="mt-3 space-y-5 border-t border-[#D8E2EF] pt-4 pb-2">
            <div className="border-l-[3px] border-[#0E3AD9] bg-[#EEF4FF] p-3 text-xs text-[#07164D]">
              <div className="font-bold">
                {stage === "A" ? "Reference synthetic order" : "Stage B scenario prompt"}
              </div>
              <p lang="hi-IN" className="mt-1 font-semibold">
                {expectedPrompt}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <fieldset className="space-y-2">
                <legend className="text-xs font-bold text-[#07164D]">Sample card</legend>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Sandbox sample order">
                  {SEED.templates.map(tmpl => {
                    const selected = tmpl.templateId === templateId
                    return (
                      <Button
                        key={tmpl.templateId}
                        type="button"
                        variant={selected ? "default" : "outline"}
                        aria-pressed={selected}
                        onClick={() => {
                          setTemplateId(tmpl.templateId)
                          setActiveProbeId(null)
                        }}
                        className={cn(
                          "min-h-12 rounded-[var(--control-radius)] px-3 text-xs font-semibold",
                          selected
                            ? "primary-action"
                            : "border-[#D8E2EF] bg-[#FFFFFF] text-[#07164D] hover:bg-[#EEF4FF]"
                        )}
                      >
                        {TEMPLATE_OPTION_LABELS[tmpl.templateId]}
                      </Button>
                    )
                  })}
                </div>
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="text-xs font-bold text-[#07164D]">Stage B &amp; signal quality</legend>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Sandbox verification stage and signal">
                  <Button
                    type="button"
                    variant={stage === "B" ? "default" : "outline"}
                    aria-pressed={stage === "B"}
                    onClick={() => {
                      setStage("B")
                      setActiveProbeId(null)
                    }}
                    className={cn(
                      "min-h-12 rounded-[var(--control-radius)] px-3 text-xs font-semibold",
                      stage === "B"
                        ? "bg-[#07164D] text-[#FFFFFF] hover:bg-[#07164D]/90"
                        : "border-[#D8E2EF] bg-[#FFFFFF] text-[#07164D] hover:bg-[#EEF4FF]"
                    )}
                  >
                    Stage B · Scenario
                  </Button>

                  {(["USABLE", "UNRELIABLE"] as const).map(q => {
                    const selected = quality === q
                    return (
                      <Button
                        key={q}
                        type="button"
                        variant={selected ? "default" : "outline"}
                        aria-pressed={selected}
                        onClick={() => {
                          setQuality(q)
                          setActiveProbeId(null)
                        }}
                        className={cn(
                          "evidence min-h-12 rounded-[var(--control-radius)] px-3 text-xs font-semibold",
                          selected
                            ? q === "UNRELIABLE"
                              ? "border border-[#D97706] bg-[#FFE066] text-[#07164D] hover:bg-[#FFE066]"
                              : "bg-[#07164D] text-[#FFFFFF] hover:bg-[#07164D]/90"
                            : "border-[#D8E2EF] bg-[#FFFFFF] text-[#07164D] hover:bg-[#EEF4FF]"
                        )}
                      >
                        Signal: {q}
                      </Button>
                    )
                  })}
                </div>
              </fieldset>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-xs font-bold text-[#07164D]">Additional clinical probes</legend>
              <div className="flex flex-wrap gap-2">
                {EXTRA_PROBES.map(probe => {
                  const selected = activeProbeId === probe.id
                  return (
                    <Button
                      key={probe.id}
                      type="button"
                      variant="outline"
                      aria-pressed={selected}
                      onClick={() => applyProbe(probe)}
                      className={cn(
                        "min-h-12 rounded-[var(--control-radius)] px-3 text-xs font-semibold",
                        selected
                          ? "border-[#0E3AD9] bg-[#DCE9FC] text-[#07164D]"
                          : "border-[#D8E2EF] bg-[#FFFFFF] text-[#07164D] hover:bg-[#EEF4FF]"
                      )}
                    >
                      {probe.label}
                    </Button>
                  )
                })}
              </div>
            </fieldset>

            <div className="space-y-4 rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#FFFFFF] p-4">
              <div className="space-y-1.5 border-b border-[#D8E2EF] pb-3">
                <div className="text-xs font-bold text-[#07164D]">Highlighted transcript spans</div>
                <HighlightedTranscript raw={raw} evidence={result.evidence} className="text-sm" />
              </div>

              <LiveSlotDiff
                template={activeTemplate}
                result={result}
                raw={raw}
                stage={stage}
                showTurn1VerifiedNote={false}
              />

              <PolitenessMeter result={result} raw={raw} />
            </div>
          </div>
        </details>
      </div>
    </section>
  )
}
