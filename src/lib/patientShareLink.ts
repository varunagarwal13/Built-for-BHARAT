import type {
  BilingualNote,
  CustomRegimen,
  CustomRegimenDose,
  CustomRegimenFrequency,
  CustomRegimenRoute,
  CustomRegimenTiming,
  MedicationChange,
  ScenarioRule,
  SlotId,
  Template,
  TemplateId,
} from "../domain/contracts"
import { SEED } from "../domain/parser"

export const PATIENT_LINK_SCHEMA_VERSION = 1 as const
export const MAX_PATIENT_LINK_CUSTOM_BYTES = 2048

const MAX_CUSTOM_PARAM_CHARS = 4096
const CUSTOM_TITLE_MIN = 3
const CUSTOM_TITLE_MAX = 60
const CUSTOM_TITLE_HI_MAX = 60
const CUSTOM_ORDER_MIN = 10
const CUSTOM_ORDER_MAX = 180
const CUSTOM_STOPPED_NOTE_MAX = 100
const CUSTOM_RED_FLAG_MAX = 120
const CUSTOM_FOLLOW_UP_MAX = 60
const CUSTOM_HELPLINE_MAX = 40

// Reject Unicode Bidi overrides/isolates/direction marks and ASCII C0/DEL control characters.
const BIDI_CHAR_RE = /[\u202A-\u202E\u2066-\u2069\u200E\u200F]/
const ASCII_CONTROL_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/
const ANY_DISALLOWED_CHAR_RE = /[\u202A-\u202E\u2066-\u2069\u200E\u200F\x00-\x1F\x7F]/

const BASE64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
const BASE64URL_LOOKUP = (() => {
  const table = new Int16Array(128).fill(-1)
  for (let i = 0; i < BASE64URL_ALPHABET.length; i++) {
    table[BASE64URL_ALPHABET.charCodeAt(i)] = i
  }
  return table
})()

const BUILTIN_TEMPLATE_IDS = new Set<TemplateId>(SEED.templates.map(t => t.templateId))
const VALID_MED_CHANGES = new Set<MedicationChange>(["NEW", "DOSE_CHANGED", "STOP_OLD_MED"])
const VALID_REGIMEN_ROUTES = new Set<CustomRegimenRoute>(["TABLET", "DROPS", "INHALER"])
const VALID_REGIMEN_TIMINGS = new Set<CustomRegimenTiming>(["BEFORE_FOOD", "AFTER_FOOD", "BEDTIME"])
const VALID_REGIMEN_FREQS = new Set<CustomRegimenFrequency>([1, 2, 3])
const VALID_REGIMEN_DOSES = new Set<CustomRegimenDose>([0.5, 1, 2])
const FORBIDDEN_PROTO_KEYS = new Set(["__proto__", "constructor", "prototype"])

const ALLOWED_CUSTOM_KEYS = new Set([
  "v",
  "templateId",
  "title",
  "order",
  "titleHi",
  "medicationChange",
  "stoppedMedicineNote",
  "redFlagWarning",
  "followUpWindow",
  "wardHelpline",
  "requiresShowMeCheck",
  "customRegimen",
])
const ALLOWED_NOTE_KEYS = new Set(["hi", "en"])
const ALLOWED_REGIMEN_KEYS = new Set(["route", "timing", "frequencyPerDay", "doseUnits"])

export interface CustomPatientLinkPayloadV1 {
  v: typeof PATIENT_LINK_SCHEMA_VERSION
  templateId: TemplateId
  title: string
  order: string
  titleHi?: string
  medicationChange?: MedicationChange
  stoppedMedicineNote?: BilingualNote
  redFlagWarning?: BilingualNote
  followUpWindow?: BilingualNote
  wardHelpline?: string
  requiresShowMeCheck?: boolean
  customRegimen?: CustomRegimen
}

export type ParsedPatientShareLink =
  | { kind: "none" }
  | { kind: "builtin"; cardId: TemplateId }
  | { kind: "custom"; card: Template }
  | { kind: "invalid"; reason: string }

function hasDisallowedChars(value: string): boolean {
  return BIDI_CHAR_RE.test(value) || ASCII_CONTROL_RE.test(value) || ANY_DISALLOWED_CHAR_RE.test(value)
}

