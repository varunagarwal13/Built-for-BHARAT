import type { FollowUp, ReceiptKind, SessionRecord, Template } from "../domain/contracts"
import type { VerificationStatus } from "../domain/machine"

export const FAMILY_CARD_WIDTH = 1080
export const FAMILY_CARD_HEIGHT = 1350

const SANS_STACK =
  '"Plus Jakarta Sans", "Noto Sans Devanagari", "Kohinoor Devanagari", "Nirmala UI", sans-serif'
const SERIF_STACK = '"Instrument Serif", Georgia, serif'
const MONO_STACK = '"JetBrains Mono", monospace'

const DOSE_DISPLAY_LABELS: Record<string, string> = {
  "0.5 tablet": "Half tablet (0.5)",
  "1 drop": "1 drop",
  "1 tablet": "1 tablet",
}

const TIMING_DISPLAY_LABELS: Record<string, string> = {
  "morning+empty_stomach": "Morning · Empty stomach",
  "morning+evening": "Morning & Evening",
  "night+after_food": "Night · After food",
}

const PRECAUTION_DISPLAY_LABELS: Record<string, string> = {
  no_extra_dose: "No double / extra dose",
  no_water_rinse: "Do not rinse eye with water",
  ask_if_label_unclear: "Ask nurse if label unclear",
}

const FOLLOWUP_DISPLAY_LABELS: Record<FollowUp, string> = {
  REEXPLAINED: "Card re-explained aloud at bedside",
  CAREGIVER_HELP: "Caregiver invited to assist",
  FURTHER_COUNSELING: "Referred for further nurse counseling",
}

export interface FamilyCardStyleMeta {
  headerBg: string
  railColor: string
  badgeBg: string
  badgeBorder: string
  badgeText: string
  badgeLabel: string
}

export function canExportFamilyCard(
  verificationStatus: VerificationStatus,
  record: SessionRecord | null
): record is SessionRecord {
  return (
    verificationStatus === "VERIFIED" &&
    record !== null &&
    record.payload.schemaVersion === 1
  )
}

export function getFamilyCardStyleMeta(kind: ReceiptKind): FamilyCardStyleMeta {
  if (kind === "LIVE_REHEARSAL") {
    return {
      headerBg: "#0E3AD9",
      railColor: "#059669",
      badgeBg: "#FFFFFF",
      badgeBorder: "#059669",
      badgeText: "#07164D",
      badgeLabel: "BEDSIDE TEACH-BACK VERIFIED",
    }
  }
  if (kind === "ASSISTED_FOLLOWUP") {
    return {
      headerBg: "#07164D",
      railColor: "#D97706",
      badgeBg: "#FFE066",
      badgeBorder: "#D97706",
      badgeText: "#07164D",
      badgeLabel: "UNVERIFIED FOLLOW-UP · COUNSELING NEEDED",
    }
  }
  return {
    headerBg: "#0E3AD9",
    railColor: "#0E3AD9",
    badgeBg: "#FFE066",
    badgeBorder: "#FFFFFF",
    badgeText: "#07164D",
    badgeLabel: "SAMPLE SCRIPTED DEMO · SYNTHETIC ORDER",
  }
}

export function getFamilyCardFilename(sessionId: string): string {
  return `family-card-${sessionId}.png`
}

export interface TextMeasurer {
  measureText: (text: string) => { width: number }
}

/**
 * Wrap arbitrary UTF-16 / Devanagari strings within maxWidth and cap line count cleanly.
 * Breaks on spaces first and falls back to character boundaries for long unbroken tokens.
 */
