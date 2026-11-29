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
import {
  buildCustomWardTemplate,
  CUSTOM_CARDS_STORAGE_KEY,
  loadSavedCustomCards,
  MAX_SAVED_CUSTOM_CARDS,
  removeCustomCardFromStorage,
  resolveSavedCustomTemplate,
  saveCustomCardToStorage,
} from "../src/frames/CustomCardDialog"
import { prepareReceiptCommit, verifyStoredReceipt } from "../src/storage/receipts"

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

describe("custom ward card creator helpers and receipt compatibility", () => {
  it("validates title and Hindi/Hinglish instruction lengths and preserves safety protocol fields", () => {
    const shortTitle = buildCustomWardTemplate({
      templateId: "morning_tablet",
      title: "  ab ",
      order: "Thyroid ki aadhi goli subah khali pet.",
    })
    expect(shortTitle).toEqual({
      ok: false,
      field: "title",
      error: "Enter a ward card title (at least 3 characters).",
    })

    const shortOrder = buildCustomWardTemplate({
      templateId: "eye_drop",
      title: "Cataract Eye Drop",
      order: "too short",
    })
    expect(shortOrder).toEqual({
      ok: false,
      field: "order",
      error: "Enter a Hindi or Hinglish discharge instruction (at least 10 characters).",
    })

    const built = buildCustomWardTemplate({
      templateId: "morning_tablet",
      title: "  Thyroid Morning Tablet  ",
      order: "  Thyroid ki aadhi goli subah khali pet.\nDouble dose nahi leni. ",
    })
    expect(built.ok).toBe(true)
    if (built.ok) {
      const base = SEED.templates.find(t => t.templateId === "morning_tablet")!
      expect(built.template.templateId).toBe("morning_tablet")
      expect(built.template.version).toBe(1)
      expect(built.template.title).toBe("Thyroid Morning Tablet")
      expect(built.template.order).toBe("Thyroid ki aadhi goli subah khali pet. Double dose nahi leni.")
      expect(built.template.expected).toEqual(base.expected)
      expect(built.template.scenario).toEqual(base.scenario)
    }
  })

  it("caps, deduplicates, safely parses, and removes saved custom cards in Storage", () => {
    const map = new Map<string, string>()
    const mockStorage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v)
      },
    }

    map.set(CUSTOM_CARDS_STORAGE_KEY, "{broken json")
    expect(loadSavedCustomCards(mockStorage)).toEqual([])

    for (let i = 1; i <= 7; i++) {
      saveCustomCardToStorage(
        {
          templateId: i % 2 === 0 ? "eye_drop" : "morning_tablet",
          title: `Ward Card ${i}`,
          order: `Custom Hindi order line number ${i} with enough length.`,
        },
        mockStorage
      )
    }

    const loaded = loadSavedCustomCards(mockStorage)
    expect(loaded).toHaveLength(MAX_SAVED_CUSTOM_CARDS)
    expect(loaded[0].title).toBe("Ward Card 7")

    const resolved = resolveSavedCustomTemplate(loaded[0])
    expect(resolved.title).toBe("Ward Card 7")
    expect(resolved.templateId).toBe(loaded[0].templateId)

    const afterRemove = removeCustomCardFromStorage(loaded[0].id, mockStorage)
    expect(afterRemove).toHaveLength(MAX_SAVED_CUSTOM_CARDS - 1)
    expect(afterRemove.some(c => c.id === loaded[0].id)).toBe(false)
  })

  it("commits and verifies LIVE_REHEARSAL SessionRecord with a custom card title and order", async () => {
    const built = buildCustomWardTemplate({
      templateId: "morning_tablet",
      title: "Thyroid Morning Tablet",
      order: "Thyroid ki aadhi goli subah khali pet. Double dose nahi leni.",
    })
    expect(built.ok).toBe(true)
    if (!built.ok) return

    const turnAInput = {
      templateId: "morning_tablet",
      stage: "A",
      raw: "Aadhi goli subah khali pet. Double dose nahi loongi.",
      quality: "USABLE",
    } as const
    const turnBInput = {
      templateId: "morning_tablet",
      stage: "B",
      raw: "Abhi nahi loongi. Nurse se poochhungi.",
      quality: "USABLE",
    } as const

    const baseRecord = makeDummyRecord("LIVE_REHEARSAL")
    const customPayload = {
      ...baseRecord.payload,
      template: built.template,
      turns: [
        {
          seq: 1,
          revision: 1,
          at: "2026-11-29T06:00:00.000Z",
          source: "LIVE" as const,
          speaker: "Elder Self" as const,
          prompt: built.template.teachPrompt,
          input: turnAInput,
          result: parseMedicalTeachBack(turnAInput),
        },
        {
          seq: 2,
          revision: 1,
          at: "2026-11-29T06:00:10.000Z",
          source: "LIVE" as const,
          speaker: "Elder Self" as const,
          prompt: built.template.scenario.prompt,
          input: turnBInput,
          result: parseMedicalTeachBack(turnBInput),
        },
      ],
      acceptedA: 1,
      acceptedB: 2,
    }

    const prepared = await prepareReceiptCommit(customPayload, null)
    const verified = await verifyStoredReceipt(prepared.record, prepared.audio)
    expect(verified.status).toBe("VERIFIED")
    if (verified.status === "VERIFIED") {
      expect(verified.record.payload.template.title).toBe("Thyroid Morning Tablet")
      expect(verified.record.payload.template.order).toBe(
        "Thyroid ki aadhi goli subah khali pet. Double dose nahi leni."
      )
    }
  })
})

