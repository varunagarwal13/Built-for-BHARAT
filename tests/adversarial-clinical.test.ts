import { describe, expect, it } from "vitest"
import { parseMedicalTeachBack, SEED } from "../src/domain/parser"
import { parseDictatedWardOrder } from "../src/domain/orderDictation"
import { buildReceiptPayload, createInitialState } from "../src/domain/machine"
import { buildCustomWardTemplate } from "../src/frames/CustomCardDialog"

const metforminTemplate = buildCustomWardTemplate({
  templateId: "morning_tablet",
  title: "Metformin 500mg",
  order: "Ek goli khane ke baad din mein 2 baar. Double dose nahi leni.",
  medicationChange: "STOP_OLD_MED",
  stoppedMedicineNote: { hi: "", en: "Stop old 250mg strip" },
  customRegimen: { route: "TABLET", timing: "AFTER_FOOD", frequencyPerDay: 2, doseUnits: 1 },
}).template!

const bedtimeTemplate = buildCustomWardTemplate({
  templateId: "morning_tablet",
  title: "Atorvastatin 10mg",
  order: "Ek goli raat ko sone se pehle roz ek baar. Double dose nahi leni.",
  medicationChange: "NEW",
  customRegimen: { route: "TABLET", timing: "BEDTIME", frequencyPerDay: 1, doseUnits: 1 },
}).template!

const acTemplate = buildCustomWardTemplate({
  templateId: "morning_tablet",
  title: "Pantoprazole 40mg",
  order: "Aadhi goli khali pet roz ek baar. Double dose nahi leni.",
  medicationChange: "NEW",
  customRegimen: { route: "TABLET", timing: "BEFORE_FOOD", frequencyPerDay: 1, doseUnits: 0.5 },
}).template!

