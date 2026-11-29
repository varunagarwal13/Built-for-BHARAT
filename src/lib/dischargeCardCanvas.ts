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
  after_food: "After food",
  before_breakfast: "Before breakfast (empty stomach)",
  "night+before_sleep": "At bedtime",
}

const ACTION_DISPLAY_LABELS: Record<string, string> = {
  DECLINE_NOW: "Hold dose safely",
  ASK_NURSE: "Ask nurse / doctor",
  AVOID_DOUBLE_DOSE: "Never double missed dose",
}

/** Map internal Stage B action codes to plain family-facing labels for PNG rendering only. */
export function formatFamilyCardActionLabels(actions: readonly string[]): string {
  return actions
    .map(a => (Object.hasOwn(ACTION_DISPLAY_LABELS, a) ? ACTION_DISPLAY_LABELS[a] : a))
    .join(" · ")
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

function cleanNotePart(raw: unknown): string {
  if (typeof raw !== "string") return ""
  const trimmed = raw.trim()
  return trimmed === "undefined" ? "" : trimmed
}

/** Format an optional bilingual note without dangling separators, duplicate text, or `"undefined"`. */
export function formatBilingualNoteDisplay(
  note: { hi?: string; en?: string } | undefined,
  mode: "dot" | "paren",
  fallback: string
): string {
  if (!note) return fallback
  const hi = cleanNotePart(note.hi)
  const en = cleanNotePart(note.en)
  if (!hi && !en) return fallback
  if (hi && en && hi !== en) {
    return mode === "paren" ? `${hi} (${en})` : `${hi} · ${en}`
  }
  return en || hi || fallback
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

export interface CardBoxRect {
  x: number
  y: number
  width: number
  height: number
}

export interface FamilyCardLayoutGeometry {
  sheet: CardBoxRect
  headerHeight: number
  stopStrip: CardBoxRect | null
  orderEyebrowY: number
  orderTextY: number
  orderLineHeight: number
  tilesY: number
  tilesHeight: number
  dividerY: number
  spokenEyebrowY: number
  spokenBox: CardBoxRect
  scenarioBox: CardBoxRect
  audioBox: CardBoxRect
  nabhStrip: CardBoxRect | null
  footerY: number
  sealSize: number
  sealY: number
  sheetBottom: number
}

/**
 * Pure, overflow-safe vertical layout budget inside 1080×1350.
 * Guarantees >= 16px clear margin between all bands when both optional strips render.
 */
export function computeFamilyCardLayout(options: {
  hasStopOldMed: boolean
  hasNabhSafetyStrip: boolean
  orderLinesCount: number
}): FamilyCardLayoutGeometry {
  const sheetX = 36
  const sheetY = 36
  const sheetW = FAMILY_CARD_WIDTH - 72 // 1008
  const sheetH = FAMILY_CARD_HEIGHT - 72 // 1278
  const sheetBottom = sheetY + sheetH // 1314
  const contentX = sheetX + 42 // 78
  const contentW = sheetW - 84 // 924

  const headerHeight = 196
  let curY = sheetY + headerHeight + 18 // 250

  let stopStrip: CardBoxRect | null = null
  if (options.hasStopOldMed) {
    stopStrip = { x: contentX, y: curY, width: contentW, height: 56 }
    curY += 56 + 16 // 322
  }

  const orderEyebrowY = curY
  const orderTextY = curY + 22
  const orderLineHeight = 36
  const clampedLines = Math.max(1, Math.min(3, options.orderLinesCount))
  curY = orderTextY + clampedLines * orderLineHeight + 12

  const tilesY = curY
  const tilesHeight = 96
  curY = tilesY + tilesHeight + 16

  const dividerY = curY
  curY += 16

  const spokenEyebrowY = curY
  curY += 22

  const spokenBox: CardBoxRect = { x: contentX, y: curY, width: contentW, height: 104 }
  curY += spokenBox.height + 16

  const scenarioBox: CardBoxRect = { x: contentX, y: curY, width: contentW, height: 128 }
  curY += scenarioBox.height + 16

  const audioBox: CardBoxRect = { x: contentX, y: curY, width: contentW, height: 52 }

  const footerHeight = 220
  const footerY = sheetBottom - footerHeight // 1094

  let nabhStrip: CardBoxRect | null = null
  if (options.hasNabhSafetyStrip) {
    const stripH = 126
    const stripY = footerY - 16 - stripH // 952 (>= 22px clear below audioBox worst-case 930)
    nabhStrip = { x: contentX, y: stripY, width: contentW, height: stripH }
  }

  const sealSize = 136
  const sealY = footerY + 22

  return {
    sheet: { x: sheetX, y: sheetY, width: sheetW, height: sheetH },
    headerHeight,
    stopStrip,
    orderEyebrowY,
    orderTextY,
    orderLineHeight,
    tilesY,
    tilesHeight,
    dividerY,
    spokenEyebrowY,
    spokenBox,
    scenarioBox,
    audioBox,
    nabhStrip,
    footerY,
    sealSize,
    sealY,
    sheetBottom,
  }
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

  const hasStopOldMed =
    template.medicationChange === "STOP_OLD_MED" || Boolean(template.stoppedMedicineNote)
  const hasNabhSafetyStrip = Boolean(
    template.redFlagWarning ||
      template.followUpWindow ||
      template.wardHelpline ||
      payload.dischargeType === "LAMA"
  )

  const contentInnerW = FAMILY_CARD_WIDTH - 72 - 84
  ctx.font = `700 28px ${SANS_STACK}`
  const orderLines = wrapCanvasText(ctx, template.order, contentInnerW, 3)

  const layout = computeFamilyCardLayout({
    hasStopOldMed,
    hasNabhSafetyStrip,
    orderLinesCount: orderLines.length,
  })

  // Frost background & crisp white framed sheet
  ctx.fillStyle = "#F8FAFD"
  ctx.fillRect(0, 0, FAMILY_CARD_WIDTH, FAMILY_CARD_HEIGHT)

  const { x: sheetX, y: sheetY, width: sheetW, height: sheetH } = layout.sheet

  ctx.fillStyle = "#FFFFFF"
  ctx.fillRect(sheetX, sheetY, sheetW, sheetH)
  ctx.strokeStyle = "#D8E2EF"
  ctx.lineWidth = 2
  ctx.strokeRect(sheetX, sheetY, sheetW, sheetH)

  // Left semantic 8px status rail
  ctx.fillStyle = style.railColor
  ctx.fillRect(sheetX, sheetY, 8, sheetH)

  // Band 1: Semantic Header Banner
  const headerH = layout.headerHeight
  ctx.fillStyle = style.headerBg
  ctx.fillRect(sheetX + 8, sheetY, sheetW - 8, headerH)

  // Header Wordmark ("Samajh aaya?")
  ctx.textBaseline = "top"
  ctx.fillStyle = "#FFFFFF"
  ctx.font = `700 30px ${SANS_STACK}`
  ctx.fillText("Samajh ", sheetX + 42, sheetY + 24)
  const samajhW = ctx.measureText("Samajh ").width
  ctx.fillStyle = "#FFE066"
  ctx.font = `italic 400 36px ${SERIF_STACK}`
  ctx.fillText("aaya?", sheetX + 42 + samajhW, sheetY + 18)

  // Honest kind status pill
  ctx.font = `600 14px ${MONO_STACK}`
  const pillW = Math.min(sheetW - 84, ctx.measureText(style.badgeLabel).width + 36)
  const pillX = sheetX + 42
  const pillY = sheetY + 70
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
  ctx.fillText("FAMILY WHATSAPP SUMMARY · NON-PHI", sheetX + sheetW - 36, sheetY + 28)
  ctx.fillStyle = "#FFFFFF"
  ctx.font = `700 22px ${SANS_STACK}`
  ctx.fillText(payload.speaker, sheetX + sheetW - 36, sheetY + 56)

  // Header Title row (ellipsis-safe for long custom titles)
  ctx.textAlign = "left"
  ctx.fillStyle = "#FFFFFF"
  ctx.font = `700 36px ${SANS_STACK}`
  const titleText = `${template.title} (v${template.version})`
  const titleLines = wrapCanvasText(ctx, titleText, sheetW - 340, 1)
  ctx.fillText(titleLines[0] ?? titleText, sheetX + 42, sheetY + 128)

  ctx.textAlign = "right"
  ctx.fillStyle = "#EEF4FF"
  ctx.font = `600 14px ${MONO_STACK}`
  ctx.fillText(payload.createdAt.slice(0, 19).replace("T", " ") + " UTC", sheetX + sheetW - 36, sheetY + 144)
  ctx.textAlign = "left"

  // Optional STOP OLD MED callout strip
  if (layout.stopStrip) {
    const ss = layout.stopStrip
    ctx.fillStyle = "#FFE066"
    ctx.strokeStyle = "#07164D"
    ctx.lineWidth = 2
    drawRoundedRect(ctx, ss.x, ss.y, ss.width, ss.height, 6)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = "#DC2626"
    ctx.fillRect(ss.x, ss.y, 8, ss.height)

    const badgeText = "STOP OLD MED"
    ctx.font = `700 13px ${MONO_STACK}`
    const badgeW = ctx.measureText(badgeText).width + 24
    ctx.fillStyle = "#DC2626"
    drawRoundedRect(ctx, ss.x + 18, ss.y + 12, badgeW, 32, 4)
    ctx.fill()
    ctx.fillStyle = "#FFFFFF"
    ctx.fillText(badgeText, ss.x + 30, ss.y + 20)

    const noteCopy = formatBilingualNoteDisplay(
      template.stoppedMedicineNote,
      "dot",
      "पुरानी दवा बंद करें · Do not continue prior strip"
    )
    const noteX = ss.x + 18 + badgeW + 16
    const noteW = ss.width - (18 + badgeW + 32)
    ctx.fillStyle = "#07164D"
    ctx.font = `700 15px ${SANS_STACK}`
    const noteLines = wrapCanvasText(ctx, noteCopy, noteW, 2)
    const noteStartY = noteLines.length > 1 ? ss.y + 9 : ss.y + 20
    drawWrappedLines(ctx, noteLines, noteX, noteStartY, 19)
  }

  // Band 2: Reference Sample Order & 3 Key Rules
  ctx.fillStyle = "#0E3AD9"
  ctx.font = `600 13px ${MONO_STACK}`
  ctx.fillText("CARD INSTRUCTION (SYNTHETIC SAMPLE ORDER)", sheetX + 42, layout.orderEyebrowY)

  ctx.fillStyle = "#07164D"
  ctx.font = `700 28px ${SANS_STACK}`
  drawWrappedLines(ctx, orderLines, sheetX + 42, layout.orderTextY, layout.orderLineHeight)

  // 3 Structured Rule Tiles
  const tileGap = 16
  const tileW = (sheetW - 84 - tileGap * 2) / 3
  const tileH = layout.tilesHeight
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
    drawRoundedRect(ctx, tx, layout.tilesY, tileW, tileH, 6)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = "#0E3AD9"
    ctx.font = `600 12px ${MONO_STACK}`
    ctx.fillText(tile.label, tx + 16, layout.tilesY + 14)

    ctx.fillStyle = "#07164D"
    ctx.font = `700 18px ${SANS_STACK}`
    const tLines = wrapCanvasText(ctx, tile.value, tileW - 32, 2)
    drawWrappedLines(ctx, tLines, tx + 16, layout.tilesY + 38, 24)
  })

  // Band divider
  ctx.strokeStyle = "#D8E2EF"
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(sheetX + 42, layout.dividerY)
  ctx.lineTo(sheetX + sheetW - 42, layout.dividerY)
  ctx.stroke()

  // Band 3: Family's Own Words + Scenario Safety Question + Audio Pairing
  const acceptedATurn = payload.turns.find(t => t.seq === payload.acceptedA)
  const acceptedBTurn = payload.turns.find(t => t.seq === payload.acceptedB)

  if (record.kind === "ASSISTED_FOLLOWUP") {
    ctx.fillStyle = "#D97706"
    ctx.font = `600 13px ${MONO_STACK}`
    ctx.fillText("NURSE COUNSELING STATUS · COMPREHENSION UNVERIFIED", sheetX + 42, layout.spokenEyebrowY)

    const sb = layout.spokenBox
    ctx.fillStyle = "#F8FAFD"
    ctx.strokeStyle = "#D8E2EF"
    ctx.lineWidth = 2
    ctx.fillRect(sb.x, sb.y, sb.width, sb.height)
    ctx.strokeRect(sb.x, sb.y, sb.width, sb.height)
    ctx.fillStyle = "#D97706"
    ctx.fillRect(sb.x, sb.y, 6, sb.height)

    const followUpText = payload.review.followUp
      ? FOLLOWUP_DISPLAY_LABELS[payload.review.followUp]
      : "Further clinic counseling requested before patient takes medication home."
    ctx.fillStyle = "#07164D"
    ctx.font = `700 21px ${SANS_STACK}`
    const fLines = wrapCanvasText(ctx, followUpText, sb.width - 44, 3)
    drawWrappedLines(ctx, fLines, sb.x + 24, sb.y + 14, 28)
  } else {
    ctx.fillStyle = "#0E3AD9"
    ctx.font = `600 13px ${MONO_STACK}`
    ctx.fillText(`IN FAMILY'S OWN WORDS (${payload.speaker.toUpperCase()})`, sheetX + 42, layout.spokenEyebrowY)

    const sb = layout.spokenBox
    const spokenA = acceptedATurn?.input.raw ?? "(No Stage A turn verified)"
    ctx.fillStyle = "#EEF4FF"
    ctx.fillRect(sb.x, sb.y, sb.width, sb.height)
    ctx.fillStyle = "#0E3AD9"
    ctx.fillRect(sb.x, sb.y, 6, sb.height)

    ctx.fillStyle = "#07164D"
    ctx.font = `700 21px ${SANS_STACK}`
    const aLines = wrapCanvasText(ctx, `“${spokenA}”`, sb.width - 44, 3)
    drawWrappedLines(ctx, aLines, sb.x + 24, sb.y + 12, 28)
  }

  // Real-Life Scenario Safety Check Box
  const scen = layout.scenarioBox
  ctx.fillStyle = "#FFFFFF"
  ctx.strokeStyle = "#07164D"
  ctx.lineWidth = 2
  drawRoundedRect(ctx, scen.x, scen.y, scen.width, scen.height, 6)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = "#07164D"
  ctx.font = `600 12px ${MONO_STACK}`
  ctx.fillText("REAL-LIFE CHECK QUESTION", scen.x + 22, scen.y + 14)

  ctx.font = `700 19px ${SANS_STACK}`
  const scenLines = wrapCanvasText(ctx, template.scenario.prompt, scen.width - 44, 2)
  drawWrappedLines(ctx, scenLines, scen.x + 22, scen.y + 36, 25)

  const scenResponse = acceptedBTurn
    ? `Verified answer: “${acceptedBTurn.input.raw}” (${formatFamilyCardActionLabels(acceptedBTurn.result.actions)})`
    : "Follow clinician review guidance before acting on this situation."
  ctx.fillStyle = "#0E3AD9"
  ctx.font = `600 16px ${SANS_STACK}`
  const respLines = wrapCanvasText(ctx, scenResponse, scen.width - 44, 1)
  drawWrappedLines(ctx, respLines, scen.x + 22, scen.y + 92, 22)

  // Audio Companion Strip
  const aud = layout.audioBox
  const hasClip = payload.clipDisposition === "ATTACHED" && payload.clip !== null
  ctx.fillStyle = hasClip ? "#FFE066" : "#F8FAFD"
  ctx.strokeStyle = hasClip ? "#07164D" : "#D8E2EF"
  ctx.lineWidth = 2
  drawRoundedRect(ctx, aud.x, aud.y, aud.width, aud.height, 6)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = "#07164D"
  ctx.font = `700 17px ${SANS_STACK}`
  const audioCopy = hasClip && payload.clip
    ? `5.0s Own-Voice Audio Reminder Paired (${payload.clip.speaker}) — forward WAV alongside this card`
    : `No own-voice audio reminder attached (disposition: ${payload.clipDisposition})`
  const audioLines = wrapCanvasText(ctx, audioCopy, aud.width - 40, 1)
  drawWrappedLines(ctx, audioLines, aud.x + 20, aud.y + 16, 22)

  // Compact Bottom NABH Safety Strip (Red-Flag Warning, Follow-Up + Helpline, LAMA badge)
  if (layout.nabhStrip) {
    const ns = layout.nabhStrip
    ctx.fillStyle = "#F8FAFD"
    ctx.strokeStyle = "#D8E2EF"
    ctx.lineWidth = 2
    drawRoundedRect(ctx, ns.x, ns.y, ns.width, ns.height, 6)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = payload.dischargeType === "LAMA" ? "#DC2626" : "#D97706"
    ctx.fillRect(ns.x, ns.y, 6, ns.height)

    ctx.fillStyle = "#DC2626"
    ctx.font = `700 12px ${MONO_STACK}`
    ctx.fillText("NABH SAFETY · RED-FLAG & WARD HELPLINE", ns.x + 20, ns.y + 14)

    let rightCursorX = ns.x + ns.width - 16
    if (payload.dischargeType === "LAMA") {
      const lamaLabel = "LAMA DISCHARGE"
      ctx.font = `700 12px ${MONO_STACK}`
      const lamaW = ctx.measureText(lamaLabel).width + 20
      const lamaX = rightCursorX - lamaW
      ctx.fillStyle = "#DC2626"
      drawRoundedRect(ctx, lamaX, ns.y + 9, lamaW, 24, 4)
      ctx.fill()
      ctx.fillStyle = "#FFFFFF"
      ctx.fillText(lamaLabel, lamaX + 10, ns.y + 15)
      rightCursorX = lamaX - 10
    }

    if (payload.showMeStatus && payload.showMeStatus !== "NOT_REQUIRED") {
      const smLabel = `SHOW-ME: ${payload.showMeStatus.replace(/_/g, " ")}`
      ctx.font = `600 11px ${MONO_STACK}`
      const smW = ctx.measureText(smLabel).width + 16
      const smX = rightCursorX - smW
      ctx.fillStyle = "#EEF4FF"
      ctx.strokeStyle = "#0E3AD9"
      ctx.lineWidth = 1.5
      drawRoundedRect(ctx, smX, ns.y + 9, smW, 24, 4)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = "#07164D"
      ctx.fillText(smLabel, smX + 8, ns.y + 15)
    }

    const rfFallback =
      payload.dischargeType === "LAMA"
        ? "चिकित्सा सलाह के विरुद्ध छुट्टी (LAMA) · खतरे के लक्षण दिखें तो तुरंत अस्पताल लौटें"
        : "खतरे के लक्षण दिखें तो तुरंत वार्ड में संपर्क करें · Return urgently for red-flag symptoms"
    const rfText = formatBilingualNoteDisplay(template.redFlagWarning, "dot", rfFallback)
    ctx.fillStyle = "#07164D"
    ctx.font = `700 16px ${SANS_STACK}`
    const rfLines = wrapCanvasText(ctx, rfText, ns.width - 40, 2)
    drawWrappedLines(ctx, rfLines, ns.x + 20, ns.y + 40, 22)

    const fuPart = `Follow-up: ${formatBilingualNoteDisplay(
      template.followUpWindow,
      "paren",
      "As advised on discharge summary"
    )}`
    const helplinePart = template.wardHelpline ? `24/7 Helpline: ${template.wardHelpline}` : ""
    const bottomRowCopy = helplinePart ? `${fuPart}  ·  ${helplinePart}` : fuPart
    ctx.fillStyle = "#0E3AD9"
    ctx.font = `600 14px ${SANS_STACK}`
    const fuLines = wrapCanvasText(ctx, bottomRowCopy, ns.width - 40, 1)
    drawWrappedLines(ctx, fuLines, ns.x + 20, ns.y + 92, 18)
  }

  // Band 4: Deterministic SHA-256 Seal & Boundary Footer (bottom anchored)
  const footerY = layout.footerY
  ctx.strokeStyle = "#D8E2EF"
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(sheetX + 42, footerY)
  ctx.lineTo(sheetX + sheetW - 42, footerY)
  ctx.stroke()

  const sealSize = layout.sealSize
  const sealX = sheetX + sheetW - 42 - sealSize
  const sealY = layout.sealY
  drawSha256SealGrid(ctx, record.sha256, sealX, sealY, sealSize)

  ctx.textAlign = "center"
  ctx.fillStyle = "#07164D"
  ctx.font = `600 12px ${MONO_STACK}`
  ctx.fillText("SHA-256 BIT SEAL", sealX + sealSize / 2, sealY + sealSize + 10)
  ctx.textAlign = "left"

  const textColW = sealX - (sheetX + 42) - 28
  let fTextY = footerY + 22
  ctx.fillStyle = "#0E3AD9"
  ctx.font = `600 12px ${MONO_STACK}`
  ctx.fillText("CANONICAL RECEIPT SHA-256 FINGERPRINT", sheetX + 42, fTextY)
  fTextY += 22

  ctx.fillStyle = "#07164D"
  ctx.font = `600 18px ${MONO_STACK}`
  ctx.fillText(record.sha256.slice(0, 32), sheetX + 42, fTextY)
  fTextY += 24
  ctx.fillText(record.sha256.slice(32, 64), sheetX + 42, fTextY)
  fTextY += 28

  ctx.font = `400 14px ${MONO_STACK}`
  ctx.fillText(`Session: ${record.sessionId}  ·  Parser p1 / Dict d1`, sheetX + 42, fTextY)
  fTextY += 26

  ctx.fillStyle = "#07164D"
  ctx.font = `600 14px ${SANS_STACK}`
  const discLines = wrapCanvasText(
    ctx,
    "Local receipt integrity check only · Shared clinic device without staff authentication · Not a prescription or medical diagnosis.",
    textColW,
    2
  )
  drawWrappedLines(ctx, discLines, sheetX + 42, fTextY, 20)

  return canvas
}

