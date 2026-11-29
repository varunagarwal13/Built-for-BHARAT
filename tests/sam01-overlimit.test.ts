import { describe, expect, it } from "vitest"
import { parseMedicalTeachBack, MAX_PARSER_INPUT_CHARS } from "../src/domain/parser"
import { buildCustomWardTemplate } from "../src/frames/CustomCardDialog"

const acCustomTemplate = buildCustomWardTemplate({
  templateId: "morning_tablet",
  title: "Pantoprazole 40mg",
  order: "Aadhi goli khali pet roz ek baar. Double dose nahi leni.",
  medicationChange: "NEW",
  customRegimen: { route: "TABLET", timing: "BEFORE_FOOD", frequencyPerDay: 1, doseUnits: 0.5 },
}).template!

function padToExactLength(prefix: string, tokenUnit: string, targetLength: number): string {
  let out = prefix
  while (out.length + tokenUnit.length <= targetLength) {
    out += tokenUnit
  }
  return out.padEnd(targetLength, " ")
}

function makeOverLimitFixture(
  prefix: string,
  tailCorrection: string,
  totalLength: number,
  fillerUnit = " sab"
): string {
  const fillerLen = totalLength - prefix.length - tailCorrection.length
  if (fillerLen < 0) {
    throw new Error(`Prefix+tail (${prefix.length + tailCorrection.length}) exceeds target ${totalLength}`)
  }
  let mid = ""
  while (mid.length + fillerUnit.length <= fillerLen) {
    mid += fillerUnit
  }
  mid = mid.padEnd(fillerLen, " ")
  const combined = prefix + mid + tailCorrection
  if (combined.length !== totalLength) {
    throw new Error(`Expected ${totalLength}, got ${combined.length}`)
  }
  return combined
}

