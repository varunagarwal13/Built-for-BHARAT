import { webcrypto } from "node:crypto"
import { describe, expect, it, vi } from "vitest"
import {
  buildCustomWardTemplate,
  loadSavedCustomCardsWithStatus,
  parseWardProtocolPackJson,
  removeCustomCardFromStorageWithStatus,
  resetCustomCardSessionMemory,
  resolveSelectionAfterCustomDelete,
  saveCustomCardToStorageWithStatus,
} from "../src/frames/CustomCardDialog"
import { buildReceiptPayload, createInitialState, rehearsalReducer } from "../src/domain/machine"
import { parseMedicalTeachBack, SEED } from "../src/domain/parser"
import { renderFamilyCardBlob } from "../src/lib/dischargeCardCanvas"
import { buildWardShiftAuditCsv, buildWisprFlowImportCsv } from "../src/storage/exports"
import { canonicalJSON, sha256Hex, sha256Portable } from "../src/storage/hash"
import {
  loadAndVerifyReceipt,
  prepareReceiptCommit,
  resetSessionReceiptFallback,
  saveReceiptAtomically,
  validateSessionRecord,
  verifyReceiptSync,
  verifyStoredReceipt,
} from "../src/storage/receipts"
import type { TeachBackDB } from "../src/storage/db"
import {
  deleteWardCase,
  listWardCases,
  resetWardCasesFallback,
  upsertWardCase,
  validateWardCaseInput,
} from "../src/storage/wardCases"

function buildVerifiedRichRecord(sessionId = "11111111111111111111111111111111") {
  const eyeTmpl = SEED.templates.find(t => t.templateId === "eye_drop")!
  let s = createInitialState()
  s = rehearsalReducer(s, { type: "OPEN_CONSOLE", tab: "LIVE" })
  s = rehearsalReducer(s, { type: "SELECT_TEMPLATE", template: eyeTmpl, sessionId })
  s = rehearsalReducer(s, { type: "SET_SPEECH_CONSENT", consented: true })
  s = rehearsalReducer(s, { type: "SET_SPEAKER", speaker: "Elder Self" })
  s = rehearsalReducer(s, { type: "START_PRACTICE" })
  s = rehearsalReducer(s, { type: "BEGIN_SUBMIT_STAGE", token: 10 })
  s = rehearsalReducer(s, {
    type: "SUBMIT_TURN",
    token: 10,
    stage: "A",
    input: {
      templateId: "eye_drop",
      stage: "A",
      raw: "0.5 आधी नहीं, Ek boond subah shaam din mein do baar. Paani se aankh mat dhona.",
      quality: "USABLE",
    },
    result: parseMedicalTeachBack({
      templateId: "eye_drop",
      stage: "A",
      raw: "Ek boond subah shaam din mein do baar. Paani se aankh mat dhona.",
      quality: "USABLE",
    }),
    at: "2026-11-29T05:00:00.000Z",
  })
  s = rehearsalReducer(s, { type: "ADVANCE_TO_STAGE_B" })
  s = rehearsalReducer(s, { type: "BEGIN_SUBMIT_STAGE", token: 11 })
  s = rehearsalReducer(s, {
    type: "SUBMIT_TURN",
    token: 11,
    stage: "B",
    input: {
      templateId: "eye_drop",
      stage: "B",
      raw: "Paani se aankh nahi dhoongi. Nurse se poochhungi.",
      quality: "USABLE",
    },
    result: parseMedicalTeachBack({
      templateId: "eye_drop",
      stage: "B",
      raw: "Paani se aankh nahi dhoongi. Nurse se poochhungi.",
      quality: "USABLE",
    }),
    at: "2026-11-29T05:00:20.000Z",
  })
  s = rehearsalReducer(s, { type: "ENTER_MIC_RELEASE", token: 12 })
  s = rehearsalReducer(s, { type: "MIC_RELEASE_SUCCEEDED", token: 12, releasedAt: 1000 })
  s = rehearsalReducer(s, { type: "OMIT_CLIP", disposition: "DECLINED" })
  s = rehearsalReducer(s, { type: "SET_CHECKED_ANSWERS", checked: true })
  s = rehearsalReducer(s, { type: "SET_DISCHARGE_TYPE", dischargeType: "LAMA" })
  s = rehearsalReducer(s, { type: "SET_LAMA_RISKS_EXPLAINED", checked: true })
  s = rehearsalReducer(s, { type: "SET_SHOW_ME_STATUS", status: "OBSERVED_SAFE" })
  s = rehearsalReducer(s, { type: "SET_NURSE_ID_DEMO", value: "RN-402" })
  s = rehearsalReducer(s, {
    type: "UPDATE_CASE_CONTEXT",
    patch: {
      caseId: "case-18",
      bedCaseLabel: "Bed 18 · Demo",
      treatingDoctorDemo: "Dr. Rao",
      procedureNote: "आधी गोली सुबह · 0.5",
      admissionDate: "2026-11-28",
      dischargeDate: "2026-11-29",
    },
  })

  return {
    ...buildReceiptPayload(s, "2026-11-29T05:00:30.000Z"),
    cardSnapshot: {
      titleEn: "Metformin 500mg",
      titleHi: "मेटफॉर्मिन",
      medicationChange: "STOP_OLD_MED" as const,
    },
  }
}