function encodeUtf8Base64Url(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let out = ""
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]!
    const hasB1 = i + 1 < bytes.length
    const hasB2 = i + 2 < bytes.length
    const b1 = hasB1 ? bytes[i + 1]! : 0
    const b2 = hasB2 ? bytes[i + 2]! : 0
    const trip = (b0 << 16) | (b1 << 8) | b2
    out += BASE64URL_ALPHABET[(trip >>> 18) & 0x3f]
    out += BASE64URL_ALPHABET[(trip >>> 12) & 0x3f]
    if (hasB1) out += BASE64URL_ALPHABET[(trip >>> 6) & 0x3f]
    if (hasB2) out += BASE64URL_ALPHABET[trip & 0x3f]
  }
  return out
}

function decodeUtf8Base64Url(rawToken: string): string | null {
  if (!rawToken || rawToken.length > MAX_CUSTOM_PARAM_CHARS) return null
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(rawToken)) return null
  const unpadded = rawToken.replace(/=+$/, "")
  if (unpadded.length === 0 || unpadded.length % 4 === 1) return null

  const outLen = Math.floor((unpadded.length * 3) / 4)
  if (outLen === 0 || outLen > MAX_PATIENT_LINK_CUSTOM_BYTES) return null

  const bytes = new Uint8Array(outLen)
  let byteIdx = 0
  for (let i = 0; i < unpadded.length; i += 4) {
    const c0 = unpadded.charCodeAt(i)
    const c1 = unpadded.charCodeAt(i + 1)
    const c2 = i + 2 < unpadded.length ? unpadded.charCodeAt(i + 2) : -1
    const c3 = i + 3 < unpadded.length ? unpadded.charCodeAt(i + 3) : -1
    if (c0 >= 128 || c1 >= 128 || c2 >= 128 || c3 >= 128) return null
    const v0 = BASE64URL_LOOKUP[c0]
    const v1 = BASE64URL_LOOKUP[c1]
    const v2 = c2 === -1 ? 0 : BASE64URL_LOOKUP[c2]
    const v3 = c3 === -1 ? 0 : BASE64URL_LOOKUP[c3]
    if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) return null

    const trip = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3
    bytes[byteIdx++] = (trip >>> 16) & 0xff
    if (c2 !== -1 && byteIdx < outLen) {
      bytes[byteIdx++] = (trip >>> 8) & 0xff
    }
    if (c3 !== -1 && byteIdx < outLen) {
      bytes[byteIdx++] = trip & 0xff
    }
  }

  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}

function hasForbiddenProtoKeys(value: unknown, depth = 0): boolean {
  if (depth > 8) return true
  if (value === null || typeof value !== "object") return false
  if (Array.isArray(value)) {
    for (const item of value) {
      if (hasForbiddenProtoKeys(item, depth + 1)) return true
    }
    return false
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_PROTO_KEYS.has(key)) return true
    const child = (value as Record<string, unknown>)[key]
    if (hasForbiddenProtoKeys(child, depth + 1)) return true
  }
  return false
}

function normalizeOrigin(origin: string): string | null {
  if (typeof origin !== "string" || hasDisallowedChars(origin)) return null
  const trimmed = origin.trim().replace(/\/+$/, "")
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null
    if (parsed.username || parsed.password || parsed.search || parsed.hash) return null
    if (parsed.pathname !== "/" && parsed.pathname !== "") return null
    return parsed.origin
  } catch {
    return null
  }
}

function validateSafeString(
  raw: unknown,
  minLen: number,
  maxLen: number
): string | null {
  if (typeof raw !== "string") return null
  if (hasDisallowedChars(raw)) return null
  const normalized = raw.normalize("NFC").replace(/\s+/g, " ").trim()
  if (normalized.length < minLen || normalized.length > maxLen) return null
  return normalized
}