const FONT_READY_TIMEOUT_MS = 1_500

function dataUrlToPngBlob(canvas: HTMLCanvasElement): Blob {
  const dataUrl = canvas.toDataURL("image/png")
  const commaIdx = dataUrl.indexOf(",")
  if (commaIdx === -1) {
    throw new Error("Could not encode PNG image from canvas")
  }
  const base64 = dataUrl.slice(commaIdx + 1)
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new Blob([bytes], { type: "image/png" })
}

/**
 * Render an offline 1080×1350 PNG Bilingual Family Discharge Summary Card for a verified receipt.
 */
export async function renderFamilyCardBlob(record: SessionRecord): Promise<Blob> {
  if (typeof document !== "undefined" && "fonts" in document && document.fonts?.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise<void>(resolve => setTimeout(resolve, FONT_READY_TIMEOUT_MS)),
      ])
    } catch {
      // Fall back cleanly if font readiness promise rejects in stripped headless shells.
    }
  }
  const canvas = renderCardToCanvas(record)
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) {
        resolve(blob)
        return
      }
      try {
        resolve(dataUrlToPngBlob(canvas))
      } catch (err) {
        reject(err instanceof Error ? err : new Error("Could not encode PNG image from canvas"))
      }
    }, "image/png")
  })
}