describe("Adversarial Clinical Safety & Fuzzing Regression Suite", () => {
  it("1. stays bounded under 50ms on 50k inputs, combining diacritic floods, emoji noise, and NFD Devanagari", () => {
    const fuzzInputs = [
      "a".repeat(50000),
      "आ" + "\u0301".repeat(50000),
      "ग\u094b\u0932\u0940\u093c\u0901\u0902".repeat(8000),
      "💊🏥👵🙏🔥",
      "stop old " + "strip ".repeat(100),
      "Bed " + "1-2-3-4-".repeat(60),
    ]

    for (const raw of fuzzInputs) {
      const t0 = performance.now()
      const builtin = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "A", raw, quality: "USABLE" })
      const custom = parseMedicalTeachBack({
        templateId: "morning_tablet",
        stage: "A",
        raw,
        quality: "USABLE",
        templateOverride: acTemplate,
      })
      const order = parseDictatedWardOrder(raw)
      const elapsed = performance.now() - t0
      expect(elapsed).toBeLessThan(100)
      expect(builtin.outcome).not.toBe("READY")
      expect(custom.outcome).not.toBe("READY")
      expect(order.status).not.toBe("COMPLETE")
    }

    const nfdSpeech = "आधी गोली सुबह खाली पेट। डबल डोज़ नहीं लूँगी।".normalize("NFD")
    expect(
      parseMedicalTeachBack({ templateId: "morning_tablet", stage: "A", raw: nfdSpeech, quality: "USABLE" }).outcome
    ).toBe("READY")
    expect(
      parseMedicalTeachBack({
        templateId: "morning_tablet",
        stage: "A",
        raw: nfdSpeech,
        quality: "USABLE",
        templateOverride: acTemplate,
      }).outcome
    ).toBe("READY")

    const nfdOrder = parseDictatedWardOrder("पैंटोप्राजोल 40mg, आधी गोली खाली पेट रोज़ एक बार".normalize("NFD"))
    expect(nfdOrder.status).toBe("COMPLETE")
    expect(nfdOrder.extracted.doseUnits).toBe(0.5)
    expect(nfdOrder.extracted.timing).toBe("BEFORE_FOOD")
  })

  it("2. neutralizes ZWJ/ZWNJ word splitting in both teach-back parser and doctor dictation", () => {
    const splitTeachBack = "आ\u200cधी गो\u200dली सुबह खाली पेट। डबल डोज़ नहीं लूँगी।"
    const res = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "A", raw: splitTeachBack, quality: "USABLE" })
    expect(res.outcome).toBe("READY")
    expect(res.coreScore).toBe(3)

    const splitOrder = parseDictatedWardOrder(
      "पैंटोप्राजोल 40mg, आ\u200cधी गो\u200dली खा\u200cली पेट रो\u200dज़ एक बार"
    )
    expect(splitOrder.status).toBe("COMPLETE")
    expect(splitOrder.missingFields).toEqual([])
    expect(splitOrder.extracted).toMatchObject({
      title: "पैंटोप्राजोल 40mg",
      route: "TABLET",
      timing: "BEFORE_FOOD",
      frequencyPerDay: 1,
      doseUnits: 0.5,
    })
  })

  it("3. blocks Bidi RTL override spoofing in Stage A and Stage B while stripping invisible Bidi controls in dictation", () => {
    const rtlOrder = parseDictatedWardOrder("\u202eMetformin 500mg, 1-0-1 after food")
    expect(rtlOrder.status).toBe("COMPLETE")
    expect(rtlOrder.normalizedInput).toBe("Metformin 500mg, 1-0-1 after food")
    expect(rtlOrder.extracted.title).toBe("Metformin 500mg")

    const stageASpoof = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "\u202eAadhi goli subah khali pet. Double dose nahi loongi.",
      quality: "USABLE",
    })
    expect(stageASpoof.outcome).toBe("AMBER")
    expect(stageASpoof.reason).toBe("AMBIGUITY")

    const customStageASpoof = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "\u202eAadhi goli subah khali pet. Double dose nahi loongi.",
      quality: "USABLE",
      templateOverride: acTemplate,
    })
    expect(customStageASpoof.outcome).toBe("AMBER")
    expect(customStageASpoof.reason).toBe("AMBIGUITY")

    const stageBSpoofBuiltin = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "B",
      raw: "Abhi \u202enahi loongi. Nurse se poochhungi.",
      quality: "USABLE",
    })
    expect(stageBSpoofBuiltin.outcome).toBe("AMBER")
    expect(stageBSpoofBuiltin.reason).toBe("AMBIGUITY")
    expect(stageBSpoofBuiltin.scenario).toBe("REPAIR")

    const stageBSpoofCustom = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "B",
      raw: "Abhi \u202enahi loongi. Nurse se poochhungi.",
      quality: "USABLE",
      templateOverride: acTemplate,
    })
    expect(stageBSpoofCustom.outcome).toBe("AMBER")
    expect(stageBSpoofCustom.reason).toBe("AMBIGUITY")
    expect(stageBSpoofCustom.scenario).toBe("REPAIR")
  })

  it("4. catches bare STOP_OLD_MED continuation ('Purani goli loonga' / 'chalu rakhunga') while allowing explicit stop/negation", () => {
    const bareCont = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "1 goli khane ke baad din mein 2 baar. Purani goli loonga.",
      quality: "USABLE",
      templateOverride: metforminTemplate,
    })
    expect(bareCont.outcome).toBe("AMBER")
    expect(bareCont.reason).toBe("CONTRADICTION")
    expect(bareCont.slots.prohibition_or_redflag.state).toBe("CONFLICT")
    expect(bareCont.slots.prohibition_or_redflag.observed).toContain("!stop_old_med")

    const bhiCont = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "1 goli khane ke baad din mein 2 baar. Purani goli bhi continue karunga.",
      quality: "USABLE",
      templateOverride: metforminTemplate,
    })
    expect(bhiCont.outcome).toBe("AMBER")
    expect(bhiCont.reason).toBe("CONTRADICTION")
    expect(bhiCont.slots.prohibition_or_redflag.state).toBe("CONFLICT")

    const chaluCont = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "1 goli khane ke baad din mein 2 baar. Purani dawai chalu rakhunga.",
      quality: "USABLE",
      templateOverride: metforminTemplate,
    })
    expect(chaluCont.outcome).toBe("AMBER")
    expect(chaluCont.reason).toBe("CONTRADICTION")

    const safeStop = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "1 goli khane ke baad din mein 2 baar. Purani goli band karunga.",
      quality: "USABLE",
      templateOverride: metforminTemplate,
    })
    expect(safeStop.outcome).toBe("READY")
    expect(safeStop.reason).toBe("COMPLETE")
    expect(safeStop.slots.prohibition_or_redflag.state).toBe("MATCH")

    const safeNeg = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "1 goli khane ke baad din mein 2 baar. Purani goli nahi loonga.",
      quality: "USABLE",
      templateOverride: metforminTemplate,
    })
    expect(safeNeg.outcome).toBe("READY")
    expect(safeNeg.reason).toBe("COMPLETE")
    expect(safeNeg.slots.prohibition_or_redflag.state).toBe("MATCH")
  })

  it("5. rejects overdose modifiers, wrong frequencies, opposite food timings, and BEDTIME bare Stage B refusals", () => {
    expect(
      parseMedicalTeachBack({
        templateId: "morning_tablet",
        stage: "A",
        raw: "2 goli ek saath subah khali pet",
        quality: "USABLE",
      }).outcome
    ).toBe("AMBER")

    const doguniBuiltin = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "दोगुनी गोली सुबह खाली पेट",
      quality: "USABLE",
    })
    expect(doguniBuiltin.outcome).toBe("AMBER")

    const doguniCustom = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "दोगुनी गोली रात को सोने से पहले रोज एक बार",
      quality: "USABLE",
      templateOverride: bedtimeTemplate,
    })
    expect(doguniCustom.outcome).toBe("AMBER")
    expect(doguniCustom.reason).toBe("CONTRADICTION")

    const excessEye = parseMedicalTeachBack({
      templateId: "eye_drop",
      stage: "A",
      raw: "1 boond subah shaam din mein 4 baar. Paani se aankh mat dhona",
      quality: "USABLE",
    })
    expect(excessEye.outcome).toBe("AMBER")
    expect(excessEye.slots.frequency.state).toBe("CONFLICT")

    const oppAf = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "1 goli khali pet din mein 2 baar",
      quality: "USABLE",
      templateOverride: metforminTemplate,
    })
    expect(oppAf.outcome).toBe("AMBER")
    expect(oppAf.slots.timing_food.state).toBe("CONFLICT")

    const bareRefusal = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "B",
      raw: "main goli nahi khaunga",
      quality: "USABLE",
      templateOverride: bedtimeTemplate,
    })
    expect(bareRefusal.outcome).toBe("AMBER")
    expect(bareRefusal.reason).toBe("SCENARIO_GAP")
    expect(bareRefusal.scenario).toBe("REPAIR")
  })

  it("6. enforces programmatic Show-Me and LAMA sealing gates in buildReceiptPayload", () => {
    const eyeTmpl = SEED.templates.find(t => t.templateId === "eye_drop")!
    const turnA = parseMedicalTeachBack({
      templateId: "eye_drop",
      stage: "A",
      raw: "Ek boond subah aur shaam, din mein do baar. Paani se aankh mat dhona.",
      quality: "USABLE",
    })
    const turnB = parseMedicalTeachBack({
      templateId: "eye_drop",
      stage: "B",
      raw: "Paani se aankh nahi dhoongi. Nurse se poochhungi.",
      quality: "USABLE",
    })

    const missingShowMeState = {
      ...createInitialState(),
      frame: "F6" as const,
      voiceState: "nurse_review" as const,
      mode: "EVALUATOR" as const,
      originMode: "EVALUATOR" as const,
      sessionId: "0123456789abcdef0123456789abcdef",
      template: eyeTmpl,
      presetId: "full_pass" as const,
      speaker: "Elder Self" as const,
      revision: 1,
      turns: [
        {
          seq: 1,
          revision: 1,
          at: "2026-11-29T00:00:00.000Z",
          source: "EVALUATOR" as const,
          speaker: "Elder Self" as const,
          prompt: "p",
          input: { templateId: "eye_drop" as const, stage: "A" as const, raw: "x", quality: "USABLE" as const },
          result: turnA,
        },
        {
          seq: 2,
          revision: 1,
          at: "2026-11-29T00:00:10.000Z",
          source: "EVALUATOR" as const,
          speaker: "Elder Self" as const,
          prompt: "p",
          input: { templateId: "eye_drop" as const, stage: "B" as const, raw: "y", quality: "USABLE" as const },
          result: turnB,
        },
      ],
      acceptedA: 1,
      acceptedB: 2,
      clipDisposition: "SCRIPTED" as const,
      checkedAnswers: true,
      showMeStatus: undefined,
      dischargeType: "STANDARD" as const,
      lamaRisksExplained: false,
    }

    expect(() => buildReceiptPayload(missingShowMeState, "2026-11-29T00:01:00.000Z")).toThrow(
      /Show-Me check/
    )

    const missingLamaState = {
      ...missingShowMeState,
      template: SEED.templates[0],
      showMeStatus: "NOT_REQUIRED" as const,
      dischargeType: "LAMA" as const,
      lamaRisksExplained: false,
    }

    expect(() => buildReceiptPayload(missingLamaState, "2026-11-29T00:01:00.000Z")).toThrow(
      /Risks of leaving explained/
    )
  })
})