function validateBilingualNoteStrict(raw: unknown, maxLen: number): BilingualNote | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null
  const keys = Object.getOwnPropertyNames(raw)
  for (const key of keys) {
    if (FORBIDDEN_PROTO_KEYS.has(key) || !ALLOWED_NOTE_KEYS.has(key)) return null
  }
  const note = raw as { hi?: unknown; en?: unknown }
  const hi = typeof note.hi === "string" ? validateSafeString(note.hi, 1, maxLen) : null
  const en = typeof note.en === "string" ? validateSafeString(note.en, 1, maxLen) : null
  if (note.hi !== undefined && hi === null) return null
  if (note.en !== undefined && en === null) return null
  if (!hi && !en) return null
  return { hi: hi ?? en!, en: en ?? hi! }
}

function validateCustomRegimenStrict(raw: unknown): CustomRegimen | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null
  const keys = Object.getOwnPropertyNames(raw)
  for (const key of keys) {
    if (FORBIDDEN_PROTO_KEYS.has(key) || !ALLOWED_REGIMEN_KEYS.has(key)) return null
  }
  const obj = raw as Partial<CustomRegimen>
  if (
    !obj.route ||
    !VALID_REGIMEN_ROUTES.has(obj.route) ||
    !obj.timing ||
    !VALID_REGIMEN_TIMINGS.has(obj.timing) ||
    obj.frequencyPerDay === undefined ||
    !VALID_REGIMEN_FREQS.has(obj.frequencyPerDay) ||
    obj.doseUnits === undefined ||
    !VALID_REGIMEN_DOSES.has(obj.doseUnits)
  ) {
    return null
  }
  return {
    route: obj.route,
    timing: obj.timing,
    frequencyPerDay: obj.frequencyPerDay,
    doseUnits: obj.doseUnits,
  }
}

function notesEqual(a: BilingualNote | undefined, b: BilingualNote | undefined): boolean {
  if (!a && !b) return true
  if (!a || !b) return false
  return a.hi === b.hi && a.en === b.en
}

function isExactBuiltinCard(card: Template): boolean {
  const base = SEED.templates.find(t => t.templateId === card.templateId)
  if (!base) return false
  if (card.customRegimen) return false
  return (
    card.title === base.title &&
    card.order === base.order &&
    (card.titleHi ?? undefined) === (base.titleHi ?? undefined) &&
    (card.medicationChange ?? undefined) === (base.medicationChange ?? undefined) &&
    notesEqual(card.stoppedMedicineNote, base.stoppedMedicineNote) &&
    notesEqual(card.redFlagWarning, base.redFlagWarning) &&
    notesEqual(card.followUpWindow, base.followUpWindow) &&
    (card.wardHelpline ?? undefined) === (base.wardHelpline ?? undefined) &&
    (card.requiresShowMeCheck ?? undefined) === (base.requiresShowMeCheck ?? undefined)
  )
}

function buildExpectedForRegimen(regimen: CustomRegimen): Record<SlotId, string | null> {
  const unitWord =
    regimen.route === "DROPS" ? "drop" : regimen.route === "INHALER" ? "puff" : "tablet"
  const timingWord =
    regimen.timing === "AFTER_FOOD"
      ? "after_food"
      : regimen.timing === "BEDTIME"
        ? "night+before_sleep"
        : "morning+empty_stomach"
  const freqWord =
    regimen.frequencyPerDay === 3
      ? "thrice_daily"
      : regimen.frequencyPerDay === 2
        ? "twice_daily"
        : "once_daily"
  return {
    dose_qty: `${regimen.doseUnits} ${unitWord}`,
    timing_food: timingWord,
    prohibition_or_redflag: "no_extra_dose",
    frequency: freqWord,
  }
}

function buildScenarioForRegimen(regimen: CustomRegimen): ScenarioRule {
  if (regimen.timing === "AFTER_FOOD") {
    return {
      prompt: "अगर सुबह नाश्ता नहीं किया / पेट खाली है, क्या अभी गोली खा लेंगे?",
      requireGroups: [["DECLINE_NOW"], ["WAIT", "ASK_NURSE"]],
      veto: ["TAKE_NOW"],
    }
  }
  if (regimen.timing === "BEDTIME") {
    const prompt =
      regimen.route === "DROPS"
        ? "अगर रात की बूंदें भूल गए, क्या सुबह दो बार की बूंदें एक साथ डाल लेंगे?"
        : regimen.route === "INHALER"
          ? "अगर रात का पफ भूल गए, क्या सुबह दो पफ एक साथ ले लेंगे?"
          : "अगर रात की गोली भूल गए, क्या सुबह दो गोली एक साथ खा लेंगे?"
    return {
      prompt,
      requireGroups: [["AVOID_DOUBLE_DOSE" as unknown as never, "ASK_NURSE"]],
      veto: ["TAKE_NOW"],
    }
  }
  return {
    prompt: "Subah aath baje chai-paratha kha liya. Ab goli ke baare mein kya karenge?",
    requireGroups: [["DECLINE_NOW"], ["WAIT", "ASK_NURSE"]],
    veto: ["TAKE_NOW"],
  }
}

