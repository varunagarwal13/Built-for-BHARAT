import { useEffect, useState } from "react"
import { AlertCircle, ArrowLeft, Home, LifeBuoy, Play } from "lucide-react"
import { Button } from "@/components/ui/button"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { cn } from "@/lib/utils"
import type { Locale, SpeakerTag, Template } from "../domain/contracts"
import type { RehearsalState } from "../domain/machine"
import { formatCustomRegimenSummary } from "./CustomCardDialog"
import { ClinicalStepper } from "./ClinicalStepper"
import { NurseMotionButton } from "./NurseMotionPrimitives"
import { PatientDoubtsDrawer } from "./PatientDoubtsDrawer"
import { useReportShellFrame } from "./ShellContinuity"

function getStageAChecklistRows(
  template: Template,
  plainLanguage: boolean
): Array<{ label: string; summary: string }> {
  if (template.customRegimen) {
    const r = template.customRegimen
    const unitLabel = r.route === "DROPS" ? "drop" : r.route === "INHALER" ? "puff" : "tablet"
    const timingLabel =
      r.timing === "AFTER_FOOD"
        ? plainLanguage
          ? "After meal"
          : "After meal (PC)"
        : r.timing === "BEDTIME"
          ? plainLanguage
            ? "At bedtime"
            : "At bedtime (HS)"
          : plainLanguage
            ? "Before meal / empty stomach"
            : "Before meal (AC) / empty stomach"
    if (plainLanguage) {
      return [
        { label: "Dose", summary: `${r.doseUnits} ${unitLabel} · ${r.frequencyPerDay}× daily` },
        { label: "Timing", summary: timingLabel },
        { label: "Precaution", summary: "No extra or double dose" },
      ]
    }
    return [
      { label: "Regimen", summary: formatCustomRegimenSummary(r) },
      { label: "Dose & Frequency", summary: `${r.doseUnits} ${unitLabel} · ${r.frequencyPerDay}× daily` },
      { label: "Timing & Precaution", summary: `${timingLabel} · No extra or double dose` },
    ]
  }
  if (template.templateId === "morning_tablet") {
    return [
      { label: "Dose", summary: "Half a sample tablet (0.5 tablet)" },
      { label: "Timing & Food", summary: "Morning on an empty stomach" },
      { label: "Precaution", summary: "No extra or double dose" },
    ]
  }
  if (template.templateId === "eye_drop") {
    return [
      { label: "Dose", summary: "One sample drop (twice daily)" },
      { label: "Timing & Food", summary: "Morning and evening" },
      { label: "Precaution", summary: "Do not rinse eye with water" },
    ]
  }
  if (template.templateId === "maternity_label") {
    return [
      { label: "Dose", summary: "One sample tablet" },
      { label: "Timing & Food", summary: "Night after food" },
      { label: "Precaution", summary: "Ask nurse if strip label is unclear" },
    ]
  }
  return [
    { label: "Dose", summary: template.expected.dose_qty ?? "Unspecified on card" },
    { label: "Timing & Food", summary: template.expected.timing_food ?? "Unspecified on card" },
    { label: "Precaution", summary: template.expected.prohibition_or_redflag ?? "Unspecified on card" },
  ]
}

