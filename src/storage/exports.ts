import type { Lexeme, SessionRecord } from "../domain/contracts"
import { SEED } from "../domain/parser"
import { verifyReceiptSync } from "./receipts"

function sanitizeCsvFormulaCell(raw: string): string {
  // Neutralize spreadsheet formula prefixes at cell start and after embedded line breaks before RFC-4180 quoting.
  const lineSafe = raw.replace(/(\r\n|\r|\n)([ \t]*[=+\-@]|\t)/g, "$1'$2")
  if (/^[=+\-@\t\r]/.test(lineSafe) || /^[=+\-@]/.test(lineSafe.trimStart())) {
    return `'${lineSafe}`
  }
  return lineSafe
}

function csvEscape(cell: string): string {
  const safe = sanitizeCsvFormulaCell(cell)
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`
  }
  return safe
}

export interface WardShiftAuditKpis {
  totalDischarges: number
  firstPassGreenPct: number
  politenessCatches: number
  lamaCount: number
  medianElapsedSeconds: number
}

function computeReceiptElapsedSeconds(record: SessionRecord): number {
  const firstTurn = record?.payload?.turns?.[0]
  if (!firstTurn) return 0
  const startMs = Date.parse(firstTurn.at)
  const endMs = Date.parse(record.createdAt)
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return 0
  return Math.max(0, Math.round((endMs - startMs) / 1000))
}

function isPolitenessTrapCaught(record: SessionRecord): boolean {
  const turns = record?.payload?.turns
  if (!Array.isArray(turns)) return false
  return turns.some(
    t => t?.result?.politeness === "ONLY" || t?.result?.reason === "POLITENESS_ONLY"
  )
}

export function computeWardShiftAuditKpis(receipts: readonly SessionRecord[]): WardShiftAuditKpis {
  const totalDischarges = receipts.length
  if (totalDischarges === 0) {
    return {
      totalDischarges: 0,
      firstPassGreenPct: 0,
      politenessCatches: 0,
      lamaCount: 0,
      medianElapsedSeconds: 0,
    }
  }
  const verifiedReceipts = receipts.filter(r => verifyReceiptSync(r).ok)
  const firstPassGreenCount = verifiedReceipts.filter(
    r => r.kind !== "ASSISTED_FOLLOWUP" && r.payload.repairs.length === 0 && r.payload.acceptedB !== null
  ).length
  const politenessCatches = verifiedReceipts.filter(isPolitenessTrapCaught).length
  const lamaCount = verifiedReceipts.filter(r => r.payload.dischargeType === "LAMA").length

  const sortedElapsed = receipts.map(computeReceiptElapsedSeconds).sort((a, b) => a - b)
  const mid = Math.floor(sortedElapsed.length / 2)
  const medianElapsedSeconds =
    sortedElapsed.length % 2 === 1
      ? sortedElapsed[mid]
      : Math.round((sortedElapsed[mid - 1] + sortedElapsed[mid]) / 2)

  return {
    totalDischarges,
    firstPassGreenPct: Number(((firstPassGreenCount / totalDischarges) * 100).toFixed(1)),
    politenessCatches,
    lamaCount,
    medianElapsedSeconds,
  }
}

const WARD_AUDIT_HEADERS = [
  "receiptId",
  "sealedAt",
  "cardId",
  "cardTitle",
  "dischargeType",
  "lamaRisksExplained",
  "outcome",
  "politenessTrapCaught",
  "repairCycles",
  "showMeStatus",
  "elapsedSeconds",
  "sha256Prefix",
  "integrityStatus",
] as const

/**
 * Build a non-PHI NABH Ward Shift Audit CSV with UTF-8 BOM, CSV formula injection neutralization,
 * per-row integrity tagging, and a comment-free KPI summary footer row.
 */
export function buildWardShiftAuditCsv(receipts: readonly SessionRecord[]): string {
  const lines: string[] = [WARD_AUDIT_HEADERS.join(",")]

  for (const rec of receipts) {
    const integrity = verifyReceiptSync(rec)
    const integrityStatus = integrity.ok ? "VERIFIED" : "TAMPERED"
    const p = rec?.payload
    const cardTitle = p?.cardSnapshot?.titleEn ?? p?.template?.title ?? "Corrupted record"
    const dischargeType = p?.dischargeType ?? "STANDARD"
    const lamaRisks = dischargeType === "LAMA" ? Boolean(p?.lamaRisksExplained) : false
    const outcome = !integrity.ok
      ? "TAMPERED_UNVERIFIABLE"
      : rec.kind === "ASSISTED_FOLLOWUP"
        ? "ASSISTED_FOLLOWUP"
        : p.acceptedB !== null
          ? "GREEN"
          : p.acceptedA !== null
            ? "READY"
            : "INCOMPLETE"
    const politenessTrapCaught = integrity.ok ? isPolitenessTrapCaught(rec) : false
    const repairCycles = Array.isArray(p?.repairs) ? p.repairs.length : 0
    const showMeStatus = p?.showMeStatus ?? "NOT_REQUIRED"
    const elapsedSeconds = computeReceiptElapsedSeconds(rec)
    const sha256Prefix = typeof rec?.sha256 === "string" ? rec.sha256.slice(0, 12) : "invalid"

    lines.push(
      [
        typeof rec?.sessionId === "string" ? rec.sessionId : "invalid",
        typeof rec?.createdAt === "string" ? rec.createdAt : "",
        typeof rec?.templateId === "string" ? rec.templateId : "unknown",
        cardTitle,
        dischargeType,
        String(lamaRisks),
        outcome,
        String(politenessTrapCaught),
        String(repairCycles),
        showMeStatus,
        String(elapsedSeconds),
        sha256Prefix,
        integrityStatus,
      ]
        .map(csvEscape)
        .join(",")
    )
  }

  const kpi = computeWardShiftAuditKpis(receipts)
  lines.push(
    [
      "SHIFT_SUMMARY",
      `Rehearsal Receipts: ${kpi.totalDischarges}`,
      `First-Pass Green %: ${kpi.firstPassGreenPct}%`,
      `Politeness Catches: ${kpi.politenessCatches}`,
      `LAMA Count: ${kpi.lamaCount}`,
      `Median Elapsed Seconds: ${kpi.medianElapsedSeconds}`,
      "",
      "",
      "",
      "",
      "",
      "",
      "",
    ]
      .map(csvEscape)
      .join(",")
  )

  return "\uFEFF" + lines.join("\n") + "\n"
}

/**
 * Build the 60-entry Wispr Flow medical dictionary CSV:
 * header `id,roman,devanagari,aliases`, pipe-joined aliases, RFC-4180 CSV quoting, UTF-8.
 */
export function buildDictionaryCsv(lexicon: readonly Lexeme[] = SEED.lexicon): string {
  const rows = ["id,roman,devanagari,aliases"]
  for (const entry of lexicon) {
    rows.push(
      [
        csvEscape(entry.id),
        csvEscape(entry.roman),
        csvEscape(entry.devanagari),
        csvEscape(entry.aliases.join("|")),
      ].join(",")
    )
  }
  return rows.join("\n") + "\n"
}

/** Build the 60-entry Wispr Flow TXT list using preferred Roman spellings in seed order + final newline. */
export function buildDictionaryTxt(lexicon: readonly Lexeme[] = SEED.lexicon): string {
  return lexicon.map(entry => entry.roman).join("\n") + "\n"
}

/**
 * Build a headerless single-column CSV for Wispr Flow Desktop bulk import:
 * one Roman term per line, no header or BOM, mapped through csvEscape, UTF-8 with final newline.
 */
export function buildWisprFlowImportCsv(lexicon: readonly Lexeme[] = SEED.lexicon): string {
  return lexicon.map(entry => csvEscape(entry.roman)).join("\n") + "\n"
}

export function getReceiptFilename(record: Pick<SessionRecord, "kind" | "sessionId">): string {
  return `teachback-${record.kind}-${record.sessionId}.json`
}

export function getWavFilename(sessionId: string): string {
  return `reminder-${sessionId}.wav`
}

export function serializeReceiptJson(record: SessionRecord): string {
  return JSON.stringify(record, null, 2) + "\n"
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = filename
  anchor.style.display = "none"
  document.body.appendChild(anchor)
  try {
    anchor.click()
  } finally {
    anchor.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
