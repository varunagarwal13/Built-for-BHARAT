import { describe, expect, it } from "vitest"
import type { SessionRecord, Template } from "../src/domain/contracts"
import {
  buildReceiptPayload,
  canApproveAndSeal,
  createInitialState,
  rehearsalReducer,
} from "../src/domain/machine"
import { parseMedicalTeachBack, SEED } from "../src/domain/parser"
import {
  computeFamilyCardLayout,
  FAMILY_CARD_HEIGHT,
  wrapCanvasText,
} from "../src/lib/dischargeCardCanvas"
import {
  buildWardShiftAuditCsv,
  canonicalJSON,
  computeWardShiftAuditKpis,
  prepareReceiptCommit,
  sha256Hex,
  validateSessionRecord,
  verifyStoredReceipt,
} from "../src/storage"

const SESSION_1 = "11111111111111111111111111111111"
const SESSION_2 = "22222222222222222222222222222222"
const SESSION_3 = "33333333333333333333333333333333"

function runToF6Review(
  templateId: "morning_tablet" | "eye_drop" = "eye_drop",
  sessionId = SESSION_1
) {
  const tmpl = SEED.templates.find(t => t.templateId === templateId)!
  const rawA =
    templateId === "eye_drop"
      ? "Ek boond subah aur shaam, din mein do baar. Paani se aankh mat dhona."
      : "Aadhi goli subah khali pet. Double dose nahi loongi."
  const rawB =
    templateId === "eye_drop"
      ? "Paani se aankh nahi dhoongi. Nurse se poochhungi."
      : "Abhi nahi loongi. Nurse se poochhungi."

  let s = createInitialState()
  if (templateId === "morning_tablet") {
    const preset = SEED.presets.find(p => p.presetId === "full_pass")!
    s = rehearsalReducer(s, { type: "OPEN_CONSOLE", tab: "EVALUATOR" })
    s = rehearsalReducer(s, { type: "SELECT_PRESET", preset, template: tmpl, sessionId })
  } else {
    s = rehearsalReducer(s, { type: "OPEN_CONSOLE", tab: "LIVE" })
    s = rehearsalReducer(s, { type: "SELECT_TEMPLATE", template: tmpl, sessionId })
    s = rehearsalReducer(s, { type: "SET_SPEECH_CONSENT", consented: true })
  }
  s = rehearsalReducer(s, { type: "SET_SPEAKER", speaker: "Elder Self" })
  if (templateId === "eye_drop") {
    s = rehearsalReducer(s, { type: "SET_SPEECH_CONSENT", consented: true })
  }
  s = rehearsalReducer(s, { type: "START_PRACTICE" })
  s = rehearsalReducer(s, { type: "BEGIN_SUBMIT_STAGE", token: 10 })
  s = rehearsalReducer(s, {
    type: "SUBMIT_TURN",
    token: 10,
    stage: "A",
    input: { templateId, stage: "A", raw: rawA, quality: "USABLE" },
    result: parseMedicalTeachBack({ templateId, stage: "A", raw: rawA, quality: "USABLE" }),
    at: "2026-11-29T05:00:00.000Z",
  })
  s = rehearsalReducer(s, { type: "ADVANCE_TO_STAGE_B" })
  s = rehearsalReducer(s, { type: "BEGIN_SUBMIT_STAGE", token: 11 })
  s = rehearsalReducer(s, {
    type: "SUBMIT_TURN",
    token: 11,
    stage: "B",
    input: { templateId, stage: "B", raw: rawB, quality: "USABLE" },
    result: parseMedicalTeachBack({ templateId, stage: "B", raw: rawB, quality: "USABLE" }),
    at: "2026-11-29T05:00:30.000Z",
  })
  if (templateId === "morning_tablet") {
    s = rehearsalReducer(s, { type: "REVIEW_DEMO" })
  } else {
    s = rehearsalReducer(s, { type: "ENTER_MIC_RELEASE", token: 12 })
    s = rehearsalReducer(s, { type: "MIC_RELEASE_SUCCEEDED", token: 12, releasedAt: 1000 })
    s = rehearsalReducer(s, { type: "OMIT_CLIP", disposition: "DECLINED" })
  }
  return s
}

