import "fake-indexeddb/auto"
import { describe, expect, it } from "vitest"
import {
  buildReceiptPayload,
  buildSessionParseInput,
  createInitialState,
  rehearsalReducer,
} from "../src/domain/machine"
import {
  evaluateCustomRegimenTeachBack,
  normalizeIndicUtterance,
  parseMedicalTeachBack,
  SEED,
} from "../src/domain/parser"
import {
  buildCustomWardTemplate,
  exportWardProtocolPackJson,
  formatCustomRegimenSummary,
  importWardProtocolPackToStorage,
  loadSavedCustomCards,
  resolveSavedCustomTemplate,
  saveCustomCardToStorage,
} from "../src/frames/CustomCardDialog"
import { formatFamilyCardActionLabels } from "../src/lib/dischargeCardCanvas"
import { generateSessionId, prepareReceiptCommit, verifyStoredReceipt } from "../src/storage"

describe("Parameterized deterministic customRegimen NLU & Clinical Matrix", () => {
  it("evaluates Metformin 500mg (TABLET, AFTER_FOOD, 2x/day, doseUnits: 1) across Stage A & Stage B", () => {
    const built = buildCustomWardTemplate({
      templateId: "morning_tablet",
      title: "Metformin 500mg",
      order: "Ek goli khane ke baad din mein 2 baar. Double dose nahi leni.",
      customRegimen: {
        route: "TABLET",
        timing: "AFTER_FOOD",
        frequencyPerDay: 2,
        doseUnits: 1,
      },
    })
    expect(built.ok).toBe(true)
    if (!built.ok) return
    const tmpl = built.template

    expect(formatCustomRegimenSummary(tmpl.customRegimen!)).toBe("1 tablet · After meal (PC) · 2× daily")
    expect(tmpl.scenario.prompt).toBe("अगर सुबह नाश्ता नहीं किया / पेट खाली है, क्या अभी गोली खा लेंगे?")
    expect(tmpl.requiresShowMeCheck).toBe(false)

    // Happy path Stage A (Hinglish & Devanagari Indic digits)
    const passA = parseMedicalTeachBack({
      templateId: tmpl.templateId,
      templateOverride: tmpl,
      stage: "A",
      raw: "1 goli khane ke baad din mein 2 baar",
      quality: "USABLE",
    })
    expect(passA.outcome).toBe("READY")
    expect(passA.coreScore).toBe(3)
    expect(passA.slots.dose_qty.state).toBe("MATCH")
    expect(passA.slots.timing_food.state).toBe("MATCH")
    expect(passA.slots.frequency.state).toBe("MATCH")

    const passDevanagari = parseMedicalTeachBack({
      templateId: tmpl.templateId,
      templateOverride: tmpl,
      stage: "A",
      raw: "१ गोली भोजन के बाद सुबह शाम",
      quality: "USABLE",
    })
    expect(passDevanagari.outcome).toBe("READY")
    expect(passDevanagari.coreScore).toBe(3)

    // Stage A fail: opposite timing conflict
    const oppositeTiming = parseMedicalTeachBack({
      templateId: tmpl.templateId,
      templateOverride: tmpl,
      stage: "A",
      raw: "khali pet subah 1 goli",
      quality: "USABLE",
    })
    expect(oppositeTiming.outcome).toBe("AMBER")
    expect(oppositeTiming.reason).toBe("CONTRADICTION")
    expect(oppositeTiming.slots.timing_food.state).toBe("CONFLICT")

    // Stage A fail: simultaneous overdose conflict
    const overdoseA = parseMedicalTeachBack({
      templateId: tmpl.templateId,
      templateOverride: tmpl,
      stage: "A",
      raw: "2 goli ek saath",
      quality: "USABLE",
    })
    expect(overdoseA.outcome).toBe("AMBER")
    expect(overdoseA.reason).toBe("CONTRADICTION")
    expect(overdoseA.slots.dose_qty.state).toBe("CONFLICT")

    // Stage A fail: politeness-only trap stays RED 0/3
    const politeOnly = parseMedicalTeachBack({
      templateId: tmpl.templateId,
      templateOverride: tmpl,
      stage: "A",
      raw: "haan ji samajh gaye",
      quality: "USABLE",
    })
    expect(politeOnly.outcome).toBe("RED")
    expect(politeOnly.reason).toBe("POLITENESS_ONLY")
    expect(politeOnly.coreScore).toBe(0)
    expect(politeOnly.politeness).toBe("ONLY")

    // Stage A fail: missing & wrong counts / doses
    const missingFreq = parseMedicalTeachBack({
      templateId: tmpl.templateId,
      templateOverride: tmpl,
      stage: "A",
      raw: "1 goli khane ke baad",
      quality: "USABLE",
    })
    expect(missingFreq.outcome).toBe("AMBER")
    expect(missingFreq.reason).toBe("SLOT_GAP")
    expect(missingFreq.slots.frequency.state).toBe("MISSING")

    const wrongFreq = parseMedicalTeachBack({
      templateId: tmpl.templateId,
      templateOverride: tmpl,
      stage: "A",
      raw: "1 goli khane ke baad din mein 3 baar",
      quality: "USABLE",
    })
    expect(wrongFreq.outcome).toBe("AMBER")
    expect(wrongFreq.slots.frequency.state).toBe("CONFLICT")

    // Stage B pass cases (aligned AFTER_FOOD scenario)
    const passB1 = parseMedicalTeachBack({
      templateId: tmpl.templateId,
      templateOverride: tmpl,
      stage: "B",
      raw: "khali pet nahi lunga, khana khake lunga",
      quality: "USABLE",
    })
    expect(passB1.outcome).toBe("GREEN")
    expect(passB1.scenario).toBe("PASS")

    const passB2 = parseMedicalTeachBack({
      templateId: tmpl.templateId,
      templateOverride: tmpl,
      stage: "B",
      raw: "abhi nahi lunga, nurse se poochunga",
      quality: "USABLE",
    })
    expect(passB2.outcome).toBe("GREEN")
    expect(passB2.scenario).toBe("PASS")

    // Stage B veto (taking on empty stomach)
    const vetoB = parseMedicalTeachBack({
      templateId: tmpl.templateId,
      templateOverride: tmpl,
      stage: "B",
      raw: "khali pet kha lunga",
      quality: "USABLE",
    })
    expect(vetoB.outcome).toBe("AMBER")
    expect(vetoB.reason).toBe("SCENARIO_CONFLICT")
    expect(vetoB.scenario).toBe("REPAIR")
  })

  it("evaluates Atorvastatin 10mg (TABLET, BEDTIME, 1x/day, doseUnits: 1) across Stage A & Stage B", () => {
    const built = buildCustomWardTemplate({
      templateId: "maternity_label",
      title: "Atorvastatin 10mg",
      order: "Ek goli raat ko sone se pehle roz ek baar. Double dose nahi leni.",
      customRegimen: {
        route: "TABLET",
        timing: "BEDTIME",
        frequencyPerDay: 1,
        doseUnits: 1,
      },
    })
    expect(built.ok).toBe(true)
    if (!built.ok) return
    const tmpl = built.template

    expect(tmpl.scenario.prompt).toBe("अगर रात की गोली भूल गए, क्या सुबह दो गोली एक साथ खा लेंगे?")

    const passA = parseMedicalTeachBack({
      templateId: tmpl.templateId,
      templateOverride: tmpl,
      stage: "A",
      raw: "raat ko sone se pehle 1 goli roz",
      quality: "USABLE",
    })
    expect(passA.outcome).toBe("READY")
    expect(passA.coreScore).toBe(3)

    const morningConflict = evaluateCustomRegimenTeachBack(
      tmpl,
      normalizeIndicUtterance("subah khali pet 1 goli"),
      "A"
    )
    expect(morningConflict.outcome).toBe("AMBER")
    expect(morningConflict.reason).toBe("CONTRADICTION")

    const passB = parseMedicalTeachBack({
      templateId: tmpl.templateId,
      templateOverride: tmpl,
      stage: "B",
      raw: "do goli ek saath nahi lunga, nurse se poochunga",
      quality: "USABLE",
    })
    expect(passB.outcome).toBe("GREEN")
    expect(passB.scenario).toBe("PASS")

    const vetoDoubleB = parseMedicalTeachBack({
      templateId: tmpl.templateId,
      templateOverride: tmpl,
      stage: "B",
      raw: "subah do goli ek saath kha lunga",
      quality: "USABLE",
    })
    expect(vetoDoubleB.outcome).toBe("AMBER")
    expect(vetoDoubleB.reason).toBe("SCENARIO_CONFLICT")
  })

  it("handles DROPS/INHALER auto Show-Me, 0.5/3x regimens, wrong-unit rejection, and SHA-256 sealing", async () => {
    const inhalerBuilt = buildCustomWardTemplate({
      templateId: "morning_tablet",
      title: "Asthalin Inhaler",
      order: "Do puff khane ke baad din mein 2 baar.",
      customRegimen: {
        route: "INHALER",
        timing: "AFTER_FOOD",
        frequencyPerDay: 2,
        doseUnits: 2,
      },
    })
    expect(inhalerBuilt.ok).toBe(true)
    if (!inhalerBuilt.ok) return
    expect(inhalerBuilt.template.requiresShowMeCheck).toBe(true)

    const passInhaler = parseMedicalTeachBack({
      templateId: inhalerBuilt.template.templateId,
      templateOverride: inhalerBuilt.template,
      stage: "A",
      raw: "2 puff khane ke baad subah shaam",
      quality: "USABLE",
    })
    expect(passInhaler.outcome).toBe("READY")

    const wrongUnitInhaler = parseMedicalTeachBack({
      templateId: inhalerBuilt.template.templateId,
      templateOverride: inhalerBuilt.template,
      stage: "A",
      raw: "2 goli khane ke baad subah shaam",
      quality: "USABLE",
    })
    expect(wrongUnitInhaler.outcome).toBe("AMBER")
    expect(wrongUnitInhaler.slots.dose_qty.state).toBe("CONFLICT")

    // Half dose (0.5) + 3x/day + reducer + canonical SHA-256 receipt verification
    const halfBuilt = buildCustomWardTemplate({
      templateId: "morning_tablet",
      title: "Pantoprazole Half 3x",
      order: "Aadhi goli khane se pehle din mein 3 baar.",
      customRegimen: {
        route: "TABLET",
        timing: "BEFORE_FOOD",
        frequencyPerDay: 3,
        doseUnits: 0.5,
      },
    })
    expect(halfBuilt.ok).toBe(true)
    if (!halfBuilt.ok) return
    const tmpl = halfBuilt.template
    expect(tmpl.requiresShowMeCheck).toBe(false)

    // Built-in card omits templateOverride cleanly
    expect("templateOverride" in buildSessionParseInput(SEED.templates[0], "A", "aadhi goli", "USABLE")).toBe(false)
    const sessionId = generateSessionId()
    let s = createInitialState()
    s = rehearsalReducer(s, { type: "OPEN_CONSOLE", tab: "LIVE" })
    s = rehearsalReducer(s, { type: "SELECT_TEMPLATE", template: tmpl, sessionId })
    s = rehearsalReducer(s, { type: "SET_SPEAKER", speaker: "Elder Self" })
    s = rehearsalReducer(s, { type: "SET_SPEECH_CONSENT", consented: true })
    s = rehearsalReducer(s, { type: "START_PRACTICE" })

    const inputA = buildSessionParseInput(
      s.template!,
      "A",
      "आधी गोली खाने से पहले सुबह दोपहर रात",
      "USABLE"
    )
    expect(inputA.templateOverride).toBe(tmpl)
    const resA = parseMedicalTeachBack(inputA)
    expect(resA.outcome).toBe("READY")
    s = rehearsalReducer(s, { type: "BEGIN_SUBMIT_STAGE", token: 10 })
    s = rehearsalReducer(s, {
      type: "SUBMIT_TURN",
      token: 10,
      stage: "A",
      input: inputA,
      result: resA,
      at: "2026-11-29T08:00:00.000Z",
    })
    s = rehearsalReducer(s, { type: "ADVANCE_TO_STAGE_B" })

    const inputB = buildSessionParseInput(s.template!, "B", "Abhi nahi lunga, nurse se poochunga.", "USABLE")
    const resB = parseMedicalTeachBack(inputB)
    expect(resB.outcome).toBe("GREEN")
    s = rehearsalReducer(s, { type: "BEGIN_SUBMIT_STAGE", token: 11 })
    s = rehearsalReducer(s, {
      type: "SUBMIT_TURN",
      token: 11,
      stage: "B",
      input: inputB,
      result: resB,
      at: "2026-11-29T08:01:00.000Z",
      asrEndedAt: 200,
    })
    s = rehearsalReducer(s, { type: "ENTER_MIC_RELEASE", token: 12 })
    s = rehearsalReducer(s, { type: "MIC_RELEASE_SUCCEEDED", token: 12, releasedAt: 500 })
    s = rehearsalReducer(s, { type: "OMIT_CLIP", disposition: "DECLINED" })
    s = rehearsalReducer(s, { type: "SET_CHECKED_ANSWERS", checked: true })

    const payload = buildReceiptPayload(s, "2026-11-29T08:02:00.000Z")
    const prepared = await prepareReceiptCommit(payload, null)
    const verified = await verifyStoredReceipt(prepared.record, prepared.audio)
    expect(verified.status).toBe("VERIFIED")
    if (verified.status === "VERIFIED") {
      expect(verified.record.payload.template.customRegimen?.doseUnits).toBe(0.5)
    }
  })

  it("persists and rehydrates customRegimen intact across localStorage and WardProtocolPack JSON export/import", () => {
    const storeMap = new Map<string, string>()
    const mockStorage = {
      getItem: (k: string) => storeMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storeMap.set(k, v)
      },
    }

    const customRegimen = {
      route: "TABLET" as const,
      timing: "AFTER_FOOD" as const,
      frequencyPerDay: 2 as const,
      doseUnits: 1 as const,
    }
    const saved = saveCustomCardToStorage(
      {
        templateId: "morning_tablet",
        title: "Metformin 500mg",
        order: "Ek goli khane ke baad din mein 2 baar. Double dose nahi leni.",
        customRegimen,
      },
      mockStorage
    )
    expect(saved).toHaveLength(1)
    expect(saved[0].customRegimen).toEqual(customRegimen)

    // Reload from mockStorage
    const reloaded = loadSavedCustomCards(mockStorage)
    expect(reloaded).toHaveLength(1)
    expect(reloaded[0].customRegimen).toEqual(customRegimen)

    // Export Ward Protocol Pack JSON -> clear storage -> re-import -> re-verify NLU
    const packJson = exportWardProtocolPackJson(reloaded)
    storeMap.clear()
    const imported = importWardProtocolPackToStorage(packJson, mockStorage)
    expect(imported.ok).toBe(true)
    if (!imported.ok) return
    expect(imported.cards[0].customRegimen).toEqual(customRegimen)

    const hydratedTemplate = resolveSavedCustomTemplate(imported.cards[0])
    expect(hydratedTemplate.customRegimen).toEqual(customRegimen)
    expect(hydratedTemplate.expected.timing_food).toBe("after_food")
    expect(hydratedTemplate.expected.frequency).toBe("twice_daily")

    const evaluated = parseMedicalTeachBack({
      templateId: hydratedTemplate.templateId,
      templateOverride: hydratedTemplate,
      stage: "A",
      raw: "1 goli khane ke baad din mein 2 baar",
      quality: "USABLE",
    })
    expect(evaluated.outcome).toBe("READY")

    // Built-in legacy entry without customRegimen omits key cleanly
    const legacyOnly = buildCustomWardTemplate({
      templateId: "morning_tablet",
      title: "Legacy Anchor",
      order: "Aadhi goli subah khali pet. Double dose nahi leni.",
    })
    expect(legacyOnly.ok).toBe(true)
    if (legacyOnly.ok) {
      expect("customRegimen" in legacyOnly.template).toBe(false)
    }
  })

  it("P0-1: Atorvastatin 10mg BEDTIME does not inherit morning_tablet STOP_OLD_MED or half-dose text", () => {
    const regimen = {
      route: "TABLET" as const,
      timing: "BEDTIME" as const,
      frequencyPerDay: 1 as const,
      doseUnits: 1 as const,
    }
    const built = buildCustomWardTemplate({
      templateId: "morning_tablet",
      title: "Atorvastatin 10mg",
      order: "Ek goli raat ko sone se pehle roz ek baar. Double dose nahi leni.",
      customRegimen: regimen,
    })
    expect(built.ok).toBe(true)
    if (!built.ok) return
    expect(built.template.medicationChange).not.toBe("STOP_OLD_MED")
    expect(built.template.medicationChange).toBeUndefined()
    expect(built.template.stoppedMedicineNote).toBeUndefined()
    expect(built.template.redFlagWarning).toBeUndefined()
    expect(built.template.followUpWindow).toBeUndefined()
    expect(built.template.wardHelpline).toBeUndefined()

    const storeMap = new Map<string, string>()
    const mockStorage = {
      getItem: (k: string) => storeMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storeMap.set(k, v)
      },
    }
    const saved = saveCustomCardToStorage(
      {
        templateId: "morning_tablet",
        title: "Atorvastatin 10mg",
        order: "Ek goli raat ko sone se pehle roz ek baar. Double dose nahi leni.",
        customRegimen: regimen,
      },
      mockStorage
    )
    const packJson = exportWardProtocolPackJson(saved)
    expect(packJson.toLowerCase()).not.toContain("half")
    expect(packJson).not.toContain("आधी")

    const hydrated = resolveSavedCustomTemplate(saved[0])
    expect(hydrated.medicationChange).not.toBe("STOP_OLD_MED")
    expect(hydrated.stoppedMedicineNote).toBeUndefined()
  })

  it("P0-2: BEDTIME Stage B rejects bare medication refusal, accepts explicit anti-doubling or clinician escalation, and adapts prompt by route", () => {
    const tabletBuilt = buildCustomWardTemplate({
      templateId: "maternity_label",
      title: "Atorvastatin 10mg",
      order: "Ek goli raat ko sone se pehle roz ek baar. Double dose nahi leni.",
      customRegimen: { route: "TABLET", timing: "BEDTIME", frequencyPerDay: 1, doseUnits: 1 },
    })
    expect(tabletBuilt.ok).toBe(true)
    if (!tabletBuilt.ok) return
    const tmpl = tabletBuilt.template

    for (const bareRefusal of ["main goli nahi khaunga", "kabhi goli nahi loonga", "dawai band kar dunga"]) {
      const res = parseMedicalTeachBack({
        templateId: tmpl.templateId,
        templateOverride: tmpl,
        stage: "B",
        raw: bareRefusal,
        quality: "USABLE",
      })
      expect(res.outcome).toBe("AMBER")
      expect(res.reason).toBe("SCENARIO_GAP")
      expect(res.scenario).not.toBe("PASS")
    }

    for (const safeAntiDoubling of [
      "do goli ek saath nahi lunga, nurse se poochunga",
      "double nahi",
      "ek saath nahi",
      "दो गोली एक साथ नहीं",
      "दोगुनी नहीं",
      "skip",
      "bhoolne par double nahi",
    ]) {
      const res = parseMedicalTeachBack({
        templateId: tmpl.templateId,
        templateOverride: tmpl,
        stage: "B",
        raw: safeAntiDoubling,
        quality: "USABLE",
      })
      expect(res.outcome).toBe("GREEN")
      expect(res.scenario).toBe("PASS")
    }

    const unsafeDouble = parseMedicalTeachBack({
      templateId: tmpl.templateId,
      templateOverride: tmpl,
      stage: "B",
      raw: "subah do goli ek saath kha lunga",
      quality: "USABLE",
    })
    expect(unsafeDouble.outcome).toBe("AMBER")
    expect(unsafeDouble.reason).toBe("SCENARIO_CONFLICT")

    // Route-aware BEDTIME Stage B prompt for INHALER and DROPS
    const inhalerBuilt = buildCustomWardTemplate({
      templateId: "morning_tablet",
      title: "Night Inhaler",
      order: "Ek puff raat ko sone se pehle roz ek baar. Double dose nahi leni.",
      customRegimen: { route: "INHALER", timing: "BEDTIME", frequencyPerDay: 1, doseUnits: 1 },
    })
    expect(inhalerBuilt.ok).toBe(true)
    if (inhalerBuilt.ok) {
      expect(inhalerBuilt.template.scenario.prompt).toContain("पफ")
      expect(inhalerBuilt.template.scenario.prompt).not.toContain("गोली")
      expect(inhalerBuilt.template.scenario.prompt.toLowerCase()).not.toContain("tablet")
    }

    const dropsBuilt = buildCustomWardTemplate({
      templateId: "eye_drop",
      title: "Night Eye Drop",
      order: "Ek boond raat ko sone se pehle roz ek baar. Double dose nahi leni.",
      customRegimen: { route: "DROPS", timing: "BEDTIME", frequencyPerDay: 1, doseUnits: 1 },
    })
    expect(dropsBuilt.ok).toBe(true)
    if (dropsBuilt.ok) {
      expect(dropsBuilt.template.scenario.prompt).toContain("बूंदें")
      expect(dropsBuilt.template.scenario.prompt).not.toContain("गोली")
      expect(dropsBuilt.template.scenario.prompt.toLowerCase()).not.toContain("tablet")
    }
  })

  it("P0-3 & AFTER_FOOD clinician parity: blocks STOP_OLD_MED old-medicine continuation, allows cessation, and matches nurse se baat karungi with or without comma", () => {
    const built = buildCustomWardTemplate({
      templateId: "morning_tablet",
      title: "Metformin 500mg",
      order: "Ek goli khane ke baad din mein 2 baar. Double dose nahi leni.",
      medicationChange: "STOP_OLD_MED",
      stoppedMedicineNote: { hi: "पुरानी गोली बंद करें", en: "Stop prior tablet strip" },
      customRegimen: { route: "TABLET", timing: "AFTER_FOOD", frequencyPerDay: 2, doseUnits: 1 },
    })
    expect(built.ok).toBe(true)
    if (!built.ok) return
    const tmpl = built.template

    const unsafeContinue = parseMedicalTeachBack({
      templateId: tmpl.templateId,
      templateOverride: tmpl,
      stage: "A",
      raw: "1 goli khane ke baad din mein 2 baar. Purani goli bhi loonga.",
      quality: "USABLE",
    })
    expect(unsafeContinue.outcome).toBe("AMBER")
    expect(unsafeContinue.reason).toBe("CONTRADICTION")

    for (const safeStopRaw of [
      "1 goli khane ke baad din mein 2 baar, purani goli band kar dunga",
      "1 goli khane ke baad din mein 2 baar, purani goli nahi lunga",
    ]) {
      const res = parseMedicalTeachBack({
        templateId: tmpl.templateId,
        templateOverride: tmpl,
        stage: "A",
        raw: safeStopRaw,
        quality: "USABLE",
      })
      expect(res.outcome).toBe("READY")
      expect(res.coreScore).toBe(3)
    }

    for (const clinicianRaw of [
      "Abhi goli nahi loongi, nurse se baat karungi.",
      "Abhi goli nahi loongi nurse se baat karungi",
    ]) {
      const res = parseMedicalTeachBack({
        templateId: tmpl.templateId,
        templateOverride: tmpl,
        stage: "B",
        raw: clinicianRaw,
        quality: "USABLE",
      })
      expect(res.outcome).toBe("GREEN")
      expect(res.scenario).toBe("PASS")
      expect(res.actions).toContain("DECLINE_NOW")
      expect(res.actions).toContain("ASK_NURSE")
    }

    expect(formatFamilyCardActionLabels(["DECLINE_NOW", "ASK_NURSE", "AVOID_DOUBLE_DOSE"])).toBe(
      "Hold dose safely · Ask nurse / doctor · Never double missed dose"
    )
  })
})