describe("fail-closed Indic NLU adversarial matrix (orthography, closed inflections, day-scoped frequency)", () => {
  const assertValidSpans = (raw: string, evidence: { span: [number, number] }[]) => {
    for (const { span: [start, end] } of evidence) {
      expect(Number.isInteger(start) && Number.isInteger(end)).toBe(true)
      expect(start >= 0 && start < end && end <= raw.length).toBe(true)
      // Ensure UTF-16 slice never starts or ends on a Devanagari combining mark (matra/nukta/chandrabindu)
      const slice = raw.slice(start, end)
      expect(slice.length).toBeGreaterThan(0)
      expect(/^[\u0900-\u0903\u093a-\u094f\u0951-\u0957\u0962-\u0963]/u.test(slice)).toBe(false)
      if (end < raw.length) {
        expect(/^[\u0900-\u0903\u093a-\u094f\u0951-\u0957\u0962-\u0963]/u.test(raw[end])).toBe(false)
      }
    }
  }

  it("positives: accepts clinician escalation phrases, nukta/chandrabindu folding, masculine verbs, and day-scoped Devanagari digits", () => {
    const p1Raw = "Abhi goli nahi loongi, nurse se baat karungi."
    const p1 = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "B", raw: p1Raw, quality: "USABLE" })
    expect(p1.outcome).toBe("GREEN")
    expect(p1.actions).toEqual(expect.arrayContaining(["DECLINE_NOW", "ASK_NURSE"]))
    assertValidSpans(p1Raw, p1.evidence)

    const p2Raw = "Abhi goli nahi loonga, doctor ko bataunga."
    const p2 = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "B", raw: p2Raw, quality: "USABLE" })
    expect(p2.outcome).toBe("GREEN")
    expect(p2.actions).toEqual(expect.arrayContaining(["DECLINE_NOW", "ASK_NURSE"]))
    assertValidSpans(p2Raw, p2.evidence)

    const p3Raw = "एक बूंद सुबह और शाम, दिन में २ बार। पानी से आँख मत धोना।"
    const p3 = parseMedicalTeachBack({ templateId: "eye_drop", stage: "A", raw: p3Raw, quality: "USABLE" })
    expect(p3.outcome).toBe("READY")
    expect(p3.slots.frequency.state).toBe("MATCH")
    expect(p3.slots.frequency.observed).toEqual(["twice_daily"])
    assertValidSpans(p3Raw, p3.evidence)

    const p4Raw = "१ गोली रात को खाने के बाद। लेबल साफ़ नहीं हो तो नर्स से पूछूँगा।"
    const p4 = parseMedicalTeachBack({ templateId: "maternity_label", stage: "A", raw: p4Raw, quality: "USABLE" })
    expect(p4.outcome).toBe("READY")
    expect(p4.coreScore).toBe(3)
    assertValidSpans(p4Raw, p4.evidence)

    const p5Raw = "आँख नहीं धोऊँगा। डॉक्टर को फ़ोन करूंगा।"
    const p5 = parseMedicalTeachBack({ templateId: "eye_drop", stage: "B", raw: p5Raw, quality: "USABLE" })
    expect(p5.outcome).toBe("GREEN")
    expect(p5.actions).toEqual(expect.arrayContaining(["DECLINE_RINSE", "ASK_NURSE"]))
    assertValidSpans(p5Raw, p5.evidence)
  })

  it("negatives: fails closed on negated escalation, maternity refusal, khane/food separation, un-scoped frequency, veto, and courtesy", () => {
    const n1Raw = "Abhi goli nahi loongi, nurse se baat nahi karungi."
    const n1 = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "B", raw: n1Raw, quality: "USABLE" })
    expect(n1.outcome).toBe("AMBER")
    expect(n1.scenario).toBe("REPAIR")
    expect(n1.reason).toBe("SCENARIO_GAP")
    expect(n1.actions).not.toContain("ASK_NURSE")
    assertValidSpans(n1Raw, n1.evidence)

    const n2Raw = "Ek goli raat ko khane ke baad. Label saaf nahi ho toh nurse se mat poochhna."
    const n2 = parseMedicalTeachBack({ templateId: "maternity_label", stage: "A", raw: n2Raw, quality: "USABLE" })
    expect(n2.outcome).toBe("AMBER")
    expect(n2.reason).toBe("CONTRADICTION")
    assertValidSpans(n2Raw, n2.evidence)

    const n3Phrase = parseMedicalTeachBack({
      templateId: "maternity_label",
      stage: "A",
      raw: "Ek goli raat ko khane ke baad",
      quality: "USABLE",
    })
    expect(n3Phrase.evidence.some(e => e.concept === "after_food")).toBe(true)
    expect(n3Phrase.evidence.some(e => e.concept === "take")).toBe(false)

    const n3Bare = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "khane",
      quality: "USABLE",
    })
    expect(n3Bare.evidence.some(e => e.concept === "food")).toBe(true)
    expect(n3Bare.evidence.some(e => e.concept === "take")).toBe(false)

    const n4Raw = "Ek boond subah shaam, 2 baar. Paani se aankh mat dhona."
    const n4 = parseMedicalTeachBack({ templateId: "eye_drop", stage: "A", raw: n4Raw, quality: "USABLE" })
    expect(n4.outcome).toBe("AMBER")
    expect(n4.slots.frequency.state).toBe("AMBIGUOUS")
    assertValidSpans(n4Raw, n4.evidence)

    const n5Raw = "Abhi loongi, baad mein nurse se baat karungi."
    const n5 = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "B", raw: n5Raw, quality: "USABLE" })
    expect(n5.outcome).toBe("AMBER")
    expect(n5.scenario).toBe("REPAIR")
    expect(n5.reason).toBe("SCENARIO_CONFLICT")
    assertValidSpans(n5Raw, n5.evidence)

    const n6Raw = "Haan ji, sab samajh gaya. Theek hai beta."
    const n6 = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "A", raw: n6Raw, quality: "USABLE" })
    expect(n6.outcome).toBe("RED")
    expect(n6.coreScore).toBe(0)
    expect(n6.reason).toBe("POLITENESS_ONLY")
    assertValidSpans(n6Raw, n6.evidence)
  })
})
