import { useEffect, useRef, useState } from "react"
import { ArrowRight, Check, Home, LifeBuoy, Mic, Play, RotateCcw, Square, Volume2, VolumeX } from "lucide-react"
import { Button } from "@/components/ui/button"
import { MAX_REPAIR_CYCLES, type RehearsalState } from "../domain/machine"
import { NurseDetailsDialog, OmitClipDialog } from "./Dialogs"
import { HighlightedTranscript } from "./EvidencePanels"
import { useReportShellFrame } from "./ShellContinuity"
import { VoiceInstrument } from "./VoiceInstrument"
import { WisprDictationPanel } from "./WisprDictationPanel"
import { getReminderCue, getStageBRepairHint } from "../lib/repairHints"

export function Frame5Scenario({
  headingRef,
  state,
  hasLocalVoice,
  isHomePracticeLink = false,
  liveInterim,
  liveFinals,
  isSubmittingSampleAudio,
  countdownSec,
  rmsLevel,
  isPlayingClip,
  onSpeakPrompt,
  onStopPrompt,
  onStartListening: onStartListeningProp,
  onPauseListening,
  onFinishSpeech,
  onPrepareManualInput,
  onSubmitManualTranscript,
  onRunSample,
  onSkipSampleAudio,
  onStartRepair,
  onPrepareReminder,
  onRetryRelease,
  onReviewDemo,
  onRecordFiveSeconds,
  onCancelRecording,
  onPlayClip,
  onStopClip,
  onRetakeClip,
  onUseClip,
  onOmitClip,
  onNurseHelp,
  onRequestExit,
  onUseEvaluatorExit,
}: {
  headingRef: React.RefObject<HTMLHeadingElement | null>
  state: RehearsalState
  hasLocalVoice: boolean
  isHomePracticeLink?: boolean
  liveInterim: string
  liveFinals: string
  isSubmittingSampleAudio: boolean
  countdownSec: number
  rmsLevel: number
  isPlayingClip: boolean
  onSpeakPrompt: (text: string) => void
  onStopPrompt: () => void
  onStartListening: (append: boolean) => void
  onPauseListening: () => void
  onFinishSpeech: () => void
  onPrepareManualInput?: () => void
  onSubmitManualTranscript?: (raw: string) => void
  onRunSample: () => void
  onSkipSampleAudio: () => void
  onStartRepair: () => void
  onPrepareReminder: () => void
  onRetryRelease: () => void
  onReviewDemo: () => void
  onRecordFiveSeconds: () => void
  onCancelRecording: () => void
  onPlayClip: () => void
  onStopClip: () => void
  onRetakeClip: () => void
  onUseClip: () => void
  onOmitClip: (disposition: "DECLINED" | "DEVICE_UNAVAILABLE") => void
  onNurseHelp: () => void
  onRequestExit: () => void
  onUseEvaluatorExit: () => void
}) {
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [omitOpen, setOmitOpen] = useState(false)
  const [fallbackDraft, setFallbackDraft] = useState("")
  const [micStartNonce, setMicStartNonce] = useState(0)
  const detailsTriggerRef = useRef<HTMLButtonElement | null>(null)
  const omitTriggerRef = useRef<HTMLButtonElement | null>(null)
  useReportShellFrame("F5")

  const onStartListening = (append = false) => {
    setMicStartNonce(n => n + 1)
    onStartListeningProp(append)
  }

  const template = state.template!
  const isPatient = state.viewRole === "PATIENT"
  const isJudge = state.mode === "EVALUATOR" || state.originMode === "EVALUATOR"
  const lastTurn = [...state.turns].reverse().find(t => t.input.stage === "B") ?? null
  const repairHint =
    state.voiceState === "b_review" && lastTurn && state.acceptedB === null
      ? getStageBRepairHint(lastTurn.result, template)
      : null
  const combinedLiveFinals = [state.pausedSegments.join(" "), liveFinals].filter(Boolean).join(" ").trim()
  const hasAnyLiveInput = combinedLiveFinals.length > 0 || state.voiceState === "b_listening"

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

  const speakerVoiceLabel =
    state.speaker === "Caregiver Co-Verified" ? "Caregiver's voice" : "Elder's own voice"

  return (
    <main
      data-frame="F5"
      data-voice-state={state.voiceState}
      className="elder-surface flex min-h-dvh flex-col justify-between px-[var(--surface-gutter)] py-6 sm:py-8"
    >
      <header className="mx-auto flex w-full max-w-[1080px] flex-wrap items-center justify-between gap-4 border-b border-[#FFFFFF]/20 pb-4">
        <div className="flex flex-wrap items-center gap-3">
          <VoiceInstrument
            voiceState={state.voiceState}
            rmsLevel={rmsLevel}
            markerRadius={6}
            className="size-[72px] shrink-0 min-[960px]:hidden"
          />
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex size-4 rounded-full bg-[#FFE066]" aria-hidden="true" />
            <p aria-current="step" className="font-semibold text-[#FFE066]">
              Step 2 of 2 · New situation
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
          <Button
            type="button"
            variant="outline"
            onClick={onRequestExit}
            className="min-h-12 rounded-[var(--control-radius)] border-[#FFFFFF]/70 bg-transparent px-5 font-semibold text-[#FFFFFF] hover:bg-[#FFFFFF]/15 hover:text-[#FFFFFF]"
          >
            Choose another card
          </Button>
        )}
      </header>

      {/* Same quiet Navy field & 8/4 position as F4 */}
      <div className="mx-auto my-auto grid w-full max-w-[1080px] grid-cols-1 items-center gap-8 py-8 min-[960px]:grid-cols-12 min-[960px]:gap-10">
        <div className="bedside-inset min-w-0 space-y-6 p-6 sm:p-8 min-[960px]:col-span-8">
          <h1
            ref={headingRef}
            tabIndex={-1}
            lang="hi-IN"
            className="text-[clamp(1.625rem,2.4vw,2.25rem)] font-bold leading-[1.2] tracking-[-0.025em] text-[#FFFFFF] outline-none"
          >
            Ab kya karenge?
          </h1>

          {(state.voiceState === "b_ready" || state.voiceState === "b_listening") && (
            <section className="space-y-6">
              <p lang="hi-IN" className="elder-prompt text-[#FFFFFF]">
                {template.scenario.prompt}
              </p>

              {state.mode === "LIVE" ? (
                <div className="space-y-5">
                  {state.voiceState === "b_listening" && (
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

                  {state.voiceState === "b_ready" && state.pausedSegments.length > 0 && (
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
                            htmlFor="f5-fallback-transcript"
                            className="block text-sm font-semibold text-[#07164D]"
                          >
                            Live mic unavailable — dictate here with Wispr Flow or type
                          </label>
                          <textarea
                            id="f5-fallback-transcript"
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
                    {state.voiceState === "b_ready" && state.pausedSegments.length === 0 && (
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

                    {state.voiceState === "b_ready" && state.pausedSegments.length > 0 && (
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

                    {state.voiceState === "b_listening" && (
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
                      <Button
                        type="button"
                        onClick={onFinishSpeech}
                        className="elder-action elder-cta rounded-[var(--control-radius)] px-8 py-4 font-bold"
                      >
                        Jawab poora
                      </Button>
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
                            state.voiceState === "b_listening" ||
                            state.pendingSubmissionToken !== null
                          }
                          onClick={() => onSpeakPrompt(template.scenario.prompt)}
                          className="min-h-[64px] rounded-[var(--control-radius)] border-[#FFFFFF]/75 bg-transparent px-6 py-4 text-[#FFFFFF] hover:bg-[#FFFFFF]/15 hover:text-[#FFFFFF]"
                        >
                          <Volume2 className="size-5" aria-hidden="true" />
                          <span>Sawaal sunein</span>
                        </Button>
                      ))}
                  </div>
                  {onSubmitManualTranscript && (
                    <WisprDictationPanel
                      textareaId="f5-fallback-transcript"
                      visible={
                        state.mode === "LIVE" &&
                        state.acceptedB === null &&
                        !state.captureError &&
                        (state.voiceState === "b_ready" || state.voiceState === "b_listening")
                      }
                      isListening={state.voiceState === "b_listening"}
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

          {state.voiceState === "b_review" && lastTurn && (
            <section className="space-y-6">
              <div
                className={
                  state.acceptedB !== null
                    ? "rounded-[var(--control-radius)] border border-[#D8E2EF] border-l-4 border-l-[#0E3AD9] bg-[#FFFFFF] p-6 text-[#07164D]"
                    : "rounded-[var(--control-radius)] border border-[#D8E2EF] border-l-4 border-l-[#D97706] bg-[#FFFFFF] p-6 text-[#07164D]"
                }
              >
                <p className="font-bold text-[#07164D]">
                  {state.acceptedB !== null
                    ? "Scenario passed · review pending"
                    : lastTurn.result.outcome === "UNCLEAR"
                      ? "Signal unclear — no reliable final answer"
                      : "Scenario needs another explanation"}
                </p>
                <div className="mt-4">
                  <HighlightedTranscript raw={lastTurn.input.raw} evidence={lastTurn.result.evidence} />
                </div>
                {repairHint && (
                  <div
                    data-repair-hint="stage-b"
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

              {state.acceptedB !== null && state.mode === "EVALUATOR" && (
                <p className="font-semibold text-[#FFE066]">Sample has no personal recording.</p>
              )}

              <div className="flex flex-wrap items-center gap-4">
                {state.acceptedB !== null ? (
                  state.mode === "LIVE" ? (
                    <Button
                      type="button"
                      onClick={onPrepareReminder}
                      className="elder-action elder-cta rounded-[var(--control-radius)] px-8 py-4 font-bold"
                    >
                      <span>Prepare reminder</span>
                      <ArrowRight className="size-6" aria-hidden="true" />
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      onClick={onReviewDemo}
                      className="elder-action elder-cta rounded-[var(--control-radius)] px-8 py-4 font-bold"
                    >
                      <span>Review demo</span>
                      <ArrowRight className="size-6" aria-hidden="true" />
                    </Button>
                  )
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

          {state.voiceState === "mic_release" && (
            <section className="space-y-5">
              <p className="font-bold text-[#FFE066]">Preparing microphone release…</p>
              {state.releaseError && (
                <div
                  role="alert"
                  className="rounded-[var(--control-radius)] border border-[#D8E2EF] border-l-4 border-l-[#DC2626] bg-[#FFFFFF] p-5 text-[#07164D]"
                >
                  {state.releaseError}
                </div>
              )}
              <div className="flex flex-wrap gap-4">
                {state.releaseError && (
                  <Button
                    type="button"
                    onClick={onRetryRelease}
                    className="elder-action elder-cta rounded-[var(--control-radius)] px-8 py-4 font-bold"
                  >
                    Retry release
                  </Button>
                )}
                <Button
                  ref={omitTriggerRef}
                  type="button"
                  variant="outline"
                  onClick={() => setOmitOpen(true)}
                  className="min-h-[64px] rounded-[var(--control-radius)] border-[#FFFFFF]/75 bg-transparent px-6 font-semibold text-[#FFFFFF] hover:bg-[#FFFFFF]/15 hover:text-[#FFFFFF]"
                >
                  Continue without clip
                </Button>
              </div>
            </section>
          )}

          {state.voiceState === "clip_ready" && (
            <section className="space-y-4">
              <p lang="hi-IN" className="elder-prompt text-[#FFFFFF]">
                {template.reminderPrompt}
              </p>
              <p className="text-[#FFFFFF]">
                Save this five-second recording on this device ({speakerVoiceLabel}).
              </p>
              {state.captureError && (
                <div
                  role="alert"
                  className="rounded-[var(--control-radius)] border border-[#D8E2EF] border-l-4 border-l-[#DC2626] bg-[#FFFFFF] p-5 font-semibold text-[#07164D]"
                >
                  {state.captureError}
                </div>
              )}
              <p
                data-reminder-cue="true"
                lang="hi-IN"
                className="border-l-4 border-[#FFE066] pl-4 font-semibold text-[#FFE066]"
              >
                {getReminderCue(template)}
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-1">
                {state.activeRecorderToken !== null ? (
                  <>
                    <span role="status" className="inline-flex min-h-12 items-center font-bold text-[#FFE066]">
                      Preparing microphone
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={onCancelRecording}
                      className="min-h-[64px] rounded-[var(--control-radius)] border-[#FFFFFF]/75 bg-transparent px-6 font-semibold text-[#FFFFFF] hover:bg-[#FFFFFF]/15"
                    >
                      Cancel recording
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      type="button"
                      onClick={onRecordFiveSeconds}
                      className="elder-action elder-cta rounded-[var(--control-radius)] px-8 py-4 font-bold"
                    >
                      <Mic className="size-6" aria-hidden="true" />
                      <span>Record five seconds</span>
                    </Button>
                    <Button
                      ref={omitTriggerRef}
                      type="button"
                      variant="outline"
                      onClick={() => setOmitOpen(true)}
                      className="min-h-[64px] rounded-[var(--control-radius)] border-[#FFFFFF]/75 bg-transparent px-6 font-semibold text-[#FFFFFF] hover:bg-[#FFFFFF]/15 hover:text-[#FFFFFF]"
                    >
                      Continue without clip
                    </Button>
                  </>
                )}
              </div>
            </section>
          )}

          {state.voiceState === "clip_recording" && (
            <section className="space-y-6 border-l-4 border-[#FFE066] pl-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="size-4 rounded-full bg-[#DC2626]" aria-hidden="true" />
                  <p className="font-bold text-[#FFE066]">
                    Recording · {speakerVoiceLabel}
                  </p>
                </div>
                <div className="font-[family-name:var(--font-evidence)] font-bold tabular-nums text-[#FFFFFF]">
                  {countdownSec}s remaining
                </div>
              </div>
              <div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={onCancelRecording}
                  className="min-h-[64px] rounded-[var(--control-radius)] border-[#FFFFFF]/75 bg-transparent px-6 font-semibold text-[#FFFFFF] hover:bg-[#FFFFFF]/15"
                >
                  Cancel recording
                </Button>
              </div>
            </section>
          )}

          {state.voiceState === "clip_encoding" && (
            <section className="space-y-5">
              <p role="status" className="font-bold text-[#FFE066]">
                Saving clip
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={onCancelRecording}
                className="min-h-[64px] rounded-[var(--control-radius)] border-[#FFFFFF]/75 bg-transparent px-6 font-semibold text-[#FFFFFF] hover:bg-[#FFFFFF]/15"
              >
                Cancel recording
              </Button>
            </section>
          )}

          {state.voiceState === "clip_review" && state.draftClip && (
            <section className="space-y-6">
              <p className="font-bold text-[#FFE066]">
                Listen end-to-end before attaching ({speakerVoiceLabel})
              </p>
              <div className="flex flex-wrap items-center gap-4">
                {isPlayingClip ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onStopClip}
                    className="min-h-[64px] rounded-[var(--control-radius)] border-[#FFFFFF]/75 bg-transparent px-6 font-bold text-[#FFFFFF] hover:bg-[#FFFFFF]/15"
                  >
                    <Square className="size-5" aria-hidden="true" />
                    <span>Stop playback</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onPlayClip}
                    className="min-h-[64px] rounded-[var(--control-radius)] border-[#FFFFFF]/75 bg-transparent px-6 font-bold text-[#FFFFFF] hover:bg-[#FFFFFF]/15"
                  >
                    <Play className="size-5" aria-hidden="true" />
                    <span>Play clip</span>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  onClick={onRetakeClip}
                  className="min-h-[64px] rounded-[var(--control-radius)] border-[#FFFFFF]/75 bg-transparent px-6 font-semibold text-[#FFFFFF] hover:bg-[#FFFFFF]/15"
                >
                  <RotateCcw className="size-5" aria-hidden="true" />
                  <span>Record again</span>
                </Button>
                <Button
                  type="button"
                  disabled={!state.clipListenedEndToEnd}
                  onClick={onUseClip}
                  className="elder-action elder-cta rounded-[var(--control-radius)] px-8 py-4 font-bold"
                >
                  <Check className="size-6" aria-hidden="true" />
                  <span>Use this clip</span>
                </Button>
                <Button
                  ref={omitTriggerRef}
                  type="button"
                  variant="outline"
                  onClick={() => setOmitOpen(true)}
                  className="min-h-[64px] rounded-[var(--control-radius)] border-[#FFFFFF]/75 bg-transparent px-6 font-semibold text-[#FFFFFF] hover:bg-[#FFFFFF]/15 hover:text-[#FFFFFF]"
                >
                  Continue without clip
                </Button>
              </div>
            </section>
          )}
        </div>

        <div className="hidden min-[960px]:col-span-4 min-[960px]:flex min-[960px]:items-center min-[960px]:justify-center">
          <VoiceInstrument
            voiceState={state.voiceState}
            rmsLevel={rmsLevel}
            className="size-[208px]"
          />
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
          onOpenChange={open => {
            setDetailsOpen(open)
            if (!open) requestAnimationFrame(() => detailsTriggerRef.current?.focus())
          }}
          template={template}
          turn={lastTurn}
          showTechnicalEvidence={isJudge}
        />
      )}

      <OmitClipDialog
        open={omitOpen}
        onOpenChange={open => {
          setOmitOpen(open)
          if (!open) requestAnimationFrame(() => omitTriggerRef.current?.focus())
        }}
        onSelectOmission={disp => {
          setOmitOpen(false)
          onOmitClip(disp)
        }}
      />
    </main>
  )
}
