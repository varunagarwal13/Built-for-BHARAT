import { useEffect, useRef } from "react"
import { AlertTriangle, ArrowLeft, CheckSquare, LifeBuoy, Play, RotateCcw, Square } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { CaseContext, DischargeType, FollowUp, Locale, ShowMeStatus } from "../domain/contracts"
import { canApproveAndSeal, MAX_REPAIR_CYCLES, type RehearsalState } from "../domain/machine"
import { cn } from "@/lib/utils"
import { ClinicalStepper } from "./ClinicalStepper"
import { TurnEvidenceCard } from "./EvidencePanels"
import { PatientDoubtsDrawer } from "./PatientDoubtsDrawer"
import { useReportShellFrame } from "./ShellContinuity"

const DISCHARGE_OPTIONS: readonly { value: DischargeType; label: string }[] = [
  { value: "STANDARD", label: "Standard" },
  { value: "LAMA", label: "LAMA" },
]

const SHOW_ME_OPTIONS: readonly { value: Exclude<ShowMeStatus, "NOT_REQUIRED">; label: string }[] = [
  { value: "OBSERVED_SAFE", label: "Observed safely" },
  { value: "CORRECTED_AT_BEDSIDE", label: "Corrected at bedside" },
  { value: "CAREGIVER_DEMO", label: "Caregiver demo" },
]