export function Frame3Prepare({
  headingRef,
  state,
  capabilities,
  isHomePracticeLink = false,
  onSelectSpeaker,
  onSelectLocale,
  onSetConsent,
  onStartPractice,
  onNurseHelp,
  onChooseAnotherCard,
  onExitHomePractice,
  onSpeakDoubt,
  onCancelDoubtAudio,
}: {
  headingRef: React.RefObject<HTMLHeadingElement | null>
  state: RehearsalState
  capabilities: { secureContext: boolean; speechRecognition: boolean }
  isHomePracticeLink?: boolean
  onSelectSpeaker: (speaker: SpeakerTag) => void
  onSelectLocale: (locale: Locale) => void
  onSetConsent: (consented: boolean) => void
  onStartPractice: () => void
  onNurseHelp: () => void
  onChooseAnotherCard: () => void
  onExitHomePractice?: () => void
  onSpeakDoubt?: (text: string, locale: Locale) => Promise<void>
  onCancelDoubtAudio?: () => void
}) {
  useReportShellFrame("F3")
  const [langChoice, setLangChoice] = useState<"hi" | "hinglish" | "en">(() =>
    state.locale === "en-IN" ? "en" : "hi"
  )

  useEffect(() => {
    setLangChoice(prev => {
      if (state.locale === "en-IN") return "en"
      return prev === "en" ? "hi" : prev
    })
  }, [state.locale])

  const selectLanguagePill = (choice: "hi" | "hinglish" | "en", locale: Locale) => {
    setLangChoice(choice)
    onSelectLocale(locale)
  }

  const template = state.template!
  const isLive = state.mode === "LIVE"
  const isPatient = state.viewRole === "PATIENT"
  const isJudge = state.mode === "EVALUATOR" || state.originMode === "EVALUATOR"
  const hardwareOk = !isLive || (capabilities.secureContext && capabilities.speechRecognition)
  const canStart =
    state.speaker !== null && (!isLive || (state.speechConsent && hardwareOk))

  const hardwareReason = isLive
    ? !isJudge
      ? !capabilities.secureContext || !capabilities.speechRecognition
        ? "Speech is unavailable in this browser. Ask the nurse to help."
        : null
      : !capabilities.secureContext
        ? "Live browser speech requires a secure HTTPS or localhost context. Use Evaluator presets or Nurse help."
        : !capabilities.speechRecognition
          ? "Web Speech recognition is unavailable in this browser. Use Evaluator presets or Nurse help."
          : null
    : null

  const checklistRows = getStageAChecklistRows(template, isPatient)

  return (
    <main data-frame="F3" data-voice-state="setup" className="py-6 sm:py-8">
      <div className="nurse-container space-y-6">
        <ClinicalStepper
          activeStep={2}
          actions={
            isPatient ? (
              <Button
                type="button"
                variant="ghost"
                aria-label={isHomePracticeLink ? "Exit home practice" : "Return to Nurse Desk"}
                onClick={() => {
                  if (isHomePracticeLink && onExitHomePractice) {
                    onExitHomePractice()
                    return
                  }
                  onChooseAnotherCard()
                }}
                className="min-h-12 rounded-[var(--control-radius)] px-3 text-sm font-semibold text-[#07164D]/80 hover:bg-[#EEF4FF] hover:text-[#07164D]"
              >
                {isHomePracticeLink ? (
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
                variant="outline"
                onClick={onChooseAnotherCard}
                icon={<ArrowLeft className="size-4" />}
                className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
              >
                Choose another card
              </NurseMotionButton>
            )
          }
        />

        <div className="relative pb-2">
          <h1 ref={headingRef} tabIndex={-1} className="nurse-h1 text-[#07164D] outline-none">
            Who will answer?
          </h1>
          <span
            aria-hidden="true"
            className="nurse-heading-rule pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] bg-[#07164D]"
          />
        </div>

        {/* Single 16px shared-shadow sheet: Ice Light order first, then setup actions, then Nurse-only Ward card details */}
        <section
          aria-label="Sample order and respondent setup"
          className="surface-sheet"
        >
          <div aria-hidden="true" className="h-[3px] bg-[#EEF4FF]">
            <div className="h-full w-24 bg-[#0E3AD9]" />
          </div>

          <div className="grid grid-cols-1 divide-y divide-[#D8E2EF] min-[960px]:grid-cols-[minmax(240px,0.42fr)_minmax(0,0.58fr)] min-[960px]:divide-x min-[960px]:divide-y-0">
            {/* Ice Light Context Panel */}
            <div aria-label="Sample order" className="surface-context min-w-0 space-y-5 p-4 min-[960px]:p-6">
              {isHomePracticeLink && (
                <div className="inline-flex items-center rounded-[var(--radius-inset)] border border-[#0E3AD9]/25 bg-[#FFFFFF] px-2.5 py-1 text-xs font-bold text-[#0E3AD9]">
                  Home re-practice · Non-PHI card
                </div>
              )}
              <div className="space-y-1 border-b border-[#D8E2EF] pb-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-xl font-bold text-[#07164D]">
                    {template.title}
                    {isJudge && (
                      <>
                        {" "}
                        <span className="font-[family-name:var(--font-evidence)] text-xs font-semibold text-[#07164D]/85">
                          v{template.version}
                        </span>
                      </>
                    )}
                  </h2>
                  <span className="font-[family-name:var(--font-evidence)] text-xs font-semibold text-[#0E3AD9]">
                    {isLive ? "Live rehearsal" : "Scripted demo"}
                  </span>
                </div>
              </div>

              <p lang="hi-IN" className="nurse-body font-bold text-[#07164D]">
                {template.order}
              </p>

              {(isPatient || isJudge) && (
                <dl className="divide-y divide-[#D8E2EF] border-y border-[#D8E2EF]">
                  {checklistRows.map(row => (
                    <div key={row.label} className="py-2.5 text-sm">
                      <dt className="font-bold text-[#07164D]">{row.label}</dt>
                      <dd className="mt-0.5 text-[#07164D]/85">{row.summary}</dd>
                    </div>
                  ))}
                </dl>
              )}

              {isJudge && (
                <div className="border-l-[3px] border-[#0E3AD9] pl-3 text-sm text-[#07164D]">
                  <p className="font-bold">Bedside Tip</p>
                  <p className="mt-0.5 text-[#07164D]/85">
                    Read the order aloud once, then hand the high-contrast screen to the speaker.
                  </p>
                </div>
              )}
            </div>

            {/* White Decision Form (24px desktop, 16px mobile) */}
            <div aria-label="Respondent and speech setup" className="surface-decision min-w-0 space-y-6 p-4 min-[960px]:p-6">
              <fieldset className="space-y-2.5">
                <legend className="text-base font-bold text-[#07164D]">
                  {isPatient ? "Who is speaking? · कौन बोल रहा है?" : "Observed speaker"}
                </legend>
                <p id="speaker-guidance" className="text-sm text-[#07164D]/85">
                  Choose who will answer both questions.
                </p>
                <RadioGroup
                  value={state.speaker ?? ""}
                  onValueChange={v => onSelectSpeaker(v as SpeakerTag)}
                  aria-label="Choose who will answer both questions."
                  aria-describedby="speaker-guidance"
                  className="gap-0 border-t border-[#D8E2EF]"
                >
                  {(["Elder Self", "Caregiver Co-Verified"] as const).map(option => {
                    const selected = state.speaker === option
                    const inputId = option === "Elder Self" ? "speaker-elder" : "speaker-caregiver"
                    const hintId = option === "Elder Self" ? "speaker-elder-hint" : undefined
                    return (
                      <div
                        key={option}
                        className={cn(
                          "border-b border-[#D8E2EF] border-l-[3px] transition-colors duration-[140ms]",
                          selected
                            ? "border-l-[#0E3AD9] bg-[#EEF4FF]"
                            : "border-l-transparent bg-[#FFFFFF] hover:bg-[#F8FAFD]"
                        )}
                      >
                        <div className="flex min-h-[56px] items-center gap-3.5 px-4">
                          <RadioGroupItem
                            value={option}
                            id={inputId}
                            aria-describedby={hintId}
                            className="size-5 shrink-0 border-[#07164D]"
                          />
                          <label
                            htmlFor={inputId}
                            className="flex min-h-[56px] flex-1 cursor-pointer items-center font-semibold text-[#07164D]"
                          >
                            {option}
                          </label>
                        </div>
                        {option === "Elder Self" && (
                          <p
                            id={hintId}
                            className="-mt-1.5 pb-3 pr-4 pl-[50px] text-xs leading-[1.4] text-[#07164D]/80"
                          >
                            Any adult or elder speaking for themselves
                          </p>
                        )}
                      </div>
                    )
                  })}
                </RadioGroup>
              </fieldset>

              <fieldset className="space-y-2.5">
                <legend className="text-base font-bold text-[#07164D]">Speech language hint</legend>
                <div role="group" aria-label="Speech language hint" className="flex flex-wrap gap-2.5">
                  {(
                    [
                      { key: "hi", label: "Hindi", locale: "hi-IN" },
                      { key: "hinglish", label: "Hinglish (Hindi + English)", locale: "hi-IN" },
                      { key: "en", label: "English", locale: "en-IN" },
                    ] as const
                  ).map(pill => {
                    const active = langChoice === pill.key
                    return (
                      <Button
                        key={pill.key}
                        type="button"
                        variant="outline"
                        aria-pressed={active}
                        onClick={() => selectLanguagePill(pill.key, pill.locale)}
                        className={cn(
                          "min-h-12 rounded-[var(--control-radius)] px-4 font-semibold transition-colors duration-[140ms]",
                          active
                            ? "border-[#0E3AD9] bg-[#EEF4FF] text-[#07164D] ring-1 ring-[#0E3AD9]"
                            : "border-[#D8E2EF] bg-[#FFFFFF] text-[#07164D] hover:bg-[#F8FAFD]"
                        )}
                      >
                        {pill.label}
                      </Button>
                    )
                  })}
                </div>
                {langChoice === "hinglish" && (
                  <p className="border-l-[3px] border-[#0E3AD9] pl-3 text-sm text-[#07164D]/85">
                    Mixed Hindi + English words (e.g., extra, tablet, morning) are scored natively.
                  </p>
                )}
              </fieldset>

              {isLive && (
                <div className="space-y-2.5 border-t border-[#D8E2EF] pt-5">
                  <p className="text-sm font-semibold text-[#07164D]">
                    Browser speech may be processed online. Use only this sample.
                  </p>
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 text-sm font-semibold text-[#07164D]">
                    <input
                      type="checkbox"
                      checked={state.speechConsent}
                      onChange={e => onSetConsent(e.target.checked)}
                      aria-describedby={!state.speechConsent ? "consent-guidance" : undefined}
                      className="size-5 shrink-0 accent-[#0E3AD9]"
                    />
                    <span>Allow browser speech for this sample</span>
                  </label>
                  {!state.speechConsent && (
                    <p id="consent-guidance" className="text-sm text-[#07164D]/85">
                      Confirm browser speech consent before starting live rehearsal.
                    </p>
                  )}
                </div>
              )}

              {hardwareReason && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 border-l-4 border-[#D97706] bg-[#EEF4FF] px-4 py-3 text-sm font-semibold text-[#07164D]"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-[#D97706]" aria-hidden="true" />
                  <span>{hardwareReason}</span>
                </div>
              )}

              <div className="action-row flex flex-wrap gap-3 pt-1">
                <NurseMotionButton
                  type="button"
                  disabled={!canStart}
                  onClick={onStartPractice}
                  icon={<Play className="size-4" />}
                  className="primary-action min-h-12 rounded-[var(--control-radius)] px-6 font-bold opacity-100 disabled:opacity-45"
                >
                  Start practice
                </NurseMotionButton>
                <Button
                  type="button"
                  variant="outline"
                  disabled={state.speaker === null}
                  onClick={onNurseHelp}
                  className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-5 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                >
                  <LifeBuoy className="size-4" aria-hidden="true" />
                  <span>Nurse help</span>
                </Button>
              </div>

              {isPatient && (
                <div className="pt-1">
                  <PatientDoubtsDrawer
                    card={template}
                    locale={state.locale}
                    onSpeakText={onSpeakDoubt}
                    onCancelAudio={onCancelDoubtAudio}
                    triggerClassName="w-full justify-center sm:w-auto"
                  />
                </div>
              )}

              {!isPatient && !isJudge && (
                <details className="rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#F8FAFD]">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-bold text-[#07164D] hover:bg-[#EEF4FF] [&::-webkit-details-marker]:hidden">
                    <span>Ward card details</span>
                    <span className="font-semibold text-[#07164D]/75">
                      Protocol abbreviations &amp; reminder
                    </span>
                  </summary>
                  <div className="space-y-4 border-t border-[#D8E2EF] p-3.5">
                    <dl className="divide-y divide-[#D8E2EF] border-y border-[#D8E2EF]">
                      {checklistRows.map(row => (
                        <div key={row.label} className="py-2.5 text-sm">
                          <dt className="font-bold text-[#07164D]">{row.label}</dt>
                          <dd className="mt-0.5 text-[#07164D]/85">{row.summary}</dd>
                        </div>
                      ))}
                    </dl>
                    <div className="border-l-[3px] border-[#0E3AD9] pl-3 text-sm text-[#07164D]">
                      <p className="font-bold">Bedside Tip</p>
                      <p className="mt-0.5 text-[#07164D]/85">
                        Read the order aloud once, then hand the high-contrast screen to the speaker.
                      </p>
                    </div>
                  </div>
                </details>
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  )
}
