import { describe, expect, it } from "vitest"
import {
  matchTerm,
  normalizeDictatedOrderInput,
  parseDictatedWardOrder,
} from "../src/domain/orderDictation"

describe("parseDictatedWardOrder — deterministic Indian clinical order parser", () => {
  it("1. extracts complete Indian shorthand regimen with STOP_OLD_MED, follow-up, and bed label", () => {
    const res = parseDictatedWardOrder(
      "Metformin 500mg, 1-0-1 after food, stop old 250mg strip, follow up in 7 days, Bed 14"
    )
    expect(res.status).toBe("COMPLETE")
    expect(res.conflicts).toEqual([])
    expect(res.missingFields).toEqual([])
    expect(res.extracted).toEqual({
      title: "Metformin 500mg",
      route: "TABLET",
      timing: "AFTER_FOOD",
      frequencyPerDay: 2,
      doseUnits: 1,
      medicationChange: "STOP_OLD_MED",
      stoppedMedicineNoteEn: "Stop old 250mg strip",
      followUpWindowEn: "Follow up in 7 days",
      suggestedBedLabel: "Bed 14",
    })
  })

  it("2. extracts bedtime 0-0-1 shorthand cleanly with zero inherited morning_tablet STOP_OLD_MED text", () => {
    const res = parseDictatedWardOrder("Atorvastatin 10mg, 0-0-1")
    expect(res.status).toBe("COMPLETE")
    expect(res.conflicts).toEqual([])
    expect(res.missingFields).toEqual([])
    expect(res.extracted).toEqual({
      title: "Atorvastatin 10mg",
      route: "TABLET",
      timing: "BEDTIME",
      frequencyPerDay: 1,
      doseUnits: 1,
      medicationChange: "NEW",
      stoppedMedicineNoteEn: "",
    })
  })

  it("3. enforces frequency-before-dose masking so twice daily never collides with 1 tablet", () => {
    const res = parseDictatedWardOrder("Amlodipine 5mg, 1 tablet twice daily after food")
    expect(res.status).toBe("COMPLETE")
    expect(res.conflicts).toEqual([])
    expect(res.extracted.title).toBe("Amlodipine 5mg")
    expect(res.extracted.route).toBe("TABLET")
    expect(res.extracted.doseUnits).toBe(1)
    expect(res.extracted.frequencyPerDay).toBe(2)
    expect(res.extracted.timing).toBe("AFTER_FOOD")
  })

  it("4. handles full Devanagari Unicode boundaries, nukta folding, and half-tablet Hindi phrasing", () => {
    const res = parseDictatedWardOrder("पैंटोप्राजोल 40mg, आधी गोली खाली पेट रोज़ एक बार")
    expect(res.status).toBe("COMPLETE")
    expect(res.conflicts).toEqual([])
    expect(res.extracted.title).toBe("पैंटोप्राजोल 40mg")
    expect(res.extracted.route).toBe("TABLET")
    expect(res.extracted.timing).toBe("BEFORE_FOOD")
    expect(res.extracted.frequencyPerDay).toBe(1)
    expect(res.extracted.doseUnits).toBe(0.5)
  })

  it("5. extracts INHALER route, puff dose, bedtime timing, and once daily cleanly", () => {
    const res = parseDictatedWardOrder("Budesonide inhaler, 1 puff at bedtime once daily")
    expect(res.status).toBe("COMPLETE")
    expect(res.conflicts).toEqual([])
    expect(res.extracted).toEqual({
      title: "Budesonide inhaler",
      route: "INHALER",
      timing: "BEDTIME",
      frequencyPerDay: 1,
      doseUnits: 1,
      medicationChange: "NEW",
      stoppedMedicineNoteEn: "",
    })
  })

  it("6. partial fallback: extracts known fields and lists missingFields without guessing", () => {
    const res = parseDictatedWardOrder("Metformin 500mg, after food")
    expect(res.status).toBe("PARTIAL")
    expect(res.conflicts).toEqual([])
    expect(res.extracted.title).toBe("Metformin 500mg")
    expect(res.extracted.route).toBe("TABLET")
    expect(res.extracted.timing).toBe("AFTER_FOOD")
    expect(res.extracted.frequencyPerDay).toBeUndefined()
    expect(res.extracted.doseUnits).toBeUndefined()
    expect(res.missingFields).toEqual(["frequencyPerDay", "doseUnits"])
  })

  it("7. conflict fallback (timing): fails closed on opposite timings empty stomach + after food", () => {
    const res = parseDictatedWardOrder("Metformin 500mg, 1 tablet empty stomach after food")
    expect(res.status).toBe("CONFLICT")
    expect(res.conflicts).toContain("CONFLICTING_TIMING")
    expect(res.extracted.timing).toBeUndefined()
    expect(res.extracted.doseUnits).toBe(1)
  })

  it("8. conflict fallback (frequency): fails closed on 1-0-1 conflicting with once daily", () => {
    const res = parseDictatedWardOrder("Metformin 500mg, 1-0-1 once daily after food")
    expect(res.status).toBe("CONFLICT")
    expect(res.conflicts).toContain("CONFLICTING_FREQUENCY")
    expect(res.extracted.frequencyPerDay).toBeUndefined()
    expect(res.extracted.timing).toBe("AFTER_FOOD")
  })

  it("9. rejects non-clinical conversational garbage and 5,000-char paste safely under 20 ms", () => {
    const garbage = parseDictatedWardOrder("hello how are you")
    expect(garbage.status).toBe("UNRECOGNIZED")
    expect(garbage.extracted).toEqual({})
    expect(garbage.conflicts).toEqual([])

    const start = performance.now()
    const huge = parseDictatedWardOrder("a".repeat(5000))
    const elapsedMs = performance.now() - start
    expect(huge.status).toBe("UNRECOGNIZED")
    expect(huge.normalizedInput.length).toBeLessThanOrEqual(500)
    expect(huge.extracted).toEqual({})
    expect(elapsedMs).toBeLessThan(20)
  })

  it("supports plus shorthands (1+1+1, 0.5-0-0), eye drops in Devanagari digits, and Bed-vs-bedtime guard", () => {
    const eyeDrops = parseDictatedWardOrder("मॉक्सीफ्लोक्सासिन, २ बूंदें दिन में ३ बार")
    expect(eyeDrops.status).toBe("PARTIAL")
    expect(eyeDrops.extracted.route).toBe("DROPS")
    expect(eyeDrops.extracted.doseUnits).toBe(2)
    expect(eyeDrops.extracted.frequencyPerDay).toBe(3)
    expect(eyeDrops.missingFields).toEqual(["timing"])

    const halfMorn = parseDictatedWardOrder("Levothyroxine 50mcg, 0.5-0-0 before breakfast")
    expect(halfMorn.status).toBe("COMPLETE")
    expect(halfMorn.extracted.doseUnits).toBe(0.5)
    expect(halfMorn.extracted.frequencyPerDay).toBe(1)
    expect(halfMorn.extracted.timing).toBe("BEFORE_FOOD")

    const bedTimeSafe = parseDictatedWardOrder("Sertraline 50mg, 1 tablet at bed time daily")
    expect(bedTimeSafe.status).toBe("COMPLETE")
    expect(bedTimeSafe.extracted.timing).toBe("BEDTIME")
    expect(bedTimeSafe.extracted.suggestedBedLabel).toBeUndefined()
  })

  it("protects Devanagari combining marks in matchTerm and handles curly quotes/dashes cleanly", () => {
    // "बूंद" must NOT falsely match inside plural "बूंदें" because "े" (\p{M}) follows "द"
    expect(matchTerm("2 बूंदें", "बूंद")).toHaveLength(0)
    expect(matchTerm("2 बूंदें", "बूंदें")).toHaveLength(1)

    const messy = parseDictatedWardOrder("“Metformin\t500mg”, १—०—१\nखाने के बाद")
    expect(normalizeDictatedOrderInput("“Metformin\t500mg”, १—०—१\nखाने के बाद")).toBe(
      '"Metformin 500mg", 1-0-1 खाने के बाद'
    )
    expect(messy.status).toBe("COMPLETE")
    expect(messy.extracted.frequencyPerDay).toBe(2)
    expect(messy.extracted.doseUnits).toBe(1)
    expect(messy.extracted.timing).toBe("AFTER_FOOD")
  })
})
