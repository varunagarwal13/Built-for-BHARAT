import { describe, expect, it } from "vitest"
import { createInitialState } from "../src/domain/machine"
import { parseMedicalTeachBack, SEED } from "../src/domain/parser"
import type { SessionRecord } from "../src/domain/contracts"
import {
  canExportFamilyCard,
  FAMILY_CARD_HEIGHT,
  FAMILY_CARD_WIDTH,
  getFamilyCardFilename,
  getFamilyCardStyleMeta,
  wrapCanvasText,
} from "../src/lib/dischargeCardCanvas"
import { inspectNegationScope } from "../src/lib/scopeInspector"

function makeDummyRecord(kind: SessionRecord["kind"]): SessionRecord {
  const tmpl = SEED.templates[0]
  return {
    sessionId: "0123456789abcdef0123456789abcdef",
    createdAt: "2026-11-29T04:00:00.000Z",
    templateId: tmpl.templateId,
    kind,
    sha256: "a".repeat(64),
    payload: {
      schemaVersion: 1,
      parserVersion: "p1",
      dictionaryVersion: "d1",
      sessionId: "0123456789abcdef0123456789abcdef",
      createdAt: "2026-11-29T04:00:00.000Z",
      kind,
      mode: kind === "LIVE_REHEARSAL" ? "LIVE" : kind === "EVALUATOR_DEMO" ? "EVALUATOR" : "ASSISTED",
      presetId: kind === "EVALUATOR_DEMO" ? "full_pass" : null,
      locale: "hi-IN",
      speaker: "Elder Self",
      template: tmpl,
      revision: 1,
      turns: [],
      repairs: [],
      acceptedA: null,
      acceptedB: null,
      speechConsent: true,
      clipConsent: false,
      clipDisposition: "DECLINED",
      clip: null,
      review: {
        role: kind === "ASSISTED_FOLLOWUP" ? "COUNSELOR" : kind === "EVALUATOR_DEMO" ? "DEMO_REVIEWER" : "NURSE_REHEARSAL",
        at: "2026-11-29T04:00:00.000Z",
        checkedAnswers: kind !== "ASSISTED_FOLLOWUP",
        checkedClip: false,
        followUp: kind === "ASSISTED_FOLLOWUP" ? "FURTHER_COUNSELING" : null,
      },
    },
  }
}

describe("scopeInspector ±3 negation lens", () => {
  it("detects in-scope Δ1..Δ3 negations and multi-clause isolation faithfully", () => {
    const raw = "Aadhi goli. Subah khali pet nahi leni. Double dose nahi loongi."
    const result = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw,
      quality: "USABLE",
    })
    const scope = inspectNegationScope(raw, result)
    expect(scope.arcs.some(a => a.kind === "IN_SCOPE_NEGATED" && a.distance === 1)).toBe(true)
    expect(scope.arcs.filter(a => a.kind === "IN_SCOPE_NEGATED").length).toBeGreaterThanOrEqual(2)
    expect(scope.summaryNotes).toHaveLength(0)
  })

  it("distinguishes Δ3 pass vs Δ4 stray >±3 negation boundary", () => {
    const raw3 = "Abhi loongi toh bilkul nahi. Rukungi."
    const res3 = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "B", raw: raw3, quality: "USABLE" })
    const scope3 = inspectNegationScope(raw3, res3)
    expect(res3.outcome).toBe("GREEN")
    expect(scope3.arcs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "IN_SCOPE_NEGATED",
          distance: 3,
          label: "Δ3 IN SCOPE",
        }),
      ])
    )

    const raw4 = "Abhi loongi toh main bilkul nahi. Rukungi."
    const res4 = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "B", raw: raw4, quality: "USABLE" })
    const scope4 = inspectNegationScope(raw4, res4)
    expect(res4.outcome).toBe("AMBER")
    expect(scope4.arcs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "STRAY_OR_AMBIGUOUS",
          distance: 4,
          label: "Δ4 STRAY (>±3)",
        }),
      ])
    )
    expect(scope4.summaryNotes[0]).toContain("±3 token scope")
  })

  it("flags double negation and reported quotes without mutating ParseResult", () => {
    const doubleRaw = "Aankh mat nahi dhoongi. Nurse se poochhungi."
    const doubleRes = parseMedicalTeachBack({ templateId: "eye_drop", stage: "B", raw: doubleRaw, quality: "USABLE" })
    const doubleScope = inspectNegationScope(doubleRaw, doubleRes)
    expect(doubleScope.arcs.every(a => a.label === "DOUBLE NEG")).toBe(true)
    expect(doubleScope.summaryNotes[0]).toContain("double negation")

    const quoteRaw = "Doctor boli ‘abhi loongi’."
    const quoteRes = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "B", raw: quoteRaw, quality: "USABLE" })
    const quoteScope = inspectNegationScope(quoteRaw, quoteRes)
    expect(quoteScope.arcs).toHaveLength(0)
    expect(quoteScope.summaryNotes[0]).toContain("question, hedge, alternative, or reported speech")
  })

  it("returns empty segments and arcs for empty or UNCLEAR outcomes", () => {
    const emptyRes = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "A", raw: "", quality: "NO_FINAL" })
    expect(inspectNegationScope("", emptyRes)).toEqual({ segments: [], arcs: [], summaryNotes: [] })

    const unclearRes = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "A", raw: "aadhi goli", quality: "UNRELIABLE" })
    expect(inspectNegationScope("aadhi goli", unclearRes)).toEqual({ segments: [], arcs: [], summaryNotes: [] })
  })
})

