import "fake-indexeddb/auto"
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  buildReceiptPayload,
  createInitialState,
  getLocalIsoDate,
  rehearsalReducer,
} from "../src/domain/machine"
import { parseMedicalTeachBack, SEED } from "../src/domain/parser"
import {
  buildInitialWardCaseSeeds,
  deleteWardCase,
  listWardCases,
  prepareReceiptCommit,
  resetWardCasesFallback,
  updateWardCaseStatus,
  upsertWardCase,
  verifyStoredReceipt,
} from "../src/storage"

const SESSION_WC_1 = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
const SESSION_WC_2 = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

afterEach(() => {
  vi.restoreAllMocks()
  resetWardCasesFallback()
})

describe("Isolated Ward Cases IndexedDB (samajh_ward_cases_v1) & Dual-View Handoff", () => {
  it("seeds 3 realistic fictional demo cases on first open using IST-safe local dates", async () => {
    expect(getLocalIsoDate(new Date(2026, 10, 29, 0, 15, 0))).toBe("2026-11-29")
    const expectedSeeds = buildInitialWardCaseSeeds()
    expect(expectedSeeds).toHaveLength(3)

    const { cases, fallbackMemory } = await listWardCases()
    expect(fallbackMemory).toBe(false)
    expect(cases).toHaveLength(3)
    expect(new Set(cases.map(c => c.assignedTemplateId))).toEqual(
      new Set(["morning_tablet", "eye_drop", "maternity_label"])
    )
    expect(cases.every(c => c.followUpStatus === "PENDING")).toBe(true)
  })

  it("validates dischargeDate < admissionDate, upserts fictional case, updates status, and deletes safely", async () => {
    await listWardCases()

    const badDate = await upsertWardCase({
      bedCaseLabel: "Bed 18 · Demo Case",
      treatingDoctorDemo: "Dr. Rao · Unit 1",
      procedureNote: "Oral morning tablet",
      admissionDate: "2026-11-29",
      dischargeDate: "2026-11-27",
      assignedTemplateId: "morning_tablet",
    })
    expect(badDate).toEqual({
      ok: false,
      error: "Discharge date cannot be before admission date.",
    })

    const created = await upsertWardCase({
      bedCaseLabel: "Bed 18 ·\u0007 Demo Case",
      treatingDoctorDemo: "Dr. Rao · Unit 1",
      procedureNote: "Oral discharge regimen",
      admissionDate: "2026-11-28",
      dischargeDate: "2026-11-29",
      assignedTemplateId: "morning_tablet",
    })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    expect(created.record.bedCaseLabel).toBe("Bed 18 · Demo Case")
    expect(created.record.followUpStatus).toBe("PENDING")

    const afterFollowUp = await updateWardCaseStatus(
      created.record.caseId,
      "NEEDS_FOLLOW_UP",
      SESSION_WC_1
    )
    expect(afterFollowUp?.followUpStatus).toBe("NEEDS_FOLLOW_UP")
    expect(afterFollowUp?.lastReceiptId).toBe(SESSION_WC_1)

    const afterCleared = await updateWardCaseStatus(
      created.record.caseId,
      "CLEARED",
      SESSION_WC_2
    )
    expect(afterCleared?.followUpStatus).toBe("CLEARED")
    expect(afterCleared?.lastReceiptId).toBe(SESSION_WC_2)

    // Deleting a case keeps previously sealed receipt verifiable via embedded caseContext snapshot
    const tmpl = SEED.templates.find(t => t.templateId === "morning_tablet")!
    let s = createInitialState()
    s = rehearsalReducer(s, { type: "OPEN_CONSOLE", tab: "LIVE" })
    s = rehearsalReducer(s, { type: "HANDOFF_CASE_TO_PATIENT", wardCase: afterCleared! })
    expect(s.viewRole).toBe("PATIENT")
    expect(s.handoffTemplateId).toBe("morning_tablet")
    expect(s.caseContext.bedCaseLabel).toBe("Bed 18 · Demo Case")

    s = rehearsalReducer(s, {
      type: "START_PATIENT_HANDOFF_REHEARSAL",
      template: tmpl,
      sessionId: SESSION_WC_2,
    })
    s = rehearsalReducer(s, { type: "SET_SPEAKER", speaker: "Elder Self" })
    s = rehearsalReducer(s, { type: "SET_SPEECH_CONSENT", consented: true })
    s = rehearsalReducer(s, { type: "START_PRACTICE" })
    s = rehearsalReducer(s, { type: "BEGIN_SUBMIT_STAGE", token: 10 })
    const rawA = "Aadhi goli subah khali pet. Double dose nahi leni."
    s = rehearsalReducer(s, {
      type: "SUBMIT_TURN",
      token: 10,
      stage: "A",
      input: { templateId: "morning_tablet", stage: "A", raw: rawA, quality: "USABLE" },
      result: parseMedicalTeachBack({ templateId: "morning_tablet", stage: "A", raw: rawA, quality: "USABLE" }),
      at: "2026-11-29T05:00:00.000Z",
    })
    s = rehearsalReducer(s, { type: "ADVANCE_TO_STAGE_B" })
    s = rehearsalReducer(s, { type: "BEGIN_SUBMIT_STAGE", token: 11 })
    const rawB = "Abhi nahi loongi. Nurse se poochhungi."
    s = rehearsalReducer(s, {
      type: "SUBMIT_TURN",
      token: 11,
      stage: "B",
      input: { templateId: "morning_tablet", stage: "B", raw: rawB, quality: "USABLE" },
      result: parseMedicalTeachBack({ templateId: "morning_tablet", stage: "B", raw: rawB, quality: "USABLE" }),
      at: "2026-11-29T05:00:25.000Z",
    })
    s = rehearsalReducer(s, { type: "ENTER_MIC_RELEASE", token: 12 })
    s = rehearsalReducer(s, { type: "MIC_RELEASE_SUCCEEDED", token: 12, releasedAt: 1000 })
    s = rehearsalReducer(s, { type: "OMIT_CLIP", disposition: "DECLINED" })
    s = rehearsalReducer(s, { type: "SET_CHECKED_ANSWERS", checked: true })
    const sealed = (await prepareReceiptCommit(buildReceiptPayload(s, "2026-11-29T05:01:00.000Z"), null))
      .record

    const delRes = await deleteWardCase(created.record.caseId)
    expect(delRes.deleted).toBe(true)
    const afterDeleteList = await listWardCases()
    expect(afterDeleteList.cases.some(c => c.caseId === created.record.caseId)).toBe(false)
    expect((await verifyStoredReceipt(sealed, null)).status).toBe("VERIFIED")
  })

  it("falls back cleanly to module-level memory when IndexedDB throws SecurityError", async () => {
    vi.spyOn(globalThis, "indexedDB", "get").mockImplementation(() => {
      throw new DOMException("IndexedDB blocked", "SecurityError")
    })

    const initial = await listWardCases()
    expect(initial.fallbackMemory).toBe(true)
    expect(initial.cases).toHaveLength(3)

    const added = await upsertWardCase({
      bedCaseLabel: "Bed 99 · Fallback Case",
      treatingDoctorDemo: "Dr. Sen · Demo",
      admissionDate: "2026-11-29",
      dischargeDate: "2026-11-29",
      assignedTemplateId: "eye_drop",
    })
    expect(added.ok).toBe(true)
    if (!added.ok) return
    expect(added.fallbackMemory).toBe(true)

    const updated = await updateWardCaseStatus(added.record.caseId, "CLEARED", SESSION_WC_1)
    expect(updated?.followUpStatus).toBe("CLEARED")

    const del = await deleteWardCase(added.record.caseId)
    expect(del).toEqual({ deleted: true, fallbackMemory: true })
  })

  it("resets per-session caseContext cleanly across DISCARD_DRAFT, OPEN_CONSOLE, and SELECT_TEMPLATE", () => {
    const seeds = buildInitialWardCaseSeeds()
    const tmpl = SEED.templates.find(t => t.templateId === "eye_drop")!
    let s = createInitialState()
    s = rehearsalReducer(s, { type: "OPEN_CONSOLE", tab: "LIVE" })
    s = rehearsalReducer(s, { type: "SET_NURSE_ID_DEMO", value: "RN-402" })
    s = rehearsalReducer(s, { type: "HANDOFF_CASE_TO_PATIENT", wardCase: seeds[0] })
    expect(s.caseContext.bedCaseLabel).toBe("Bed 14 · Fictional Case A")

    const afterDiscard = rehearsalReducer(s, { type: "DISCARD_DRAFT", targetFrame: "F2", tab: "LIVE" })
    expect(afterDiscard.viewRole).toBe("NURSE")
    expect(afterDiscard.caseContext).toEqual({})
    expect(afterDiscard.nurseIdDemo).toBe("RN-402")

    const handed = rehearsalReducer(afterDiscard, {
      type: "HANDOFF_CASE_TO_PATIENT",
      wardCase: seeds[0],
    })
    const backToNurse = rehearsalReducer(handed, { type: "SET_VIEW_ROLE", viewRole: "NURSE" })
    expect(backToNurse.caseContext).toEqual({})

    const selected = rehearsalReducer(handed, {
      type: "SELECT_TEMPLATE",
      template: tmpl,
      sessionId: SESSION_WC_1,
    })
    expect(selected.caseContext).toEqual({})
    expect(selected.viewRole).toBe("NURSE")

    const reopened = rehearsalReducer(handed, { type: "OPEN_CONSOLE", tab: "EVALUATOR" })
    expect(reopened.caseContext).toEqual({})
    expect(reopened.viewRole).toBe("NURSE")
  })
})