describe("Adversarial Security, Crypto & Storage Chaos Suite", () => {
  it("1. rejects prototype pollution, deeply nested JSON, >256KB/25-card packs, invalid dates, and wrong primitive types fail-closed", async () => {
    const protoRoot = parseWardProtocolPackJson('{"__proto__":{"polluted":true}}')
    expect(protoRoot.ok).toBe(false)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()

    const ctorProto = parseWardProtocolPackJson(
      JSON.stringify({
        schema: "samajh-ward-pack-v1",
        cards: [{ id: "c1", templateId: "morning_tablet", title: "Test Med", order: "Ek goli roz khali pet" }],
        constructor: { prototype: { pollutedCtor: true } },
      })
    )
    expect(ctorProto.ok).toBe(true)
    expect(({} as Record<string, unknown>).pollutedCtor).toBeUndefined()

    const base = '{"schema":"samajh-ward-pack-v1","cards":[]}'
    const oversize = parseWardProtocolPackJson(base + " ".repeat(262145 - base.length))
    expect(oversize.ok).toBe(false)

    const tooManyCards = parseWardProtocolPackJson(
      JSON.stringify({
        schema: "samajh-ward-pack-v1",
        cards: Array.from({ length: 26 }, (_, i) => ({
          id: `c${i}`,
          templateId: "morning_tablet",
          title: `Med ${i}`,
          order: `Ek goli roz khali pet ${i}`,
        })),
      })
    )
    expect(tooManyCards.ok).toBe(false)

    let deep: Record<string, unknown> = { x: 1 }
    for (let i = 0; i < 12000; i++) deep = { a: deep }
    expect(() => canonicalJSON(deep)).toThrow(/nesting depth/)

    expect(
      validateWardCaseInput({
        bedCaseLabel: ["Bed", "10"] as unknown as string,
        treatingDoctorDemo: "Dr. Test",
        admissionDate: "2026-11-28",
        dischargeDate: "2026-11-29",
        assignedTemplateId: "morning_tablet",
      }).ok
    ).toBe(false)

    expect(
      validateWardCaseInput({
        bedCaseLabel: "Bed 10",
        treatingDoctorDemo: "Dr. Test",
        admissionDate: 20261128 as unknown as string,
        dischargeDate: "2026-11-29",
        assignedTemplateId: "morning_tablet",
      }).ok
    ).toBe(false)

    expect(
      validateWardCaseInput({
        bedCaseLabel: "Bed 10",
        treatingDoctorDemo: "Dr. Test",
        admissionDate: "2026-11-29",
        dischargeDate: "2026-11-28",
        assignedTemplateId: "morning_tablet",
      }).ok
    ).toBe(false)

    expect(
      validateWardCaseInput({
        bedCaseLabel: "Bed 10",
        treatingDoctorDemo: "Dr. Test",
        admissionDate: "2026-02-31",
        dischargeDate: "2026-03-01",
        assignedTemplateId: "morning_tablet",
      }).ok
    ).toBe(false)

    expect(
      buildCustomWardTemplate({
        templateId: "morning_tablet",
        title: 123 as unknown as string,
        order: ["bad"] as unknown as string,
      }).ok
    ).toBe(false)

    const commit = await prepareReceiptCommit(buildVerifiedRichRecord(), null)

    const nullTurn = JSON.parse(JSON.stringify(commit.record))
    nullTurn.payload.turns = [null]
    expect(validateSessionRecord(nullTurn).ok).toBe(false)
    expect(verifyReceiptSync(nullTurn).ok).toBe(false)

    const nullResult = JSON.parse(JSON.stringify(commit.record))
    nullResult.payload.turns[0].result = null
    expect(validateSessionRecord(nullResult).ok).toBe(false)

    const protoDeser = JSON.parse(
      JSON.stringify(commit.record).replace('"schemaVersion":1', '"__proto__":{"pollutedRec":true},"schemaVersion":1')
    )
    expect((await verifyStoredReceipt(protoDeser, null)).status).toBe("FAILED")
    expect(({} as Record<string, unknown>).pollutedRec).toBeUndefined()

    const badDateOrder = JSON.parse(JSON.stringify(commit.record))
    badDateOrder.payload.caseContext.admissionDate = "2026-11-29"
    badDateOrder.payload.caseContext.dischargeDate = "2026-11-20"
    expect(validateSessionRecord(badDateOrder).ok).toBe(false)
  })

  it("2. neutralizes CSV formula injection across leading/whitespace/tab/cr/multiline payloads while preserving RFC-4180 quoting", async () => {
    const vectors = [
      "=CMD|' /C calc'!A0",
      "  =1+1",
      "\t+2+3",
      "\r-1+1",
      "@SUM(1+1)",
      "safe\n=1+1",
      "safe\r\n  =1+1",
    ]
    const base = buildVerifiedRichRecord()
    const records = await Promise.all(
      vectors.map(async (v, idx) => {
        const p = structuredClone(base)
        p.sessionId = `${idx}`.repeat(32)
        p.cardSnapshot = { titleEn: v }
        return (await prepareReceiptCommit(p, null)).record
      })
    )

    const wardCsv = buildWardShiftAuditCsv(records)
    expect(wardCsv).toContain("'=CMD|' /C calc'!A0")
    expect(wardCsv).toContain("'  =1+1")
    expect(wardCsv).toContain("'\t+2+3")
    expect(wardCsv).toContain("\"'\\r'-1+1\"".replace("\\r", "\r"))
    expect(wardCsv).toContain("'@SUM(1+1)")
    expect(wardCsv).toContain('"safe\n\'=1+1"')
    expect(wardCsv).toContain('"safe\r\n\'  =1+1"')

    const wisprCsv = buildWisprFlowImportCsv(
      vectors.map((v, idx) => ({ ...SEED.lexicon[0], id: `x${idx}`, roman: v }))
    )
    for (const line of wisprCsv.split(/\r?\n/)) {
      expect(line).not.toMatch(/^[=+\-@]/)
    }
  })

  it("3. maintains WebCrypto vs sha256Portable bit-for-bit parity, preserves legacy hashes, and rejects 1-byte tamper in all optional fields", async () => {
    const richPayload = buildVerifiedRichRecord()
    const canonical = canonicalJSON(richPayload)
    const bytes = new TextEncoder().encode(canonical)

    const subtleDigest = await webcrypto.subtle.digest("SHA-256", bytes)
    const webHex = Array.from(new Uint8Array(subtleDigest), n => n.toString(16).padStart(2, "0")).join("")
    const portableHex = sha256Portable(bytes)
    expect(portableHex).toBe(webHex)

    vi.stubGlobal("crypto", { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) })
    try {
      const fallbackHex = await sha256Hex(bytes)
      expect(fallbackHex).toBe(webHex)
    } finally {
      vi.unstubAllGlobals()
    }

    const legacyTmpl = SEED.templates[0]
    let leg = createInitialState()
    const preset = SEED.presets.find(p => p.presetId === "full_pass")!
    leg = rehearsalReducer(leg, { type: "OPEN_CONSOLE", tab: "EVALUATOR" })
    leg = rehearsalReducer(leg, { type: "SELECT_PRESET", preset, template: legacyTmpl, sessionId: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" })
    leg = rehearsalReducer(leg, { type: "SET_SPEAKER", speaker: "Elder Self" })
    leg = rehearsalReducer(leg, { type: "START_PRACTICE" })
    leg = rehearsalReducer(leg, { type: "BEGIN_SUBMIT_STAGE", token: 1 })
    leg = rehearsalReducer(leg, {
      type: "SUBMIT_TURN",
      token: 1,
      stage: "A",
      input: { templateId: "morning_tablet", stage: "A", raw: "Aadhi goli subah khali pet. Double dose nahi loongi.", quality: "USABLE" },
      result: parseMedicalTeachBack({ templateId: "morning_tablet", stage: "A", raw: "Aadhi goli subah khali pet. Double dose nahi loongi.", quality: "USABLE" }),
      at: "2026-11-29T05:00:00.000Z",
    })
    leg = rehearsalReducer(leg, { type: "ADVANCE_TO_STAGE_B" })
    leg = rehearsalReducer(leg, { type: "BEGIN_SUBMIT_STAGE", token: 2 })
    leg = rehearsalReducer(leg, {
      type: "SUBMIT_TURN",
      token: 2,
      stage: "B",
      input: { templateId: "morning_tablet", stage: "B", raw: "Abhi nahi loongi. Nurse se poochhungi.", quality: "USABLE" },
      result: parseMedicalTeachBack({ templateId: "morning_tablet", stage: "B", raw: "Abhi nahi loongi. Nurse se poochhungi.", quality: "USABLE" }),
      at: "2026-11-29T05:00:10.000Z",
    })
    leg = rehearsalReducer(leg, { type: "REVIEW_DEMO" })
    leg = rehearsalReducer(leg, { type: "SET_CHECKED_ANSWERS", checked: true })
    const legacyPayload = buildReceiptPayload(leg, "2026-11-29T05:00:20.000Z")
    expect("caseContext" in legacyPayload).toBe(false)
    const legacyCommit = await prepareReceiptCommit(legacyPayload, null)
    expect(legacyCommit.record.sha256).toBe(
      sha256Portable(new TextEncoder().encode(canonicalJSON(legacyPayload)))
    )

    const richCommit = await prepareReceiptCommit(richPayload, null)
    const mutations: Array<(p: ReturnType<typeof buildVerifiedRichRecord>) => void> = [
      p => {
        p.dischargeType = "STANDARD"
        p.lamaRisksExplained = false
      },
      p => {
        p.lamaRisksExplained = false
      },
      p => {
        p.showMeStatus = "CAREGIVER_DEMO"
      },
      p => {
        p.cardSnapshot = { ...p.cardSnapshot, titleEn: "Metformin 501mg" }
      },
      p => {
        p.caseContext = { ...p.caseContext, bedCaseLabel: "Bed 19 · Demo" }
      },
    ]
    for (const mutate of mutations) {
      const forged = structuredClone(richCommit.record)
      mutate(forged.payload as ReturnType<typeof buildVerifiedRichRecord>)
      expect(verifyReceiptSync(forged).ok).toBe(false)
      expect((await verifyStoredReceipt(forged, null)).status).toBe("FAILED")
    }
  })

  it("4. survives simultaneous IndexedDB + localStorage failure, orphan card/case links, and canvas.toBlob null fallback", async () => {
    const blockedLs = {
      getItem: () => {
        throw new DOMException("SecurityError", "SecurityError")
      },
      setItem: () => {
        throw new DOMException("QuotaExceededError", "QuotaExceededError")
      },
    }
    const blockedDb = {
      transaction: async () => {
        throw new DOMException("QuotaExceededError", "QuotaExceededError")
      },
      sessions: {
        get: async () => {
          throw new DOMException("SecurityError", "SecurityError")
        },
        orderBy: () => ({
          reverse: () => ({
            toArray: async () => {
              throw new DOMException("SecurityError", "SecurityError")
            },
          }),
        }),
      },
      audioBlobs: {
        get: async () => {
          throw new DOMException("SecurityError", "SecurityError")
        },
      },
    } as unknown as TeachBackDB

    vi.stubGlobal("indexedDB", undefined)
    resetCustomCardSessionMemory()
    resetWardCasesFallback()
    resetSessionReceiptFallback(blockedDb)

    try {
      // Custom card saved & deleted under blocked localStorage survives re-read & resolves orphan selection cleanly
      const savedCard = saveCustomCardToStorageWithStatus(
        {
          templateId: "morning_tablet",
          title: "<script>alert(1)</script>",
          order: "Ek goli subah khali pet <script>",
        },
        blockedLs
      )
      expect(savedCard.persisted).toBe(false)
      expect(savedCard.savedId).toBeTruthy()
      const reloadedCards = loadSavedCustomCardsWithStatus(blockedLs)
      expect(reloadedCards.cards).toHaveLength(1)

      // Link case to the saved custom card under blocked IndexedDB, then delete both card & case
      const caseUpsert = await upsertWardCase({
        bedCaseLabel: "<script>alert(1)</script>",
        treatingDoctorDemo: "Dr. Test",
        admissionDate: "2026-11-28",
        dischargeDate: "2026-11-29",
        assignedTemplateId: "morning_tablet",
        assignedCustomCardId: savedCard.savedId!,
        assignedCardTitle: reloadedCards.cards[0].title,
      })
      expect(caseUpsert.ok).toBe(true)
      if (!caseUpsert.ok) return
      expect(caseUpsert.fallbackMemory).toBe(true)
      expect((await listWardCases()).cases.some(c => c.caseId === caseUpsert.record.caseId)).toBe(true)

      const afterCardRemove = removeCustomCardFromStorageWithStatus(savedCard.savedId!, blockedLs)
      const fallbackSelection = resolveSelectionAfterCustomDelete(
        savedCard.savedId!,
        savedCard.savedId!,
        afterCardRemove.cards
      )
      expect(fallbackSelection.resetToBuiltIn).toBe(true)
      expect(fallbackSelection.fallbackTemplate.templateId).toBe("morning_tablet")

      // Seal receipt referencing the ward case under blocked IndexedDB, then delete the ward case
      const receiptPayload = buildVerifiedRichRecord("22222222222222222222222222222222")
      receiptPayload.caseContext = {
        ...receiptPayload.caseContext,
        caseId: caseUpsert.record.caseId,
      }
      const commit = await prepareReceiptCommit(receiptPayload, null)
      const saveR = await saveReceiptAtomically(blockedDb, commit)
      expect(saveR.status).toBe("VERIFIED")

      await deleteWardCase(caseUpsert.record.caseId)
      const verifiedAfterCaseDelete = await loadAndVerifyReceipt(blockedDb, commit.record.sessionId)
      expect(verifiedAfterCaseDelete.status).toBe("VERIFIED")

      // Verify canvas.toBlob -> null falls back cleanly to toDataURL while rendering <script> safely as plain canvas text
      const drawnStrings: string[] = []
      const tinyPng =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
      const fakeCtx = {
        font: "",
        fillStyle: "",
        strokeStyle: "",
        lineWidth: 1,
        textBaseline: "top",
        textAlign: "left",
        fillRect: () => {},
        strokeRect: () => {},
        beginPath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        quadraticCurveTo: () => {},
        closePath: () => {},
        fill: () => {},
        stroke: () => {},
        fillText: (text: string) => {
          drawnStrings.push(text)
        },
        measureText: (text: string) => ({ width: text.length * 8 }),
      }
      vi.stubGlobal("document", {
        fonts: { ready: Promise.resolve() },
        createElement: () => ({
          width: 0,
          height: 0,
          getContext: () => fakeCtx,
          toBlob: (cb: (b: Blob | null) => void) => cb(null),
          toDataURL: () => tinyPng,
        }),
      })
      const xssPayload = buildVerifiedRichRecord("33333333333333333333333333333333")
      xssPayload.template = { ...xssPayload.template, title: "<script>alert(1)</script>" }
      const xssCommit = await prepareReceiptCommit(xssPayload, null)
      const blob = await renderFamilyCardBlob(xssCommit.record)
      expect(blob.type).toBe("image/png")
      expect(blob.size).toBeGreaterThan(20)
      expect(drawnStrings.some(s => s.includes("<script>alert(1)</script>"))).toBe(true)
    } finally {
      resetCustomCardSessionMemory()
      resetWardCasesFallback()
      resetSessionReceiptFallback(blockedDb)
      vi.unstubAllGlobals()
      vi.restoreAllMocks()
    }
  })
})