describe("NABH ACC-12/13, AHRQ Show-Me, Canvas layout, and Ward Shift Audit CSV", () => {
  it("verifies legacy receipts without NABH/AHRQ optional fields using exact legacy SHA-256", async () => {
    const legacyTemplate: Template = {
      templateId: "morning_tablet",
      version: 1,
      title: "Morning tablet",
      provenance: "SYNTHETIC_RECONSTRUCTION",
      order: "Aadhi goli subah khali pet. Double dose nahi leni.",
      teachPrompt: "Is card ke hisaab se ghar par kya karenge? Apne shabdon mein batayein.",
      expected: {
        dose_qty: "0.5 tablet",
        timing_food: "morning+empty_stomach",
        prohibition_or_redflag: "no_extra_dose",
        frequency: null,
      },
      repairPrompts: {
        dose_qty: "Ek baar mein kitni? Goli ya boond bhi batayein.",
        timing_food: "Kab? Khaane se koi sambandh hai?",
        prohibition_or_redflag: "Is card par kya saavdhaani likhi hai?",
        frequency: "Din bhar mein kitni baar likha hai?",
      },
      scenario: {
        prompt: "Subah aath baje chai-paratha kha liya. Ab goli ke baare mein kya karenge?",
        requireGroups: [["DECLINE_NOW"], ["WAIT", "ASK_NURSE"]],
        veto: ["TAKE_NOW"],
      },
      reminderPrompt: "Is card ki ek chhoti yaad apni awaaz mein boliye.",
    }

    const legacyPayload: SessionRecord["payload"] = {
      schemaVersion: 1,
      parserVersion: "p1",
      dictionaryVersion: "d1",
      sessionId: SESSION_1,
      createdAt: "2026-10-01T08:00:00.000Z",
      kind: "EVALUATOR_DEMO",
      mode: "EVALUATOR",
      presetId: "full_pass",
      locale: "hi-IN",
      speaker: "Elder Self",
      template: legacyTemplate,
      revision: 1,
      turns: [
        {
          seq: 1,
          revision: 1,
          at: "2026-10-01T07:59:10.000Z",
          source: "EVALUATOR",
          speaker: "Elder Self",
          prompt: legacyTemplate.teachPrompt,
          input: {
            templateId: "morning_tablet",
            stage: "A",
            raw: "Aadhi goli subah khali pet. Double dose nahi loongi.",
            quality: "USABLE",
          },
          result: parseMedicalTeachBack({
            templateId: "morning_tablet",
            stage: "A",
            raw: "Aadhi goli subah khali pet. Double dose nahi loongi.",
            quality: "USABLE",
          }),
        },
        {
          seq: 2,
          revision: 1,
          at: "2026-10-01T07:59:35.000Z",
          source: "EVALUATOR",
          speaker: "Elder Self",
          prompt: legacyTemplate.scenario.prompt,
          input: {
            templateId: "morning_tablet",
            stage: "B",
            raw: "Abhi nahi loongi. Nurse se poochhungi.",
            quality: "USABLE",
          },
          result: parseMedicalTeachBack({
            templateId: "morning_tablet",
            stage: "B",
            raw: "Abhi nahi loongi. Nurse se poochhungi.",
            quality: "USABLE",
          }),
        },
      ],
      repairs: [],
      acceptedA: 1,
      acceptedB: 2,
      speechConsent: false,
      clipConsent: false,
      clipDisposition: "SCRIPTED",
      clip: null,
      review: {
        role: "DEMO_REVIEWER",
        at: "2026-10-01T08:00:00.000Z",
        checkedAnswers: true,
        checkedClip: false,
        followUp: null,
      },
    }

    const expectedLegacySha = await sha256Hex(
      new TextEncoder().encode(canonicalJSON(legacyPayload))
    )
    const legacyRecord: SessionRecord = {
      sessionId: SESSION_1,
      createdAt: legacyPayload.createdAt,
      templateId: "morning_tablet",
      kind: "EVALUATOR_DEMO",
      payload: legacyPayload,
      sha256: expectedLegacySha,
    }

    expect(canonicalJSON(legacyPayload)).not.toContain("dischargeType")
    expect(canonicalJSON(legacyPayload)).not.toContain("showMeStatus")
    const verified = await verifyStoredReceipt(legacyRecord, null)
    expect(verified.status).toBe("VERIFIED")
  })

  it("blocks Show-Me cards when unselected, enforces combined LAMA + Show-Me gate, seals exact status, and isolates resets", async () => {
    let s = runToF6Review("eye_drop")
    expect(s.template?.requiresShowMeCheck).toBe(true)
    expect(s.dischargeType).toBe("STANDARD")
    expect(s.showMeStatus).toBeUndefined()

    // Checking answers alone without Show-Me selection MUST remain blocked (never defaults to OBSERVED_SAFE)
    s = rehearsalReducer(s, { type: "SET_CHECKED_ANSWERS", checked: true })
    expect(canApproveAndSeal(s).ok).toBe(false)
    expect(() => buildReceiptPayload(s, "2026-11-29T05:01:00.000Z")).toThrow(/Show-Me/i)

    // Attempting to force NOT_REQUIRED on a requiresShowMeCheck card is ignored
    const afterInvalid = rehearsalReducer(s, { type: "SET_SHOW_ME_STATUS", status: "NOT_REQUIRED" })
    expect(afterInvalid.showMeStatus).toBeUndefined()
    expect(canApproveAndSeal(afterInvalid).ok).toBe(false)

    // Explicit OBSERVED_SAFE selection satisfies STANDARD Show-Me gate
    const sObserved = rehearsalReducer(s, { type: "SET_SHOW_ME_STATUS", status: "OBSERVED_SAFE" })
    expect(canApproveAndSeal(sObserved)).toEqual({ ok: true, kind: "LIVE_REHEARSAL" })
    const stdPayload = buildReceiptPayload(sObserved, "2026-11-29T05:01:00.000Z")
    expect("lamaRisksExplained" in stdPayload).toBe(false)
    expect(stdPayload.dischargeType).toBe("STANDARD")
    expect(stdPayload.showMeStatus).toBe("OBSERVED_SAFE")

    // Combined LAMA + Show-Me gate: LAMA checkbox alone is insufficient when Show-Me is unselected
    let sLama = rehearsalReducer(s, { type: "SET_DISCHARGE_TYPE", dischargeType: "LAMA" })
    sLama = rehearsalReducer(sLama, { type: "SET_LAMA_RISKS_EXPLAINED", checked: true })
    expect(canApproveAndSeal(sLama).ok).toBe(false)

    // Show-Me selected without LAMA checkbox is also insufficient
    let sShowMeFirst = rehearsalReducer(s, { type: "SET_SHOW_ME_STATUS", status: "CORRECTED_AT_BEDSIDE" })
    sShowMeFirst = rehearsalReducer(sShowMeFirst, { type: "SET_DISCHARGE_TYPE", dischargeType: "LAMA" })
    expect(canApproveAndSeal(sShowMeFirst).ok).toBe(false)

    // Checking both LAMA risks AND selecting Show-Me enables sealing
    const sReady = rehearsalReducer(sLama, { type: "SET_SHOW_ME_STATUS", status: "CORRECTED_AT_BEDSIDE" })
    expect(canApproveAndSeal(sReady)).toEqual({ ok: true, kind: "LIVE_REHEARSAL" })

    const lamaPayload = buildReceiptPayload(sReady, "2026-11-29T05:01:00.000Z")
    expect(lamaPayload.dischargeType).toBe("LAMA")
    expect(lamaPayload.lamaRisksExplained).toBe(true)
    expect(lamaPayload.showMeStatus).toBe("CORRECTED_AT_BEDSIDE")
    expect(lamaPayload.cardSnapshot).toEqual({
      titleHi: "आँख की दवाई (ड्रॉप)",
      titleEn: "Eye-drop card",
      medicationChange: "NEW",
    })

    const { record } = await prepareReceiptCommit(lamaPayload, null)
    expect((await verifyStoredReceipt(record, null)).status).toBe("VERIFIED")

    // 1-byte / field mutation on dischargeType or showMeStatus must fail SHA-256 verification
    const mutatedDischarge = structuredClone(record)
    mutatedDischarge.payload.dischargeType = "STANDARD"
    expect((await verifyStoredReceipt(mutatedDischarge, null)).status).toBe("FAILED")

    const mutatedShowMe = structuredClone(record)
    mutatedShowMe.payload.showMeStatus = "CAREGIVER_DEMO"
    expect((await verifyStoredReceipt(mutatedShowMe, null)).status).toBe("FAILED")

    // Cross-session isolation: discarding from F6 or completing F7 -> OPEN_CONSOLE -> SELECT_TEMPLATE clears prior CORRECTED_AT_BEDSIDE back to undefined
    const eyeDrop = SEED.templates.find(t => t.templateId === "eye_drop")!
    let nextFromF6 = rehearsalReducer(sReady, { type: "DISCARD_DRAFT", targetFrame: "F2", tab: "LIVE" })
    expect(nextFromF6.showMeStatus).toBe("NOT_REQUIRED")
    nextFromF6 = rehearsalReducer(nextFromF6, {
      type: "SELECT_TEMPLATE",
      template: eyeDrop,
      sessionId: SESSION_2,
    })
    expect(nextFromF6.showMeStatus).toBeUndefined()

    const prepared = await prepareReceiptCommit(lamaPayload, null)
    let sealedState = rehearsalReducer(sReady, {
      type: "APPROVE_AND_SEAL",
      token: 99,
      prepared,
    })
    sealedState = rehearsalReducer(sealedState, {
      type: "COMMIT_SUCCEEDED",
      token: 99,
      record: prepared.record,
      audio: null,
    })
    let nextFromF7 = rehearsalReducer(sealedState, { type: "OPEN_CONSOLE", tab: "LIVE" })
    expect(nextFromF7.showMeStatus).toBe("NOT_REQUIRED")
    nextFromF7 = rehearsalReducer(nextFromF7, {
      type: "SELECT_TEMPLATE",
      template: eyeDrop,
      sessionId: SESSION_2,
    })
    expect(nextFromF7.showMeStatus).toBeUndefined()

    // Non-Show-Me cards (morning_tablet) preserve NOT_REQUIRED parity cleanly
    let morning = runToF6Review("morning_tablet", SESSION_3)
    expect(morning.template?.requiresShowMeCheck).toBe(false)
    expect(morning.showMeStatus).toBe("NOT_REQUIRED")
    morning = rehearsalReducer(morning, { type: "SET_CHECKED_ANSWERS", checked: true })
    expect(canApproveAndSeal(morning)).toEqual({ ok: true, kind: "EVALUATOR_DEMO" })
    expect(buildReceiptPayload(morning, "2026-11-29T05:02:00.000Z").showMeStatus).toBe("NOT_REQUIRED")
  })

  it("computes overflow-safe 1080x1350 card layout with >=16px margin even with STOP OLD MED + NABH strip + 3 order lines", () => {
    for (const hasStopOldMed of [false, true]) {
      for (const hasNabhSafetyStrip of [false, true]) {
        for (const orderLinesCount of [1, 2, 3]) {
          const layout = computeFamilyCardLayout({
            hasStopOldMed,
            hasNabhSafetyStrip,
            orderLinesCount,
          })
          const headerBottom = layout.sheet.y + layout.headerHeight
          if (layout.stopStrip) {
            expect(layout.stopStrip.y - headerBottom).toBeGreaterThanOrEqual(16)
            expect(layout.orderEyebrowY - (layout.stopStrip.y + layout.stopStrip.height)).toBeGreaterThanOrEqual(16)
          } else {
            expect(layout.orderEyebrowY - headerBottom).toBeGreaterThanOrEqual(16)
          }
          expect(layout.dividerY - (layout.tilesY + layout.tilesHeight)).toBeGreaterThanOrEqual(16)
          expect(layout.spokenEyebrowY - layout.dividerY).toBeGreaterThanOrEqual(16)
          expect(layout.scenarioBox.y - (layout.spokenBox.y + layout.spokenBox.height)).toBeGreaterThanOrEqual(16)
          expect(layout.audioBox.y - (layout.scenarioBox.y + layout.scenarioBox.height)).toBeGreaterThanOrEqual(16)

          const audioBottom = layout.audioBox.y + layout.audioBox.height
          if (layout.nabhStrip) {
            expect(layout.nabhStrip.y - audioBottom).toBeGreaterThanOrEqual(16)
            expect(layout.footerY - (layout.nabhStrip.y + layout.nabhStrip.height)).toBeGreaterThanOrEqual(16)
          } else {
            expect(layout.footerY - audioBottom).toBeGreaterThanOrEqual(16)
          }
          expect(layout.sealY + layout.sealSize).toBeLessThan(layout.sheetBottom)
          expect(layout.sheetBottom).toBeLessThan(FAMILY_CARD_HEIGHT)
        }
      }
    }

    const measurer = { measureText: (text: string) => ({ width: text.length * 10 }) }
    const capped = wrapCanvasText(
      measurer,
      "तेज दर्द, लालिमा या बहुत लंबी चेतावनी जो दो लाइनों से ज्यादा हो जाए और कटनी चाहिए",
      220,
      2
    )
    expect(capped).toHaveLength(2)
    expect(capped[1].endsWith("…")).toBe(true)
  })

  it("exports Ward Shift Audit CSV for empty lists with BOM, headers, and zero KPIs", () => {
    const csv = buildWardShiftAuditCsv([])
    expect(csv.startsWith("\uFEFFreceiptId,sealedAt,cardId,cardTitle,dischargeType,")).toBe(true)
    const lines = csv.slice(1).trimEnd().split("\n")
    expect(lines).toHaveLength(2)
    expect(lines[1]).toContain("SHIFT_SUMMARY")
    expect(lines[1]).toContain("Rehearsal Receipts: 0")
    expect(lines[1]).not.toContain("Total Discharges")
    expect(lines[1]).toContain("First-Pass Green %: 0%")
    expect(lines[1]).toContain("Median Elapsed Seconds: 0")
  })

  it("computes multi-receipt Ward Shift Audit KPIs accurately and preserves Devanagari UTF-8 BOM", async () => {
    // 1) Clean first-pass GREEN eye drop (40s elapsed)
    let s1 = runToF6Review("eye_drop")
    s1 = rehearsalReducer(s1, { type: "SET_CHECKED_ANSWERS", checked: true })
    s1 = rehearsalReducer(s1, { type: "SET_SHOW_ME_STATUS", status: "OBSERVED_SAFE" })
    const p1 = buildReceiptPayload(s1, "2026-11-29T05:00:40.000Z")
    const r1 = (await prepareReceiptCommit(p1, null)).record

    // 2) Morning tablet with politeness catch + 1 repair + LAMA (90s elapsed)
    const tmplM = SEED.templates.find(t => t.templateId === "morning_tablet")!
    let r2State = createInitialState()
    r2State = rehearsalReducer(r2State, { type: "OPEN_CONSOLE", tab: "LIVE" })
    r2State = rehearsalReducer(r2State, { type: "SELECT_TEMPLATE", template: tmplM, sessionId: SESSION_2 })
    r2State = rehearsalReducer(r2State, { type: "SET_SPEAKER", speaker: "Caregiver Co-Verified" })
    r2State = rehearsalReducer(r2State, { type: "SET_SPEECH_CONSENT", consented: true })
    r2State = rehearsalReducer(r2State, { type: "START_PRACTICE" })
    r2State = rehearsalReducer(r2State, { type: "BEGIN_SUBMIT_STAGE", token: 20 })
    r2State = rehearsalReducer(r2State, {
      type: "SUBMIT_TURN",
      token: 20,
      stage: "A",
      input: { templateId: "morning_tablet", stage: "A", raw: "Haan ji, theek hai beta.", quality: "USABLE" },
      result: parseMedicalTeachBack({ templateId: "morning_tablet", stage: "A", raw: "Haan ji, theek hai beta.", quality: "USABLE" }),
      at: "2026-11-29T06:00:00.000Z",
    })
    r2State = rehearsalReducer(r2State, { type: "START_REPAIR" })
    r2State = rehearsalReducer(r2State, { type: "RESUME_AFTER_REPAIR" })
    r2State = rehearsalReducer(r2State, { type: "BEGIN_SUBMIT_STAGE", token: 21 })
    r2State = rehearsalReducer(r2State, {
      type: "SUBMIT_TURN",
      token: 21,
      stage: "A",
      input: { templateId: "morning_tablet", stage: "A", raw: "Aadhi goli subah khali pet. Double dose nahi loongi.", quality: "USABLE" },
      result: parseMedicalTeachBack({ templateId: "morning_tablet", stage: "A", raw: "Aadhi goli subah khali pet. Double dose nahi loongi.", quality: "USABLE" }),
      at: "2026-11-29T06:00:50.000Z",
    })
    r2State = rehearsalReducer(r2State, { type: "ADVANCE_TO_STAGE_B" })
    r2State = rehearsalReducer(r2State, { type: "BEGIN_SUBMIT_STAGE", token: 22 })
    r2State = rehearsalReducer(r2State, {
      type: "SUBMIT_TURN",
      token: 22,
      stage: "B",
      input: { templateId: "morning_tablet", stage: "B", raw: "Abhi nahi loongi. Nurse se poochhungi.", quality: "USABLE" },
      result: parseMedicalTeachBack({ templateId: "morning_tablet", stage: "B", raw: "Abhi nahi loongi. Nurse se poochhungi.", quality: "USABLE" }),
      at: "2026-11-29T06:01:10.000Z",
    })
    r2State = rehearsalReducer(r2State, { type: "ENTER_MIC_RELEASE", token: 23 })
    r2State = rehearsalReducer(r2State, { type: "MIC_RELEASE_SUCCEEDED", token: 23, releasedAt: 1000 })
    r2State = rehearsalReducer(r2State, { type: "OMIT_CLIP", disposition: "DECLINED" })
    r2State = rehearsalReducer(r2State, { type: "SET_CHECKED_ANSWERS", checked: true })
    r2State = rehearsalReducer(r2State, { type: "SET_DISCHARGE_TYPE", dischargeType: "LAMA" })
    r2State = rehearsalReducer(r2State, { type: "SET_LAMA_RISKS_EXPLAINED", checked: true })
    const p2 = buildReceiptPayload(r2State, "2026-11-29T06:01:30.000Z")
    const r2 = (await prepareReceiptCommit(p2, null)).record

    // 3) Third record (Hindi title snapshot, 20s elapsed, first-pass)
    let s3 = runToF6Review("eye_drop", SESSION_3)
    s3 = rehearsalReducer(s3, { type: "SET_CHECKED_ANSWERS", checked: true })
    s3 = rehearsalReducer(s3, { type: "SET_SHOW_ME_STATUS", status: "CAREGIVER_DEMO" })
    const p3 = {
      ...buildReceiptPayload(s3, "2026-11-29T05:00:20.000Z"),
      cardSnapshot: { titleEn: "आँख की दवाई (Custom)" },
    }
    const r3 = (await prepareReceiptCommit(p3, null)).record

    const kpis = computeWardShiftAuditKpis([r1, r2, r3])
    expect(kpis).toEqual({
      totalDischarges: 3,
      firstPassGreenPct: 66.7,
      politenessCatches: 1,
      lamaCount: 1,
      medianElapsedSeconds: 40, // sorted [20, 40, 90]
    })

    const csv = buildWardShiftAuditCsv([r1, r2, r3])
    expect(csv.startsWith("\uFEFF")).toBe(true)
    expect(csv).toContain("आँख की दवाई (Custom)")
    expect(csv).toContain("CAREGIVER_DEMO")
    expect(csv).toContain("SHIFT_SUMMARY,Rehearsal Receipts: 3,First-Pass Green %: 66.7%,Politeness Catches: 1,LAMA Count: 1,Median Elapsed Seconds: 40")
    expect(csv).not.toContain("Total Discharges")
  })

  it("never fabricates OBSERVED_SAFE in CSV for legacy records missing showMeStatus", async () => {
    const legacyEye = structuredClone(
      (
        await prepareReceiptCommit(
          buildReceiptPayload(
            rehearsalReducer(
              rehearsalReducer(runToF6Review("eye_drop"), { type: "SET_CHECKED_ANSWERS", checked: true }),
              { type: "SET_SHOW_ME_STATUS", status: "CORRECTED_AT_BEDSIDE" }
            ),
            "2026-11-29T05:00:40.000Z"
          ),
          null
        )
      ).record
    )
    delete legacyEye.payload.showMeStatus
    const csv = buildWardShiftAuditCsv([legacyEye])
    expect(csv).not.toContain("OBSERVED_SAFE")
  })

  it("neutralizes CSV formula injection cells (=, +, -, @, tab, cr) before RFC-4180 quoting", async () => {
    let s = runToF6Review("eye_drop")
    s = rehearsalReducer(s, { type: "SET_CHECKED_ANSWERS", checked: true })
    s = rehearsalReducer(s, { type: "SET_SHOW_ME_STATUS", status: "OBSERVED_SAFE" })
    const base = buildReceiptPayload(s, "2026-11-29T05:00:40.000Z")
    const makeEvilRecord = async (sessionId: string, cardTitle: string): Promise<SessionRecord> => {
      const payload = { ...base, sessionId, cardSnapshot: { titleEn: cardTitle } }
      return (await prepareReceiptCommit(payload, null)).record
    }

    const recEq = await makeEvilRecord(SESSION_1, "=1+1")
    const recPlus = await makeEvilRecord(SESSION_2, "+2 drops")
    const recAt = await makeEvilRecord(SESSION_3, "  -cmd(\"calc\")")
    const recTab = await makeEvilRecord("44444444444444444444444444444444", "\t@SUM(A1)")

    const csv = buildWardShiftAuditCsv([recEq, recPlus, recAt, recTab])
    expect(csv).toContain("'=1+1")
    expect(csv).toContain("'+2 drops")
    expect(csv).toContain("\"'  -cmd(\"\"calc\"\")\"")
    expect(csv).toContain("'\t@SUM(A1)")
    expect(csv).not.toMatch(/^=1\+1/m)
    expect(csv).not.toContain(",=1+1,")
    expect(csv).not.toContain(",+2 drops,")
  })

  it("omits empty caseContext in canonicalJSON for legacy compatibility and fails SHA-256 on 1-byte tamper", async () => {
    let s = runToF6Review("morning_tablet")
    s = rehearsalReducer(s, { type: "SET_CHECKED_ANSWERS", checked: true })
    const cleanPayload = buildReceiptPayload(s, "2026-11-29T05:00:40.000Z")
    expect("caseContext" in cleanPayload).toBe(false)
    expect(canonicalJSON(cleanPayload)).not.toContain("caseContext")

    const cleanCommit = await prepareReceiptCommit(cleanPayload, null)
    expect(validateSessionRecord(cleanCommit.record)).toEqual({ ok: true })
    expect((await verifyStoredReceipt(cleanCommit.record, null)).status).toBe("VERIFIED")

    s = rehearsalReducer(s, { type: "SET_NURSE_ID_DEMO", value: "RN-402" })
    s = rehearsalReducer(s, {
      type: "UPDATE_CASE_CONTEXT",
      patch: {
        caseId: "case-18",
        bedCaseLabel: "Bed 18 · Demo Case",
        treatingDoctorDemo: "Dr. Rao · Unit 1",
        procedureNote: "Oral discharge regimen",
        admissionDate: "2026-11-28",
        dischargeDate: "2026-11-29",
      },
    })
    const populatedPayload = buildReceiptPayload(s, "2026-11-29T05:00:45.000Z")
    expect(populatedPayload.caseContext).toEqual({
      caseId: "case-18",
      nurseIdDemo: "RN-402",
      bedCaseLabel: "Bed 18 · Demo Case",
      treatingDoctorDemo: "Dr. Rao · Unit 1",
      procedureNote: "Oral discharge regimen",
      admissionDate: "2026-11-28",
      dischargeDate: "2026-11-29",
    })
    const populatedCommit = await prepareReceiptCommit(populatedPayload, null)
    expect(validateSessionRecord(populatedCommit.record)).toEqual({ ok: true })
    expect((await verifyStoredReceipt(populatedCommit.record, null)).status).toBe("VERIFIED")

    // Any 1-byte tamper in caseContext MUST fail SHA-256 verification
    for (const key of [
      "caseId",
      "nurseIdDemo",
      "bedCaseLabel",
      "treatingDoctorDemo",
      "procedureNote",
      "admissionDate",
      "dischargeDate",
    ] as const) {
      const tampered = structuredClone(populatedCommit.record)
      const original = tampered.payload.caseContext![key]!
      tampered.payload.caseContext![key] = `${original.slice(0, -1)}X`
      expect((await verifyStoredReceipt(tampered, null)).status).toBe("FAILED")
    }

    // Stale PreparedCommit guard rejects commit after caseContext edit
    const editedAfterPrepare = rehearsalReducer(s, {
      type: "UPDATE_CASE_CONTEXT",
      patch: { bedCaseLabel: "Bed 19 · Changed" },
    })
    const blocked = rehearsalReducer(editedAfterPrepare, {
      type: "APPROVE_AND_SEAL",
      token: 88,
      prepared: populatedCommit,
    })
    expect(blocked.voiceState).toBe("nurse_review")

    // Validator rejects malformed caseContext bounds/control chars
    const badCtrl = structuredClone(populatedCommit.record)
    badCtrl.payload.caseContext!.bedCaseLabel = "Bed\n18"
    expect(validateSessionRecord(badCtrl).ok).toBe(false)

    const badDate = structuredClone(populatedCommit.record)
    badDate.payload.caseContext!.dischargeDate = "29-11-2026"
    expect(validateSessionRecord(badDate).ok).toBe(false)
  })
})
