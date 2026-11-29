import { useEffect, useState } from "react"
import { Download, FileText } from "lucide-react"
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
import type { ReceiptKind, SessionRecord, Template, Turn } from "../domain/contracts"
import { SEED } from "../domain/parser"
import {
  buildDictionaryCsv,
  buildDictionaryTxt,
  buildWardShiftAuditCsv,
  buildWisprFlowImportCsv,
  defaultDb,
  listSavedReceipts,
  triggerBlobDownload,
  verifyReceiptSync,
} from "../storage"
import { LiveSlotDiff, ParserEvidenceStrip, PolitenessMeter } from "./EvidencePanels"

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
          <Button type="button" onClick={handleCsv} className="primary-action min-h-12 px-4 font-bold">
            <Download className="size-4" aria-hidden="true" />
            <span>Download CSV</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleWisprFlowImportCsv}
            className="min-h-12 border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
          >
            <Download className="size-4" aria-hidden="true" />
            <span>Download Wispr Flow import CSV</span>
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
        {!loading && !error && records.length > 0 && (
          <ul className="divide-y divide-[#D8E2EF] border-y border-[#D8E2EF]">
            {records.map((rec, idx) => {
              const integrity = verifyReceiptSync(rec)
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
              return (
                <li key={`${safeId}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof rec?.sessionId !== "string") return
                      onOpenChange(false)
                      onSelectReceipt(rec.sessionId)
                    }}
                    className={`flex min-h-12 w-full flex-col items-start gap-1 bg-[#FFFFFF] px-3 py-3 text-left text-sm text-[#07164D] hover:bg-[#EEF4FF] ${
                      !integrity.ok ? "border-l-4 border-l-[#DC2626]" : ""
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

        <DialogFooter className="flex flex-wrap items-center justify-between gap-2 sm:justify-between">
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
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  template: Template
  turn: Turn | null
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
            />
            <PolitenessMeter result={turn.result} raw={turn.input.raw} />
            <ParserEvidenceStrip template={template} raw={turn.input.raw} result={turn.result} />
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
