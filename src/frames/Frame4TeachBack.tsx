import { useEffect, useRef, useState } from "react"
import { ArrowRight, Home, LifeBuoy, Mic, Square, Volume2, VolumeX } from "lucide-react"
import { Button } from "@/components/ui/button"
import { MAX_REPAIR_CYCLES, type RehearsalState } from "../domain/machine"
import { NurseDetailsDialog } from "./Dialogs"
import { HighlightedTranscript } from "./EvidencePanels"
import { useReportShellFrame } from "./ShellContinuity"
import { VoiceInstrument } from "./VoiceInstrument"
import { WisprDictationPanel } from "./WisprDictationPanel"
import { getStageARepairHint } from "../lib/repairHints"

export function Frame4TeachBack({
  headingRef,
  state,
  hasLocalVoice,
  isHomePracticeLink = false,
  liveInterim,
  liveFinals,
  isSubmittingSampleAudio,
  onSpeakPrompt,
  onStopPrompt,
  onStartListening: onStartListeningProp,
  onPauseListening,
  onFinishSpeech,
  onPrepareManualInput,
  onSubmitManualTranscript,
  onRunSample,
  onSkipSampleAudio,
  onAdvanceToB,
  onStartRepair,
  onResumeAfterRepair,
  onNurseHelp,
  onRequestExit,
  onUseEvaluatorExit,
  onGoHome,
}: {
  headingRef: React.RefObject<HTMLHeadingElement | null>
  state: RehearsalState
  hasLocalVoice: boolean
  isHomePracticeLink?: boolean
  liveInterim: string
  liveFinals: string
  isSubmittingSampleAudio: boolean
  onSpeakPrompt: (text: string) => void
  onStopPrompt: () => void
  onStartListening: (append: boolean) => void
  onPauseListening: () => void
  onFinishSpeech: () => void
  onPrepareManualInput?: () => void
  onSubmitManualTranscript?: (raw: string) => void
  onRunSample: () => void
  onSkipSampleAudio: () => void
  onAdvanceToB: () => void
  onStartRepair: () => void
  onResumeAfterRepair: () => void
  onNurseHelp: () => void
  onRequestExit: () => void
  onUseEvaluatorExit: () => void
  onGoHome: () => void
}) {
  const [detailsOpen, setDetailsOpen] = useState(false)
  const detailsTriggerRef = useRef<HTMLButtonElement | null>(null)
  const [fallbackDraft, setFallbackDraft] = useState("")
  const [micStartNonce, setMicStartNonce] = useState(0)
  useReportShellFrame("F4")

  const onStartListening = (append = false) => {
    setMicStartNonce(n => n + 1)
    onStartListeningProp(append)
  }

  const template = state.template!
  const isPatient = state.viewRole === "PATIENT"
  const isJudge = state.mode === "EVALUATOR" || state.originMode === "EVALUATOR"
  const lastTurn = [...state.turns].reverse().find(t => t.input.stage === "A") ?? null
  const lastRepair = state.repairs[state.repairs.length - 1] ?? null
  const repairHint =
    state.voiceState === "a_review" && lastTurn && state.acceptedA === null
      ? getStageARepairHint(lastTurn.result, template)
      : null

  const handleDetailsChange = (open: boolean) => {
    setDetailsOpen(open)
    if (!open) requestAnimationFrame(() => detailsTriggerRef.current?.focus())
  }

  const combinedLiveFinals = [state.pausedSegments.join(" "), liveFinals].filter(Boolean).join(" ").trim()
  const hasAnyLiveInput = combinedLiveFinals.length > 0 || state.voiceState === "a_listening"

  useEffect(() => {
    if (state.captureError) {
      setFallbackDraft(prev => {
        if (combinedLiveFinals.length > 0 && (!prev.trim() || combinedLiveFinals.startsWith(prev.trim()))) {
          return combinedLiveFinals
        }
        return prev || combinedLiveFinals
      })
    } else if (state.pausedSegments.length === 0 && !liveFinals) {
      setFallbackDraft("")
    }
  }, [state.captureError, combinedLiveFinals, state.pausedSegments.length, liveFinals])

  const outcomeBanner =
    lastTurn && state.voiceState === "a_review"
      ? lastTurn.result.outcome === "READY" || lastTurn.result.outcome === "GREEN"
        ? {
          rail: "border-l-[#0E3AD9]",
          statusRail: "border-l-[#059669]",
          statusText: "Answer checked — Passed. Continue to the next step.",
          title: "3 of 3 matched — scenario question next",
        }
        : lastTurn.result.outcome === "RED"
          ? {
            rail: "border-l-[#DC2626]",
            statusRail: "border-l-[#DC2626]",
            statusText:
              "Answer checked (0/3) — Ask the patient to explain dose & timing in their own words, or tap Nurse help.",
            title: "Acknowledgment only (0 of 3) — please explain the card in your own words",
          }
          : lastTurn.result.outcome === "UNCLEAR"
            ? {
              rail: "border-l-[#D97706]",
              statusRail: "border-l-[#D97706]",
              statusText:
                "Answer checked — Needs repair. Review the gap below, tap Bolna shuru karein to retry, or tap Nurse help.",
              title: "Signal unclear — no reliable final answer",
            }
            : {
              rail: "border-l-[#D97706]",
              statusRail: "border-l-[#D97706]",
              statusText:
                "Answer checked — Needs repair. Review the gap below, tap Bolna shuru karein to retry, or tap Nurse help.",
              title: "Needs repair before moving on",
            }
      : null

  return (
    <main
      data-frame="F4"
      data-voice-state={state.voiceState}
      className="elder-surface flex min-h-dvh flex-col justify-between px-[var(--surface-gutter)] py-6 sm:py-8"
    >
      <header className="mx-auto flex w-full max-w-[1080px] flex-wrap items-center justify-between gap-4 border-b border-[#FFFFFF]/20 pb-4">
        <div className="flex flex-wrap items-center gap-3">
          <VoiceInstrument
            voiceState={state.voiceState}
            markerRadius={6}
            className="size-[72px] shrink-0 min-[960px]:hidden"
          />
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex size-4 rounded-full bg-[#FFE066]" aria-hidden="true" />
            <p aria-current="step" className="font-semibold text-[#FFE066]">
              Step 1 of 2 · Teach-back
            </p>
            <span className="inline-flex items-center gap-2 rounded-[var(--control-radius)] border border-[#FFE066]/60 px-3 py-1 font-semibold text-[#FFE066]">
              {state.mode === "LIVE" && <Mic className="size-5" aria-hidden="true" />}
              <span>{state.mode === "LIVE" ? "LIVE MIC" : "SCRIPTED DEMO"}</span>
            </span>
            {state.speaker && (
              <span className="inline-flex items-center rounded-[var(--control-radius)] border border-[#FFFFFF]/45 px-3 py-1 font-semibold text-[#FFFFFF]">
                {state.speaker}
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {isPatient ? (
            <Button
              type="button"
              variant="ghost"
              aria-label={isHomePracticeLink ? "Exit home practice" : "Return to Nurse Desk"}
              onClick={onRequestExit}
              className="min-h-12 rounded-[var(--control-radius)] px-3 text-sm font-semibold text-[#FFFFFF]/90 hover:bg-[#FFFFFF]/15 hover:text-[#FFFFFF]"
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
            <>
              <Button
                type="button"
                variant="outline"
                onClick={onRequestExit}
                className="min-h-12 rounded-[var(--control-radius)] border-[#FFFFFF]/70 bg-transparent px-5 font-semibold text-[#FFFFFF] hover:bg-[#FFFFFF]/15 hover:text-[#FFFFFF]"
              >
                Choose another card
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={onGoHome}
                className="min-h-12 rounded-[var(--control-radius)] border-[#FFFFFF]/55 bg-transparent px-4 font-semibold text-[#FFFFFF]/90 hover:bg-[#FFFFFF]/15 hover:text-[#FFFFFF]"
              >
                <Home className="size-4" aria-hidden="true" />
                <span>Home</span>
              </Button>
            </>
          )}
        </div>
      </header>

      {/* Quiet Navy bedside field <=1080px, 8/4 grid >=960px, single quiet .045 inset */}
      <div className="mx-auto my-auto grid w-full max-w-[1080px] grid-cols-1 items-center gap-8 py-8 min-[960px]:grid-cols-12 min-[960px]:gap-10">
        <div className="bedside-inset min-w-0 space-y-6 p-6 sm:p-8 min-[960px]:col-span-8">
          <h1
            ref={headingRef}
            tabIndex={-1}
            lang="hi-IN"
            className="text-[clamp(1.625rem,2.4vw,2.25rem)] font-bold leading-[1.2] tracking-[-0.025em] text-[#FFFFFF] outline-none"
          >
            Apne shabdon mein batayein
          </h1>

          {state.voiceState === "a_repair" && lastRepair && (
            <section className="space-y-6 border-l-4 border-[#FFE066] pl-5">
              <p className="font-bold text-[#FFE066]">Nurse repair guidance</p>
              {lastTurn && (
                <div className="rounded-[var(--control-radius)] border border-[#D8E2EF] border-l-4 border-l-[#D97706] bg-[#FFFFFF] p-5 text-[#07164D]">
                  <p className="mb-2 font-bold text-[#07164D]">Heard earlier:</p>
                  <HighlightedTranscript raw={lastTurn.input.raw} evidence={lastTurn.result.evidence} />
                </div>
              )}
              <p lang="hi-IN" className="elder-prompt text-[#FFFFFF]">
                {lastRepair.prompt}
              </p>
              <div className="pt-2">
                <Button
                  type="button"
                  onClick={onResumeAfterRepair}
                  className="elder-action elder-cta rounded-[var(--control-radius)] px-8 py-4 font-bold"
                >
                  Phir se batayein
                </Button>
              </div>
            </section>
          )}

          {(state.voiceState === "a_ready" || state.voiceState === "a_listening") && (
            <section className="space-y-6">
              <p lang="hi-IN" className="elder-prompt text-[#FFFFFF]">
                {template.teachPrompt}
              </p>

              {state.mode === "LIVE" ? (
                <div className="space-y-5">
                  {state.voiceState === "a_listening" && (
                    <div role="status" className="border-l-4 border-[#FFE066] pl-5">
                      <p className="font-bold text-[#FFE066]">Sun rahe hain</p>
                      {state.quietWarning && (
                        <p className="mt-2 text-[#FFFFFF]">
                          Aap aaram se boliye. Take more time, or tap Nurse help below.
                        </p>
                      )}
                      <p lang="hi-IN" className="mt-3 select-text text-[#FFFFFF]">
                        {[combinedLiveFinals, liveInterim].filter(Boolean).join(" ") || "…"}
                      </p>
                    </div>
                  )}

                  {state.voiceState === "a_ready" && state.pausedSegments.length > 0 && (
                    <div role="status" className="border-l-4 border-[#FFFFFF]/55 pl-5">
                      <p className="font-semibold text-[#FFE066]">Aap aaram se boliye</p>
                      <p lang="hi-IN" className="mt-2 select-text text-[#FFFFFF]">
                        {state.pausedSegments.join(" ")}
                      </p>
                    </div>
                  )}

                  {state.captureError && (
                    <div
                      role="alert"
                      className="space-y-4 rounded-[var(--control-radius)] border border-[#D8E2EF] border-l-4 border-l-[#DC2626] bg-[#FFFFFF] p-5 text-[#07164D]"
                    >
                      <p className="font-bold">{state.captureError}</p>
                      {onSubmitManualTranscript && (
                        <div className="space-y-2.5">
                          <label
                            htmlFor="f4-fallback-transcript"
                            className="block text-sm font-semibold text-[#07164D]"
                          >
                            Live mic unavailable — dictate here with Wispr Flow or type
                          </label>
                          <textarea
                            id="f4-fallback-transcript"
                            aria-label="Fallback spoken transcript (Wispr Flow or manual)"
                            lang="hi-IN"
                            rows={2}
                            maxLength={2000}
                            value={fallbackDraft}
                            onChange={e => setFallbackDraft(e.target.value)}
                            className="min-h-20 w-full rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#FFFFFF] px-3 py-2 text-base text-[#07164D] focus-visible:outline-[3px] focus-visible:outline-[#0E3AD9] focus-visible:outline-offset-2"
                          />
                        </div>
                      )}
                      <div className="flex flex-wrap gap-3">
                        {onSubmitManualTranscript && (
                          <Button
                            type="button"
                            disabled={!fallbackDraft.trim()}
                            onClick={() => onSubmitManualTranscript(fallbackDraft)}
                            className="primary-action min-h-12 rounded-[var(--control-radius)] px-5 font-bold"
                          >
                            Submit transcript
                          </Button>
                        )}
                        <Button
                          type="button"
                          onClick={() => onStartListening(false)}
                          className="min-h-12 rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#FFFFFF] px-5 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                        >
                          Try again
                        </Button>
                        {isJudge && (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={onUseEvaluatorExit}
                            className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-5 font-semibold text-[#07164D]"
                          >
                            Use evaluator
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          onClick={onNurseHelp}
                          className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-5 font-semibold text-[#07164D]"
                        >
                          Nurse help
                        </Button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-4 pt-2">
                    {state.voiceState === "a_ready" && state.pausedSegments.length === 0 && (
                      <Button
                        type="button"
                        disabled={state.activePromptPlayback}
                        onClick={() => onStartListening(false)}
                        className="elder-action elder-cta rounded-[var(--control-radius)] px-8 py-4 font-bold"
                      >
                        <Mic className="size-6" aria-hidden="true" />
                        <span>Bolna shuru karein</span>
                      </Button>
                    )}

                    {state.voiceState === "a_ready" && state.pausedSegments.length > 0 && (
                      <Button
                        type="button"
                        disabled={state.activePromptPlayback}
                        onClick={() => onStartListening(true)}
                        className="min-h-[64px] rounded-[var(--control-radius)] border border-[#FFFFFF]/75 bg-transparent px-6 py-4 font-bold text-[#FFFFFF] hover:bg-[#FFFFFF]/15"
                      >
                        <Mic className="size-5" aria-hidden="true" />
                        <span>Aur bolna hai</span>
                      </Button>
                    )}

                    {state.voiceState === "a_listening" && (
                      <Button
                        type="button"
                        onClick={onPauseListening}
                        className="min-h-[64px] rounded-[var(--control-radius)] border border-[#FFFFFF]/75 bg-transparent px-6 py-4 font-bold text-[#FFFFFF] hover:bg-[#FFFFFF]/15"
                      >
                        <Square className="size-5" aria-hidden="true" />
                        <span>Rokein</span>
                      </Button>
                    )}

                    {hasAnyLiveInput && (
                      <>
                        <Button
                          type="button"
                          onClick={onFinishSpeech}
                          aria-describedby="f4-submit-action-desc"
                          className="elder-action elder-cta rounded-[var(--control-radius)] px-8 py-4 font-bold"
                        >
                          Jawab poora
                          <span aria-hidden="true"> · Check answer</span>
                        </Button>
                        <span id="f4-submit-action-desc" className="sr-only">
                          Check answer
                        </span>
                      </>
                    )}

                    {hasLocalVoice &&
                      (state.activePromptPlayback ? (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={onStopPrompt}
                          className="min-h-[64px] rounded-[var(--control-radius)] border-[#FFFFFF]/75 bg-transparent px-6 py-4 text-[#FFFFFF] hover:bg-[#FFFFFF]/15 hover:text-[#FFFFFF]"
                        >
                          <VolumeX className="size-5" aria-hidden="true" />
                          <span>Awaaz rokein</span>
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={
                            state.voiceState === "a_listening" ||
                            state.pendingSubmissionToken !== null
                          }
                          onClick={() => onSpeakPrompt(template.teachPrompt)}
                          className="min-h-[64px] rounded-[var(--control-radius)] border-[#FFFFFF]/75 bg-transparent px-6 py-4 text-[#FFFFFF] hover:bg-[#FFFFFF]/15 hover:text-[#FFFFFF]"
                        >
                          <Volume2 className="size-5" aria-hidden="true" />
                          <span>Sawaal sunein</span>
                        </Button>
                      ))}
                  </div>
                  {onSubmitManualTranscript && (
                    <WisprDictationPanel
                      textareaId="f4-fallback-transcript"
                      visible={
                        state.mode === "LIVE" &&
                        state.acceptedA === null &&
                        !state.captureError &&
                        (state.voiceState === "a_ready" || state.voiceState === "a_listening")
                      }
                      isListening={state.voiceState === "a_listening"}
                      scopeKey={`${state.sessionId}:${state.template?.templateId ?? ""}:${state.revision}`}
                      micStartNonce={micStartNonce}
                      disabled={state.pendingSubmissionToken !== null}
                      onPrepareManualInput={onPrepareManualInput}
                      onSubmitTranscript={onSubmitManualTranscript}
                    />
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap gap-4 pt-2">
                  {isSubmittingSampleAudio ? (
                    <Button
                      type="button"
                      onClick={onSkipSampleAudio}
                      className="elder-action elder-cta rounded-[var(--control-radius)] px-8 py-4 font-bold"
                    >
                      Skip audio
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      onClick={onRunSample}
                      className="elder-action elder-cta rounded-[var(--control-radius)] px-8 py-4 font-bold"
                    >
                      Run sample answer
                    </Button>
                  )}
                </div>
              )}
            </section>
          )}

          {state.voiceState === "a_review" && lastTurn && outcomeBanner && (
            <section className="space-y-6">
              <div
                role="status"
                aria-live="polite"
                className={`rounded-[var(--control-radius)] border border-[#D8E2EF] border-l-4 ${outcomeBanner.statusRail} bg-[#EEF4FF] px-5 py-3 font-semibold text-[#07164D]`}
              >
                {outcomeBanner.statusText}
              </div>

              <div
                className={`rounded-[var(--control-radius)] border border-[#D8E2EF] border-l-4 ${outcomeBanner.rail} bg-[#FFFFFF] p-6 text-[#07164D]`}
              >
                <p className="font-bold text-[#07164D]">{outcomeBanner.title}</p>
                <div className="mt-4">
                  <HighlightedTranscript raw={lastTurn.input.raw} evidence={lastTurn.result.evidence} />
                </div>
                {repairHint && (
                  <div
                    data-repair-hint="stage-a"
                    className="mt-4 space-y-2 border-t border-[#D8E2EF] pt-3"
                  >
                    {repairHint.fixLine && (
                      <p
                        lang="hi-IN"
                        className="border-l-4 border-[#DC2626] pl-3 font-semibold text-[#07164D]"
                      >
                        {repairHint.fixLine}
                      </p>
                    )}
                    {repairHint.missingLine && (
                      <p
                        lang="hi-IN"
                        className="border-l-4 border-[#D97706] pl-3 font-semibold text-[#07164D]"
                      >
                        {repairHint.missingLine}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4">
                {state.acceptedA !== null ? (
                  <Button
                    type="button"
                    onClick={onAdvanceToB}
                    className="elder-action elder-cta rounded-[var(--control-radius)] px-8 py-4 font-bold"
                  >
                    <span>Agla sawaal</span>
                    <ArrowRight className="size-6" aria-hidden="true" />
                  </Button>
                ) : (
                  state.repairCycles < MAX_REPAIR_CYCLES && (
                    <Button
                      type="button"
                      onClick={onStartRepair}
                      className="elder-action elder-cta rounded-[var(--control-radius)] px-8 py-4 font-bold"
                    >
                      Dobara samjhaayein
                    </Button>
                  )
                )}

                {!isPatient && (
                  <Button
                    ref={detailsTriggerRef}
                    type="button"
                    variant="outline"
                    onClick={() => setDetailsOpen(true)}
                    className="min-h-[64px] rounded-[var(--control-radius)] border-[#FFFFFF]/75 bg-transparent px-6 font-semibold text-[#FFFFFF] hover:bg-[#FFFFFF]/15 hover:text-[#FFFFFF]"
                  >
                    Nurse details
                  </Button>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Desktop 4-col instrument reflects actual state */}
        <div className="hidden min-[960px]:col-span-4 min-[960px]:flex min-[960px]:items-center min-[960px]:justify-center">
          <VoiceInstrument voiceState={state.voiceState} className="size-[208px]" />
        </div>
      </div>

      {!state.captureError && (
        <footer className="action-row mx-auto flex w-full max-w-[1080px] flex-wrap items-center justify-between gap-4 border-t border-[#FFFFFF]/20 pt-5">
          <Button
            type="button"
            variant="outline"
            onClick={onNurseHelp}
            className="min-h-12 rounded-[var(--control-radius)] border-[#FFFFFF]/75 bg-transparent px-5 font-semibold text-[#FFFFFF] hover:bg-[#FFFFFF]/15 hover:text-[#FFFFFF]"
          >
            <LifeBuoy className="size-5" aria-hidden="true" />
            <span>Nurse help</span>
          </Button>
        </footer>
      )}

      {!isPatient && (
        <NurseDetailsDialog
          open={detailsOpen}
          onOpenChange={handleDetailsChange}
          template={template}
          turn={lastTurn}
          showTechnicalEvidence={isJudge}
        />
      )}
    </main>
  )
}