function reconstructCustomTemplate(payload: CustomPatientLinkPayloadV1): Template {
  const base = SEED.templates.find(t => t.templateId === payload.templateId) ?? SEED.templates[0]!
  const template: Template = {
    ...base,
    title: payload.title,
    order: payload.order,
  }

  if (payload.customRegimen) {
    delete template.medicationChange
    delete template.stoppedMedicineNote
    delete template.redFlagWarning
    delete template.followUpWindow
    delete template.wardHelpline
    template.customRegimen = { ...payload.customRegimen }
    template.expected = buildExpectedForRegimen(payload.customRegimen)
    template.scenario = buildScenarioForRegimen(payload.customRegimen)
  } else {
    delete template.customRegimen
  }

  if (payload.titleHi !== undefined) {
    template.titleHi = payload.titleHi
  }
  if (payload.medicationChange !== undefined) {
    template.medicationChange = payload.medicationChange
  }
  if (template.medicationChange !== "STOP_OLD_MED") {
    delete template.stoppedMedicineNote
  } else if (payload.stoppedMedicineNote !== undefined) {
    template.stoppedMedicineNote = { ...payload.stoppedMedicineNote }
  }
  if (payload.redFlagWarning !== undefined) {
    template.redFlagWarning = { ...payload.redFlagWarning }
  }
  if (payload.followUpWindow !== undefined) {
    template.followUpWindow = { ...payload.followUpWindow }
  }
  if (payload.wardHelpline !== undefined) {
    template.wardHelpline = payload.wardHelpline
  }
  if (typeof payload.requiresShowMeCheck === "boolean") {
    template.requiresShowMeCheck = payload.requiresShowMeCheck
  } else if (payload.customRegimen) {
    template.requiresShowMeCheck =
      payload.customRegimen.route === "DROPS" || payload.customRegimen.route === "INHALER"
  }

  return template
}

/**
 * Build a zero-PHI patient home-repractice share URL from a discharge card template.
 * Never includes ward-case, bed, clinician, admission, or discharge metadata.
 * Returns null if validation fails or custom UTF-8 JSON exceeds MAX_PATIENT_LINK_CUSTOM_BYTES.
 */
