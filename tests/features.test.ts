import { describe, expect, it } from "vitest"
import { createInitialState } from "../src/domain/machine"
import { parseMedicalTeachBack, SEED } from "../src/domain/parser"
import type { SessionRecord } from "../src/domain/contracts"
import {
  canExportFamilyCard,
  computeFamilyCardLayout,
  FAMILY_CARD_HEIGHT,
  FAMILY_CARD_WIDTH,
  formatBilingualNoteDisplay,
  getFamilyCardFilename,
  getFamilyCardStyleMeta,
  wrapCanvasText,
} from "../src/lib/dischargeCardCanvas"
import { inspectNegationScope } from "../src/lib/scopeInspector"
import {
  buildCustomWardTemplate,
  CUSTOM_CARDS_STORAGE_KEY,
  exportWardProtocolPackJson,
  importWardProtocolPackToStorage,
  loadSavedCustomCards,
  loadSavedCustomCardsWithStatus,
  MAX_SAVED_CUSTOM_CARDS,
  MAX_WARD_PACK_BYTES,
  MAX_WARD_PACK_CARDS,
  parseWardProtocolPackJson,
  removeCustomCardFromStorage,
  removeCustomCardFromStorageWithStatus,
  resetCustomCardSessionMemory,
  resolveSavedCustomTemplate,
  resolveSelectionAfterCustomDelete,
  saveCustomCardToStorage,
  saveCustomCardToStorageWithStatus,
  STORAGE_UNAVAILABLE_NOTICE,
  validateWardPackFileMeta,
  WARD_PACK_SCHEMA,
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

  it("persists all custom NABH ACC-12 & AHRQ Show-Me fields cleanly across save, reload, and SHA-256 sealing", async () => {
    const map = new Map<string, string>()
    const mockStorage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v)
      },
    }

    const customInput = {
      templateId: "morning_tablet" as const,
      title: "  Pantoprazole 40mg\t(Ward 3) ",
      titleHi: " पैंटोप्राज़ोल ४०mg\u0007 ",
      order: "Aadhi goli subah khali pet.\nDouble dose nahi leni.",
      medicationChange: "STOP_OLD_MED" as const,
      stoppedMedicineNote: { hi: "पुरानी 20mg गोली बंद करें", en: "Stop old 20mg strip" },
      redFlagWarning: { hi: "काला मल या पेट दर्द हो तो आएं", en: "Return for black stools" },
      followUpWindow: { hi: "5 दिन में जांच", en: "OPD review in 5 days" },
      wardHelpline: " 1800-111-4040 ",
      requiresShowMeCheck: true,
    }

    const saved = saveCustomCardToStorage(customInput, mockStorage)
    expect(saved).toHaveLength(1)

    // Simulate full browser reload by serializing/deserializing storage JSON
    const reloaded = loadSavedCustomCards({
      getItem: (k: string) => JSON.parse(JSON.stringify(mockStorage.getItem(k))) as string | null,
    })
    expect(reloaded).toHaveLength(1)
    expect(reloaded[0].title).toBe("Pantoprazole 40mg (Ward 3)")
    expect(reloaded[0].titleHi).toBe("पैंटोप्राज़ोल ४०mg")
    expect(reloaded[0].medicationChange).toBe("STOP_OLD_MED")
    expect(reloaded[0].stoppedMedicineNote).toEqual({
      hi: "पुरानी 20mg गोली बंद करें",
      en: "Stop old 20mg strip",
    })
    expect(reloaded[0].redFlagWarning).toEqual({
      hi: "काला मल या पेट दर्द हो तो आएं",
      en: "Return for black stools",
    })
    expect(reloaded[0].followUpWindow).toEqual({
      hi: "5 दिन में जांच",
      en: "OPD review in 5 days",
    })
    expect(reloaded[0].wardHelpline).toBe("1800-111-4040")
    expect(reloaded[0].requiresShowMeCheck).toBe(true)

    const resolved = resolveSavedCustomTemplate(reloaded[0])
    expect(resolved.titleHi).toBe("पैंटोप्राज़ोल ४०mg")
    expect(resolved.stoppedMedicineNote).toEqual(reloaded[0].stoppedMedicineNote)
    expect(resolved.redFlagWarning).toEqual(reloaded[0].redFlagWarning)
    expect(resolved.followUpWindow).toEqual(reloaded[0].followUpWindow)
    expect(resolved.wardHelpline).toBe("1800-111-4040")
    expect(resolved.requiresShowMeCheck).toBe(true)

    // Deleting the custom card after sealing leaves the sealed SessionRecord & cardSnapshot valid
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
    const prepared = await prepareReceiptCommit(
      {
        ...baseRecord.payload,
        template: resolved,
        showMeStatus: "CORRECTED_AT_BEDSIDE",
        cardSnapshot: {
          titleEn: resolved.title,
          titleHi: resolved.titleHi,
          medicationChange: resolved.medicationChange,
        },
        turns: [
          {
            seq: 1,
            revision: 1,
            at: "2026-11-29T06:00:00.000Z",
            source: "LIVE",
            speaker: "Elder Self",
            prompt: resolved.teachPrompt,
            input: turnAInput,
            result: parseMedicalTeachBack(turnAInput),
          },
          {
            seq: 2,
            revision: 1,
            at: "2026-11-29T06:00:10.000Z",
            source: "LIVE",
            speaker: "Elder Self",
            prompt: resolved.scenario.prompt,
            input: turnBInput,
            result: parseMedicalTeachBack(turnBInput),
          },
        ],
        acceptedA: 1,
        acceptedB: 2,
      },
      null
    )
    removeCustomCardFromStorage(reloaded[0].id, mockStorage)
    expect(loadSavedCustomCards(mockStorage)).toHaveLength(0)

    const verifiedAfterDelete = await verifyStoredReceipt(prepared.record, null)
    expect(verifiedAfterDelete.status).toBe("VERIFIED")
    if (verifiedAfterDelete.status === "VERIFIED") {
      expect(verifiedAfterDelete.record.payload.cardSnapshot?.titleEn).toBe("Pantoprazole 40mg (Ward 3)")
      expect(verifiedAfterDelete.record.payload.template.redFlagWarning?.en).toBe("Return for black stools")
    }
  })

  it("recovers safely from corrupted JSON, non-array payloads, malformed items, and storage QuotaExceededError", () => {
    const map = new Map<string, string>()
    const quotaStorage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: () => {
        throw new Error("QuotaExceededError")
      },
    }

    map.set(CUSTOM_CARDS_STORAGE_KEY, JSON.stringify({ not: "an-array" }))
    expect(loadSavedCustomCards(quotaStorage)).toEqual([])

    map.set(
      CUSTOM_CARDS_STORAGE_KEY,
      JSON.stringify([
        null,
        { id: "bad1", templateId: "unknown_id", title: "Valid?", order: "Enough characters here." },
        { id: "good1", templateId: "eye_drop", title: "Cataract Drops", order: "Ek boond subah shaam." },
      ])
    )
    expect(loadSavedCustomCards(quotaStorage).map(c => c.id)).toEqual(["good1"])

    const resOnQuota = saveCustomCardToStorage(
      { templateId: "morning_tablet", title: "Ward Card 2", order: "Aadhi goli subah khali pet." },
      quotaStorage
    )
    expect(resOnQuota.some(c => c.title === "Ward Card 2")).toBe(true)
  })

  it("exports and imports Ward Protocol Pack v1 with validation, sanitization, dedup, and 25-card cap", () => {
    const map = new Map<string, string>()
    const mockStorage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v)
      },
    }

    const seedEntries = saveCustomCardToStorage(
      {
        templateId: "eye_drop",
        title: "Glaucoma Eye Drops",
        order: "Ek boond subah shaam, paani se aankh mat dhona.",
        requiresShowMeCheck: true,
        redFlagWarning: { hi: "दर्द बढ़े", en: "Return for severe eye pain" },
      },
      mockStorage
    )

    const exported = exportWardProtocolPackJson(seedEntries, "2026-11-29T08:00:00.000Z")
    const parsedOk = parseWardProtocolPackJson(exported)
    expect(parsedOk.ok).toBe(true)
    if (parsedOk.ok) {
      expect(parsedOk.cards).toHaveLength(1)
      expect(parsedOk.cards[0].redFlagWarning?.en).toBe("Return for severe eye pain")
      expect(parsedOk.cards[0].requiresShowMeCheck).toBe(true)
    }

    expect(parseWardProtocolPackJson("{broken").ok).toBe(false)
    expect(parseWardProtocolPackJson(JSON.stringify({ schema: "wrong", cards: [] })).ok).toBe(false)

    // >25 cards cap enforcement
    const overCapCards = Array.from({ length: MAX_WARD_PACK_CARDS + 1 }, (_, i) => ({
      id: `cap_${i}`,
      templateId: "morning_tablet",
      title: `Over Cap Card ${i}`,
      order: `Order instruction line ${i} long enough.`,
    }))
    const overCapRes = parseWardProtocolPackJson(
      JSON.stringify({ schema: WARD_PACK_SCHEMA, exportedAt: "2026-11-29T08:00:00.000Z", cards: overCapCards })
    )
    expect(overCapRes.ok).toBe(false)

    // Sanitization, skipping invalid items, and preserving existing non-duplicate entries
    const mixedPack = JSON.stringify({
      schema: WARD_PACK_SCHEMA,
      exportedAt: "2026-11-29T08:00:00.000Z",
      cards: [
        {
          id: "valid_1",
          templateId: "maternity_label",
          title: "Iron Tablet\n\t" + "X".repeat(80),
          order: "Ek goli raat ko khane ke baad. Label check karein.",
          wardHelpline: "9999\u0007" + "1".repeat(50),
        },
        {
          id: "invalid_short",
          templateId: "morning_tablet",
          title: "Ab",
          order: "Too short",
        },
        seedEntries[0], // duplicate content/ID -> skipped or updated cleanly without losing list
      ],
    })

    const imported = importWardProtocolPackToStorage(mixedPack, mockStorage)
    expect(imported.ok).toBe(true)
    if (imported.ok) {
      expect(imported.cards.some(c => c.id === seedEntries[0].id)).toBe(true)
      const sanitized = imported.cards.find(c => c.id === "valid_1")
      expect(sanitized).toBeDefined()
      expect(sanitized!.title.length).toBeLessThanOrEqual(60)
      expect(sanitized!.title).not.toContain("\n")
      expect(sanitized!.wardHelpline!.length).toBeLessThanOrEqual(40)
      expect(imported.skippedCount).toBe(1)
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

describe("mandatory fallback guardrails (storage blocked, pack file guard, delete reset, legacy/partial bilingual)", () => {
  it("1. Storage-unavailable fallback (SecurityError / QuotaExceededError) keeps in-memory session cards safely", () => {
    const blockedStorage = {
      getItem: () => {
        throw new DOMException("Storage access denied", "SecurityError")
      },
      setItem: () => {
        throw new DOMException("Quota exceeded", "QuotaExceededError")
      },
    }

    const readRes = loadSavedCustomCardsWithStatus(blockedStorage)
    expect(readRes).toEqual({ cards: [], storageAvailable: false })
    expect(STORAGE_UNAVAILABLE_NOTICE).toBe("Browser storage unavailable — kept for this session only.")

    const save1 = saveCustomCardToStorageWithStatus(
      { templateId: "morning_tablet", title: "Session Med 1", order: "Aadhi goli subah khali pet." },
      blockedStorage,
      []
    )
    expect(save1.persisted).toBe(false)
    expect(save1.cards).toHaveLength(1)

    const save2 = saveCustomCardToStorageWithStatus(
      { templateId: "eye_drop", title: "Session Eye 2", order: "Ek boond subah shaam, paani se aankh mat dhona." },
      blockedStorage,
      save1.cards
    )
    expect(save2.persisted).toBe(false)
    expect(save2.cards).toHaveLength(2)

    const packJson = exportWardProtocolPackJson([
      { id: "pack_a", templateId: "maternity_label", title: "Pack Maternal Card", order: "Ek goli raat ko khane ke baad." },
    ])
    const imported = importWardProtocolPackToStorage(packJson, blockedStorage, save2.cards)
    expect(imported.ok).toBe(true)
    expect(imported.persisted).toBe(false)
    expect(imported.cards).toHaveLength(3)

    const removed = removeCustomCardFromStorageWithStatus(save1.cards[0].id, blockedStorage, imported.cards)
    expect(removed.persisted).toBe(false)
    expect(removed.cards).toHaveLength(2)
  })

  it("2. Pack import file guard rejects >256 KB or non-JSON files cleanly before parsing", () => {
    expect(
      validateWardPackFileMeta({ name: "huge-pack.json", type: "application/json", size: MAX_WARD_PACK_BYTES + 1 })
    ).toEqual({ ok: false, error: "Ward pack file exceeds 256 KB limit." })

    expect(validateWardPackFileMeta({ name: "notes.txt", type: "text/plain", size: 256 }).ok).toBe(false)
    expect(validateWardPackFileMeta({ name: "photo.json", type: "image/png", size: 256 }).ok).toBe(false)
    expect(validateWardPackFileMeta({ name: "empty.json", type: "application/json", size: 0 }).ok).toBe(false)
    expect(validateWardPackFileMeta({ name: "valid.json", type: "", size: 512 })).toEqual({ ok: true })
    expect(parseWardProtocolPackJson(" ".padEnd(MAX_WARD_PACK_BYTES + 5, "a")).ok).toBe(false)
  })

  it("3. Active-selection delete resets selection to morning_tablet (never undefined)", () => {
    const remaining = [
      { id: "c2", templateId: "eye_drop" as const, title: "Eye Care", order: "Ek boond subah shaam." },
    ]
    const resetRes = resolveSelectionAfterCustomDelete("c1", "c1", remaining)
    expect(resetRes.selectedCardId).toBeNull()
    expect(resetRes.resetToBuiltIn).toBe(true)
    expect(resetRes.fallbackTemplate.templateId).toBe("morning_tablet")

    const keepRes = resolveSelectionAfterCustomDelete("c2", "c1", remaining)
    expect(keepRes.selectedCardId).toBe("c2")
    expect(keepRes.resetToBuiltIn).toBe(false)
    expect(keepRes.fallbackTemplate.title).toBe("Eye Care")
  })

  it("4. Legacy entries inherit base NABH defaults and partial EN/HI notes render cleanly without undefined", () => {
    const legacyEntry = {
      id: "legacy_eye",
      templateId: "eye_drop" as const,
      title: "Legacy Post-Op Drop",
      order: "Ek boond subah shaam. Paani se aankh mat dhona.",
    }
    const baseEye = SEED.templates.find(t => t.templateId === "eye_drop")!
    const resolvedLegacy = resolveSavedCustomTemplate(legacyEntry)
    expect(resolvedLegacy.requiresShowMeCheck).toBe(true)
    expect(resolvedLegacy.medicationChange).toBe(baseEye.medicationChange)
    expect(resolvedLegacy.redFlagWarning).toEqual(baseEye.redFlagWarning)
    expect(resolvedLegacy.followUpWindow).toEqual(baseEye.followUpWindow)
    expect(resolvedLegacy.wardHelpline).toBe(baseEye.wardHelpline)

    const partialBuilt = buildCustomWardTemplate({
      templateId: "morning_tablet",
      title: "Custom English Only Notes",
      order: "Aadhi goli subah khali pet. Double dose nahi leni.",
      medicationChange: "STOP_OLD_MED",
      stoppedMedicineNote: { hi: "", en: "Stop old 20mg strip" },
      redFlagWarning: { hi: "गंभीर दर्द हो तो आएं", en: "" },
      followUpWindow: { hi: "", en: "OPD review in 5 days" },
    })
    expect(partialBuilt.ok).toBe(true)
    if (!partialBuilt.ok) return

    expect(partialBuilt.template.stoppedMedicineNote).toEqual({
      hi: "Stop old 20mg strip",
      en: "Stop old 20mg strip",
    })
    expect(partialBuilt.template.redFlagWarning).toEqual({
      hi: "गंभीर दर्द हो तो आएं",
      en: "गंभीर दर्द हो तो आएं",
    })

    const stoppedPngCopy = formatBilingualNoteDisplay(
      partialBuilt.template.stoppedMedicineNote,
      "dot",
      "fallback"
    )
    const rfPngCopy = formatBilingualNoteDisplay(partialBuilt.template.redFlagWarning, "dot", "fallback")
    const fuPngCopy = formatBilingualNoteDisplay(partialBuilt.template.followUpWindow, "paren", "fallback")
    expect(stoppedPngCopy).toBe("Stop old 20mg strip")
    expect(rfPngCopy).toBe("गंभीर दर्द हो तो आएं")
    expect(fuPngCopy).toBe("OPD review in 5 days")
    expect(stoppedPngCopy + rfPngCopy + fuPngCopy).not.toContain("undefined")

    expect(
      formatBilingualNoteDisplay({ hi: "undefined", en: "Safe check" }, "dot", "fallback")
    ).toBe("Safe check")
  })

  it("5. Pre-Audit A: 12 imported Ward Pack cards survive reload AND adding 1 manual card (13 total, never wiped to 5)", () => {
    const map = new Map<string, string>()
    const mockStorage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v)
      },
    }

    const packCards = Array.from({ length: 12 }, (_, i) => ({
      id: `cc_pack_${i + 1}`,
      templateId: (i % 3 === 0 ? "morning_tablet" : i % 3 === 1 ? "eye_drop" : "maternity_label") as
        | "morning_tablet"
        | "eye_drop"
        | "maternity_label",
      title: `Hospital Protocol ${i + 1}`,
      order: `Ward order number ${i + 1}: aadhi goli subah khali pet.`,
    }))
    const imported = importWardProtocolPackToStorage(
      JSON.stringify({ schema: WARD_PACK_SCHEMA, exportedAt: "2026-11-29T08:00:00.000Z", cards: packCards }),
      mockStorage
    )
    expect(imported.ok).toBe(true)
    expect(imported.cards).toHaveLength(12)

    // Reload read preserves all 12
    const reloaded = loadSavedCustomCards({ getItem: (k: string) => map.get(k) ?? null })
    expect(reloaded).toHaveLength(12)

    // Adding 1 manual card appends cleanly without wiping imported pack down to 5
    const afterManualAdd = saveCustomCardToStorage(
      {
        templateId: "morning_tablet",
        title: "Manual Ward Card 13",
        order: "Aadhi goli subah khali pet. Double dose nahi leni.",
      },
      mockStorage
    )
    expect(afterManualAdd).toHaveLength(13)
    expect(loadSavedCustomCards(mockStorage)).toHaveLength(13)

    // Export omits internal fromPack helper flag
    const reExported = JSON.parse(exportWardProtocolPackJson(afterManualAdd))
    expect(reExported.cards).toHaveLength(13)
    expect("fromPack" in reExported.cards[0]).toBe(false)
    expect("fromPack" in reExported.cards[12]).toBe(false)
  })

  it("6. Pre-Audit B: module-level session store preserves cards when storage fails across remount reads", () => {
    resetCustomCardSessionMemory()
    const failingMock = {
      getItem: () => {
        throw new DOMException("SecurityError", "SecurityError")
      },
      setItem: () => {
        throw new DOMException("QuotaExceededError", "QuotaExceededError")
      },
    }

    const s1 = saveCustomCardToStorageWithStatus(
      { templateId: "morning_tablet", title: "Session Remount 1", order: "Aadhi goli subah khali pet." },
      failingMock
    )
    expect(s1.persisted).toBe(false)
    expect(s1.cards).toHaveLength(1)

    // Simulate Frame2Console unmount + remount calling fresh loadSavedCustomCardsWithStatus with no args/same store
    const freshRemountRead = loadSavedCustomCardsWithStatus(failingMock)
    expect(freshRemountRead.storageAvailable).toBe(false)
    expect(freshRemountRead.cards).toHaveLength(1)
    expect(freshRemountRead.cards[0].title).toBe("Session Remount 1")
    resetCustomCardSessionMemory()
  })

  it("7. Pre-Audit C: single-language STOP_OLD_MED + redFlagWarning + Show-Me fits 1080x1350 with >=16px gap and zero clipping", () => {
    const built = buildCustomWardTemplate({
      templateId: "morning_tablet",
      title: "Custom Discharge Stop-Med Card",
      order: "Aadhi goli subah khali pet. Double dose nahi leni. Roz samay par dawai lein aur doctor se checkup karwayein.",
      medicationChange: "STOP_OLD_MED",
      stoppedMedicineNote: { hi: "", en: "Stop old 20mg Pantoprazole strip immediately" },
      redFlagWarning: { hi: "", en: "Return urgently for black stools, dizziness, or chest pain" },
      followUpWindow: { hi: "", en: "OPD review in 5 days" },
      wardHelpline: "1800-111-4040",
      requiresShowMeCheck: true,
    })
    expect(built.ok).toBe(true)
    if (!built.ok) return

    const layout = computeFamilyCardLayout({
      hasStopOldMed: true,
      hasNabhSafetyStrip: true,
      orderLinesCount: 3,
    })
    const headerBottom = layout.sheet.y + layout.headerHeight
    expect(layout.sheet.x + layout.sheet.width).toBeLessThanOrEqual(FAMILY_CARD_WIDTH)
    expect(layout.sheetBottom).toBeLessThanOrEqual(FAMILY_CARD_HEIGHT)
    expect(layout.stopStrip).not.toBeNull()
    expect(layout.nabhStrip).not.toBeNull()
    expect(layout.stopStrip!.y - headerBottom).toBeGreaterThanOrEqual(16)
    expect(layout.orderEyebrowY - (layout.stopStrip!.y + layout.stopStrip!.height)).toBeGreaterThanOrEqual(16)
    expect(layout.nabhStrip!.y - (layout.audioBox.y + layout.audioBox.height)).toBeGreaterThanOrEqual(16)
    expect(layout.footerY - (layout.nabhStrip!.y + layout.nabhStrip!.height)).toBeGreaterThanOrEqual(16)

    const approxCharMeasurer = { measureText: (text: string) => ({ width: text.length * 8 }) }
    const stopText = formatBilingualNoteDisplay(built.template.stoppedMedicineNote, "dot", "fallback")
    const stopLines = wrapCanvasText(approxCharMeasurer, stopText, layout.stopStrip!.width - 170, 2)
    expect(stopLines.every(l => !l.includes("undefined") && l.length > 0)).toBe(true)

    const rfText = formatBilingualNoteDisplay(built.template.redFlagWarning, "dot", "fallback")
    const rfLines = wrapCanvasText(approxCharMeasurer, rfText, layout.nabhStrip!.width - 40, 2)
    expect(rfLines.every(l => !l.includes("undefined") && l.length > 0)).toBe(true)
    expect(rfLines[rfLines.length - 1].endsWith("…")).toBe(false)
  })
})
