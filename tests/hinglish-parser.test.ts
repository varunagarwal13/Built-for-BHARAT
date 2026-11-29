import { describe, expect, it } from "vitest"
import cases from "./fixtures/hinglish-p1.json"
import type { MedicalParser, ParseInput } from "../src/domain/contracts"
import { parseMedicalTeachBack } from "../src/domain/parser"

const parse: MedicalParser = parseMedicalTeachBack
function isInput(value: unknown): value is ParseInput {
  if (!value || typeof value !== "object") return false
  const v = value as Record<string, unknown>
  return Object.keys(v).length === 4
    && ["morning_tablet", "eye_drop", "maternity_label"].some(id => id === v.templateId)
    && (v.stage === "A" || v.stage === "B")
    && typeof v.raw === "string"
    && ["USABLE", "NO_FINAL", "UNRELIABLE"].some(q => q === v.quality)
}

if (cases.length !== 30 || new Set(cases.map(c => c.id)).size !== 30) {
  throw new Error("Expected 30 distinct parser cases")
}

describe("p1 teach-back", () => {
  it.each(cases)("$id $name", ({ input, expected }) => {
    if (!isInput(input)) throw new TypeError("Invalid fixture input")
    const result = parse(input)
    expect(result).toStrictEqual(expected)
    for (const { span: [start, end] } of result.evidence) {
      expect(Number.isInteger(start) && Number.isInteger(end)).toBe(true)
      expect(start >= 0 && start < end && end <= input.raw.length).toBe(true)
    }
  })
})
