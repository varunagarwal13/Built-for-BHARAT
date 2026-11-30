import { useEffect, useState } from "react"
import { Download, FileText, Link2, Plus, Trash2 } from "lucide-react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { ReceiptKind, SessionRecord, Template, TemplateId, Turn } from "../domain/contracts"
import { getLocalIsoDate } from "../domain/machine"
import { SEED } from "../domain/parser"
import { buildPatientShareUrl } from "../lib/patientShareLink"
import {
  buildDictionaryCsv,
  buildDictionaryTxt,
  buildWardShiftAuditCsv,
  buildWisprFlowImportCsv,
  defaultDb,
  deleteWardCase,
  listSavedReceipts,
  listWardCases,
  triggerBlobDownload,
  upsertWardCase,
  verifyReceiptSync,
  type WardCaseFollowUpStatus,
  type WardCaseRecord,
} from "../storage"
import {
  isCustomOrderConsistentWithProtocol,
  loadSavedCustomCardsWithStatus,
  resolveSavedCustomTemplate,
  type SavedCustomCardEntry,
} from "./CustomCardDialog"
import { LiveSlotDiff, ParserEvidenceStrip, PolitenessMeter } from "./EvidencePanels"

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Fallback to hidden textarea + execCommand for non-clipboard contexts.
    }
  }
  if (typeof document === "undefined" || !document.body) return false
  const textarea = document.createElement("textarea")
  textarea.value = text
  textarea.setAttribute("readonly", "")
  textarea.style.position = "fixed"
  textarea.style.opacity = "0"
  textarea.style.pointerEvents = "none"
  document.body.appendChild(textarea)
  textarea.select()
  try {
    return document.execCommand("copy")
  } catch {
    return false
  } finally {
    document.body.removeChild(textarea)
  }
}

export function formatReceiptKindLabel(kind: ReceiptKind): string {
  if (kind === "LIVE_REHEARSAL") return "Live rehearsal"
  if (kind === "EVALUATOR_DEMO") return "Scripted demo"
  return "Follow-up · comprehension unverified"
}