export function Frame6Review({
  headingRef,
  state,
  clinicianTakenOver = false,
  isHomePracticeLink = false,
  storageAvailable,
  storageError,
  isPlayingClip,
  onClinicianTakeover,
  onRestartHomePractice,
  onExitHomePractice,
  onSpeakDoubt,
  onCancelDoubtAudio,
  onPlayClip,
  onStopClip,
  onSetCheckedAnswers,
  onSetCheckedClip,
  onSetDischargeType,
  onSetLamaRisksExplained,
  onSetShowMeStatus,
  onUpdateCaseContext,
  onApproveAndSeal,
  onSelectFollowUp,
  onReteach,
  onNurseHelp,
  onRetrySave,
  onReturnToReview,
  onRetryStorage,
  onDiscardExit,
}: {
  headingRef: React.RefObject<HTMLHeadingElement | null>
  state: RehearsalState
  clinicianTakenOver?: boolean
  isHomePracticeLink?: boolean
  storageAvailable: boolean
  storageError: string | null
  isPlayingClip: boolean
  onClinicianTakeover?: () => void
  onRestartHomePractice?: () => void
  onExitHomePractice?: () => void
  onSpeakDoubt?: (text: string, locale: Locale) => Promise<void>
  onCancelDoubtAudio?: () => void
  onPlayClip: () => void
  onStopClip: () => void
  onSetCheckedAnswers: (checked: boolean) => void
  onSetCheckedClip: (checked: boolean) => void
  onSetDischargeType: (dischargeType: DischargeType) => void
  onSetLamaRisksExplained: (checked: boolean) => void
  onSetShowMeStatus: (status: ShowMeStatus) => void
  onUpdateCaseContext: (patch: Partial<CaseContext>) => void
  onApproveAndSeal: () => void
  onSelectFollowUp: (followUp: FollowUp) => void
  onReteach: () => void
  onNurseHelp: () => void
  onRetrySave: () => void
  onReturnToReview: () => void
  onRetryStorage: () => void
  onDiscardExit: () => void
}) {
  useReportShellFrame("F6")
  const template = state.template!
  const isCommitting = state.voiceState === "committing"
  const isAssisted = state.voiceState === "assisted_review" || state.mode === "ASSISTED"
  const isJudge = state.mode === "EVALUATOR" || state.originMode === "EVALUATOR"
  const awaitingPatientHandback =
    !isHomePracticeLink && state.viewRole === "PATIENT" && !clinicianTakenOver
  const wasAwaitingRef = useRef(awaitingPatientHandback)
  const sealCheck = canApproveAndSeal(state)
  const speakerVoiceLabel =
    state.speaker === "Caregiver Co-Verified" ? "Caregiver's voice" : "Elder's own voice"

  useEffect(() => {
    if (wasAwaitingRef.current && !awaitingPatientHandback) {
      requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }))
    }
    wasAwaitingRef.current = awaitingPatientHandback
  }, [awaitingPatientHandback, headingRef])

  if (isHomePracticeLink) {
    return (
      <main data-frame="F6" data-voice-state={state.voiceState} className="py-5 sm:py-6">
        <div className="nurse-container space-y-5">
          <ClinicalStepper activeStep={4} />

          <div className="relative space-y-2 pb-2">
            <div className="inline-flex items-center rounded-[var(--radius-inset)] border border-[#0E3AD9]/25 bg-[#EEF4FF] px-2.5 py-1 text-xs font-bold text-[#0E3AD9]">
              Home re-practice · Non-PHI card
            </div>
            <h1 ref={headingRef} tabIndex={-1} className="nurse-h1 text-[#07164D] outline-none">
              Practice complete · Checked locally on your phone
            </h1>
            <span
              aria-hidden="true"
              className="nurse-heading-rule pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] bg-[#07164D]"
            />
          </div>

          <section
            aria-label="Home practice summary"
            className="surface-sheet space-y-4 p-5 sm:p-6"
          >
            <div className="space-y-1.5 rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#EEF4FF]/60 p-3.5">
              <p className="text-sm font-bold text-[#07164D]">{template.title}</p>
              <p lang="hi-IN" className="text-sm text-[#07164D]/90">
                {template.order}
              </p>
            </div>
            <p className="text-sm font-semibold text-[#07164D]/85">
              Only your ward nurse can seal an official hospital discharge receipt.
            </p>
            <div className="action-row flex flex-wrap gap-3 pt-1">
              <Button
                type="button"
                onClick={() => onRestartHomePractice?.()}
                className="primary-action min-h-12 rounded-[var(--control-radius)] px-5 font-bold"
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                <span>Practice again</span>
              </Button>
              <PatientDoubtsDrawer
                card={template}
                locale={state.locale}
                onSpeakText={onSpeakDoubt}
                onCancelAudio={onCancelDoubtAudio}
                triggerClassName="min-h-12 rounded-[var(--control-radius)] px-4"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => onExitHomePractice?.()}
                className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
              >
                <span>Exit home practice</span>
              </Button>
            </div>
          </section>
        </div>
      </main>
    )
  }

  if (awaitingPatientHandback) {
    return (
      <main data-frame="F6" data-voice-state={state.voiceState} className="py-6 sm:py-8">
        <div className="nurse-container space-y-6">
          <ClinicalStepper activeStep={4} />

          <div className="relative pb-2">
            <h1 ref={headingRef} tabIndex={-1} className="nurse-h1 text-[#07164D] outline-none">
              Clinician review
            </h1>
            <span
              aria-hidden="true"
              className="nurse-heading-rule pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] bg-[#07164D]"
            />
          </div>

          <section
            aria-label="Hand device back to nurse"
            className="surface-sheet space-y-5 p-6 sm:p-8"
          >
            <div
              role="status"
              className="rounded-[var(--control-radius)] border border-[#D8E2EF] border-l-4 border-l-[#0E3AD9] bg-[#EEF4FF] px-4 py-3 text-sm font-semibold text-[#07164D]"
            >
              Clinician review — Please hand the device back to the nurse to verify and seal.
            </div>
            <div>
              <Button
                type="button"
                variant="outline"
                onClick={() => onClinicianTakeover?.()}
                className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-5 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
              >
                Clinician Exit
              </Button>
            </div>
          </section>
        </div>
      </main>
    )
  }

  return (
    <main data-frame="F6" data-voice-state={state.voiceState} className="py-6 sm:py-8">
      <div className="nurse-container space-y-6">
        <ClinicalStepper
          activeStep={4}
          actions={
            !isCommitting ? (
              <Button
                type="button"
                variant="outline"
                onClick={onDiscardExit}
                className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>Choose another card</span>
              </Button>
            ) : null
          }
        />

        <div className="relative pb-2">
          <h1 ref={headingRef} tabIndex={-1} className="nurse-h1 text-[#07164D] outline-none">
            Review before sealing
          </h1>
          <span
            aria-hidden="true"
            className="nurse-heading-rule pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] bg-[#07164D]"
          />
        </div>

        {state.viewRole === "PATIENT" && (
          <div
            role="status"
            className="rounded-[var(--control-radius)] border border-[#D8E2EF] border-l-4 border-l-[#0E3AD9] bg-[#EEF4FF] px-4 py-3 text-sm font-semibold text-[#07164D]"
          >
            Clinician review — Please hand the device back to the nurse to verify and seal.
          </div>
        )}

        {/* One Frost-canvas White sheet: Ice Light summary context + White answers/evidence + human confirmation */}
        <div className="surface-sheet divide-y divide-[#D8E2EF]">
          <div aria-hidden="true" className="h-[3px] bg-[#EEF4FF]">
            <div className="h-full w-24 bg-[#0E3AD9]" />
          </div>

          <div className="grid grid-cols-1 divide-y divide-[#D8E2EF] min-[960px]:grid-cols-12 min-[960px]:divide-x min-[960px]:divide-y-0">
            <section
              aria-label="Sample order and session summary"
              className="surface-context min-w-0 space-y-6 p-6 min-[960px]:col-span-4 lg:p-8"
            >
              <div className="space-y-2 border-b border-[#D8E2EF] pb-4">
                <h2 className="text-xl font-bold text-[#07164D]">
                  {template.title} (v{template.version})
                </h2>
                <div className="flex flex-wrap gap-2 text-xs font-semibold text-[#07164D]">
                  <span>
                    {state.mode === "LIVE"
                      ? "Live rehearsal"
                      : state.mode === "EVALUATOR"
                        ? "Scripted demo"
                        : "Follow-up · comprehension unverified"}
                  </span>
                  {isAssisted && state.originMode === "EVALUATOR" && (
                    <span className="border-l-2 border-[#D97706] pl-2">Scripted origin</span>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <p lang="hi-IN" className="nurse-body font-bold text-[#07164D]">
                  {template.order}
                </p>
                <p lang="hi-IN" className="text-sm text-[#07164D]/85">
                  Scenario: {template.scenario.prompt}
                </p>
              </div>

              <dl className="divide-y divide-[#D8E2EF] border-y border-[#D8E2EF] text-xs text-[#07164D]">
                <div className="flex items-baseline justify-between gap-2 py-2.5">
                  <dt className="font-semibold text-[#07164D]/85">Respondent</dt>
                  <dd className="font-bold">{state.speaker}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-2 py-2.5">
                  <dt className="font-semibold text-[#07164D]/85">Revision</dt>
                  <dd className="evidence font-semibold">{state.revision}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-2 py-2.5">
                  <dt className="font-semibold text-[#07164D]/85">Accepted A / B</dt>
                  <dd className="evidence font-semibold">
                    {state.acceptedA ?? "—"} / {state.acceptedB ?? "—"}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-2 py-2.5">
                  <dt className="font-semibold text-[#07164D]/85">Clip disposition</dt>
                  <dd className="evidence font-semibold">{state.clipDisposition ?? "NONE"}</dd>
                </div>
              </dl>

              {state.repairs.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-[#07164D]">Repair history</h3>
                  <ul className="divide-y divide-[#D8E2EF] border-y border-[#D8E2EF] text-xs text-[#07164D]">
                    {state.repairs.map((rep, idx) => (
                      <li key={idx} className="border-l-2 border-[#D97706] py-2.5 pl-3">
                        <div className="font-semibold">
                          After Turn #{rep.afterSeq} → rev {rep.revision} ({rep.target})
                        </div>
                        <p lang="hi-IN" className="mt-1 text-[#07164D]/85">
                          {rep.prompt}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {state.clipDisposition === "ATTACHED" && state.draftClip && (
                <div className="space-y-3 border-t border-[#D8E2EF] pt-4">
                  <h3 className="text-sm font-bold text-[#07164D]">
                    Reminder recording · {speakerVoiceLabel}
                  </h3>
                  <div className="flex flex-wrap items-center gap-3">
                    {isPlayingClip ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={onStopClip}
                        className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D]"
                      >
                        <Square className="size-4" aria-hidden="true" />
                        <span>Stop playback</span>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={onPlayClip}
                        className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D]"
                      >
                        <Play className="size-4" aria-hidden="true" />
                        <span>Play clip</span>
                      </Button>
                    )}
                    <span className="evidence text-xs text-[#07164D]/85">
                      {state.draftClip.meta.sampleRate} Hz · {state.draftClip.meta.byteLength} bytes
                    </span>
                  </div>
                </div>
              )}
            </section>

            <section
              aria-label="Observed turns and human verification"
              className="surface-decision min-w-0 divide-y divide-[#D8E2EF] p-6 min-[960px]:col-span-8 lg:p-8"
            >
              {state.turns.length === 0 ? (
                <p className="text-sm text-[#07164D]/85">
                  No spoken turns recorded before requesting Nurse help.
                </p>
              ) : (
                state.turns.map(turn => (
                  <TurnEvidenceCard
                    key={turn.seq}
                    turn={turn}
                    template={template}
                    currentRevision={state.revision}
                    isAssisted={isAssisted}
                    showTechnicalEvidence={isJudge}
                  />
                ))
              )}
            </section>
          </div>

          {/* Lower human sign-off on White */}
          <div className="surface-decision action-row space-y-5 p-6 lg:p-8">
            {!storageAvailable && (
              <div
                role="status"
                aria-label={storageError ?? "Local storage unavailable"}
                className="flex flex-wrap items-center justify-between gap-2 border border-[#D8E2EF] border-l-4 border-l-[#D97706] bg-[#EEF4FF] px-4 py-3 text-sm font-semibold text-[#07164D]"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle className="size-4 shrink-0 text-[#D97706]" aria-hidden="true" />
                  <span>Local storage unavailable — download JSON/PNG before closing tab.</span>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={onRetryStorage}
                  className="min-h-11 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-3 text-xs font-semibold text-[#07164D]"
                >
                  Retry storage
                </Button>
              </div>
            )}

            {state.commitError && (
              <div
                role="alert"
                className="space-y-3 border border-[#D8E2EF] border-l-4 border-l-[#DC2626] bg-[#EEF4FF] p-4 text-sm text-[#07164D]"
              >
                <p className="font-bold">
                  {state.commitError.indeterminate
                    ? "Readback verification could not confirm the write."
                    : "Receipt could not be saved."}
                </p>
                <p>{state.commitError.message}</p>
                <div className="flex flex-wrap gap-3">
                  {state.preparedCommit && !state.commitError.conflict && (
                    <Button
                      type="button"
                      onClick={onRetrySave}
                      className="primary-action min-h-12 rounded-[var(--control-radius)] px-4 text-sm font-bold"
                    >
                      Retry save
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onReturnToReview}
                    className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 text-sm font-semibold text-[#07164D]"
                  >
                    Return to review
                  </Button>
                </div>
              </div>
            )}

            {isCommitting && (
              <div
                role="status"
                className="border-l-4 border-[#0E3AD9] bg-[#EEF4FF] p-4 text-sm font-bold text-[#07164D]"
              >
                Saving receipt…
              </div>
            )}

            {!isAssisted ? (
              <section className="space-y-4">
                <div className="space-y-2">
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 text-sm font-semibold text-[#07164D]">
                    <input
                      type="checkbox"
                      disabled={isCommitting}
                      checked={state.checkedAnswers}
                      onChange={e => onSetCheckedAnswers(e.target.checked)}
                      className="size-5 shrink-0 accent-[#0E3AD9]"
                    />
                    <span>I checked the answers</span>
                  </label>

                  {state.clipDisposition === "ATTACHED" && (
                    <label className="flex min-h-12 cursor-pointer items-center gap-3 text-sm font-semibold text-[#07164D]">
                      <input
                        type="checkbox"
                        disabled={isCommitting || !state.clipListenedEndToEnd}
                        checked={state.checkedClip}
                        onChange={e => onSetCheckedClip(e.target.checked)}
                        className="size-5 shrink-0 accent-[#0E3AD9]"
                      />
                      <span>The reminder matches the card</span>
                    </label>
                  )}

                  <div className="space-y-2 border-t border-[#D8E2EF] pt-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span id="f6-discharge-label" className="text-xs font-bold text-[#07164D]">
                        Discharge
                      </span>
                      <div
                        role="radiogroup"
                        aria-labelledby="f6-discharge-label"
                        className="inline-flex flex-wrap gap-1 rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#EEF4FF] p-1"
                      >
                        {DISCHARGE_OPTIONS.map(opt => {
                          const selected = state.dischargeType === opt.value
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              disabled={isCommitting}
                              onClick={() => onSetDischargeType(opt.value)}
                              className={cn(
                                "min-h-11 rounded-[var(--radius-inset)] px-3.5 py-2 text-xs font-semibold transition-colors duration-[140ms]",
                                selected
                                  ? "bg-[#0E3AD9] text-[#FFFFFF]"
                                  : "bg-[#FFFFFF] text-[#07164D] hover:bg-[#DCE9FC]"
                              )}
                            >
                              {opt.label}
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    {state.dischargeType === "LAMA" && (
                      <label className="flex min-h-12 cursor-pointer items-center gap-3 border-l-2 border-[#D97706] pl-3 text-xs font-semibold text-[#07164D]">
                        <input
                          type="checkbox"
                          disabled={isCommitting}
                          checked={state.lamaRisksExplained}
                          onChange={e => onSetLamaRisksExplained(e.target.checked)}
                          className="size-5 shrink-0 accent-[#0E3AD9]"
                        />
                        <span>Risks of leaving explained to patient/attendant (NABH LAMA)</span>
                      </label>
                    )}

                    {template.requiresShowMeCheck === true && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span id="f6-showme-label" className="text-xs font-bold text-[#07164D]">
                            Show-Me check (AHRQ)
                          </span>
                          <div
                            role="radiogroup"
                            aria-labelledby="f6-showme-label"
                            className="inline-flex flex-wrap gap-1 rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#EEF4FF] p-1"
                          >
                            {SHOW_ME_OPTIONS.map(opt => {
                              const selected = state.showMeStatus === opt.value
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  role="radio"
                                  aria-checked={selected}
                                  disabled={isCommitting}
                                  onClick={() => onSetShowMeStatus(opt.value)}
                                  className={cn(
                                    "min-h-11 rounded-[var(--radius-inset)] px-3.5 py-2 text-xs font-semibold transition-colors duration-[140ms]",
                                    selected
                                      ? "bg-[#0E3AD9] text-[#FFFFFF]"
                                      : "bg-[#FFFFFF] text-[#07164D] hover:bg-[#DCE9FC]"
                                  )}
                                >
                                  {opt.label}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                        {(!state.showMeStatus || state.showMeStatus === "NOT_REQUIRED") && (
                          <p className="border-l-2 border-[#D97706] pl-3 text-xs font-semibold text-[#07164D]">
                            Select one Show-Me observation before sealing.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <details className="rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#F8FAFD] px-4 py-2">
                  <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-xs font-bold text-[#07164D]">
                    <span>Ward case details</span>
                    <span className="font-normal text-[#07164D]/75">
                      {state.caseContext.bedCaseLabel || "Optional · Non-PHI demo"}
                    </span>
                  </summary>
                  <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[#D8E2EF] pt-3 sm:grid-cols-2">
                    <div className="min-w-0 space-y-1">
                      <label htmlFor="f6-case-bed" className="text-xs font-semibold text-[#07164D]">
                        Bed / Case Label
                      </label>
                      <input
                        id="f6-case-bed"
                        type="text"
                        maxLength={40}
                        aria-label="Bed / Case Label"
                        placeholder="Bed 18 · Demo Case"
                        disabled={isCommitting}
                        value={state.caseContext.bedCaseLabel ?? ""}
                        onChange={e => onUpdateCaseContext({ bedCaseLabel: e.target.value })}
                        className="min-h-11 w-full rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#FFFFFF] px-3 py-2 text-sm text-[#07164D] placeholder:text-[#07164D]/55 focus-visible:outline-[3px] focus-visible:outline-[#0E3AD9] focus-visible:outline-offset-2"
                      />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <label htmlFor="f6-case-doctor" className="text-xs font-semibold text-[#07164D]">
                        Treating Doctor (Demo)
                      </label>
                      <input
                        id="f6-case-doctor"
                        type="text"
                        maxLength={40}
                        aria-label="Treating Doctor (Demo)"
                        placeholder="Dr. Rao · Unit 1"
                        disabled={isCommitting}
                        value={state.caseContext.treatingDoctorDemo ?? ""}
                        onChange={e => onUpdateCaseContext({ treatingDoctorDemo: e.target.value })}
                        className="min-h-11 w-full rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#FFFFFF] px-3 py-2 text-sm text-[#07164D] placeholder:text-[#07164D]/55 focus-visible:outline-[3px] focus-visible:outline-[#0E3AD9] focus-visible:outline-offset-2"
                      />
                    </div>
                    <div className="min-w-0 space-y-1 sm:col-span-2">
                      <label htmlFor="f6-case-procedure" className="text-xs font-semibold text-[#07164D]">
                        Procedure Note
                      </label>
                      <input
                        id="f6-case-procedure"
                        type="text"
                        maxLength={60}
                        aria-label="Procedure Note"
                        placeholder="Oral discharge regimen"
                        disabled={isCommitting}
                        value={state.caseContext.procedureNote ?? ""}
                        onChange={e => onUpdateCaseContext({ procedureNote: e.target.value })}
                        className="min-h-11 w-full rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#FFFFFF] px-3 py-2 text-sm text-[#07164D] placeholder:text-[#07164D]/55 focus-visible:outline-[3px] focus-visible:outline-[#0E3AD9] focus-visible:outline-offset-2"
                      />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <label htmlFor="f6-case-admission" className="text-xs font-semibold text-[#07164D]">
                        Admission Date
                      </label>
                      <input
                        id="f6-case-admission"
                        type="date"
                        aria-label="Admission Date"
                        disabled={isCommitting}
                        value={state.caseContext.admissionDate ?? ""}
                        onChange={e => onUpdateCaseContext({ admissionDate: e.target.value })}
                        className="min-h-11 w-full rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#FFFFFF] px-3 py-2 text-sm text-[#07164D] focus-visible:outline-[3px] focus-visible:outline-[#0E3AD9] focus-visible:outline-offset-2"
                      />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <label htmlFor="f6-case-discharge" className="text-xs font-semibold text-[#07164D]">
                        Discharge Date
                      </label>
                      <input
                        id="f6-case-discharge"
                        type="date"
                        aria-label="Discharge Date"
                        disabled={isCommitting}
                        value={state.caseContext.dischargeDate ?? ""}
                        onChange={e => onUpdateCaseContext({ dischargeDate: e.target.value })}
                        className="min-h-11 w-full rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#FFFFFF] px-3 py-2 text-sm text-[#07164D] focus-visible:outline-[3px] focus-visible:outline-[#0E3AD9] focus-visible:outline-offset-2"
                      />
                    </div>
                  </div>
                </details>

                {state.mode === "EVALUATOR" && (
                  <p className="text-sm font-bold text-[#07164D]">Scripted demo</p>
                )}

                <div className="flex flex-wrap gap-3">
                  <Button
                    type="button"
                    disabled={isCommitting || !sealCheck.ok}
                    onClick={onApproveAndSeal}
                    className="primary-action min-h-12 rounded-[var(--control-radius)] px-6 font-bold"
                  >
                    <CheckSquare className="size-4" aria-hidden="true" />
                    <span>Approve &amp; Seal</span>
                  </Button>
                  {state.repairCycles < MAX_REPAIR_CYCLES && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isCommitting}
                      onClick={onReteach}
                      className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D]"
                    >
                      <RotateCcw className="size-4" aria-hidden="true" />
                      <span>Re-teach</span>
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isCommitting}
                    onClick={onNurseHelp}
                    className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D]"
                  >
                    <LifeBuoy className="size-4" aria-hidden="true" />
                    <span>Nurse help</span>
                  </Button>
                </div>
              </section>
            ) : (
              <section className="space-y-4 border-l-4 border-[#D97706] pl-5">
                <div>
                  <h2 className="text-base font-bold text-[#07164D]">Comprehension unverified</h2>
                  <p className="mt-1 text-sm text-[#07164D]/85">
                    Record one observed counselor follow-up action. No verification seal or audio is stored.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <Button
                    type="button"
                    disabled={isCommitting}
                    onClick={() => onSelectFollowUp("REEXPLAINED")}
                    className="primary-action min-h-12 rounded-[var(--control-radius)] px-5 font-bold"
                  >
                    Re-explained in person
                  </Button>
                  <Button
                    type="button"
                    disabled={isCommitting}
                    onClick={() => onSelectFollowUp("CAREGIVER_HELP")}
                    className="primary-action min-h-12 rounded-[var(--control-radius)] px-5 font-bold"
                  >
                    Caregiver will help
                  </Button>
                  <Button
                    type="button"
                    disabled={isCommitting}
                    onClick={() => onSelectFollowUp("FURTHER_COUNSELING")}
                    className="primary-action min-h-12 rounded-[var(--control-radius)] px-5 font-bold"
                  >
                    Needs another conversation
                  </Button>
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </main>
  )
}