describe("family discharge PNG card guards and layout helpers", () => {
  it("exports strictly verified v1 receipts and enforces 1080×1350 dimensions", () => {
    expect(FAMILY_CARD_WIDTH).toBe(1080)
    expect(FAMILY_CARD_HEIGHT).toBe(1350)
    expect(getFamilyCardFilename("abc")).toBe("family-card-abc.png")

    const rec = makeDummyRecord("LIVE_REHEARSAL")
    expect(canExportFamilyCard("VERIFIED", rec)).toBe(true)
    expect(canExportFamilyCard("FAILED", rec)).toBe(false)
    expect(canExportFamilyCard("UNSUPPORTED", rec)).toBe(false)
    expect(canExportFamilyCard("UNCHECKED", rec)).toBe(false)
    expect(canExportFamilyCard("VERIFIED", null)).toBe(false)
    expect(createInitialState().verificationStatus).toBe("UNCHECKED")
  })

  it("assigns strictly separated semantic banners by ReceiptKind", () => {
    expect(getFamilyCardStyleMeta("LIVE_REHEARSAL").badgeLabel).toBe("BEDSIDE TEACH-BACK VERIFIED")
    expect(getFamilyCardStyleMeta("ASSISTED_FOLLOWUP").badgeLabel).toBe("UNVERIFIED FOLLOW-UP · COUNSELING NEEDED")
    expect(getFamilyCardStyleMeta("EVALUATOR_DEMO").badgeLabel).toBe("SAMPLE SCRIPTED DEMO · SYNTHETIC ORDER")
  })

  it("wraps long spaced and unspaced text without exceeding maxWidth or maxLines", () => {
    const monoMeasurer = { measureText: (text: string) => ({ width: text.length * 10 }) }
    const wrapped = wrapCanvasText(
      monoMeasurer,
      "Aadhi goli subah khali pet aur double dose bilkul nahi leni hai",
      150,
      2
    )
    expect(wrapped).toHaveLength(2)
    for (const line of wrapped) {
      expect(monoMeasurer.measureText(line).width).toBeLessThanOrEqual(150)
    }
    expect(wrapped[1].endsWith("…")).toBe(true)

    const longToken = wrapCanvasText(monoMeasurer, "अतिदीर्घहिंदीशब्दबिनाअंतराल", 80, 2)
    expect(longToken.length).toBeLessThanOrEqual(2)
    for (const line of longToken) {
      expect(monoMeasurer.measureText(line).width).toBeLessThanOrEqual(80)
    }
  })
})
