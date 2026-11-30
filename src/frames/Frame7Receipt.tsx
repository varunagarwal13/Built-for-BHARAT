import { useEffect, useRef, useState } from "react"
import { AlertTriangle, CheckCircle2, Download, Eye, Home, Link2, Play, RefreshCw, ShieldAlert, Square } from "lucide-react"
import { motion, useReducedMotion } from "motion/react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { RehearsalState } from "../domain/machine"
import { canExportFamilyCard, getFamilyCardFilename, renderFamilyCardBlob } from "../lib/dischargeCardCanvas"
import { buildPatientShareUrl } from "../lib/patientShareLink"
import { getReceiptFilename, getWavFilename, serializeReceiptJson, triggerBlobDownload } from "../storage"
import { ClinicalStepper } from "./ClinicalStepper"
import { copyTextToClipboard, formatReceiptKindLabel } from "./Dialogs"
import { TurnEvidenceCard } from "./EvidencePanels"
import { useReportShellFrame } from "./ShellContinuity"

export function Frame7Receipt({
  headingRef,
  state,
  clinicianTakenOver = false,
  isPlayingReminder,
  storageUnavailable = false,
  onPlayReminder,
  onStopReminder,
  onVerifyAgain,
  onNewRehearsal,
  onGoHome,
}: {
  headingRef: React.RefObject<HTMLHeadingElement | null>
  state: RehearsalState
  clinicianTakenOver?: boolean
  isPlayingReminder: boolean
  storageUnavailable?: boolean
  onPlayReminder: () => void
  onStopReminder: () => void
  onVerifyAgain: () => void
  onNewRehearsal: () => void
  onGoHome: () => void
}) {
  useReportShellFrame("F7")
  const prefersReduced = useReducedMotion()
  const [cardOpen, setCardOpen] = useState(false)
  const [cardPreviewUrl, setCardPreviewUrl] = useState<string | null>(null)
  const [cardBusy, setCardBusy] = useState(false)
  const [cardNote, setCardNote] = useState<string | null>(null)
  const [cardError, setCardError] = useState<string | null>(null)
  const [linkNote, setLinkNote] = useState<string | null>(null)
  const [linkError, setLinkError] = useState<string | null>(null)
  const previewTriggerRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" })
    }
  }, [])

  useEffect(() => {
    return () => {
      if (cardPreviewUrl) URL.revokeObjectURL(cardPreviewUrl)
    }
  }, [cardPreviewUrl])

  const record = state.sealedRecord!
  const payload = record.payload
  const isPatient = state.viewRole === "PATIENT" && !clinicianTakenOver
  const isJudge =
    !isPatient &&
    (state.mode === "EVALUATOR" ||
      state.originMode === "EVALUATOR" ||
      record.kind === "EVALUATOR_DEMO" ||
      payload.presetId !== null)
  const verified = state.verificationStatus === "VERIFIED"
  const unsupported = state.verificationStatus === "UNSUPPORTED"
  const canExportCard = canExportFamilyCard(state.verificationStatus, record)
  const isVerifiedLive = verified && record.kind === "LIVE_REHEARSAL"
  const hasPlayableWav =
    verified &&
    payload.clipDisposition === "ATTACHED" &&
    payload.clip !== null &&
    state.sealedAudio !== null

  useEffect(() => {
    if (!canExportCard) {
      setCardOpen(false)
      setCardNote(null)
    }
  }, [canExportCard, record.sessionId])

  useEffect(() => {
    setLinkNote(null)
    setLinkError(null)
  }, [record.sessionId, verified])

  const shareOrigin = typeof window !== "undefined" ? window.location.origin : ""
  const shareUrl = verified && shareOrigin ? buildPatientShareUrl(shareOrigin, payload.template) : null

  // Single 3px semantic status rail at left; Emerald reserved strictly for verified LIVE_REHEARSAL
  const statusRailColor = !verified
    ? unsupported
      ? "#D97706"
      : "#DC2626"
    : isVerifiedLive
      ? "#059669"
      : record.kind === "ASSISTED_FOLLOWUP"
        ? "#D97706"
        : "#0E3AD9"

  const animateVerifiedRail = verified && !prefersReduced

  const handleDownloadJson = () => {
    const json = serializeReceiptJson(record)
    triggerBlobDownload(
      new Blob([json], { type: "application/json;charset=utf-8" }),
      getReceiptFilename(record)
    )
  }

  const handleDownloadWav = () => {
    if (!hasPlayableWav || !state.sealedAudio) return
    triggerBlobDownload(state.sealedAudio.wav, getWavFilename(record.sessionId))
  }

  const handleDownloadCard = async () => {
    if (!canExportCard || cardBusy) return
    setCardBusy(true)
    setCardError(null)
    try {
      const blob = await renderFamilyCardBlob(record)
      triggerBlobDownload(blob, getFamilyCardFilename(record.sessionId))
      setCardNote("Downloaded 1080×1350 bilingual WhatsApp PNG card.")
    } catch (err) {
      setCardError(err instanceof Error ? err.message : "Could not render family card image.")
    } finally {
      setCardBusy(false)
    }
  }

  const handlePreviewCard = async () => {
    if (!canExportCard || cardBusy) return
    setCardBusy(true)
    setCardError(null)
    try {
      const blob = await renderFamilyCardBlob(record)
      const nextUrl = URL.createObjectURL(blob)
      setCardPreviewUrl(nextUrl)
      setCardOpen(true)
    } catch (err) {
      setCardError(err instanceof Error ? err.message : "Could not render family card preview.")
    } finally {
      setCardBusy(false)
    }
  }

  const handleCardOpenChange = (open: boolean) => {
    setCardOpen(open)
    if (!open) {
      requestAnimationFrame(() => previewTriggerRef.current?.focus())
    }
  }

  const handleCopyPatientLink = async () => {
    setLinkNote(null)
    setLinkError(null)
    if (!verified || !shareUrl) {
      setLinkError("Patient link unavailable for this receipt.")
      return
    }
    const copied = await copyTextToClipboard(shareUrl)
    if (copied) {
      setLinkNote("Patient link copied (no personal info)")
    } else {
      setLinkError("Could not copy patient link. Please copy manually.")
    }
  }

  return (
    <main data-frame="F7" data-voice-state="closed" className="py-6 sm:py-8">
      <div className="nurse-container space-y-6">
        <ClinicalStepper
          activeStep={4}
          actions={
            isPatient ? (
              <Button
                type="button"
                variant="ghost"
                aria-label="Return to Nurse Desk"
                onClick={onNewRehearsal}
                className="min-h-12 rounded-[var(--control-radius)] px-3 text-sm font-semibold text-[#07164D]/80 hover:bg-[#EEF4FF] hover:text-[#07164D]"
              >
                Clinician Exit
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  onClick={onNewRehearsal}
                  className="primary-action min-h-12 rounded-[var(--control-radius)] px-5 font-bold"
                >
                  New rehearsal
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={onGoHome}
                  className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                >
                  <Home className="size-4" aria-hidden="true" />
                  <span>Home</span>
                </Button>
              </>
            )
          }
        />

        {/* One White record, max-width 1000px, real 3px status rail, Frost utility area */}
        <article
          aria-label="Clinical verification record"
          className="surface-sheet relative mx-auto w-full max-w-[1000px] divide-y divide-[#D8E2EF] pl-[3px]"
        >
          {animateVerifiedRail ? (
            <motion.span
              aria-hidden="true"
              data-receipt-rail="animated"
              initial={{ scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-none absolute top-0 bottom-0 left-0 z-10 w-[3px]"
              style={{ backgroundColor: statusRailColor, transformOrigin: "top center" }}
            />
          ) : (
            <span
              aria-hidden="true"
              data-receipt-rail="static"
              className="pointer-events-none absolute top-0 bottom-0 left-0 z-10 w-[3px]"
              style={{ backgroundColor: statusRailColor }}
            />
          )}

          <header className="space-y-4 p-6 sm:p-8">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[#07164D]">
                {!unsupported ? (
                  verified ? (
                    <span className="inline-flex items-center gap-1.5 font-bold text-[#07164D]">
                      <CheckCircle2 className="size-4 text-[#059669]" aria-hidden="true" />
                      <span>Integrity checked</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 font-bold text-[#07164D]">
                      <ShieldAlert className="size-4 text-[#DC2626]" aria-hidden="true" />
                      <span>Integrity check failed</span>
                    </span>
                  )
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-bold text-[#07164D]">
                    <AlertTriangle className="size-4 text-[#D97706]" aria-hidden="true" />
                    <span>Version unsupported</span>
                  </span>
                )}

                <span aria-hidden="true" className="text-[#D8E2EF]">/</span>

                <span className="font-bold text-[#07164D]">
                  {formatReceiptKindLabel(record.kind)}
                </span>

                {record.kind === "ASSISTED_FOLLOWUP" && payload.presetId !== null && (
                  <>
                    <span aria-hidden="true" className="text-[#D8E2EF]">/</span>
                    <span className="border-l-2 border-[#D97706] pl-2 font-bold text-[#07164D]">
                      Scripted origin
                    </span>
                  </>
                )}
              </div>

              {!isPatient && (
                <span className="evidence text-xs font-semibold text-[#07164D]/85">
                  SCHEMA v{payload.schemaVersion}
                </span>
              )}
            </div>

            <div className="relative pb-2">
              <h1 ref={headingRef} tabIndex={-1} className="nurse-h1 text-[#07164D] outline-none">
                Teach-back receipt
              </h1>
              <span
                aria-hidden="true"
                className="nurse-heading-rule pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] bg-[#07164D]"
              />
            </div>

            {!verified && state.verificationReason && (
              <div
                role="alert"
                className="border-l-4 border-[#DC2626] bg-[#EEF4FF] px-4 py-3 text-sm font-semibold text-[#07164D]"
              >
                {state.verificationReason}
                {!isPatient ? " — Download the original envelope below for inspection." : ""}
              </div>
            )}
          </header>

          <div className="space-y-6 p-6 sm:p-8">
            <dl className="grid grid-cols-1 gap-4 text-xs text-[#07164D] sm:grid-cols-3">
              <div>
                <dt className="font-semibold text-[#07164D]/85">Observed speaker</dt>
                <dd className="mt-1 text-sm font-bold text-[#07164D]">{payload.speaker}</dd>
              </div>
              <div>
                <dt className="font-semibold text-[#07164D]/85">Template</dt>
                <dd className="mt-1 text-sm font-bold text-[#07164D]">
                  {isJudge ? `${payload.template.title} (v${payload.template.version})` : payload.template.title}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-[#07164D]/85">Sealed timestamp (UTC)</dt>
                <dd className="evidence mt-1 select-all text-xs font-semibold text-[#07164D]">
                  {payload.createdAt}
                </dd>
              </div>
            </dl>

            {/* Primary family card and reminder playback controls immediately below receipt summary */}
            <div className="space-y-3 rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#EEF4FF]/60 p-4 sm:p-5">
              <div className="flex flex-wrap gap-3">
                {canExportCard && (
                  <>
                    <Button
                      ref={previewTriggerRef}
                      type="button"
                      variant="outline"
                      disabled={cardBusy}
                      onClick={() => void handlePreviewCard()}
                      className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                    >
                      <Eye className="size-4" aria-hidden="true" />
                      <span>Preview family card</span>
                    </Button>
                    <Button
                      type="button"
                      disabled={cardBusy}
                      onClick={() => void handleDownloadCard()}
                      className="primary-action min-h-12 rounded-[var(--control-radius)] px-4 font-bold"
                    >
                      <Download className="size-4" aria-hidden="true" />
                      <span>Download family card</span>
                    </Button>
                  </>
                )}

                {hasPlayableWav &&
                  (isPlayingReminder ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={onStopReminder}
                      className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                    >
                      <Square className="size-4" aria-hidden="true" />
                      <span>Stop playback</span>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={onPlayReminder}
                      className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                    >
                      <Play className="size-4" aria-hidden="true" />
                      <span>Play reminder</span>
                    </Button>
                  ))}

                <Button
                  type="button"
                  variant="outline"
                  disabled={!verified || shareUrl === null}
                  onClick={() => void handleCopyPatientLink()}
                  className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF] disabled:opacity-45"
                >
                  <Link2 className="size-4" aria-hidden="true" />
                  <span>Copy Patient Link</span>
                </Button>
              </div>

              {storageUnavailable && (
                <p
                  role="status"
                  className="border-l-4 border-[#D97706] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#07164D]"
                >
                  Local storage unavailable — download JSON/PNG before closing tab.
                </p>
              )}
              {cardNote && (
                <p role="status" className="text-xs font-semibold text-[#0E3AD9]">
                  {cardNote}
                </p>
              )}
              {linkNote && (
                <p role="status" className="text-xs font-semibold text-[#0E3AD9]">
                  {linkNote}
                </p>
              )}
              {cardError && (
                <p role="alert" className="border-l-4 border-[#DC2626] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#07164D]">
                  {cardError}
                </p>
              )}
              {linkError && (
                <p role="alert" className="border-l-4 border-[#DC2626] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#07164D]">
                  {linkError}
                </p>
              )}
            </div>

            {!isPatient && (
              <details className="rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#F8FAFD]">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-bold text-[#07164D] hover:bg-[#EEF4FF] sm:px-5 [&::-webkit-details-marker]:hidden">
                  <span>Tools / Exports</span>
                  <span className="text-xs font-semibold text-[#07164D]/75">
                    Verify integrity, identifiers, JSON &amp; WAV
                  </span>
                </summary>
                <div className="space-y-4 border-t border-[#D8E2EF] p-4 sm:p-5">
                  <div>
                    <div className="text-xs font-semibold text-[#07164D]/85">Session ID</div>
                    <p className="evidence mt-1 select-all text-xs font-semibold text-[#07164D]">
                      {record.sessionId}
                    </p>
                  </div>

                  <div className="border-y border-[#D8E2EF] py-3">
                    <div className="font-[family-name:var(--font-evidence)] text-xs font-semibold uppercase tracking-wider text-[#07164D]/85">
                      Canonical SHA-256 Digest
                    </div>
                    <p className="evidence mt-1.5 select-all text-xs font-normal leading-[1.6] text-[#07164D] sm:text-sm">
                      {record.sha256}
                    </p>
                  </div>

                  <p className="text-xs leading-[1.5] text-[#07164D]/85">
                    Payload integrity verified against local canonical SHA-256 digest only. Shared device without staff authentication or hardware key signing.
                  </p>

                  <div className="flex flex-wrap gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={onVerifyAgain}
                      className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                    >
                      <RefreshCw className="size-4" aria-hidden="true" />
                      <span>Verify again</span>
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleDownloadJson}
                      className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                    >
                      <Download className="size-4" aria-hidden="true" />
                      <span>Download receipt</span>
                    </Button>

                    {hasPlayableWav && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleDownloadWav}
                        className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                      >
                        <Download className="size-4" aria-hidden="true" />
                        <span>Download WAV</span>
                      </Button>
                    )}
                  </div>
                </div>
              </details>
            )}
          </div>

          {!isPatient && !unsupported && payload.turns.length > 0 && (
            <section aria-label="Recorded turns" className="divide-y divide-[#D8E2EF] p-6 sm:p-8">
              {payload.turns.map(turn => (
                <TurnEvidenceCard
                  key={turn.seq}
                  turn={turn}
                  template={payload.template}
                  currentRevision={payload.revision}
                  review={payload.review}
                  receiptKind={record.kind}
                  isAssisted={record.kind === "ASSISTED_FOLLOWUP"}
                  isSealed={verified && record.kind !== "ASSISTED_FOLLOWUP"}
                  showTechnicalEvidence={isJudge}
                />
              ))}
            </section>
          )}
        </article>
      </div>

      <Dialog open={cardOpen} onOpenChange={handleCardOpenChange}>
        <DialogContent
          showCloseButton={false}
          className="max-h-[90dvh] overflow-y-auto border-[#D8E2EF] bg-[#FFFFFF] text-[#07164D] sm:max-w-lg"
        >
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-[#07164D]">
              Family card
            </DialogTitle>
            <DialogDescription className="text-sm text-[#07164D]/85">
              Download this card to share it with your family.
            </DialogDescription>
          </DialogHeader>

          {cardPreviewUrl && (
            <img
              src={cardPreviewUrl}
              alt="Bilingual 1080 by 1350 family discharge summary card"
              className="mx-auto aspect-[4/5] w-full max-w-[360px] border border-[#D8E2EF] bg-[#F8FAFD] object-contain"
            />
          )}

          <DialogFooter className="flex flex-wrap gap-3">
            <Button
              type="button"
              disabled={cardBusy || !canExportCard}
              onClick={() => void handleDownloadCard()}
              className="primary-action min-h-12 rounded-[var(--control-radius)] px-5 font-bold"
            >
              <Download className="size-4" aria-hidden="true" />
              <span>Download PNG</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleCardOpenChange(false)}
              className="min-h-12 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-5 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  )
}