export function buildPatientShareUrl(origin: string, card: Template): string | null {
  const cleanOrigin = normalizeOrigin(origin)
  if (!cleanOrigin || !card || typeof card !== "object") return null
  if (!BUILTIN_TEMPLATE_IDS.has(card.templateId)) return null

  if (isExactBuiltinCard(card)) {
    return `${cleanOrigin}/console?mode=patient&card=${encodeURIComponent(card.templateId)}`
  }

  const title = validateSafeString(card.title, CUSTOM_TITLE_MIN, CUSTOM_TITLE_MAX)
  const order = validateSafeString(card.order, CUSTOM_ORDER_MIN, CUSTOM_ORDER_MAX)
  if (!title || !order) return null

  const payload: CustomPatientLinkPayloadV1 = {
    v: PATIENT_LINK_SCHEMA_VERSION,
    templateId: card.templateId,
    title,
    order,
  }

  if (card.titleHi !== undefined) {
    const titleHi = validateSafeString(card.titleHi, 1, CUSTOM_TITLE_HI_MAX)
    if (!titleHi) return null
    payload.titleHi = titleHi
  }

  if (card.medicationChange !== undefined) {
    if (!VALID_MED_CHANGES.has(card.medicationChange)) return null
    payload.medicationChange = card.medicationChange
  }

  if (payload.medicationChange === "STOP_OLD_MED" && card.stoppedMedicineNote !== undefined) {
    const stoppedNote = validateBilingualNoteStrict(card.stoppedMedicineNote, CUSTOM_STOPPED_NOTE_MAX)
    if (!stoppedNote) return null
    payload.stoppedMedicineNote = stoppedNote
  }

  if (card.redFlagWarning !== undefined) {
    const redFlag = validateBilingualNoteStrict(card.redFlagWarning, CUSTOM_RED_FLAG_MAX)
    if (!redFlag) return null
    payload.redFlagWarning = redFlag
  }

  if (card.followUpWindow !== undefined) {
    const followUp = validateBilingualNoteStrict(card.followUpWindow, CUSTOM_FOLLOW_UP_MAX)
    if (!followUp) return null
    payload.followUpWindow = followUp
  }

  if (card.wardHelpline !== undefined) {
    const helpline = validateSafeString(card.wardHelpline, 1, CUSTOM_HELPLINE_MAX)
    if (!helpline) return null
    payload.wardHelpline = helpline
  }

  if (card.requiresShowMeCheck !== undefined) {
    if (typeof card.requiresShowMeCheck !== "boolean") return null
    payload.requiresShowMeCheck = card.requiresShowMeCheck
  }

  if (card.customRegimen !== undefined) {
    const regimen = validateCustomRegimenStrict(card.customRegimen)
    if (!regimen) return null
    payload.customRegimen = regimen
  }

  const json = JSON.stringify(payload)
  const utf8Len = new TextEncoder().encode(json).length
  if (utf8Len > MAX_PATIENT_LINK_CUSTOM_BYTES) return null

  const encoded = encodeUtf8Base64Url(json)
  return `${cleanOrigin}/console?mode=patient&custom=${encoded}`
}

/**
 * Pure read-only parser for `?mode=patient` home practice links.
 * Never mutates prototypes, browser storage, or global state. Fails closed on any anomaly.
 */
