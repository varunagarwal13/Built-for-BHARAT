import type { Lexeme, SessionRecord } from "../domain/contracts"
import { SEED } from "../domain/parser"

function csvEscape(cell: string): string {
  if (/[",\r\n]/.test(cell)) {
    return `"${cell.replace(/"/g, '""')}"`
  }
  return cell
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
