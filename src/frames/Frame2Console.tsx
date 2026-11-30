import { useEffect, useRef, useState } from "react"
import { Archive, ArrowLeft, ArrowRight, BookOpen, ClipboardList, Download, Droplets, Home, Mic, Pill, Plus, ShieldCheck, Stethoscope, Trash2, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { CaseContext, Locale, Preset, Template, TemplateId, ViewRole } from "../domain/contracts"
import { SEED } from "../domain/parser"
import { cn } from "@/lib/utils"
import { listWardCases, triggerBlobDownload, type WardCaseRecord } from "../storage"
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
import { DictionaryDialog, SavedReceiptsDialog, WardCasesDialog } from "./Dialogs"
import { NurseMotionButton } from "./NurseMotionPrimitives"
import { PatientDoubtsDrawer } from "./PatientDoubtsDrawer"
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

const PATIENT_TIMING_SUMMARY_LABELS: Record<string, string> = {
  "morning+empty_stomach": "Morning, empty stomach",
  "morning+evening": "Morning and evening",
  "night+after_food": "Night, after food",
  after_food: "After meal",
  "night+before_sleep": "At bedtime",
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
  viewRole,
  nurseIdDemo,
  handoffTemplateId,
  handoffTemplate,
  caseContext,
  notice,
  isHomePracticeLink = false,
  invalidPatientLinkMessage = null,
  onSetTab,
  onSetViewRole,
  onExitHomePractice,
  onSpeakDoubt,
  onCancelDoubtAudio,
  onSetNurseIdDemo,
  onStartCaseInNurseDesk,
  onHandoffCaseToPatient,
  onStartPatientHandoffRehearsal,
  onSelectTemplate,
  onSelectPreset,
  onOpenReceipt,
  onGoHome,
}: {
  headingRef: React.RefObject<HTMLHeadingElement | null>
  consoleTab: "LIVE" | "EVALUATOR"
  viewRole: ViewRole
  nurseIdDemo: string
  handoffTemplateId: TemplateId | null
  handoffTemplate: Template | null
  caseContext: CaseContext
  notice: string | null
  isHomePracticeLink?: boolean
  invalidPatientLinkMessage?: string | null
  onSetTab: (tab: "LIVE" | "EVALUATOR") => void
  onSetViewRole: (viewRole: ViewRole) => void
  onExitHomePractice?: () => void
  onSpeakDoubt?: (text: string, locale: Locale) => Promise<void>
  onCancelDoubtAudio?: () => void
  onSetNurseIdDemo: (value: string) => void
  onStartCaseInNurseDesk: (
    wardCase: WardCaseRecord,
    template: Template,
    notice?: string | null
  ) => void
  onHandoffCaseToPatient: (
    wardCase: WardCaseRecord,
    template?: Template,
    notice?: string | null
  ) => void
  onStartPatientHandoffRehearsal: (template: Template) => void
  onSelectTemplate: (template: Template) => void
  onSelectPreset: (preset: Preset, template: Template) => void
  onOpenReceipt: (sessionId: string) => void
  onGoHome: () => void
}) {
  const [receiptsOpen, setReceiptsOpen] = useState(false)
  const receiptsTriggerRef = useRef<HTMLButtonElement | null>(null)
  const [casesOpen, setCasesOpen] = useState(false)
  const wardCasesTriggerRef = useRef<HTMLButtonElement | null>(null)
  const [wardCases, setWardCases] = useState<WardCaseRecord[]>([])
  const [customDialogOpen, setCustomDialogOpen] = useState(false)
  const [customDialogMode, setCustomDialogMode] = useState<"custom" | "doctor">("custom")
  const customCardTriggerRef = useRef<HTMLButtonElement | null>(null)
  const doctorOrderTriggerRef = useRef<HTMLButtonElement | null>(null)
  const [initialCustomState] = useState(() => loadSavedCustomCardsWithStatus())
  const [savedCustomCards, setSavedCustomCards] = useState<SavedCustomCardEntry[]>(
    initialCustomState.cards
  )
  const [selectedCustomCardId, setSelectedCustomCardId] = useState<string | null>(null)
  const [storageNotice, setStorageNotice] = useState<string | null>(
    initialCustomState.storageAvailable ? null : STORAGE_UNAVAILABLE_NOTICE
  )
  const [doctorNotice, setDoctorNotice] = useState<string | null>(null)
  const [packFeedback, setPackFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null)
  const packFileInputRef = useRef<HTMLInputElement | null>(null)
  const [staffTab, setStaffTab] = useState<"doctor" | "nurse">("nurse")
  const [dictOpen, setDictOpen] = useState(false)
  const dictTriggerRef = useRef<HTMLButtonElement | null>(null)
  useReportShellFrame("F2")

  useEffect(() => {
    if (isHomePracticeLink || invalidPatientLinkMessage) return
    let active = true
    listWardCases().then(res => {
      if (active) setWardCases(res.cases)
    })
    return () => {
      active = false
    }
  }, [isHomePracticeLink, invalidPatientLinkMessage])

  const handleCasesChange = (open: boolean) => {
    setCasesOpen(open)
    if (!open) {
      requestAnimationFrame(() => wardCasesTriggerRef.current?.focus())
    }
  }

  const handleReceiptsChange = (open: boolean) => {
    setReceiptsOpen(open)
    if (!open) {
      requestAnimationFrame(() => receiptsTriggerRef.current?.focus())
    }
  }

  const handleCustomDialogChange = (open: boolean) => {
    setCustomDialogOpen(open)
    if (!open) {
      const targetRef = customDialogMode === "doctor" ? doctorOrderTriggerRef : customCardTriggerRef
      requestAnimationFrame(() => targetRef.current?.focus())
    }
  }

  const handleDictOpenChange = (open: boolean) => {
    setDictOpen(open)
    if (!open) {
      requestAnimationFrame(() => dictTriggerRef.current?.focus())
    }
  }

  const resolveWardCaseTemplate = (
    wardCase: WardCaseRecord
  ): { template: Template; notice: string | null } => {
    const baseTemplate =
      SEED.templates.find(t => t.templateId === wardCase.assignedTemplateId) ?? SEED.templates[0]
    if (!wardCase.assignedCustomCardId) {
      return { template: baseTemplate, notice: null }
    }
    const latestRead = loadSavedCustomCardsWithStatus()
    const cardPool = latestRead.storageAvailable
      ? latestRead.cards
      : latestRead.cards.length > 0
        ? latestRead.cards
        : savedCustomCards
    const match = cardPool.find(c => c.id === wardCase.assignedCustomCardId)
    if (!match) {
      return {
        template: baseTemplate,
        notice: "Custom card unavailable — opened base protocol instead.",
      }
    }
    const resolved = resolveSavedCustomTemplate(match)
    if (!isCustomOrderConsistentWithProtocol(resolved)) {
      return {
        template: baseTemplate,
        notice: "Custom card unavailable — opened base protocol instead.",
      }
    }
    return { template: resolved, notice: null }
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

  const renderTemplateSummary = (template: Template, timingMap: Record<string, string>) => (
    <dl className="min-w-0 flex-1 divide-y divide-[#D8E2EF] border-t border-[#D8E2EF] text-xs text-[#07164D] min-[960px]:border-t-0">
      <div className="flex items-center justify-between gap-2 py-1">
        <dt className="font-semibold text-[#07164D]/85">Dose</dt>
        <dd className="text-right font-semibold text-[#07164D]">
          {template.customRegimen
            ? `${humanizeSummary(DOSE_SUMMARY_LABELS, template.expected.dose_qty)} · ${template.customRegimen.frequencyPerDay}× daily`
            : humanizeSummary(DOSE_SUMMARY_LABELS, template.expected.dose_qty)}
        </dd>
      </div>
      <div className="flex items-center justify-between gap-2 py-1">
        <dt className="font-semibold text-[#07164D]/85">Timing</dt>
        <dd className="text-right font-semibold text-[#07164D]">
          {humanizeSummary(timingMap, template.expected.timing_food)}
        </dd>
      </div>
      <div className="flex items-center justify-between gap-2 py-1">
        <dt className="font-semibold text-[#07164D]/85">Precaution</dt>
        <dd className="text-right font-semibold text-[#07164D]">
          {humanizeSummary(PRECAUTION_SUMMARY_LABELS, template.expected.prohibition_or_redflag)}
        </dd>
      </div>
    </dl>
  )

  const assignedPatientTemplate =
    handoffTemplate ??
    (handoffTemplateId
      ? SEED.templates.find(t => t.templateId === handoffTemplateId) ?? null
      : null)

  return (
    <main data-frame="F2" data-voice-state="setup" className="py-6 sm:py-8">
      <div className="nurse-container space-y-6">
        <ClinicalStepper
          activeStep={1}
          actions={
            consoleTab === "EVALUATOR" ? (
              <>
                <NurseMotionButton
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setStaffTab("nurse")
                    onSetTab("LIVE")
                  }}
                  icon={<Mic className="size-4" />}
                  className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                >
                  Live rehearsal
                </NurseMotionButton>
                <NurseMotionButton
                  type="button"
                  variant="ghost"
                  onClick={onGoHome}
                  icon={<ArrowLeft className="size-4" />}
                  className="min-h-12 rounded-[var(--control-radius)] px-3 text-sm font-semibold text-[#07164D]/80 hover:bg-[#EEF4FF] hover:text-[#07164D]"
                >
                  Home
                </NurseMotionButton>
              </>
            ) : viewRole === "PATIENT" ? (
              <Button
                type="button"
                variant="ghost"
                aria-label={
                  isHomePracticeLink || invalidPatientLinkMessage
                    ? "Exit home practice"
                    : "Return to Nurse Desk"
                }
                onClick={() => {
                  if ((isHomePracticeLink || invalidPatientLinkMessage) && onExitHomePractice) {
                    onExitHomePractice()
                    return
                  }
                  onSetViewRole("NURSE")
                }}
                className="min-h-12 rounded-[var(--control-radius)] px-3 text-sm font-semibold text-[#07164D]/80 hover:bg-[#EEF4FF] hover:text-[#07164D]"
              >
                {isHomePracticeLink || invalidPatientLinkMessage ? (
                  <span className="inline-flex items-center gap-2">
                    <Home className="size-4" aria-hidden="true" />
                    <span>Home</span>
                  </span>
                ) : (
                  "Clinician Exit"
                )}
              </Button>
            ) : (
              <NurseMotionButton
                type="button"
                variant="ghost"
                onClick={onGoHome}
                icon={<ArrowLeft className="size-4" />}
                className="min-h-12 rounded-[var(--control-radius)] px-3 text-sm font-semibold text-[#07164D]/80 hover:bg-[#EEF4FF] hover:text-[#07164D]"
              >
                Home
              </NurseMotionButton>
            )
          }
        />

        {consoleTab === "EVALUATOR" ? (
          <div className="space-y-6">
            <div className="relative pb-3">
              <h1 ref={headingRef} tabIndex={-1} className="nurse-h1 text-[#07164D] outline-none">
                Evaluator presets
              </h1>
              <span
                aria-hidden="true"
                className="nurse-heading-rule pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] bg-[#07164D]"
              />
            </div>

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
        ) : viewRole === "PATIENT" ? (
          invalidPatientLinkMessage ? (
            <div className="space-y-6">
              <div className="relative pb-3">
                <h1 ref={headingRef} tabIndex={-1} className="nurse-h1 text-[#07164D] outline-none">
                  Patient link unavailable
                </h1>
                <span
                  aria-hidden="true"
                  className="nurse-heading-rule pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] bg-[#07164D]"
                />
              </div>

              <section
                aria-label="Invalid patient link"
                className="surface-sheet space-y-4 p-6 sm:p-8"
              >
                <div
                  role="alert"
                  className="rounded-[var(--control-radius)] border border-[#D8E2EF] border-l-4 border-l-[#DC2626] bg-[#FFFFFF] px-4 py-3 text-sm font-semibold text-[#07164D]"
                >
                  {invalidPatientLinkMessage}
                </div>
                <NurseMotionButton
                  type="button"
                  onClick={() => (onExitHomePractice ? onExitHomePractice() : onGoHome())}
                  className="primary-action min-h-12 rounded-[var(--control-radius)] px-5 font-bold"
                >
                  Go to Home
                </NurseMotionButton>
              </section>
            </div>
          ) : assignedPatientTemplate ? (
            <div className="space-y-6">
              <div className="relative pb-3">
                <h1 ref={headingRef} tabIndex={-1} className="nurse-h1 text-[#07164D] outline-none">
                  Assigned discharge card
                </h1>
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

              <section
                aria-label="Assigned discharge card"
                className="surface-sheet divide-y divide-[#D8E2EF]"
              >
                <div aria-hidden="true" className="h-[3px] bg-[#EEF4FF]">
                  <div className="h-full w-24 bg-[#0E3AD9]" />
                </div>
                <div className="space-y-5 p-6 sm:p-8">
                  {isHomePracticeLink && (
                    <div className="inline-flex items-center rounded-[var(--radius-inset)] border border-[#0E3AD9]/25 bg-[#EEF4FF] px-2.5 py-1 text-xs font-bold text-[#0E3AD9]">
                      Home re-practice · Non-PHI card
                    </div>
                  )}

                  {(caseContext.bedCaseLabel || caseContext.treatingDoctorDemo || caseContext.dischargeDate) && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#EEF4FF] px-4 py-2.5 text-sm font-semibold text-[#07164D]">
                      {caseContext.bedCaseLabel && <span>{caseContext.bedCaseLabel}</span>}
                      {caseContext.treatingDoctorDemo && <span>{caseContext.treatingDoctorDemo}</span>}
                      {caseContext.dischargeDate && (
                        <span className="tabular-nums">Discharge: {caseContext.dischargeDate}</span>
                      )}
                    </div>
                  )}

                  <div className="flex items-center gap-3">
                    <TemplateIcon templateId={assignedPatientTemplate.templateId} />
                    <h2 className="text-2xl font-bold text-[#07164D]">{assignedPatientTemplate.title}</h2>
                  </div>

                  <p lang="hi-IN" className="text-xl font-semibold leading-[1.45] text-[#07164D]">
                    {assignedPatientTemplate.order}
                  </p>

                  <dl className="grid grid-cols-1 gap-3 border-y border-[#D8E2EF] py-3 text-sm text-[#07164D] sm:grid-cols-3">
                    <div>
                      <dt className="font-semibold text-[#07164D]/80">Dose</dt>
                      <dd className="font-bold">
                        {assignedPatientTemplate.customRegimen
                          ? `${humanizeSummary(DOSE_SUMMARY_LABELS, assignedPatientTemplate.expected.dose_qty)} · ${assignedPatientTemplate.customRegimen.frequencyPerDay}× daily`
                          : humanizeSummary(DOSE_SUMMARY_LABELS, assignedPatientTemplate.expected.dose_qty)}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-[#07164D]/80">Timing</dt>
                      <dd className="font-bold">
                        {humanizeSummary(PATIENT_TIMING_SUMMARY_LABELS, assignedPatientTemplate.expected.timing_food)}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-[#07164D]/80">Precaution</dt>
                      <dd className="font-bold">
                        {humanizeSummary(
                          PRECAUTION_SUMMARY_LABELS,
                          assignedPatientTemplate.expected.prohibition_or_redflag
                        )}
                      </dd>
                    </div>
                  </dl>

                  <div className="action-row flex flex-wrap items-center gap-3 pt-1">
                    <NurseMotionButton
                      type="button"
                      onClick={() => onStartPatientHandoffRehearsal(assignedPatientTemplate)}
                      icon={<Mic className="size-4" />}
                      className="primary-action min-h-12 rounded-[var(--control-radius)] px-6 font-bold"
                    >
                      Start teach-back
                    </NurseMotionButton>
                    <PatientDoubtsDrawer
                      card={assignedPatientTemplate}
                      onSpeakText={onSpeakDoubt}
                      onCancelAudio={onCancelDoubtAudio}
                      triggerClassName="min-h-12 rounded-[var(--control-radius)] px-4"
                    />
                  </div>
                </div>
              </section>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="relative pb-3">
                <h1 ref={headingRef} tabIndex={-1} className="nurse-h1 text-[#07164D] outline-none">
                  No ward case assigned
                </h1>
                <span
                  aria-hidden="true"
                  className="nurse-heading-rule pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] bg-[#07164D]"
                />
              </div>

              <section
                aria-label="Patient handoff required"
                className="surface-sheet space-y-4 p-6 sm:p-8"
              >
                <p className="text-base font-semibold leading-[1.5] text-[#07164D]">
                  Open Ward Cases from Nurse Desk and choose Hand to Patient to assign a discharge card before starting patient practice.
                </p>
                <p className="text-sm font-medium text-[#07164D]/80">
                  Shared ward device: Nurse taps Hand to Patient — or open a Nurse-shared Patient Link on the patient&apos;s own phone.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <NurseMotionButton
                    type="button"
                    onClick={() => {
                      setStaffTab("nurse")
                      setCasesOpen(true)
                      onSetViewRole("NURSE")
                    }}
                    icon={<ClipboardList className="size-4" />}
                    className="primary-action min-h-12 rounded-[var(--control-radius)] px-5 font-bold"
                  >
                    Open Ward Cases
                  </NurseMotionButton>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onSetViewRole("NURSE")}
                    className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-5 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                  >
                    Return to Nurse Desk
                  </Button>
                </div>
              </section>
            </div>
          )
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Workspace view"
                className="surface-context inline-flex flex-wrap gap-1 rounded-[var(--control-radius)] border border-[#D8E2EF] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={staffTab === "doctor"}
                  onClick={() => setStaffTab("doctor")}
                  className={cn(
                    "min-h-11 rounded-[var(--radius-inset)] px-3.5 py-2 text-sm font-semibold transition-colors duration-[140ms]",
                    staffTab === "doctor"
                      ? "console-tab-active"
                      : "bg-transparent text-[#07164D] hover:bg-[#FFFFFF] hover:text-[#07164D]"
                  )}
                >
                  Doctor
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-label="Nurse Desk"
                  aria-selected={staffTab === "nurse"}
                  onClick={() => setStaffTab("nurse")}
                  className={cn(
                    "min-h-11 rounded-[var(--radius-inset)] px-3.5 py-2 text-sm font-semibold transition-colors duration-[140ms]",
                    staffTab === "nurse"
                      ? "console-tab-active"
                      : "bg-transparent text-[#07164D] hover:bg-[#FFFFFF] hover:text-[#07164D]"
                  )}
                >
                  Nurse
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-label="Patient View"
                  aria-selected={false}
                  onClick={() => {
                    setStaffTab("nurse")
                    onSetViewRole("PATIENT")
                  }}
                  className="min-h-11 rounded-[var(--radius-inset)] bg-transparent px-3.5 py-2 text-sm font-semibold text-[#07164D] transition-colors duration-[140ms] hover:bg-[#FFFFFF] hover:text-[#07164D]"
                >
                  Patient
                </button>
              </div>
            </div>

            {staffTab === "doctor" ? (
              <div className="space-y-6">
                <div className="relative pb-3">
                  <h1 ref={headingRef} tabIndex={-1} className="nurse-h1 text-[#07164D] outline-none">
                    Doctor order workspace
                  </h1>
                  <span
                    aria-hidden="true"
                    className="nurse-heading-rule pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] bg-[#07164D]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <NurseMotionButton
                    buttonRef={doctorOrderTriggerRef}
                    type="button"
                    onClick={() => {
                      setCustomDialogMode("doctor")
                      setCustomDialogOpen(true)
                    }}
                    icon={<Stethoscope className="size-4" />}
                    className="primary-action min-h-12 rounded-[var(--control-radius)] px-5 font-bold"
                  >
                    Doctor Order (Wispr)
                  </NurseMotionButton>
                </div>

                {storageNotice && (
                  <p role="status" className="text-xs font-semibold text-[#07164D]/85">
                    {storageNotice}
                  </p>
                )}

                <section aria-label="Doctor Custom cards" className="surface-sheet divide-y divide-[#D8E2EF]">
                  <div aria-hidden="true" className="h-[3px] bg-[#EEF4FF]">
                    <div className="h-full w-24 bg-[#0E3AD9]" />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 bg-[#EEF4FF]/60 px-4 py-3 sm:px-6">
                    <h2 className="text-base font-bold text-[#07164D]">Doctor Custom cards</h2>
                    <NurseMotionButton
                      buttonRef={customCardTriggerRef}
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setCustomDialogMode("custom")
                        setCustomDialogOpen(true)
                      }}
                      icon={<Plus className="size-4" />}
                      className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                    >
                      Create custom ward card
                    </NurseMotionButton>
                  </div>

                  {savedCustomCards.length === 0 ? (
                    <p className="px-4 py-6 text-sm font-medium text-[#07164D]/80 sm:px-6">
                      No custom ward cards created yet. Dictate a Doctor Order (Wispr) or create a custom ward card.
                    </p>
                  ) : (
                    savedCustomCards.map(card => {
                      const customTemplate = resolveSavedCustomTemplate(card)
                      const orderConsistent = isCustomOrderConsistentWithProtocol(customTemplate)
                      return (
                        <article
                          key={card.id}
                          data-custom-card-row="true"
                          className={cn(
                            "group grid grid-cols-1 items-center gap-3 bg-[#FFFFFF] px-4 py-3 transition-colors duration-[140ms] sm:px-6 min-[960px]:grid-cols-[minmax(190px,1fr)_minmax(0,1.5fr)_minmax(200px,1fr)] min-[960px]:gap-x-4",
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
                            {renderTemplateSummary(customTemplate, TIMING_SUMMARY_LABELS)}
                            <Button
                              type="button"
                              variant="outline"
                              aria-label={`Remove custom card ${customTemplate.title}`}
                              onClick={() => handleRemoveCustomCard(card.id)}
                              className="min-h-12 shrink-0 gap-1.5 border-[#D8E2EF] bg-[#FFFFFF] px-3 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                            >
                              <Trash2 className="size-4" aria-hidden="true" />
                              <span>Remove</span>
                            </Button>
                          </div>
                        </article>
                      )
                    })
                  )}
                </section>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="relative pb-3">
                  <h1 ref={headingRef} tabIndex={-1} className="nurse-h1 text-[#07164D] outline-none">
                    Choose a discharge card
                  </h1>
                  <span
                    aria-hidden="true"
                    className="nurse-heading-rule pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] bg-[#07164D]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <NurseMotionButton
                    buttonRef={wardCasesTriggerRef}
                    type="button"
                    variant="outline"
                    onClick={() => setCasesOpen(true)}
                    icon={<ClipboardList className="size-4" />}
                    className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                  >
                    {`Ward Cases (${wardCases.length})`}
                  </NurseMotionButton>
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

                  <div className="flex min-h-11 flex-wrap items-center gap-2 rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#FFFFFF] px-3">
                    <label htmlFor="f2-nurse-id-demo" className="text-xs font-bold text-[#07164D]/85">
                      Nurse ID (Demo)
                    </label>
                    <input
                      id="f2-nurse-id-demo"
                      type="text"
                      maxLength={24}
                      aria-label="Nurse ID (Demo)"
                      placeholder="RN-402"
                      value={nurseIdDemo}
                      onChange={e => onSetNurseIdDemo(e.target.value)}
                      className="min-h-11 h-11 w-28 bg-transparent text-sm font-semibold text-[#07164D] placeholder:text-[#07164D]/45 focus-visible:outline-[2px] focus-visible:outline-[#0E3AD9]"
                    />
                  </div>
                </div>

                {(notice || doctorNotice) && (
                  <div
                    role="status"
                    className="rounded-[var(--control-radius)] border border-[#D8E2EF] border-l-4 border-l-[#059669] bg-[#FFFFFF] px-4 py-3 text-sm font-semibold text-[#07164D]"
                  >
                    {doctorNotice || notice}
                  </div>
                )}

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

                      {renderTemplateSummary(template, TIMING_SUMMARY_LABELS)}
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

                        {renderTemplateSummary(customTemplate, TIMING_SUMMARY_LABELS)}
                      </article>
                    )
                  })}
                </section>

                <details className="surface-sheet border border-[#D8E2EF] bg-[#FFFFFF]">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-bold text-[#07164D] hover:bg-[#EEF4FF] sm:px-6 [&::-webkit-details-marker]:hidden">
                    <span>Tools</span>
                    <span className="text-xs font-semibold text-[#07164D]/75">
                      Pack import/export &amp; dictionary
                    </span>
                  </summary>
                  <div className="surface-context space-y-2.5 border-t border-[#D8E2EF] px-4 py-3 sm:px-6">
                    <div className="flex flex-wrap items-center gap-2.5">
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
                        buttonRef={dictTriggerRef}
                        type="button"
                        variant="outline"
                        onClick={() => setDictOpen(true)}
                        icon={<BookOpen className="size-4" />}
                        className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-3.5 text-xs font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                      >
                        Export Wispr Flow 60-Word Medical Dictionary
                      </NurseMotionButton>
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
                </details>
              </div>
            )}
          </>
        )}
      </div>

      {consoleTab === "LIVE" && viewRole === "NURSE" && (
        <>
          <WardCasesDialog
            open={casesOpen}
            onOpenChange={handleCasesChange}
            savedCustomCards={savedCustomCards}
            onStartNurseCase={wardCase => {
              const { template, notice: fallbackNotice } = resolveWardCaseTemplate(wardCase)
              onStartCaseInNurseDesk(wardCase, template, fallbackNotice)
            }}
            onHandToPatient={wardCase => {
              const { template, notice: fallbackNotice } = resolveWardCaseTemplate(wardCase)
              onHandoffCaseToPatient(wardCase, template, fallbackNotice)
            }}
            onCasesChanged={setWardCases}
          />

          <SavedReceiptsDialog
            open={receiptsOpen}
            onOpenChange={handleReceiptsChange}
            onSelectReceipt={onOpenReceipt}
          />

          <DictionaryDialog open={dictOpen} onOpenChange={handleDictOpenChange} />

          <CustomCardDialog
            open={customDialogOpen}
            initialMode={customDialogMode}
            onOpenChange={handleCustomDialogChange}
            onSelectTemplate={onSelectTemplate}
            existingCards={savedCustomCards}
            onCardsChanged={(cards, meta) => {
              setSavedCustomCards(cards)
              setSelectedCustomCardId(meta.savedId)
              setStorageNotice(meta.persisted ? null : STORAGE_UNAVAILABLE_NOTICE)
            }}
            onWardCasesChanged={setWardCases}
            onOrderIssued={meta => {
              setDoctorNotice("Order issued to Nurse Desk — ready in Ward Cases.")
              setStaffTab("nurse")
              if (!meta.persisted) {
                setStorageNotice(STORAGE_UNAVAILABLE_NOTICE)
              }
            }}
          />
        </>
      )}
    </main>
  )
}