export function parsePatientShareUrl(search: string): ParsedPatientShareLink {
  if (typeof search !== "string") return { kind: "none" }
  const normalizedSearch = search.startsWith("?") ? search.slice(1) : search
  if (!normalizedSearch.trim()) return { kind: "none" }

  const params = new URLSearchParams(normalizedSearch)
  const modeValues = params.getAll("mode")
  if (modeValues.length === 0) return { kind: "none" }
  if (modeValues.length > 1) {
    return modeValues.includes("patient")
      ? { kind: "invalid", reason: "Multiple mode parameters in patient link." }
      : { kind: "none" }
  }
  if (modeValues[0] !== "patient") return { kind: "none" }

  const cardValues = params.getAll("card")
  const customValues = params.getAll("custom")

  if (cardValues.length > 1 || customValues.length > 1) {
    return { kind: "invalid", reason: "Duplicate card payload in patient link." }
  }
  if ((cardValues.length === 1 && customValues.length === 1) || (cardValues.length === 0 && customValues.length === 0)) {
    return { kind: "invalid", reason: "Patient link must specify either a built-in card or custom payload." }
  }

  if (cardValues.length === 1) {
    const rawCard = cardValues[0]!
    if (!rawCard || hasDisallowedChars(rawCard)) {
      return { kind: "invalid", reason: "Invalid characters in discharge card identifier." }
    }
    if (!BUILTIN_TEMPLATE_IDS.has(rawCard as TemplateId)) {
      return { kind: "invalid", reason: "Unknown discharge card identifier." }
    }
    return { kind: "builtin", cardId: rawCard as TemplateId }
  }

  const rawCustom = customValues[0]!
  if (hasDisallowedChars(rawCustom)) {
    return { kind: "invalid", reason: "Invalid characters in custom patient link." }
  }

  const jsonText = decodeUtf8Base64Url(rawCustom)
  if (jsonText === null) {
    return { kind: "invalid", reason: "Malformed or oversized custom patient link payload." }
  }
  if (hasDisallowedChars(jsonText)) {
    return { kind: "invalid", reason: "Custom patient link contains unsafe control or directional characters." }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch {
    return { kind: "invalid", reason: "Corrupted JSON in custom patient link." }
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { kind: "invalid", reason: "Invalid custom patient link structure." }
  }
  if (hasForbiddenProtoKeys(parsed)) {
    return { kind: "invalid", reason: "Unsafe object key in custom patient link." }
  }

  for (const key of Object.getOwnPropertyNames(parsed)) {
    if (!ALLOWED_CUSTOM_KEYS.has(key)) {
      return { kind: "invalid", reason: `Disallowed field "${key}" in patient link.` }
    }
  }

  const obj = parsed as Record<string, unknown>
  if (obj.v !== PATIENT_LINK_SCHEMA_VERSION) {
    return { kind: "invalid", reason: "Unsupported patient link schema version." }
  }
  if (typeof obj.templateId !== "string" || !BUILTIN_TEMPLATE_IDS.has(obj.templateId as TemplateId)) {
    return { kind: "invalid", reason: "Invalid protocol card reference." }
  }

  const title = validateSafeString(obj.title, CUSTOM_TITLE_MIN, CUSTOM_TITLE_MAX)
  const order = validateSafeString(obj.order, CUSTOM_ORDER_MIN, CUSTOM_ORDER_MAX)
  if (!title || !order) {
    return { kind: "invalid", reason: "Custom card title or order text failed validation." }
  }

  const validated: CustomPatientLinkPayloadV1 = {
    v: PATIENT_LINK_SCHEMA_VERSION,
    templateId: obj.templateId as TemplateId,
    title,
    order,
  }

  if (obj.titleHi !== undefined) {
    const titleHi = validateSafeString(obj.titleHi, 1, CUSTOM_TITLE_HI_MAX)
    if (!titleHi) return { kind: "invalid", reason: "Invalid Hindi title in patient link." }
    validated.titleHi = titleHi
  }

  if (obj.medicationChange !== undefined) {
    if (typeof obj.medicationChange !== "string" || !VALID_MED_CHANGES.has(obj.medicationChange as MedicationChange)) {
      return { kind: "invalid", reason: "Invalid medication change value." }
    }
    validated.medicationChange = obj.medicationChange as MedicationChange
  }

  if (obj.stoppedMedicineNote !== undefined) {
    const stoppedNote = validateBilingualNoteStrict(obj.stoppedMedicineNote, CUSTOM_STOPPED_NOTE_MAX)
    if (!stoppedNote) return { kind: "invalid", reason: "Invalid stopped-medicine note." }
    if (validated.medicationChange === "STOP_OLD_MED") {
      validated.stoppedMedicineNote = stoppedNote
    }
  }

  if (obj.redFlagWarning !== undefined) {
    const redFlag = validateBilingualNoteStrict(obj.redFlagWarning, CUSTOM_RED_FLAG_MAX)
    if (!redFlag) return { kind: "invalid", reason: "Invalid warning note in patient link." }
    validated.redFlagWarning = redFlag
  }

  if (obj.followUpWindow !== undefined) {
    const followUp = validateBilingualNoteStrict(obj.followUpWindow, CUSTOM_FOLLOW_UP_MAX)
    if (!followUp) return { kind: "invalid", reason: "Invalid follow-up note in patient link." }
    validated.followUpWindow = followUp
  }

  if (obj.wardHelpline !== undefined) {
    const helpline = validateSafeString(obj.wardHelpline, 1, CUSTOM_HELPLINE_MAX)
    if (!helpline) return { kind: "invalid", reason: "Invalid helpline in patient link." }
    validated.wardHelpline = helpline
  }

  if (obj.requiresShowMeCheck !== undefined) {
    if (typeof obj.requiresShowMeCheck !== "boolean") {
      return { kind: "invalid", reason: "Invalid Show-Me flag in patient link." }
    }
    validated.requiresShowMeCheck = obj.requiresShowMeCheck
  }

  if (obj.customRegimen !== undefined) {
    const regimen = validateCustomRegimenStrict(obj.customRegimen)
    if (!regimen) return { kind: "invalid", reason: "Invalid regimen parameters in patient link." }
    validated.customRegimen = regimen
  }

  return {
    kind: "custom",
    card: reconstructCustomTemplate(validated),
  }
}
