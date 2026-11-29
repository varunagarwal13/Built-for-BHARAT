import { useRef, useState } from "react"
import { Archive, ArrowLeft, ArrowRight, Download, Droplets, FileCheck2, Mic, Pill, Plus, ShieldCheck, Trash2, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { Preset, Template, TemplateId } from "../domain/contracts"
import { SEED } from "../domain/parser"
import { cn } from "@/lib/utils"
import { triggerBlobDownload } from "../storage"
import { ClinicalStepper } from "./ClinicalStepper"
import {
  CustomCardDialog,
  exportWardProtocolPackJson,
  importWardProtocolPackToStorage,
  isCustomOrderConsistentWithProtocol,
  loadSavedCustomCardsWithStatus,
  MISMATCHED_CARD_STATUS,
  removeCustomCardFromStorageWithStatus,
  resolveSavedCustomTemplate,
  resolveSelectionAfterCustomDelete,
  STORAGE_UNAVAILABLE_NOTICE,
  validateWardPackFileMeta,
  type SavedCustomCardEntry,
} from "./CustomCardDialog"
import { SavedReceiptsDialog } from "./Dialogs"
import { NurseMotionButton } from "./NurseMotionPrimitives"
import { useReportShellFrame } from "./ShellContinuity"
import { WisprParserSandbox } from "./WisprParserSandbox"

const DOSE_SUMMARY_LABELS: Record<string, string> = {
  "0.5 tablet": "Half tablet",
  "1 drop": "1 drop",
  "1 tablet": "1 tablet",
  "2 tablet": "2 tablet",
  "0.5 drop": "0.5 drop",
  "2 drop": "2 drop",
  "0.5 puff": "0.5 puff",
  "1 puff": "1 puff",
  "2 puff": "2 puff",
}

const TIMING_SUMMARY_LABELS: Record<string, string> = {
  "morning+empty_stomach": "Morning, empty stomach",
  "morning+evening": "Morning and evening",
  "night+after_food": "Night, after food",
  after_food: "After meal (PC)",
  "night+before_sleep": "At bedtime (HS)",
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
  const [customDialogOpen, setCustomDialogOpen] = useState(false)
  const customCardTriggerRef = useRef<HTMLButtonElement | null>(null)
  const [initialCustomState] = useState(() => loadSavedCustomCardsWithStatus())
  const [savedCustomCards, setSavedCustomCards] = useState<SavedCustomCardEntry[]>(
    initialCustomState.cards
  )
  const [selectedCustomCardId, setSelectedCustomCardId] = useState<string | null>(null)
  const [storageNotice, setStorageNotice] = useState<string | null>(
    initialCustomState.storageAvailable ? null : STORAGE_UNAVAILABLE_NOTICE
  )
  const [packFeedback, setPackFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null)
  const packFileInputRef = useRef<HTMLInputElement | null>(null)
  useReportShellFrame("F2")

  const handleReceiptsChange = (open: boolean) => {
    setReceiptsOpen(open)
    if (!open) {
      requestAnimationFrame(() => receiptsTriggerRef.current?.focus())
    }
  }

  const handleCustomDialogChange = (open: boolean) => {
    setCustomDialogOpen(open)
    if (!open) {
      requestAnimationFrame(() => customCardTriggerRef.current?.focus())
    }
  }

  const handleRemoveCustomCard = (id: string) => {
    const res = removeCustomCardFromStorageWithStatus(id, undefined, savedCustomCards)
    setSavedCustomCards(res.cards)
    const sel = resolveSelectionAfterCustomDelete(selectedCustomCardId, id, res.cards)
    setSelectedCustomCardId(sel.selectedCardId)
    setStorageNotice(res.persisted ? null : STORAGE_UNAVAILABLE_NOTICE)
    setPackFeedback(null)
  }

  const handleExportPack = () => {
    if (savedCustomCards.length === 0) return
    const json = exportWardProtocolPackJson(savedCustomCards)
    const dateTag = new Date().toISOString().slice(0, 10)
    triggerBlobDownload(
      new Blob([json], { type: "application/json;charset=utf-8" }),
      `samajh-ward-pack-${dateTag}.json`
    )
    setPackFeedback({
      kind: "ok",
      text: `Exported ${savedCustomCards.length} custom ward card${savedCustomCards.length === 1 ? "" : "s"}.`,
    })
  }

  const handleImportPackFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget
    const file = inputEl.files?.[0]
    try {
      if (!file) return
      const metaCheck = validateWardPackFileMeta(file)
      if (!metaCheck.ok) {
        setPackFeedback({ kind: "error", text: metaCheck.error })
        return
      }
      const raw = await file.text()
      const res = importWardProtocolPackToStorage(raw, undefined, savedCustomCards)
      setSavedCustomCards(res.cards)
      if (!res.persisted) {
        setStorageNotice(STORAGE_UNAVAILABLE_NOTICE)
      }
      if (!res.ok) {
        setPackFeedback({ kind: "error", text: res.error })
      } else {
        setPackFeedback({
          kind: "ok",
          text:
            res.skippedCount > 0
              ? `Imported ${res.importedCount} card(s); skipped ${res.skippedCount} duplicate/invalid.`
              : `Imported ${res.importedCount} custom ward card${res.importedCount === 1 ? "" : "s"}.`,
        })
      }
    } catch {
      setPackFeedback({ kind: "error", text: "Could not read selected JSON file." })
    } finally {
      inputEl.value = ""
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

            {savedCustomCards.map(card => {
              const customTemplate = resolveSavedCustomTemplate(card)
              const orderConsistent = isCustomOrderConsistentWithProtocol(customTemplate)
              return (
                <article
                  key={card.id}
                  data-custom-card-row="true"
                  className={cn(
                    "group grid grid-cols-1 items-center gap-3 bg-[#FFFFFF] px-4 py-3 transition-colors duration-[140ms] sm:px-6 min-[960px]:grid-cols-[minmax(190px,1fr)_minmax(0,1.5fr)_minmax(180px,1fr)] min-[960px]:gap-x-4",
                    orderConsistent && "hover:bg-[#EEF4FF]"
                  )}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <TemplateIcon templateId={customTemplate.templateId} />
                    <div className="min-w-0 space-y-1">
                      <span className="inline-flex items-center rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#EEF4FF] px-2 py-0.5 font-[family-name:var(--font-evidence)] text-[11px] font-semibold uppercase tracking-[0.06em] text-[#0E3AD9]">
                        Custom
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={!orderConsistent}
                        onClick={() => {
                          if (!orderConsistent) return
                          setSelectedCustomCardId(card.id)
                          onSelectTemplate(customTemplate)
                        }}
                        className={cn(
                          "h-auto min-h-12 w-full justify-start p-0 text-left text-[22px] font-bold leading-[1.2] tracking-[-0.02em] text-[#07164D] hover:bg-transparent",
                          orderConsistent ? "hover:text-[#0E3AD9]" : "disabled:opacity-65"
                        )}
                      >
                        <span className="inline-flex items-center gap-2">
                          <span>{customTemplate.title}</span>
                          {orderConsistent && (
                            <ArrowRight
                              aria-hidden="true"
                              className="size-4 shrink-0 text-[#0E3AD9] transition-transform duration-[120ms] group-hover:translate-x-[2px]"
                            />
                          )}
                        </span>
                      </Button>
                      {!orderConsistent && (
                        <p className="font-[family-name:var(--font-evidence)] text-xs font-semibold text-[#B91C1C]">
                          {MISMATCHED_CARD_STATUS}
                        </p>
                      )}
                    </div>
                  </div>

                  <p lang="hi-IN" className="min-w-0 nurse-body font-semibold text-[#07164D]">
                    {customTemplate.order}
                  </p>

                  <div className="flex min-w-0 items-center justify-between gap-3 border-t border-[#D8E2EF] pt-2 min-[960px]:border-t-0 min-[960px]:pt-0">
                    <dl className="min-w-0 flex-1 divide-y divide-[#D8E2EF] text-xs text-[#07164D]">
                      <div className="flex items-center justify-between gap-2 py-1">
                        <dt className="font-semibold text-[#07164D]/85">Dose</dt>
                        <dd className="text-right font-semibold text-[#07164D]">
                          {customTemplate.customRegimen
                            ? `${humanizeSummary(DOSE_SUMMARY_LABELS, customTemplate.expected.dose_qty)} · ${customTemplate.customRegimen.frequencyPerDay}× daily`
                            : humanizeSummary(DOSE_SUMMARY_LABELS, customTemplate.expected.dose_qty)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2 py-1">
                        <dt className="font-semibold text-[#07164D]/85">Timing</dt>
                        <dd className="text-right font-semibold text-[#07164D]">
                          {humanizeSummary(TIMING_SUMMARY_LABELS, customTemplate.expected.timing_food)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2 py-1">
                        <dt className="font-semibold text-[#07164D]/85">Precaution</dt>
                        <dd className="text-right font-semibold text-[#07164D]">
                          {humanizeSummary(
                            PRECAUTION_SUMMARY_LABELS,
                            customTemplate.expected.prohibition_or_redflag
                          )}
                        </dd>
                      </div>
                    </dl>
                    <Button
                      type="button"
                      variant="outline"
                      aria-label={`Remove custom card ${customTemplate.title}`}
                      onClick={() => handleRemoveCustomCard(card.id)}
                      className="min-h-12 min-w-12 shrink-0 border-[#D8E2EF] bg-[#FFFFFF] px-3 text-[#07164D] hover:bg-[#EEF4FF]"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </article>
              )
            })}

            <div className="surface-context space-y-2.5 px-4 py-3 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-semibold text-[#07164D]">
                  Need a different ward instruction?
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={savedCustomCards.length === 0}
                    onClick={handleExportPack}
                    className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-3.5 text-xs font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                  >
                    <Download className="size-3.5" aria-hidden="true" />
                    <span>Export Pack (.json)</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => packFileInputRef.current?.click()}
                    className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-3.5 text-xs font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                  >
                    <Upload className="size-3.5" aria-hidden="true" />
                    <span>Import Pack (.json)</span>
                  </Button>
                  <input
                    ref={packFileInputRef}
                    type="file"
                    accept=".json,application/json"
                    aria-label="Import Ward Protocol Pack (.json)"
                    onChange={e => void handleImportPackFile(e)}
                    className="sr-only"
                  />
                  <NurseMotionButton
                    buttonRef={customCardTriggerRef}
                    type="button"
                    variant="outline"
                    onClick={() => setCustomDialogOpen(true)}
                    icon={<Plus className="size-4" />}
                    className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                  >
                    Create custom ward card
                  </NurseMotionButton>
                </div>
              </div>
              {storageNotice && (
                <p role="status" className="text-xs font-semibold text-[#07164D]/85">
                  {storageNotice}
                </p>
              )}
              {packFeedback && (
                <p
                  role={packFeedback.kind === "error" ? "alert" : "status"}
                  className={cn(
                    "text-xs font-semibold",
                    packFeedback.kind === "error"
                      ? "border-l-4 border-[#DC2626] bg-[#FFFFFF] px-3 py-1.5 text-[#07164D]"
                      : "text-[#0E3AD9]"
                  )}
                >
                  {packFeedback.text}
                </p>
              )}
            </div>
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

      <CustomCardDialog
        open={customDialogOpen}
        onOpenChange={handleCustomDialogChange}
        onSelectTemplate={onSelectTemplate}
        existingCards={savedCustomCards}
        onCardsChanged={(cards, meta) => {
          setSavedCustomCards(cards)
          setSelectedCustomCardId(meta.savedId)
          setStorageNotice(meta.persisted ? null : STORAGE_UNAVAILABLE_NOTICE)
        }}
      />
    </main>
  )
}