export function DictionaryDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [downloadNote, setDownloadNote] = useState<string | null>(null)

  const handleCsv = () => {
    const csv = buildDictionaryCsv(SEED.lexicon)
    triggerBlobDownload(new Blob([csv], { type: "text/csv;charset=utf-8" }), "wispr-medical-dictionary-d1.csv")
    setDownloadNote("Downloaded 60-entry 4-column reference CSV with Hindi and doctor aliases.")
  }

  const handleWisprFlowImportCsv = () => {
    const csv = buildWisprFlowImportCsv(SEED.lexicon)
    triggerBlobDownload(new Blob([csv], { type: "text/csv;charset=utf-8" }), "wispr-flow-import.csv")
    setDownloadNote("Downloaded 60-entry headerless 1-column Wispr Flow import CSV.")
  }

  const handleTxt = () => {
    const txt = buildDictionaryTxt(SEED.lexicon)
    triggerBlobDownload(new Blob([txt], { type: "text/plain;charset=utf-8" }), "wispr-medical-dictionary-d1.txt")
    setDownloadNote("Downloaded 60-entry Roman TXT list.")
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[85dvh] overflow-y-auto border-[#D8E2EF] bg-[#FFFFFF] text-[#07164D] sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle className="text-xl font-bold text-[#07164D]">
            Wispr Flow 60-Word Medical Dictionary (d1)
          </DialogTitle>
          <DialogDescription className="text-sm text-[#07164D]/80">
            Local offline dictionary bundled with this build. Download Wispr Flow import CSV provides the 1-column headerless CSV (wispr-flow-import.csv) for desktop import; Download CSV provides the 4-column reference CSV (id,roman,devanagari,aliases) with Devanagari and doctor aliases on nurse; Download TXT lists the 60 preferred Roman terms.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-3">
          <Button type="button" onClick={handleWisprFlowImportCsv} className="primary-action min-h-12 px-4 font-bold">
            <Download className="size-4" aria-hidden="true" />
            <span>Download Wispr Flow import CSV</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleCsv}
            className="min-h-12 border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
          >
            <Download className="size-4" aria-hidden="true" />
            <span>Download CSV</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleTxt}
            className="min-h-12 border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
          >
            <FileText className="size-4" aria-hidden="true" />
            <span>Download TXT</span>
          </Button>
        </div>

        {downloadNote && (
          <p role="status" className="text-sm font-semibold text-[#0E3AD9]">
            {downloadNote}
          </p>
        )}

        <div className="max-h-72 overflow-auto rounded-[var(--radius-inset)] border border-[#D8E2EF]">
          <table className="min-w-[560px] w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-[#EEF4FF] text-[#07164D]">
              <tr>
                <th className="whitespace-nowrap border-b border-[#D8E2EF] px-2.5 py-2 font-bold">ID</th>
                <th className="whitespace-nowrap border-b border-[#D8E2EF] px-2.5 py-2 font-bold">Roman</th>
                <th className="whitespace-nowrap border-b border-[#D8E2EF] px-2.5 py-2 font-bold">Devanagari</th>
                <th className="border-b border-[#D8E2EF] px-2.5 py-2 font-bold">Aliases</th>
              </tr>
            </thead>
            <tbody>
              {SEED.lexicon.map(entry => (
                <tr key={entry.id} className="border-b border-[#D8E2EF] last:border-b-0">
                  <td className="evidence whitespace-nowrap align-top px-2.5 py-1.5 font-semibold">
                    {entry.id}
                  </td>
                  <td className="whitespace-nowrap align-top px-2.5 py-1.5">{entry.roman}</td>
                  <td lang="hi-IN" className="whitespace-nowrap align-top px-2.5 py-1.5">
                    {entry.devanagari}
                  </td>
                  <td lang="hi-IN" className="align-top px-2.5 py-1.5 text-[#07164D]/80">
                    {entry.aliases.join(" | ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="min-h-12 border-[#D8E2EF] bg-[#FFFFFF] px-5 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

type ReceiptFilter = "ALL" | "NEEDS_FOLLOW_UP" | "VERIFIED"

function formatCaseContextLine(rec: SessionRecord): string {
  const cc = rec?.payload?.caseContext
  if (!cc) return ""
  const datePart =
    cc.admissionDate && cc.dischargeDate
      ? `${cc.admissionDate} → ${cc.dischargeDate}`
      : cc.dischargeDate
        ? `Discharge: ${cc.dischargeDate}`
        : cc.admissionDate
          ? `Admitted: ${cc.admissionDate}`
          : ""
  return [
    cc.bedCaseLabel,
    cc.treatingDoctorDemo,
    datePart || undefined,
    cc.nurseIdDemo ? `Nurse ID: ${cc.nurseIdDemo}` : undefined,
  ]
    .filter(Boolean)
    .join(" · ")
}

export function SavedReceiptsDialog({
  open,
  onOpenChange,
  onSelectReceipt,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSelectReceipt: (sessionId: string) => void
}) {
  const [records, setRecords] = useState<SessionRecord[]>([])
  const [filter, setFilter] = useState<ReceiptFilter>("ALL")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let active = true
    setLoading(true)
    setError(null)
    listSavedReceipts(defaultDb)
      .then(rows => {
        if (active) setRecords(rows)
      })
      .catch(err => {
        if (active) setError(err instanceof Error ? err.message : "Unable to read local receipts")
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [open])

  const annotated = records.map(rec => {
    const integrity = verifyReceiptSync(rec)
    const isNeedsFollowUp =
      !integrity.ok || rec?.kind === "ASSISTED_FOLLOWUP" || rec?.payload?.mode === "ASSISTED"
    const isVerified =
      integrity.ok &&
      (rec.kind === "LIVE_REHEARSAL" || rec.kind === "EVALUATOR_DEMO") &&
      rec.payload?.review?.checkedAnswers === true
    return { rec, integrity, isNeedsFollowUp, isVerified }
  })

  const allCount = annotated.length
  const followUpCount = annotated.filter(item => item.isNeedsFollowUp).length
  const verifiedCount = annotated.filter(item => item.isVerified).length
  const visibleRows = annotated.filter(item => {
    if (filter === "NEEDS_FOLLOW_UP") return item.isNeedsFollowUp
    if (filter === "VERIFIED") return item.isVerified
    return true
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[85dvh] overflow-y-auto border-[#D8E2EF] bg-[#FFFFFF] text-[#07164D] sm:max-w-xl"
      >
        <DialogHeader>
          <DialogTitle className="text-xl font-bold text-[#07164D]">Saved receipts</DialogTitle>
          <DialogDescription className="text-sm text-[#07164D]/80">
            Records stored locally in this browser’s IndexedDB, newest first.
          </DialogDescription>
        </DialogHeader>

        <div
          role="tablist"
          aria-label="Filter saved receipts"
          className="flex flex-wrap gap-1.5 rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#EEF4FF] p-1"
        >
          {(
            [
              { id: "ALL", label: `All (${allCount})` },
              { id: "NEEDS_FOLLOW_UP", label: `Needs Follow-Up (${followUpCount})` },
              { id: "VERIFIED", label: `Sealed Verified (${verifiedCount})` },
            ] as const
          ).map(tab => {
            const active = filter === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`min-h-11 rounded-[var(--radius-inset)] px-3 py-1.5 text-xs font-semibold transition-colors duration-[140ms] ${active
                  ? "bg-[#0E3AD9] text-[#FFFFFF]"
                  : "bg-[#FFFFFF] text-[#07164D] hover:bg-[#DCE9FC]"
                  }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        {loading && <p className="text-sm text-[#07164D]/80">Loading receipts…</p>}
        {error && (
          <p role="alert" className="border-l-4 border-[#DC2626] bg-[#F8FAFD] p-3 text-sm text-[#07164D]">
            {error}
          </p>
        )}
        {!loading && !error && records.length === 0 && (
          <p className="rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#F8FAFD] p-4 text-sm text-[#07164D]/80">
            No receipts on this device.
          </p>
        )}
        {!loading && !error && records.length > 0 && visibleRows.length === 0 && (
          <p className="rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#F8FAFD] p-4 text-sm text-[#07164D]/80">
            No receipts match this filter.
          </p>
        )}
        {!loading && !error && visibleRows.length > 0 && (
          <ul className="divide-y divide-[#D8E2EF] border-y border-[#D8E2EF]">
            {visibleRows.map(({ rec, integrity }, idx) => {
              const safeId =
                typeof rec?.sessionId === "string" && rec.sessionId.length > 0
                  ? rec.sessionId
                  : `corrupted-${idx}`
              const titleText =
                rec?.payload?.cardSnapshot?.titleEn ??
                rec?.payload?.template?.title ??
                "Corrupted record"
              const speakerText = rec?.payload?.speaker ?? "Unknown speaker"
              const createdLabel =
                typeof rec?.createdAt === "string" && !Number.isNaN(Date.parse(rec.createdAt))
                  ? new Date(rec.createdAt).toLocaleString()
                  : "Invalid timestamp"
              const caseLine = formatCaseContextLine(rec)
              return (
                <li key={`${safeId}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof rec?.sessionId !== "string") return
                      onOpenChange(false)
                      onSelectReceipt(rec.sessionId)
                    }}
                    className={`flex min-h-12 w-full flex-col items-start gap-1 bg-[#FFFFFF] px-3 py-3 text-left text-sm text-[#07164D] hover:bg-[#EEF4FF] ${!integrity.ok ? "border-l-4 border-l-[#DC2626]" : ""
                      }`}
                  >
                    <div className="flex w-full flex-wrap items-center justify-between gap-2 font-semibold">
                      <span className="flex flex-wrap items-center gap-2">
                        <span>
                          {rec?.kind ? formatReceiptKindLabel(rec.kind) : "Corrupted receipt"} ·{" "}
                          {titleText}
                        </span>
                        {!integrity.ok && (
                          <span className="evidence rounded-[var(--radius-inset)] border border-[#DC2626] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-bold text-[#DC2626]">
                            Tampered / Unverifiable
                          </span>
                        )}
                      </span>
                      <span className="evidence text-xs text-[#07164D]/75">…{safeId.slice(-6)}</span>
                    </div>
                    {caseLine && (
                      <div className="w-full break-words text-xs text-[#07164D]/80">{caseLine}</div>
                    )}
                    <div className="flex w-full flex-wrap items-center justify-between gap-2 text-xs text-[#07164D]/80">
                      <span>
                        {speakerText}
                        {rec?.payload?.dischargeType === "LAMA" ? " · LAMA" : ""}
                      </span>
                      <span className="tabular-nums">{createdLabel}</span>
                    </div>
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        <details className="rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#F8FAFD]">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3.5 py-2.5 text-xs font-bold text-[#07164D] hover:bg-[#EEF4FF] [&::-webkit-details-marker]:hidden">
            <span>Tools / Exports</span>
            <span className="font-semibold text-[#07164D]/75">Ward audit CSV</span>
          </summary>
          <div className="border-t border-[#D8E2EF] p-3.5">
            <Button
              type="button"
              variant="outline"
              disabled={loading || records.length === 0}
              onClick={() => {
                const csv = buildWardShiftAuditCsv(records)
                const dateTag = new Date().toISOString().slice(0, 10)
                triggerBlobDownload(
                  new Blob([csv], { type: "text/csv;charset=utf-8" }),
                  `ward-shift-audit-${dateTag}.csv`
                )
              }}
              className="min-h-12 border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
            >
              <Download className="size-4" aria-hidden="true" />
              <span>Export Ward Audit (.csv)</span>
            </Button>
          </div>
        </details>

        <DialogFooter className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="min-h-12 border-[#D8E2EF] bg-[#FFFFFF] px-5 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function ExitDraftDialog({
  open,
  onOpenChange,
  onKeepPracticing,
  onDiscard,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onKeepPracticing: () => void
  onDiscard: () => void
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="border-[#D8E2EF] bg-[#FFFFFF] text-[#07164D]">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-xl font-bold text-[#07164D]">
            Leave current rehearsal?
          </AlertDialogTitle>
          <AlertDialogDescription className="text-sm text-[#07164D]/80">
            Unsaved spoken turns, repairs, and any draft recording will be discarded and audio devices will be released.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-3">
          <AlertDialogCancel
            onClick={onKeepPracticing}
            className="min-h-12 border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
          >
            Keep practicing
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={onDiscard}
            className="min-h-12 bg-[#DC2626] px-4 font-bold text-[#FFFFFF] hover:bg-[#DC2626]/90"
          >
            Discard rehearsal
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function OmitClipDialog({
  open,
  onOpenChange,
  onSelectOmission,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSelectOmission: (disposition: "DECLINED" | "DEVICE_UNAVAILABLE") => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="border-[#D8E2EF] bg-[#FFFFFF] text-[max(1.375rem,22px)] leading-[1.5] text-[#07164D] sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle className="text-[max(1.5rem,24px)] font-bold text-[#07164D]">
            Continue without audio reminder?
          </DialogTitle>
          <DialogDescription className="text-[max(1.375rem,22px)] leading-[1.45] text-[#07164D]">
            Choose why no five-second reminder clip is attached before moving to nurse review.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <Button
            type="button"
            onClick={() => onSelectOmission("DECLINED")}
            className="primary-action min-h-[56px] w-full justify-start px-5 text-[max(1.375rem,22px)] font-bold"
          >
            Decline recording
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => onSelectOmission("DEVICE_UNAVAILABLE")}
            className="min-h-[56px] w-full justify-start border-[#D8E2EF] bg-[#FFFFFF] px-5 text-[max(1.375rem,22px)] font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
          >
            Device unavailable
          </Button>
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="min-h-[52px] border-[#D8E2EF] bg-[#FFFFFF] px-5 text-[max(1.375rem,22px)] font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
          >
            Go back
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function NurseDetailsDialog({
  open,
  onOpenChange,
  template,
  turn,
  showTechnicalEvidence = false,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  template: Template
  turn: Turn | null
  showTechnicalEvidence?: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[85dvh] overflow-y-auto border-[#D8E2EF] bg-[#FFFFFF] text-[#07164D] sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle className="text-xl font-bold text-[#07164D]">
            Nurse details · Turn #{turn?.seq ?? "—"}
          </DialogTitle>
          <DialogDescription className="text-sm text-[#07164D]/80">
            Read-only breakdown of the last submitted final answer.
          </DialogDescription>
        </DialogHeader>

        {turn ? (
          <div className="space-y-4">
            <div className="border-l-[3px] border-[#0E3AD9] bg-[#F8FAFD] p-3.5 text-sm">
              <div className="mb-1 text-xs font-semibold text-[#07164D]/75">Heard final response</div>
              <p lang="hi-IN" className="evidence text-[#07164D]">
                {turn.input.raw || "(No final text)"}
              </p>
            </div>
            <LiveSlotDiff
              template={template}
              result={turn.result}
              raw={turn.input.raw}
              stage={turn.input.stage}
              showTechnicalEvidence={showTechnicalEvidence}
            />
            <PolitenessMeter result={turn.result} raw={turn.input.raw} />
            {showTechnicalEvidence && (
              <ParserEvidenceStrip template={template} raw={turn.input.raw} result={turn.result} />
            )}
          </div>
        ) : (
          <p className="text-sm text-[#07164D]/80">No turn submitted yet for this stage.</p>
        )}

        <DialogFooter>
          <Button
            type="button"
            onClick={() => onOpenChange(false)}
            className="primary-action min-h-12 px-5 font-bold"
          >
            Back to practice
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const TEMPLATE_TITLE_MAP: Record<TemplateId, string> = {
  morning_tablet: "Morning tablet",
  eye_drop: "Eye-drop card",
  maternity_label: "Maternity label",
}

function getCaseStatusBadge(status: WardCaseFollowUpStatus): { label: string; className: string } {
  if (status === "CLEARED") {
    return {
      label: "Cleared",
      className: "border-[#059669] bg-[#FFFFFF] text-[#059669]",
    }
  }
  if (status === "NEEDS_FOLLOW_UP") {
    return {
      label: "Needs Follow-Up",
      className: "border-[#D97706] bg-[#FFFFFF] text-[#D97706]",
    }
  }
  return {
    label: "Pending",
    className: "border-[#D8E2EF] bg-[#EEF4FF] text-[#07164D]",
  }
}

const WARD_INPUT_CLASS =
  "min-h-11 w-full rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#FFFFFF] px-3 py-2 text-sm text-[#07164D] placeholder:text-[#07164D]/55 focus-visible:outline-[3px] focus-visible:outline-[#0E3AD9] focus-visible:outline-offset-2"

export function WardCasesDialog({
  open,
  onOpenChange,
  onStartNurseCase,
  onHandToPatient,
  onCasesChanged,
  savedCustomCards = [],
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onStartNurseCase: (wardCase: WardCaseRecord) => void
  onHandToPatient: (wardCase: WardCaseRecord) => void
  onCasesChanged: (cases: WardCaseRecord[]) => void
  savedCustomCards?: ReadonlyArray<SavedCustomCardEntry | { id: string; templateId: TemplateId; title: string }>
}) {
  const [cases, setCases] = useState<WardCaseRecord[]>([])
  const [fallbackMemory, setFallbackMemory] = useState(false)
  const [loading, setLoading] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [linkCopyStatus, setLinkCopyStatus] = useState<{
    caseId: string
    message: string
    isError: boolean
  } | null>(null)
  const [bedCaseLabel, setBedCaseLabel] = useState("")
  const [treatingDoctorDemo, setTreatingDoctorDemo] = useState("")
  const [procedureNote, setProcedureNote] = useState("")
  const [admissionDate, setAdmissionDate] = useState(() => getLocalIsoDate())
  const [dischargeDate, setDischargeDate] = useState(() => getLocalIsoDate())
  const [assignedSelection, setAssignedSelection] = useState<string>("morning_tablet")

  useEffect(() => {
    if (!open) {
      setLinkCopyStatus(null)
      return
    }
    let active = true
    setLoading(true)
    listWardCases()
      .then(res => {
        if (!active) return
        setCases(res.cases)
        setFallbackMemory(res.fallbackMemory)
        onCasesChanged(res.cases)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [open, onCasesChanged])

  const handleSaveCase = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    let resolvedTemplateId: TemplateId = "morning_tablet"
    let assignedCustomCardId: string | undefined
    let assignedCardTitle: string | undefined
    if (assignedSelection.startsWith("custom:")) {
      const targetId = assignedSelection.slice("custom:".length)
      const matched = savedCustomCards.find(c => c.id === targetId)
      if (matched) {
        resolvedTemplateId = matched.templateId
        assignedCustomCardId = matched.id
        assignedCardTitle = matched.title
      }
    } else if (
      assignedSelection === "morning_tablet" ||
      assignedSelection === "eye_drop" ||
      assignedSelection === "maternity_label"
    ) {
      resolvedTemplateId = assignedSelection
    }
    const result = await upsertWardCase({
      bedCaseLabel,
      treatingDoctorDemo,
      procedureNote,
      admissionDate,
      dischargeDate,
      assignedTemplateId: resolvedTemplateId,
      ...(assignedCustomCardId ? { assignedCustomCardId, assignedCardTitle } : {}),
    })
    if (!result.ok) {
      setFormError(result.error)
      return
    }
    const refreshed = await listWardCases()
    setCases(refreshed.cases)
    setFallbackMemory(refreshed.fallbackMemory)
    onCasesChanged(refreshed.cases)
    setBedCaseLabel("")
    setTreatingDoctorDemo("")
    setProcedureNote("")
    setCreateOpen(false)
  }

  const handleDeleteCase = async (caseId: string) => {
    setLinkCopyStatus(null)
    await deleteWardCase(caseId)
    const refreshed = await listWardCases()
    setCases(refreshed.cases)
    setFallbackMemory(refreshed.fallbackMemory)
    onCasesChanged(refreshed.cases)
  }

  const resolveShareTemplateForWardCase = (wardCase: WardCaseRecord): Template => {
    const baseTemplate =
      SEED.templates.find(t => t.templateId === wardCase.assignedTemplateId) ?? SEED.templates[0]
    if (!wardCase.assignedCustomCardId) return baseTemplate
    const latestRead = loadSavedCustomCardsWithStatus()
    const fullFromProp = savedCustomCards.filter(
      (c): c is SavedCustomCardEntry => "order" in c && typeof c.order === "string"
    )
    const cardPool = latestRead.storageAvailable
      ? latestRead.cards
      : latestRead.cards.length > 0
        ? latestRead.cards
        : fullFromProp
    const match =
      cardPool.find(c => c.id === wardCase.assignedCustomCardId) ??
      fullFromProp.find(c => c.id === wardCase.assignedCustomCardId)
    if (!match || match.templateId !== wardCase.assignedTemplateId) {
      return baseTemplate
    }
    const resolved = resolveSavedCustomTemplate(match)
    return isCustomOrderConsistentWithProtocol(resolved) ? resolved : baseTemplate
  }

  const handleCopyPatientLink = async (wardCase: WardCaseRecord) => {
    const origin = typeof window !== "undefined" ? window.location.origin : ""
    const shareTemplate = resolveShareTemplateForWardCase(wardCase)
    const shareUrl = origin ? buildPatientShareUrl(origin, shareTemplate) : null
    if (!shareUrl) {
      setLinkCopyStatus({
        caseId: wardCase.caseId,
        message: "Patient link unavailable for this card.",
        isError: true,
      })
      return
    }
    const copied = await copyTextToClipboard(shareUrl)
    setLinkCopyStatus(
      copied
        ? {
            caseId: wardCase.caseId,
            message: "Patient link copied (no personal info)",
            isError: false,
          }
        : {
            caseId: wardCase.caseId,
            message: "Could not copy patient link. Copy after opening Patient View.",
            isError: true,
          }
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[85dvh] overflow-y-auto border-[#D8E2EF] bg-[#FFFFFF] text-[#07164D] sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle className="text-xl font-bold text-[#07164D]">Ward Cases (Demo)</DialogTitle>
          <DialogDescription className="text-sm text-[#07164D]/80">
            Fictional local demo roster in samajh_ward_cases_v1. Never enter real patient names, phone numbers, or MRNs.
          </DialogDescription>
        </DialogHeader>

        {fallbackMemory && (
          <p role="status" className="border-l-4 border-[#D97706] bg-[#EEF4FF] px-3 py-2 text-xs font-semibold text-[#07164D]">
            IndexedDB unavailable — demo ward cases are stored for this session only.
          </p>
        )}

        <div className="space-y-3 rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#F8FAFD] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#07164D]/85">
              Select a fictional bed case or add a new demo entry.
            </span>
            <Button
              type="button"
              variant="outline"
              aria-expanded={createOpen}
              onClick={() => {
                setFormError(null)
                setCreateOpen(prev => !prev)
              }}
              className="min-h-11 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-3.5 text-xs font-bold text-[#07164D] hover:bg-[#EEF4FF]"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>+ New Fictional Case</span>
            </Button>
          </div>

          {createOpen && (
            <form onSubmit={e => void handleSaveCase(e)} className="space-y-3 border-t border-[#D8E2EF] pt-3">
              {formError && (
                <p role="alert" className="border-l-4 border-[#DC2626] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#DC2626]">
                  {formError}
                </p>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="wc-bed-label" className="text-xs font-bold text-[#07164D]">
                    Bed / Case Label
                  </label>
                  <input
                    id="wc-bed-label"
                    type="text"
                    maxLength={40}
                    aria-label="Bed / Case Label"
                    placeholder="Bed 18 · Demo Case"
                    value={bedCaseLabel}
                    onChange={e => setBedCaseLabel(e.target.value)}
                    className={WARD_INPUT_CLASS}
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="wc-doctor-demo" className="text-xs font-bold text-[#07164D]">
                    Treating Doctor (Demo)
                  </label>
                  <input
                    id="wc-doctor-demo"
                    type="text"
                    maxLength={40}
                    aria-label="Treating Doctor (Demo)"
                    placeholder="Dr. Rao · Unit 1"
                    value={treatingDoctorDemo}
                    onChange={e => setTreatingDoctorDemo(e.target.value)}
                    className={WARD_INPUT_CLASS}
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label htmlFor="wc-procedure-note" className="text-xs font-bold text-[#07164D]">
                    Procedure / Care Note (Optional)
                  </label>
                  <input
                    id="wc-procedure-note"
                    type="text"
                    maxLength={60}
                    aria-label="Procedure / Care Note"
                    placeholder="Oral discharge regimen"
                    value={procedureNote}
                    onChange={e => setProcedureNote(e.target.value)}
                    className={WARD_INPUT_CLASS}
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="wc-admission-date" className="text-xs font-bold text-[#07164D]">
                    Admission Date
                  </label>
                  <input
                    id="wc-admission-date"
                    type="date"
                    aria-label="Admission Date"
                    value={admissionDate}
                    onChange={e => setAdmissionDate(e.target.value)}
                    className={WARD_INPUT_CLASS}
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="wc-discharge-date" className="text-xs font-bold text-[#07164D]">
                    Discharge Date
                  </label>
                  <input
                    id="wc-discharge-date"
                    type="date"
                    aria-label="Discharge Date"
                    value={dischargeDate}
                    onChange={e => setDischargeDate(e.target.value)}
                    className={WARD_INPUT_CLASS}
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label htmlFor="wc-template-id" className="text-xs font-bold text-[#07164D]">
                    Assigned Discharge Card
                  </label>
                  <select
                    id="wc-template-id"
                    aria-label="Assigned Discharge Card"
                    value={assignedSelection}
                    onChange={e => setAssignedSelection(e.target.value)}
                    className={WARD_INPUT_CLASS}
                  >
                    <option value="morning_tablet">Morning tablet</option>
                    <option value="eye_drop">Eye-drop card</option>
                    <option value="maternity_label">Maternity label</option>
                    {savedCustomCards.length > 0 && (
                      <optgroup label="Saved Custom Ward Cards">
                        {savedCustomCards.map(c => (
                          <option key={c.id} value={`custom:${c.id}`}>
                            {c.title}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" className="primary-action min-h-11 px-4 text-xs font-bold">
                  Save Demo Case
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setFormError(null)
                    setCreateOpen(false)
                  }}
                  className="min-h-11 border-[#D8E2EF] bg-[#FFFFFF] px-4 text-xs font-semibold text-[#07164D]"
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </div>

        {loading && <p className="text-sm text-[#07164D]/80">Loading ward cases…</p>}

        {!loading && cases.length === 0 && (
          <p className="rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#F8FAFD] p-4 text-sm text-[#07164D]/80">
            No demo ward cases remaining. Add a new fictional case above.
          </p>
        )}

        {!loading && cases.length > 0 && (
          <ul className="divide-y divide-[#D8E2EF] border-y border-[#D8E2EF]">
            {cases.map(item => {
              const badge = getCaseStatusBadge(item.followUpStatus)
              return (
                <li key={item.caseId} className="space-y-2.5 bg-[#FFFFFF] py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[#07164D]">{item.bedCaseLabel}</span>
                        <span
                          className={`rounded-[var(--radius-inset)] border px-2 py-0.5 text-[11px] font-bold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-[#07164D]/85">
                        {item.treatingDoctorDemo} ·{" "}
                        {item.assignedCardTitle || TEMPLATE_TITLE_MAP[item.assignedTemplateId]}
                      </p>
                      {item.procedureNote && (
                        <p className="text-xs text-[#07164D]/75">{item.procedureNote}</p>
                      )}
                      <p className="tabular-nums text-xs text-[#07164D]/75">
                        {item.admissionDate} → {item.dischargeDate}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      onClick={() => {
                        onOpenChange(false)
                        onHandToPatient(item)
                      }}
                      className="primary-action min-h-11 px-3.5 text-xs font-bold"
                    >
                      Hand to Patient
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        onOpenChange(false)
                        onStartNurseCase(item)
                      }}
                      className="min-h-11 border-[#D8E2EF] bg-[#FFFFFF] px-3.5 text-xs font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                    >
                      Start (Nurse)
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void handleCopyPatientLink(item)}
                      className="min-h-11 border-[#D8E2EF] bg-[#FFFFFF] px-3.5 text-xs font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                    >
                      <Link2 className="size-3.5" aria-hidden="true" />
                      <span>Copy Patient Link</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      aria-label={`Delete ${item.bedCaseLabel}`}
                      onClick={() => void handleDeleteCase(item.caseId)}
                      className="ml-auto min-h-11 min-w-11 border-[#D8E2EF] bg-[#FFFFFF] px-2.5 text-[#07164D]/80 hover:bg-[#EEF4FF] hover:text-[#DC2626]"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                  {linkCopyStatus?.caseId === item.caseId && (
                    <p
                      role={linkCopyStatus.isError ? "alert" : "status"}
                      className={`text-xs font-semibold ${
                        linkCopyStatus.isError ? "text-[#DC2626]" : "text-[#0E3AD9]"
                      }`}
                    >
                      {linkCopyStatus.message}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="min-h-12 border-[#D8E2EF] bg-[#FFFFFF] px-5 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
