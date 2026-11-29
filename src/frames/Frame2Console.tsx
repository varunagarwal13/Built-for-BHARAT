import { useRef, useState } from "react"
import { Archive, ArrowLeft, ArrowRight, Droplets, FileCheck2, Mic, Pill, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { Preset, Template, TemplateId } from "../domain/contracts"
import { SEED } from "../domain/parser"
import { cn } from "@/lib/utils"
import { ClinicalStepper } from "./ClinicalStepper"
import { SavedReceiptsDialog } from "./Dialogs"
import { NurseMotionButton } from "./NurseMotionPrimitives"
import { useReportShellFrame } from "./ShellContinuity"
import { WisprParserSandbox } from "./WisprParserSandbox"

const DOSE_SUMMARY_LABELS: Record<string, string> = {
  "0.5 tablet": "Half tablet",
  "1 drop": "1 drop",
  "1 tablet": "1 tablet",
}

const TIMING_SUMMARY_LABELS: Record<string, string> = {
  "morning+empty_stomach": "Morning, empty stomach",
  "morning+evening": "Morning and evening",
  "night+after_food": "Night, after food",
}

const PRECAUTION_SUMMARY_LABELS: Record<string, string> = {
  no_extra_dose: "No extra dose",
  no_water_rinse: "Do not rinse eye with water",
  ask_if_label_unclear: "Confirm label if unsure",
}

const PRESET_DESCRIPTION_MAP: Record<string, string> = {
  politeness: "Polite nod caught at Stage A (Red 0 of 3).",
  dose_conflict: "Wrong dose caught, repaired, then verified.",
  negation_trap: "Unsafe chai action blocked, repaired, then verified.",
  full_pass: "Clean Stage A and Stage B pass on Morning tablet.",
  noisy: "Unclear speech handled without scoring.",
}

function humanizeSummary(map: Record<string, string>, raw: string | null | undefined): string {
  if (!raw) return "See sample card"
  return Object.hasOwn(map, raw) ? map[raw] : "See sample card"
}

function formatPresetDescription(presetId: string): string {
  return Object.hasOwn(PRESET_DESCRIPTION_MAP, presetId)
    ? PRESET_DESCRIPTION_MAP[presetId]
    : "Scripted practice scenario."
}

function TemplateIcon({ templateId }: { templateId: TemplateId }) {
  if (templateId === "eye_drop") {
    return <Droplets className="size-7 shrink-0 text-[#0E3AD9]" aria-hidden="true" />
  }
  if (templateId === "maternity_label") {
    return <ShieldCheck className="size-7 shrink-0 text-[#07164D]" aria-hidden="true" />
  }
  return <Pill className="size-7 shrink-0 text-[#0E3AD9]" aria-hidden="true" />
}

export function Frame2Console({
  headingRef,
  consoleTab,
  notice,
  onSetTab,
  onSelectTemplate,
  onSelectPreset,
  onOpenReceipt,
  onGoHome,
}: {
  headingRef: React.RefObject<HTMLHeadingElement | null>
  consoleTab: "LIVE" | "EVALUATOR"
  notice: string | null
  onSetTab: (tab: "LIVE" | "EVALUATOR") => void
  onSelectTemplate: (template: Template) => void
  onSelectPreset: (preset: Preset, template: Template) => void
  onOpenReceipt: (sessionId: string) => void
  onGoHome: () => void
}) {
  const [receiptsOpen, setReceiptsOpen] = useState(false)
  const receiptsTriggerRef = useRef<HTMLButtonElement | null>(null)
  useReportShellFrame("F2")

  const handleReceiptsChange = (open: boolean) => {
    setReceiptsOpen(open)
    if (!open) {
      requestAnimationFrame(() => receiptsTriggerRef.current?.focus())
    }
  }

  return (
    <main data-frame="F2" data-voice-state="setup" className="py-6 sm:py-8">
      <div className="nurse-container space-y-6">
        <ClinicalStepper
          activeStep={1}
          actions={
            <>
              <NurseMotionButton
                buttonRef={receiptsTriggerRef}
                type="button"
                variant="outline"
                onClick={() => setReceiptsOpen(true)}
                icon={<Archive className="size-4" />}
                className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
              >
                Saved receipts
              </NurseMotionButton>
              <NurseMotionButton
                type="button"
                variant="outline"
                onClick={onGoHome}
                icon={<ArrowLeft className="size-4" />}
                className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
              >
                Home
              </NurseMotionButton>
            </>
          }
        />

        {/* Page title & Ice Light mode switch */}
        <div className="relative flex flex-wrap items-center justify-between gap-4 pb-3">
          <h1 ref={headingRef} tabIndex={-1} className="nurse-h1 text-[#07164D] outline-none">
            Choose a discharge card
          </h1>

          <div
            role="tablist"
            aria-label="Rehearsal source"
            className="surface-context inline-flex flex-wrap gap-1.5 rounded-[var(--control-radius)] border border-[#D8E2EF] p-1"
          >
            <NurseMotionButton
              type="button"
              variant={consoleTab === "LIVE" ? "default" : "ghost"}
              aria-pressed={consoleTab === "LIVE"}
              onClick={() => onSetTab("LIVE")}
              icon={<Mic className="size-4" />}
              className={cn(
                "min-h-12 rounded-[var(--control-radius)] px-4 font-semibold transition-colors duration-[140ms]",
                consoleTab === "LIVE"
                  ? "console-tab-active"
                  : "bg-transparent text-[#07164D] hover:bg-[#FFFFFF] hover:text-[#07164D]"
              )}
            >
              Live rehearsal
            </NurseMotionButton>

            <NurseMotionButton
              type="button"
              variant={consoleTab === "EVALUATOR" ? "default" : "ghost"}
              aria-pressed={consoleTab === "EVALUATOR"}
              onClick={() => onSetTab("EVALUATOR")}
              icon={<FileCheck2 className="size-4" />}
              className={cn(
                "min-h-12 rounded-[var(--control-radius)] px-4 font-semibold transition-colors duration-[140ms]",
                consoleTab === "EVALUATOR"
                  ? "console-tab-active"
                  : "bg-transparent text-[#07164D] hover:bg-[#FFFFFF] hover:text-[#07164D]"
              )}
            >
              Evaluator presets
            </NurseMotionButton>
          </div>

          <span
            aria-hidden="true"
            className="nurse-heading-rule pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] bg-[#07164D]"
          />
        </div>

        {notice && (
          <div
            role="status"
            className="rounded-[var(--control-radius)] border border-[#D8E2EF] border-l-4 border-l-[#D97706] bg-[#FFFFFF] px-4 py-3 text-sm font-semibold text-[#07164D]"
          >
            {notice}
          </div>
        )}

        {consoleTab === "LIVE" ? (
          <section aria-label="Sample discharge cards" className="surface-sheet divide-y divide-[#D8E2EF]">
            <div aria-hidden="true" className="h-[3px] bg-[#EEF4FF]">
              <div className="h-full w-24 bg-[#0E3AD9]" />
            </div>

            {SEED.templates.map(template => (
              <article
                key={template.templateId}
                className="group grid grid-cols-1 items-center gap-3 bg-[#FFFFFF] px-4 py-3 transition-colors duration-[140ms] hover:bg-[#EEF4FF] sm:px-6 min-[960px]:grid-cols-[minmax(190px,1fr)_minmax(0,1.5fr)_minmax(180px,1fr)] min-[960px]:gap-x-4"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <TemplateIcon templateId={template.templateId} />
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => onSelectTemplate(template)}
                    className="h-auto min-h-12 justify-start p-0 text-left text-[22px] font-bold leading-[1.2] tracking-[-0.02em] text-[#07164D] hover:bg-transparent hover:text-[#0E3AD9]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <span>{template.title}</span>
                      <ArrowRight
                        aria-hidden="true"
                        className="size-4 shrink-0 text-[#0E3AD9] transition-transform duration-[120ms] group-hover:translate-x-[2px]"
                      />
                    </span>
                  </Button>
                </div>

                <p lang="hi-IN" className="min-w-0 nurse-body font-semibold text-[#07164D]">
                  {template.order}
                </p>

                <dl className="min-w-0 divide-y divide-[#D8E2EF] border-t border-[#D8E2EF] text-xs text-[#07164D] min-[960px]:border-t-0">
                  <div className="flex items-center justify-between gap-2 py-1">
                    <dt className="font-semibold text-[#07164D]/85">Dose</dt>
                    <dd className="text-right font-semibold text-[#07164D]">
                      {humanizeSummary(DOSE_SUMMARY_LABELS, template.expected.dose_qty)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 py-1">
                    <dt className="font-semibold text-[#07164D]/85">Timing</dt>
                    <dd className="text-right font-semibold text-[#07164D]">
                      {humanizeSummary(TIMING_SUMMARY_LABELS, template.expected.timing_food)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 py-1">
                    <dt className="font-semibold text-[#07164D]/85">Precaution</dt>
                    <dd className="text-right font-semibold text-[#07164D]">
                      {humanizeSummary(PRECAUTION_SUMMARY_LABELS, template.expected.prohibition_or_redflag)}
                    </dd>
                  </div>
                </dl>
              </article>
            ))}
          </section>
        ) : (
          <div className="space-y-6">
            <section aria-label="Evaluator preset scenarios" className="surface-sheet divide-y divide-[#D8E2EF]">
              <div aria-hidden="true" className="h-[3px] bg-[#EEF4FF]">
                <div className="h-full w-24 bg-[#0E3AD9]" />
              </div>

              <div className="surface-context px-4 py-2.5 sm:px-6">
                <p className="text-sm font-semibold text-[#07164D]">
                  Scripted answers · no microphone needed.
                </p>
              </div>

              {SEED.presets.map(preset => {
                const template = SEED.templates.find(t => t.templateId === preset.templateId)!
                return (
                  <article
                    key={preset.presetId}
                    className="group grid min-h-[56px] grid-cols-1 items-center gap-1.5 bg-[#FFFFFF] px-4 py-2.5 transition-colors duration-[140ms] hover:bg-[#EEF4FF] sm:px-6 min-[960px]:grid-cols-[4fr_6fr] min-[960px]:gap-x-4"
                  >
                    <div className="min-w-0">
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => onSelectPreset(preset, template)}
                        className="h-auto min-h-12 justify-start p-0 text-left text-[20px] font-bold leading-[1.2] tracking-[-0.02em] text-[#07164D] hover:bg-transparent hover:text-[#0E3AD9]"
                      >
                        <span className="inline-flex items-center gap-2">
                          <span>{preset.title}</span>
                          <ArrowRight
                            aria-hidden="true"
                            className="size-4 shrink-0 text-[#0E3AD9] transition-transform duration-[120ms] group-hover:translate-x-[2px]"
                          />
                        </span>
                      </Button>
                    </div>

                    <p className="min-w-0 text-sm leading-[1.45] text-[#07164D]/85">
                      {formatPresetDescription(preset.presetId)}
                    </p>
                  </article>
                )
              })}
            </section>

            <WisprParserSandbox />
          </div>
        )}
      </div>

      <SavedReceiptsDialog
        open={receiptsOpen}
        onOpenChange={handleReceiptsChange}
        onSelectReceipt={onOpenReceipt}
      />
    </main>
  )
}