export function wrapCanvasText(
  ctx: TextMeasurer,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const clean = text.replace(/\s+/g, " ").trim()
  if (!clean || maxLines <= 0 || maxWidth <= 0) return []

  const words = clean.split(" ")
  const lines: string[] = []
  let current = ""

  const pushWrappedToken = (token: string) => {
    let chunk = ""
    for (const ch of token) {
      const candidate = chunk + ch
      if (chunk.length > 0 && ctx.measureText(candidate).width > maxWidth) {
        lines.push(chunk)
        chunk = ch
      } else {
        chunk = candidate
      }
    }
    if (chunk) {
      current = chunk
    }
  }

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate
    } else {
      if (current) {
        lines.push(current)
        current = ""
      }
      if (ctx.measureText(word).width <= maxWidth) {
        current = word
      } else {
        pushWrappedToken(word)
      }
    }
    if (lines.length >= maxLines) break
  }

  if (current && lines.length < maxLines) {
    lines.push(current)
  }

  if (lines.length === maxLines) {
    const joinedWords = lines.join(" ").length
    if (joinedWords < clean.length) {
      let last = lines[maxLines - 1]
      while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
        last = last.slice(0, -1).trimEnd()
      }
      lines[maxLines - 1] = `${last}…`
    }
  }

  return lines.slice(0, maxLines)
}

function drawWrappedLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  startY: number,
  lineHeight: number
): number {
  let y = startY
  for (const line of lines) {
    ctx.fillText(line, x, y)
    y += lineHeight
  }
  return y
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + width - r, y)
  ctx.quadraticCurveTo(x + width, y, x + width, y + r)
  ctx.lineTo(x + width, y + height - r)
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height)
  ctx.lineTo(x + r, y + height)
  ctx.quadraticCurveTo(x, y + height, x, y + height - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function drawSha256SealGrid(
  ctx: CanvasRenderingContext2D,
  sha256: string,
  x: number,
  y: number,
  size: number
): void {
  const pad = 10
  const grid = 8
  const inner = size - pad * 2
  const cell = Math.floor(inner / grid)
  const gap = 2

  ctx.fillStyle = "#FFFFFF"
  ctx.strokeStyle = "#D8E2EF"
  ctx.lineWidth = 2
  drawRoundedRect(ctx, x, y, size, size, 8)
  ctx.fill()
  ctx.stroke()

  for (let row = 0; row < grid; row++) {
    for (let col = 0; col < grid; col++) {
      const hex = sha256[row * grid + col] ?? "0"
      const val = Number.parseInt(hex, 16) || 0
      if (val >= 9) {
        ctx.fillStyle = "#07164D"
      } else if (val >= 5) {
        ctx.fillStyle = "#0E3AD9"
      } else {
        ctx.fillStyle = "#DCE9FC"
      }
      ctx.fillRect(
        x + pad + col * cell + gap / 2,
        y + pad + row * cell + gap / 2,
        cell - gap,
        cell - gap
      )
    }
  }
}

function humanizeExpectedSlot(
  map: Record<string, string>,
  value: string | null | undefined
): string {
  if (!value) return "See clinic card"
  return Object.hasOwn(map, value) ? map[value] : value
}

function renderCardToCanvas(record: SessionRecord): HTMLCanvasElement {
  const canvas = document.createElement("canvas")
  canvas.width = FAMILY_CARD_WIDTH
  canvas.height = FAMILY_CARD_HEIGHT
  const ctx = canvas.getContext("2d")
  if (!ctx) {
    throw new Error("2D canvas context unavailable")
  }

  const { payload } = record
  const template: Template = payload.template
  const style = getFamilyCardStyleMeta(record.kind)

  // Frost background & crisp white framed sheet
  ctx.fillStyle = "#F8FAFD"
  ctx.fillRect(0, 0, FAMILY_CARD_WIDTH, FAMILY_CARD_HEIGHT)

  const sheetX = 36
  const sheetY = 36
  const sheetW = FAMILY_CARD_WIDTH - 72 // 1008
  const sheetH = FAMILY_CARD_HEIGHT - 72 // 1278

  ctx.fillStyle = "#FFFFFF"
  ctx.fillRect(sheetX, sheetY, sheetW, sheetH)
  ctx.strokeStyle = "#D8E2EF"
  ctx.lineWidth = 2
  ctx.strokeRect(sheetX, sheetY, sheetW, sheetH)

  // Left semantic 6px status rail
  ctx.fillStyle = style.railColor
  ctx.fillRect(sheetX, sheetY, 8, sheetH)

  // Band 1: Semantic Header Banner (y: 36..248)
  const headerH = 212
  ctx.fillStyle = style.headerBg
  ctx.fillRect(sheetX + 8, sheetY, sheetW - 8, headerH)

  // Header Wordmark ("Samajh aaya?")
  ctx.textBaseline = "top"
  ctx.fillStyle = "#FFFFFF"
  ctx.font = `700 30px ${SANS_STACK}`
  ctx.fillText("Samajh ", sheetX + 42, sheetY + 28)
  const samajhW = ctx.measureText("Samajh ").width
  ctx.fillStyle = "#FFE066"
  ctx.font = `italic 400 36px ${SERIF_STACK}`
  ctx.fillText("aaya?", sheetX + 42 + samajhW, sheetY + 22)

  // Honest kind status pill
  ctx.font = `600 14px ${MONO_STACK}`
  const pillW = Math.min(sheetW - 84, ctx.measureText(style.badgeLabel).width + 36)
  const pillX = sheetX + 42
  const pillY = sheetY + 76
  ctx.fillStyle = style.badgeBg
  ctx.strokeStyle = style.badgeBorder
  ctx.lineWidth = 2
  drawRoundedRect(ctx, pillX, pillY, pillW, 34, 6)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = style.badgeText
  ctx.fillText(style.badgeLabel, pillX + 18, pillY + 9)

  // Header Right Metadata
  ctx.textAlign = "right"
  ctx.fillStyle = "#DCE9FC"
  ctx.font = `600 13px ${MONO_STACK}`
  ctx.fillText("FAMILY WHATSAPP SUMMARY · NON-PHI", sheetX + sheetW - 36, sheetY + 34)
  ctx.fillStyle = "#FFFFFF"
  ctx.font = `700 22px ${SANS_STACK}`
  ctx.fillText(payload.speaker, sheetX + sheetW - 36, sheetY + 62)

  // Header Title row
  ctx.textAlign = "left"
  ctx.fillStyle = "#FFFFFF"
  ctx.font = `700 40px ${SANS_STACK}`
  ctx.fillText(`${template.title} (v${template.version})`, sheetX + 42, sheetY + 138)

  ctx.textAlign = "right"
  ctx.fillStyle = "#EEF4FF"
  ctx.font = `600 14px ${MONO_STACK}`
  ctx.fillText(payload.createdAt.slice(0, 19).replace("T", " ") + " UTC", sheetX + sheetW - 36, sheetY + 156)
  ctx.textAlign = "left"

  // Band 2: Reference Sample Order & 3 Key Rules (y: 248..598)
  let curY = sheetY + headerH + 30
  ctx.fillStyle = "#0E3AD9"
  ctx.font = `600 14px ${MONO_STACK}`
  ctx.fillText("CARD INSTRUCTION (SYNTHETIC SAMPLE ORDER)", sheetX + 42, curY)
  curY += 28

  ctx.fillStyle = "#07164D"
  ctx.font = `700 32px ${SANS_STACK}`
  const orderLines = wrapCanvasText(ctx, template.order, sheetW - 84, 3)
  curY = drawWrappedLines(ctx, orderLines, sheetX + 42, curY, 44)
  curY += 16

  // 3 Structured Rule Tiles
  const tileGap = 16
  const tileW = (sheetW - 84 - tileGap * 2) / 3
  const tileH = 112
  const tiles = [
    { label: "DOSE", value: humanizeExpectedSlot(DOSE_DISPLAY_LABELS, template.expected.dose_qty) },
    { label: "TIMING & FOOD", value: humanizeExpectedSlot(TIMING_DISPLAY_LABELS, template.expected.timing_food) },
    {
      label: "PRECAUTION",
      value: humanizeExpectedSlot(PRECAUTION_DISPLAY_LABELS, template.expected.prohibition_or_redflag),
    },
  ]

  tiles.forEach((tile, idx) => {
    const tx = sheetX + 42 + idx * (tileW + tileGap)
    ctx.fillStyle = "#F8FAFD"
    ctx.strokeStyle = "#D8E2EF"
    ctx.lineWidth = 2
    drawRoundedRect(ctx, tx, curY, tileW, tileH, 6)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = "#0E3AD9"
    ctx.font = `600 13px ${MONO_STACK}`
    ctx.fillText(tile.label, tx + 16, curY + 16)

    ctx.fillStyle = "#07164D"
    ctx.font = `700 19px ${SANS_STACK}`
    const tLines = wrapCanvasText(ctx, tile.value, tileW - 32, 2)
    drawWrappedLines(ctx, tLines, tx + 16, curY + 46, 26)
  })

  // Band divider
  curY += tileH + 28
  ctx.strokeStyle = "#D8E2EF"
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(sheetX + 42, curY)
  ctx.lineTo(sheetX + sheetW - 42, curY)
  ctx.stroke()
  curY += 26

  // Band 3: Family's Own Words + Scenario Safety Question + Audio Pairing (y: ~624..1028)
  const acceptedATurn = payload.turns.find(t => t.seq === payload.acceptedA)
  const acceptedBTurn = payload.turns.find(t => t.seq === payload.acceptedB)

  if (record.kind === "ASSISTED_FOLLOWUP") {
    ctx.fillStyle = "#D97706"
    ctx.font = `600 14px ${MONO_STACK}`
    ctx.fillText("NURSE COUNSELING STATUS · COMPREHENSION UNVERIFIED", sheetX + 42, curY)
    curY += 28

    const boxH = 128
    ctx.fillStyle = "#F8FAFD"
    ctx.strokeStyle = "#D8E2EF"
    ctx.lineWidth = 2
    ctx.fillRect(sheetX + 42, curY, sheetW - 84, boxH)
    ctx.strokeRect(sheetX + 42, curY, sheetW - 84, boxH)
    ctx.fillStyle = "#D97706"
    ctx.fillRect(sheetX + 42, curY, 6, boxH)

    const followUpText = payload.review.followUp
      ? FOLLOWUP_DISPLAY_LABELS[payload.review.followUp]
      : "Further clinic counseling requested before patient takes medication home."
    ctx.fillStyle = "#07164D"
    ctx.font = `700 24px ${SANS_STACK}`
    const fLines = wrapCanvasText(ctx, followUpText, sheetW - 128, 3)
    drawWrappedLines(ctx, fLines, sheetX + 66, curY + 24, 34)
    curY += boxH + 22
  } else {
    ctx.fillStyle = "#0E3AD9"
    ctx.font = `600 14px ${MONO_STACK}`
    ctx.fillText(`IN FAMILY'S OWN WORDS (${payload.speaker.toUpperCase()})`, sheetX + 42, curY)
    curY += 28

    const spokenA = acceptedATurn?.input.raw ?? "(No Stage A turn verified)"
    const boxH = 124
    ctx.fillStyle = "#EEF4FF"
    ctx.fillRect(sheetX + 42, curY, sheetW - 84, boxH)
    ctx.fillStyle = "#0E3AD9"
    ctx.fillRect(sheetX + 42, curY, 6, boxH)

    ctx.fillStyle = "#07164D"
    ctx.font = `700 24px ${SANS_STACK}`
    const aLines = wrapCanvasText(ctx, `“${spokenA}”`, sheetW - 128, 3)
    drawWrappedLines(ctx, aLines, sheetX + 66, curY + 20, 34)
    curY += boxH + 22
  }

  // Real-Life Scenario Safety Check Box
  const scenBoxH = 148
  ctx.fillStyle = "#FFFFFF"
  ctx.strokeStyle = "#07164D"
  ctx.lineWidth = 2
  drawRoundedRect(ctx, sheetX + 42, curY, sheetW - 84, scenBoxH, 6)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = "#07164D"
  ctx.font = `600 13px ${MONO_STACK}`
  ctx.fillText("REAL-LIFE CHECK QUESTION", sheetX + 64, curY + 18)

  ctx.font = `700 21px ${SANS_STACK}`
  const scenLines = wrapCanvasText(ctx, template.scenario.prompt, sheetW - 128, 2)
  drawWrappedLines(ctx, scenLines, sheetX + 64, curY + 42, 29)

  const scenResponse = acceptedBTurn
    ? `Verified answer: “${acceptedBTurn.input.raw}” (${acceptedBTurn.result.actions.join(" + ")})`
    : "Follow clinician review guidance before acting on this situation."
  ctx.fillStyle = "#0E3AD9"
  ctx.font = `600 17px ${SANS_STACK}`
  const respLines = wrapCanvasText(ctx, scenResponse, sheetW - 128, 1)
  drawWrappedLines(ctx, respLines, sheetX + 64, curY + 108, 24)
  curY += scenBoxH + 18

  // Audio Companion Strip
  const audioBoxH = 66
  const hasClip = payload.clipDisposition === "ATTACHED" && payload.clip !== null
  ctx.fillStyle = hasClip ? "#FFE066" : "#F8FAFD"
  ctx.strokeStyle = hasClip ? "#07164D" : "#D8E2EF"
  ctx.lineWidth = 2
  drawRoundedRect(ctx, sheetX + 42, curY, sheetW - 84, audioBoxH, 6)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = "#07164D"
  ctx.font = `700 18px ${SANS_STACK}`
  const audioCopy = hasClip && payload.clip
    ? `5.0s Own-Voice Audio Reminder Paired (${payload.clip.speaker}) — forward WAV alongside this card`
    : `No own-voice audio reminder attached (disposition: ${payload.clipDisposition})`
  const audioLines = wrapCanvasText(ctx, audioCopy, sheetW - 120, 1)
  drawWrappedLines(ctx, audioLines, sheetX + 62, curY + 23, 24)

  // Band 4: Deterministic SHA-256 Seal & Boundary Footer (bottom anchored)
  const footerY = sheetY + sheetH - 256
  ctx.strokeStyle = "#D8E2EF"
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(sheetX + 42, footerY)
  ctx.lineTo(sheetX + sheetW - 42, footerY)
  ctx.stroke()

  const sealSize = 148
  const sealX = sheetX + sheetW - 42 - sealSize
  const sealY = footerY + 24
  drawSha256SealGrid(ctx, record.sha256, sealX, sealY, sealSize)

  ctx.textAlign = "center"
  ctx.fillStyle = "#07164D"
  ctx.font = `600 12px ${MONO_STACK}`
  ctx.fillText("SHA-256 BIT SEAL", sealX + sealSize / 2, sealY + sealSize + 10)
  ctx.textAlign = "left"

  const textColW = sealX - (sheetX + 42) - 28
  let fTextY = footerY + 28
  ctx.fillStyle = "#0E3AD9"
  ctx.font = `600 13px ${MONO_STACK}`
  ctx.fillText("CANONICAL RECEIPT SHA-256 FINGERPRINT", sheetX + 42, fTextY)
  fTextY += 26

  ctx.fillStyle = "#07164D"
  ctx.font = `600 19px ${MONO_STACK}`
  ctx.fillText(record.sha256.slice(0, 32), sheetX + 42, fTextY)
  fTextY += 26
  ctx.fillText(record.sha256.slice(32, 64), sheetX + 42, fTextY)
  fTextY += 32

  ctx.font = `400 15px ${MONO_STACK}`
  ctx.fillText(`Session: ${record.sessionId}  ·  Parser p1 / Dict d1`, sheetX + 42, fTextY)
  fTextY += 30

  ctx.fillStyle = "#07164D"
  ctx.font = `600 15px ${SANS_STACK}`
  const discLines = wrapCanvasText(
    ctx,
    "Local receipt integrity check only · Shared clinic device without staff authentication · Not a prescription or medical diagnosis.",
    textColW,
    2
  )
  drawWrappedLines(ctx, discLines, sheetX + 42, fTextY, 22)

  return canvas
}

/**
 * Render an offline 1080×1350 PNG Bilingual Family Discharge Summary Card for a verified receipt.
 */
export async function renderFamilyCardBlob(record: SessionRecord): Promise<Blob> {
  if (typeof document !== "undefined" && "fonts" in document && document.fonts?.ready) {
    try {
      await document.fonts.ready
    } catch {
      // Fall back cleanly if font readiness promise rejects in stripped headless shells.
    }
  }
  const canvas = renderCardToCanvas(record)
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) {
        reject(new Error("Could not encode PNG image from canvas"))
        return
      }
      resolve(blob)
    }, "image/png")
  })
}