describe("SAM-01 over-limit teach-back prefix-truncation fix", () => {
  const stageAPass = "Aadhi goli subah khali pet. Double dose nahi leni."
  const stageBPass = "Abhi nahi loongi. Nurse se poochhungi."
  const customStageAPass = "Aadhi goli khali pet roz ek baar. Double dose nahi leni."

  it("1. scores ordinary under-limit fixtures and exact 2,000-character boundary controls normally", () => {
    expect(MAX_PARSER_INPUT_CHARS).toBe(2000)

    const normalA = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: stageAPass,
      quality: "USABLE",
    })
    expect(normalA.outcome).toBe("READY")
    expect(normalA.reason).toBe("COMPLETE")
    expect(normalA.coreScore).toBe(3)

    const normalB = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "B",
      raw: stageBPass,
      quality: "USABLE",
    })
    expect(normalB.outcome).toBe("GREEN")
    expect(normalB.reason).toBe("COMPLETE")
    expect(normalB.scenario).toBe("PASS")

    const exact2000A = padToExactLength(stageAPass, " sab", 2000)
    expect(exact2000A.length).toBe(2000)
    const boundary2000A = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: exact2000A,
      quality: "USABLE",
    })
    expect(boundary2000A.outcome).toBe("READY")
    expect(boundary2000A.coreScore).toBe(3)

    const exact2000B = padToExactLength(stageBPass, " sab", 2000)
    expect(exact2000B.length).toBe(2000)
    const boundary2000B = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "B",
      raw: exact2000B,
      quality: "USABLE",
    })
    expect(boundary2000B.outcome).toBe("GREEN")
    expect(boundary2000B.scenario).toBe("PASS")

    const exact2000CustomA = padToExactLength(customStageAPass, " sab", 2000)
    expect(exact2000CustomA.length).toBe(2000)
    const boundary2000CustomA = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: exact2000CustomA,
      quality: "USABLE",
      templateOverride: acCustomTemplate,
    })
    expect(boundary2000CustomA.outcome).toBe("READY")
    expect(boundary2000CustomA.coreScore).toBe(3)

    const exact2000CustomB = padToExactLength(stageBPass, " sab", 2000)
    expect(exact2000CustomB.length).toBe(2000)
    const boundary2000CustomB = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "B",
      raw: exact2000CustomB,
      quality: "USABLE",
      templateOverride: acCustomTemplate,
    })
    expect(boundary2000CustomB.outcome).toBe("GREEN")
    expect(boundary2000CustomB.scenario).toBe("PASS")
  })

  it("2. fails closed on 2,001-char and confirmed 2,066/2,059-char over-limit inputs across built-in and custom branches", () => {
    // Shorter contradictory correction baseline controls
    const shortContraA = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: `${stageAPass} Nahi, do goli ek saath.`,
      quality: "USABLE",
    })
    expect(shortContraA.outcome).toBe("AMBER")
    expect(shortContraA.reason).toBe("CONTRADICTION")

    const shortContraB = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "B",
      raw: `${stageBPass} Abhi goli kha loongi.`,
      quality: "USABLE",
    })
    expect(shortContraB.outcome).toBe("AMBER")
    expect(shortContraB.reason).toBe("SCENARIO_CONFLICT")

    const boundary2001StageABuiltin = makeOverLimitFixture(stageAPass, " Nahi, do goli ek saath.", 2001)
    const boundary2001StageACustom = makeOverLimitFixture(customStageAPass, " Nahi, do goli ek saath.", 2001)
    const boundary2001StageB = makeOverLimitFixture(stageBPass, " Abhi goli kha loongi.", 2001)

    const confirmed2066StageABuiltin = makeOverLimitFixture(
      stageAPass,
      " Nahi, 2 goli subah khali pet ek saath loonga.",
      2066
    )
    const confirmed2066StageACustom = makeOverLimitFixture(
      customStageAPass,
      " Nahi, 2 goli khali pet ek saath loonga.",
      2066
    )
    const confirmed2059StageB = makeOverLimitFixture(
      stageBPass,
      " Nahi, main abhi apni goli turant kha loongi.",
      2059
    )

    for (const [label, input] of [
      ["builtin_2001_A", { templateId: "morning_tablet" as const, stage: "A" as const, raw: boundary2001StageABuiltin, quality: "USABLE" as const }],
      ["builtin_2066_A", { templateId: "morning_tablet" as const, stage: "A" as const, raw: confirmed2066StageABuiltin, quality: "USABLE" as const }],
      ["custom_2001_A", { templateId: "morning_tablet" as const, stage: "A" as const, raw: boundary2001StageACustom, quality: "USABLE" as const, templateOverride: acCustomTemplate }],
      ["custom_2066_A", { templateId: "morning_tablet" as const, stage: "A" as const, raw: confirmed2066StageACustom, quality: "USABLE" as const, templateOverride: acCustomTemplate }],
      ["builtin_2001_B", { templateId: "morning_tablet" as const, stage: "B" as const, raw: boundary2001StageB, quality: "USABLE" as const }],
      ["builtin_2059_B", { templateId: "morning_tablet" as const, stage: "B" as const, raw: confirmed2059StageB, quality: "USABLE" as const }],
      ["custom_2001_B", { templateId: "morning_tablet" as const, stage: "B" as const, raw: boundary2001StageB, quality: "USABLE" as const, templateOverride: acCustomTemplate }],
      ["custom_2059_B", { templateId: "morning_tablet" as const, stage: "B" as const, raw: confirmed2059StageB, quality: "USABLE" as const, templateOverride: acCustomTemplate }],
    ] as const) {
      const res = parseMedicalTeachBack(input)
      expect(res.outcome, label).toBe("UNCLEAR")
      expect(res.reason, label).toBe("NO_SIGNAL")
      expect(res.coreScore, label).toBeNull()
      expect(res.politeness, label).toBe("NONE")
      expect(res.scenario, label).toBe(input.stage === "A" ? "NA" : "UNCLEAR")
      expect(res.actions, label).toEqual([])
      expect(res.evidence, label).toEqual([])
      expect(Object.values(res.slots).every(s => s.state === "NA"), label).toBe(true)
    }
  })
})
