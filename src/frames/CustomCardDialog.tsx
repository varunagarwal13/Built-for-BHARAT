import { useEffect, useRef, useState } from "react"
import { AlertTriangle, Check, Droplets, Mic, Pill, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type {
  Action,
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
import { getLocalIsoDate } from "../domain/machine"
import { parseDictatedWardOrder, type DictatedOrderParseResult } from "../domain/orderDictation"
import { SEED } from "../domain/parser"
import { listWardCases, upsertWardCase, type WardCaseRecord } from "../storage"
import { cn } from "@/lib/utils"

export const CUSTOM_CARDS_STORAGE_KEY = "samajh_custom_cards_v1"
export const MAX_SAVED_CUSTOM_CARDS = 5
export const MAX_WARD_PACK_CARDS = 25
export const MAX_WARD_PACK_BYTES = 256 * 1024
export const WARD_PACK_SCHEMA = "samajh-ward-pack-v1" as const
export const STORAGE_UNAVAILABLE_NOTICE = "Browser storage unavailable — kept for this session only."

export const CUSTOM_TITLE_MIN = 3
export const CUSTOM_TITLE_MAX = 60
export const CUSTOM_TITLE_HI_MAX = 60
export const CUSTOM_ORDER_MIN = 10
export const CUSTOM_ORDER_MAX = 180
export const CUSTOM_STOPPED_NOTE_MAX = 100
export const CUSTOM_RED_FLAG_MAX = 120
export const CUSTOM_FOLLOW_UP_MAX = 60
export const CUSTOM_HELPLINE_MAX = 40

export interface SavedCustomCardEntry {
  id: string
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
  fromPack?: boolean
}

export interface CustomWardTemplateInput {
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

export interface WardProtocolPackV1 {
  schema: typeof WARD_PACK_SCHEMA
  exportedAt: string
  cards: SavedCustomCardEntry[]
}

export const PROTOCOL_OPTIONS: ReadonlyArray<{
  templateId: TemplateId
  label: string
  checksSummary: string
}> = [
  {
    templateId: "morning_tablet",
    label: "Morning empty-stomach tablet",
    checksSummary: "0.5 tablet · Morning, empty stomach · No extra dose",
  },
  {
    templateId: "eye_drop",
    label: "Twice-daily eye drop",
    checksSummary: "1 drop · Morning & evening · Twice daily · Do not rinse eye with water",
  },
  {
    templateId: "maternity_label",
    label: "Night after-food tablet",
    checksSummary: "1 tablet · Night, after food · Ask nurse if strip label unclear",
  },
]

const VALID_PROTOCOL_IDS = new Set<TemplateId>(["morning_tablet", "eye_drop", "maternity_label"])
const VALID_MED_CHANGES = new Set<MedicationChange>(["NEW", "DOSE_CHANGED", "STOP_OLD_MED"])
const VALID_REGIMEN_ROUTES = new Set<CustomRegimenRoute>(["TABLET", "DROPS", "INHALER"])
const VALID_REGIMEN_TIMINGS = new Set<CustomRegimenTiming>(["BEFORE_FOOD", "AFTER_FOOD", "BEDTIME"])
const VALID_REGIMEN_FREQS = new Set<CustomRegimenFrequency>([1, 2, 3])
const VALID_REGIMEN_DOSES = new Set<CustomRegimenDose>([0.5, 1, 2])

/** Validate and clone an optional parameterized CustomRegimen configuration fail-closed. */
export function sanitizeCustomRegimen(raw: unknown): CustomRegimen | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined
  const obj = raw as Partial<CustomRegimen>
  if (
    !obj.route ||
    !VALID_REGIMEN_ROUTES.has(obj.route) ||
    !obj.timing ||
    !VALID_REGIMEN_TIMINGS.has(obj.timing) ||
    !obj.frequencyPerDay ||
    !VALID_REGIMEN_FREQS.has(obj.frequencyPerDay) ||
    obj.doseUnits === undefined ||
    !VALID_REGIMEN_DOSES.has(obj.doseUnits)
  ) {
    return undefined
  }
  return {
    route: obj.route,
    timing: obj.timing,
    frequencyPerDay: obj.frequencyPerDay,
    doseUnits: obj.doseUnits,
  }
}

/** Render a concise bedside regimen string, e.g. "1 tablet · After meal (PC) · 2× daily". */
export function formatCustomRegimenSummary(regimen: CustomRegimen): string {
  const unitWord =
    regimen.route === "DROPS" ? "drop" : regimen.route === "INHALER" ? "puff" : "tablet"
  const timingText =
    regimen.timing === "AFTER_FOOD"
      ? "After meal (PC)"
      : regimen.timing === "BEDTIME"
        ? "At bedtime (HS)"
        : "Before meal (AC)"
  return `${regimen.doseUnits} ${unitWord} · ${timingText} · ${regimen.frequencyPerDay}× daily`
}

export function formatCustomRegimenExpected(
  regimen: CustomRegimen
): Record<SlotId, string | null> {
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

const AVOID_DOUBLE_DOSE_ACTION = "AVOID_DOUBLE_DOSE" as unknown as Action

export function buildCustomRegimenScenario(regimen: CustomRegimen): ScenarioRule {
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
      requireGroups: [[AVOID_DOUBLE_DOSE_ACTION, "ASK_NURSE"]],
      veto: ["TAKE_NOW"],
    }
  }
  return {
    prompt: "Subah aath baje chai-paratha kha liya. Ab goli ke baare mein kya karenge?",
    requireGroups: [["DECLINE_NOW"], ["WAIT", "ASK_NURSE"]],
    veto: ["TAKE_NOW"],
  }
}

export function buildDefaultRegimenOrder(regimen: CustomRegimen): string {
  const doseText = regimen.doseUnits === 0.5 ? "Aadhi" : regimen.doseUnits === 2 ? "Do" : "Ek"
  const unitText =
    regimen.route === "DROPS" ? "boond" : regimen.route === "INHALER" ? "puff" : "goli"
  const timingText =
    regimen.timing === "AFTER_FOOD"
      ? "khane ke baad"
      : regimen.timing === "BEDTIME"
        ? "raat ko sone se pehle"
        : "khali pet"
  const freqText =
    regimen.frequencyPerDay === 3
      ? "din mein 3 baar"
      : regimen.frequencyPerDay === 2
        ? "din mein 2 baar"
        : "roz ek baar"
  return `${doseText} ${unitText} ${timingText} ${freqText}. Double dose nahi leni.`
}

function sanitizePlainField(raw: unknown, maxLength: number): string {
  if (typeof raw !== "string") return ""
  // Strip ASCII control characters so custom cards render only safe plain text.
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength)
}

function sanitizeOptionalBilingualNote(
  raw: unknown,
  maxLength: number
): BilingualNote | null | undefined {
  if (raw === undefined) return undefined
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null
  const note = raw as { hi?: unknown; en?: unknown }
  const cleanHi = typeof note.hi === "string" ? sanitizePlainField(note.hi, maxLength) : ""
  const cleanEn = typeof note.en === "string" ? sanitizePlainField(note.en, maxLength) : ""
  if (!cleanHi && !cleanEn) return null
  return { hi: cleanHi || cleanEn, en: cleanEn || cleanHi }
}

export function getProtocolBaseTemplate(templateId: TemplateId): Template {
  return SEED.templates.find(t => t.templateId === templateId) ?? SEED.templates[0]
}

/**
 * Construct a verified runtime Template anchored to one of the 3 deterministic parser protocols.
 * Preserves canonical-JSON compatibility by never writing `undefined` properties onto the Template.
 */
export function buildCustomWardTemplate(
  input: CustomWardTemplateInput
): { ok: true; template: Template } | { ok: false; error: string; field: "title" | "order" } {
  const safeProtocol: TemplateId = VALID_PROTOCOL_IDS.has(input.templateId)
    ? input.templateId
    : "morning_tablet"
  const cleanTitle = sanitizePlainField(input.title, CUSTOM_TITLE_MAX)
  if (cleanTitle.length < CUSTOM_TITLE_MIN) {
    return {
      ok: false,
      field: "title",
      error: `Enter a ward card title (at least ${CUSTOM_TITLE_MIN} characters).`,
    }
  }
  const cleanOrder = sanitizePlainField(input.order, CUSTOM_ORDER_MAX)
  if (cleanOrder.length < CUSTOM_ORDER_MIN) {
    return {
      ok: false,
      field: "order",
      error: `Enter a Hindi or Hinglish discharge instruction (at least ${CUSTOM_ORDER_MIN} characters).`,
    }
  }

  const base = getProtocolBaseTemplate(safeProtocol)
  const cleanRegimen = sanitizeCustomRegimen(input.customRegimen)
  const template: Template = {
    ...base,
    title: cleanTitle,
    order: cleanOrder,
  }
  if (cleanRegimen) {
    // Parameterized custom regimens must not inherit built-in half-dose/stopped-med metadata from morning_tablet.
    delete template.medicationChange
    delete template.stoppedMedicineNote
    delete template.redFlagWarning
    delete template.followUpWindow
    delete template.wardHelpline
  }

  if (input.titleHi !== undefined) {
    const cleanTitleHi = sanitizePlainField(input.titleHi, CUSTOM_TITLE_HI_MAX)
    if (cleanTitleHi) {
      template.titleHi = cleanTitleHi
    } else {
      delete template.titleHi
    }
  }

  if (input.medicationChange !== undefined) {
    if (VALID_MED_CHANGES.has(input.medicationChange)) {
      template.medicationChange = input.medicationChange
    }
  }

  if (template.medicationChange !== "STOP_OLD_MED") {
    delete template.stoppedMedicineNote
  } else if (input.stoppedMedicineNote !== undefined) {
    const cleanStopped = sanitizeOptionalBilingualNote(
      input.stoppedMedicineNote,
      CUSTOM_STOPPED_NOTE_MAX
    )
    if (cleanStopped) {
      template.stoppedMedicineNote = cleanStopped
    } else {
      delete template.stoppedMedicineNote
    }
  }

  if (input.redFlagWarning !== undefined) {
    const cleanRedFlag = sanitizeOptionalBilingualNote(input.redFlagWarning, CUSTOM_RED_FLAG_MAX)
    if (cleanRedFlag) {
      template.redFlagWarning = cleanRedFlag
    } else {
      delete template.redFlagWarning
    }
  }

  if (input.followUpWindow !== undefined) {
    const cleanFollowUp = sanitizeOptionalBilingualNote(input.followUpWindow, CUSTOM_FOLLOW_UP_MAX)
    if (cleanFollowUp) {
      template.followUpWindow = cleanFollowUp
    } else {
      delete template.followUpWindow
    }
  }

  if (input.wardHelpline !== undefined) {
    const cleanHelpline = sanitizePlainField(input.wardHelpline, CUSTOM_HELPLINE_MAX)
    if (cleanHelpline) {
      template.wardHelpline = cleanHelpline
    } else {
      delete template.wardHelpline
    }
  }

  if (cleanRegimen) {
    template.customRegimen = cleanRegimen
    template.expected = formatCustomRegimenExpected(cleanRegimen)
    template.scenario = buildCustomRegimenScenario(cleanRegimen)
  } else {
    delete template.customRegimen
  }

  if (typeof input.requiresShowMeCheck === "boolean") {
    template.requiresShowMeCheck = input.requiresShowMeCheck
  } else if (cleanRegimen) {
    template.requiresShowMeCheck = cleanRegimen.route === "DROPS" || cleanRegimen.route === "INHALER"
  } else if (base.requiresShowMeCheck !== undefined) {
    template.requiresShowMeCheck = base.requiresShowMeCheck
  }

  return { ok: true, template }
}

function customCardContentSignature(item: {
  templateId: TemplateId
  title: string
  order: string
  customRegimen?: CustomRegimen
}): string {
  const r = item.customRegimen
  const regPart = r ? `::${r.route}:${r.timing}:${r.frequencyPerDay}:${r.doseUnits}` : ""
  return `${item.templateId}::${item.title.toLowerCase()}::${item.order}${regPart}`
}

function buildEntryFromTemplate(
  id: string,
  template: Template,
  explicit?: Partial<CustomWardTemplateInput>
): SavedCustomCardEntry {
  const entry: SavedCustomCardEntry = {
    id,
    templateId: template.templateId,
    title: template.title,
    order: template.order,
  }
  if (template.titleHi) entry.titleHi = template.titleHi
  if (template.medicationChange) entry.medicationChange = template.medicationChange
  if (template.stoppedMedicineNote) entry.stoppedMedicineNote = { ...template.stoppedMedicineNote }
  if (template.redFlagWarning) entry.redFlagWarning = { ...template.redFlagWarning }
  if (template.followUpWindow) entry.followUpWindow = { ...template.followUpWindow }
  if (template.wardHelpline) entry.wardHelpline = template.wardHelpline
  if (typeof explicit?.requiresShowMeCheck === "boolean") {
    entry.requiresShowMeCheck = explicit.requiresShowMeCheck
  } else if (typeof template.requiresShowMeCheck === "boolean") {
    entry.requiresShowMeCheck = template.requiresShowMeCheck
  }
  if (template.customRegimen) {
    entry.customRegimen = { ...template.customRegimen }
  }
  return entry
}

function sanitizeSavedEntryCandidate(
  item: unknown,
  fallbackId?: () => string
): SavedCustomCardEntry | null {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null
  const row = item as Partial<SavedCustomCardEntry>
  const cleanId =
    typeof row.id === "string"
      ? sanitizePlainField(row.id, 48).replace(/[^a-zA-Z0-9_-]/g, "")
      : ""
  const resolvedId = cleanId || fallbackId?.() || ""
  if (!resolvedId || !row.templateId || !VALID_PROTOCOL_IDS.has(row.templateId)) return null
  if (typeof row.title !== "string" || typeof row.order !== "string") return null

  const cleanTitle = sanitizePlainField(row.title, CUSTOM_TITLE_MAX)
  const cleanOrder = sanitizePlainField(row.order, CUSTOM_ORDER_MAX)
  if (cleanTitle.length < CUSTOM_TITLE_MIN || cleanOrder.length < CUSTOM_ORDER_MIN) return null

  const medChange =
    row.medicationChange && VALID_MED_CHANGES.has(row.medicationChange)
      ? row.medicationChange
      : undefined
  const titleHi =
    typeof row.titleHi === "string" ? sanitizePlainField(row.titleHi, CUSTOM_TITLE_HI_MAX) : undefined
  const stoppedNote = sanitizeOptionalBilingualNote(row.stoppedMedicineNote, CUSTOM_STOPPED_NOTE_MAX)
  const redFlag = sanitizeOptionalBilingualNote(row.redFlagWarning, CUSTOM_RED_FLAG_MAX)
  const followUp = sanitizeOptionalBilingualNote(row.followUpWindow, CUSTOM_FOLLOW_UP_MAX)
  const helpline =
    typeof row.wardHelpline === "string"
      ? sanitizePlainField(row.wardHelpline, CUSTOM_HELPLINE_MAX)
      : undefined
  const customRegimen = sanitizeCustomRegimen(row.customRegimen)

  const built = buildCustomWardTemplate({
    templateId: row.templateId,
    title: cleanTitle,
    order: cleanOrder,
    ...(titleHi !== undefined ? { titleHi } : {}),
    ...(medChange !== undefined ? { medicationChange: medChange } : {}),
    ...(stoppedNote !== undefined
      ? { stoppedMedicineNote: stoppedNote ?? { hi: "", en: "" } }
      : {}),
    ...(redFlag !== undefined ? { redFlagWarning: redFlag ?? { hi: "", en: "" } } : {}),
    ...(followUp !== undefined ? { followUpWindow: followUp ?? { hi: "", en: "" } } : {}),
    ...(helpline !== undefined ? { wardHelpline: helpline } : {}),
    ...(typeof row.requiresShowMeCheck === "boolean"
      ? { requiresShowMeCheck: row.requiresShowMeCheck }
      : {}),
    ...(customRegimen ? { customRegimen } : {}),
  })
  if (!built.ok) return null

  const normalized: SavedCustomCardEntry = {
    id: resolvedId,
    templateId: built.template.templateId,
    title: built.template.title,
    order: built.template.order,
  }
  if (titleHi) normalized.titleHi = titleHi
  if (medChange) normalized.medicationChange = medChange
  if (medChange === "STOP_OLD_MED" && stoppedNote) {
    normalized.stoppedMedicineNote = stoppedNote
  } else if (medChange === undefined && row.stoppedMedicineNote !== undefined && stoppedNote) {
    normalized.stoppedMedicineNote = stoppedNote
  }
  if (redFlag) normalized.redFlagWarning = redFlag
  if (followUp) normalized.followUpWindow = followUp
  if (helpline) normalized.wardHelpline = helpline
  if (typeof row.requiresShowMeCheck === "boolean") {
    normalized.requiresShowMeCheck = row.requiresShowMeCheck
  }
  if (built.template.customRegimen) {
    normalized.customRegimen = { ...built.template.customRegimen }
  }
  if (row.fromPack === true) {
    normalized.fromPack = true
  }
  return normalized
}

export function resolveSavedCustomTemplate(entry: SavedCustomCardEntry): Template {
  const base = getProtocolBaseTemplate(
    VALID_PROTOCOL_IDS.has(entry.templateId) ? entry.templateId : "morning_tablet"
  )
  const cleanRegimen = sanitizeCustomRegimen(entry.customRegimen)
  const built = buildCustomWardTemplate({
    templateId: entry.templateId,
    title: entry.title,
    order: entry.order,
    ...(entry.titleHi !== undefined ? { titleHi: entry.titleHi } : {}),
    ...(entry.medicationChange !== undefined ? { medicationChange: entry.medicationChange } : {}),
    ...(entry.stoppedMedicineNote !== undefined
      ? { stoppedMedicineNote: entry.stoppedMedicineNote }
      : {}),
    ...(entry.redFlagWarning !== undefined ? { redFlagWarning: entry.redFlagWarning } : {}),
    ...(entry.followUpWindow !== undefined ? { followUpWindow: entry.followUpWindow } : {}),
    ...(entry.wardHelpline !== undefined ? { wardHelpline: entry.wardHelpline } : {}),
    ...(typeof entry.requiresShowMeCheck === "boolean"
      ? { requiresShowMeCheck: entry.requiresShowMeCheck }
      : {}),
    ...(cleanRegimen ? { customRegimen: cleanRegimen } : {}),
  })
  if (built.ok) return built.template
  const fallback: Template = {
    ...base,
    title: sanitizePlainField(entry.title, CUSTOM_TITLE_MAX) || base.title,
    order: sanitizePlainField(entry.order, CUSTOM_ORDER_MAX) || base.order,
  }
  if (cleanRegimen) {
    delete fallback.medicationChange
    delete fallback.stoppedMedicineNote
    delete fallback.redFlagWarning
    delete fallback.followUpWindow
    delete fallback.wardHelpline
    fallback.customRegimen = cleanRegimen
    fallback.expected = formatCustomRegimenExpected(cleanRegimen)
    fallback.scenario = buildCustomRegimenScenario(cleanRegimen)
  }
  return fallback
}

export const ORDER_MISMATCH_ERROR = "This instruction differs from the selected rehearsal protocol."
export const MISMATCHED_CARD_STATUS = "Scored rehearsal unavailable"

/** Normalize only Unicode NFC, outer whitespace, and consecutive whitespace for exact wording comparison. */
export function normalizeProtocolInstruction(raw: string): string {
  return raw.normalize("NFC").trim().replace(/\s+/g, " ")
}

/** Resolve the single canonical protocol instruction for a structured regimen or base protocol template. */
export function getCanonicalProtocolOrder(
  template: Pick<Template, "templateId" | "customRegimen">
): string {
  if (template.customRegimen) {
    return buildDefaultRegimenOrder(template.customRegimen)
  }
  return getProtocolBaseTemplate(template.templateId).order
}

/** Verify displayed template.order matches the canonical instruction for its scoring protocol. */
export function isCustomOrderConsistentWithProtocol(template: Template): boolean {
  return (
    normalizeProtocolInstruction(template.order) ===
    normalizeProtocolInstruction(getCanonicalProtocolOrder(template))
  )
}

let defaultSessionFallbackCards: SavedCustomCardEntry[] = []
let defaultSessionFallbackActive = false
const failedStorageInstances = new WeakSet<object>()
const mockSessionFallbackMap = new WeakMap<object, SavedCustomCardEntry[]>()

/** Reset module-level in-memory fallback state (primarily for isolated tests). */
export function resetCustomCardSessionMemory(): void {
  defaultSessionFallbackCards = []
  defaultSessionFallbackActive = false
}

function getFallbackList(store: object | undefined): {
  active: boolean
  cards: SavedCustomCardEntry[]
} {
  if (!store) {
    return { active: defaultSessionFallbackActive, cards: [...defaultSessionFallbackCards] }
  }
  return {
    active: failedStorageInstances.has(store),
    cards: [...(mockSessionFallbackMap.get(store) ?? [])],
  }
}

function setFallbackList(
  store: object | undefined,
  cards: readonly SavedCustomCardEntry[],
  customMock: boolean
): void {
  const copy = [...cards]
  if (!store || !customMock) {
    defaultSessionFallbackActive = true
    defaultSessionFallbackCards = copy
    return
  }
  failedStorageInstances.add(store)
  mockSessionFallbackMap.set(store, copy)
}

function resolveStorageSafe(
  storage?: Pick<Storage, "getItem" | "setItem"> | Pick<Storage, "getItem">
): { store?: Pick<Storage, "getItem" | "setItem"> | Pick<Storage, "getItem">; customMock: boolean } {
  if (storage) return { store: storage, customMock: true }
  try {
    return {
      store: typeof window !== "undefined" ? window.localStorage : undefined,
      customMock: false,
    }
  } catch {
    return { store: undefined, customMock: false }
  }
}

export function loadSavedCustomCardsWithStatus(storage?: Pick<Storage, "getItem">): {
  cards: SavedCustomCardEntry[]
  storageAvailable: boolean
} {
  const { store, customMock } = resolveStorageSafe(storage)
  const fallback = getFallbackList(customMock ? store : undefined)
  if (!store) {
    if (customMock || typeof window !== "undefined") {
      return { cards: fallback.cards, storageAvailable: false }
    }
    return { cards: fallback.cards, storageAvailable: true }
  }
  if (fallback.active) {
    return { cards: fallback.cards, storageAvailable: false }
  }
  try {
    const raw = store.getItem(CUSTOM_CARDS_STORAGE_KEY)
    if (!raw) return { cards: [], storageAvailable: true }
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return { cards: [], storageAvailable: true }
    const valid: SavedCustomCardEntry[] = []
    for (const item of parsed) {
      const clean = sanitizeSavedEntryCandidate(item)
      if (!clean) continue
      valid.push(clean)
      if (valid.length >= MAX_WARD_PACK_CARDS) break
    }
    return { cards: valid, storageAvailable: true }
  } catch (err) {
    // JSON parse failure leaves storage reachable; SecurityError / blocked getter falls back to session memory.
    const isSyntax = err instanceof SyntaxError
    if (isSyntax) {
      return { cards: [], storageAvailable: true }
    }
    setFallbackList(customMock ? store : undefined, fallback.cards, customMock)
    return { cards: fallback.cards, storageAvailable: false }
  }
}

export function loadSavedCustomCards(storage?: Pick<Storage, "getItem">): SavedCustomCardEntry[] {
  return loadSavedCustomCardsWithStatus(storage).cards
}

export function saveCustomCardToStorageWithStatus(
  entry: CustomWardTemplateInput,
  storage?: Pick<Storage, "getItem" | "setItem">,
  fallbackExisting?: readonly SavedCustomCardEntry[]
): { cards: SavedCustomCardEntry[]; persisted: boolean; savedId: string | null } {
  const { store, customMock } = resolveStorageSafe(storage)
  const writeStore = store as Pick<Storage, "getItem" | "setItem"> | undefined
  const read = loadSavedCustomCardsWithStatus(writeStore)
  const existing = read.storageAvailable
    ? read.cards
    : fallbackExisting && fallbackExisting.length > 0 && read.cards.length === 0
      ? [...fallbackExisting]
      : read.cards
  const built = buildCustomWardTemplate(entry)
  if (!built.ok) return { cards: existing, persisted: read.storageAvailable, savedId: null }

  const nextSignature = customCardContentSignature(built.template)
  const deduped = existing.filter(
    item => customCardContentSignature(item) !== nextSignature
  )
  const id = `cc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
  const savedEntry = buildEntryFromTemplate(id, built.template, entry)
  const hasPackCards = existing.some(item => item.fromPack === true) || existing.length > MAX_SAVED_CUSTOM_CARDS
  const cap = hasPackCards ? MAX_WARD_PACK_CARDS : MAX_SAVED_CUSTOM_CARDS
  const next: SavedCustomCardEntry[] = [savedEntry, ...deduped].slice(0, cap)

  if (!writeStore) {
    setFallbackList(undefined, next, customMock)
    return { cards: next, persisted: false, savedId: id }
  }
  try {
    writeStore.setItem(CUSTOM_CARDS_STORAGE_KEY, JSON.stringify(next))
    return { cards: next, persisted: true, savedId: id }
  } catch {
    setFallbackList(writeStore, next, customMock)
    return { cards: next, persisted: false, savedId: id }
  }
}

export function saveCustomCardToStorage(
  entry: CustomWardTemplateInput,
  storage?: Pick<Storage, "getItem" | "setItem">
): SavedCustomCardEntry[] {
  return saveCustomCardToStorageWithStatus(entry, storage).cards
}

export function removeCustomCardFromStorageWithStatus(
  id: string,
  storage?: Pick<Storage, "getItem" | "setItem">,
  fallbackExisting?: readonly SavedCustomCardEntry[]
): { cards: SavedCustomCardEntry[]; persisted: boolean } {
  const { store, customMock } = resolveStorageSafe(storage)
  const writeStore = store as Pick<Storage, "getItem" | "setItem"> | undefined
  const read = loadSavedCustomCardsWithStatus(writeStore)
  const existing = read.storageAvailable
    ? read.cards
    : fallbackExisting && fallbackExisting.length > 0 && read.cards.length === 0
      ? [...fallbackExisting]
      : read.cards
  const next = existing.filter(item => item.id !== id)
  if (!writeStore) {
    setFallbackList(undefined, next, customMock)
    return { cards: next, persisted: false }
  }
  try {
    writeStore.setItem(CUSTOM_CARDS_STORAGE_KEY, JSON.stringify(next))
    return { cards: next, persisted: true }
  } catch {
    setFallbackList(writeStore, next, customMock)
    return { cards: next, persisted: false }
  }
}

export function removeCustomCardFromStorage(
  id: string,
  storage?: Pick<Storage, "getItem" | "setItem">
): SavedCustomCardEntry[] {
  return removeCustomCardFromStorageWithStatus(id, storage).cards
}

/**
 * Reset active selection cleanly to the first built-in card (`morning_tablet`)
 * when deleting the currently selected custom card or when no matching selection remains.
 */
export function resolveSelectionAfterCustomDelete(
  selectedCardId: string | null,
  deletedCardId: string,
  remainingCards: readonly SavedCustomCardEntry[]
): { selectedCardId: string | null; fallbackTemplate: Template; resetToBuiltIn: boolean } {
  if (
    selectedCardId === deletedCardId ||
    selectedCardId === null ||
    !remainingCards.some(card => card.id === selectedCardId)
  ) {
    return {
      selectedCardId: null,
      fallbackTemplate: getProtocolBaseTemplate("morning_tablet"),
      resetToBuiltIn: selectedCardId === deletedCardId,
    }
  }
  const active = remainingCards.find(card => card.id === selectedCardId)!
  return {
    selectedCardId,
    fallbackTemplate: resolveSavedCustomTemplate(active),
    resetToBuiltIn: false,
  }
}

/** Pre-parse guard on Ward Pack file metadata (reject >256 KB or non-JSON before reading). */
export function validateWardPackFileMeta(file: {
  name?: string
  type?: string
  size: number
}): { ok: true } | { ok: false; error: string } {
  if (!file || typeof file.size !== "number" || !Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: "Selected pack file is empty." }
  }
  if (file.size > MAX_WARD_PACK_BYTES) {
    return { ok: false, error: "Ward pack file exceeds 256 KB limit." }
  }
  const name = typeof file.name === "string" ? file.name.trim().toLowerCase() : ""
  const mime = typeof file.type === "string" ? file.type.trim().toLowerCase() : ""
  const hasJsonExt = name.endsWith(".json")
  const hasJsonMime = mime === "application/json" || mime === "text/json"
  if (!hasJsonExt || (mime !== "" && !hasJsonMime)) {
    return { ok: false, error: "Please select a valid .json ward protocol pack file." }
  }
  return { ok: true }
}

/** Export custom ward cards into the offline hospital Ward Protocol Pack v1 JSON format. */
export function exportWardProtocolPackJson(
  entries: readonly SavedCustomCardEntry[],
  exportedAt = new Date().toISOString()
): string {
  const sanitizedCards: SavedCustomCardEntry[] = []
  for (const item of entries) {
    const clean = sanitizeSavedEntryCandidate(item)
    if (clean) {
      const { fromPack: _omitFromPack, ...publicCard } = clean
      void _omitFromPack
      sanitizedCards.push(publicCard)
    }
    if (sanitizedCards.length >= MAX_WARD_PACK_CARDS) break
  }
  const pack: WardProtocolPackV1 = {
    schema: WARD_PACK_SCHEMA,
    exportedAt,
    cards: sanitizedCards,
  }
  return JSON.stringify(pack, null, 2) + "\n"
}

/** Validate and parse an imported Ward Protocol Pack JSON payload fail-closed. */
export function parseWardProtocolPackJson(
  rawJson: string
): { ok: true; cards: SavedCustomCardEntry[]; skippedCount: number } | { ok: false; error: string } {
  if (typeof rawJson !== "string" || !rawJson.trim()) {
    return { ok: false, error: "Selected pack file is empty." }
  }
  if (new TextEncoder().encode(rawJson).byteLength > MAX_WARD_PACK_BYTES) {
    return { ok: false, error: "Ward pack file exceeds 256 KB limit." }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch {
    return { ok: false, error: "Invalid JSON syntax in ward pack file." }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Ward pack must be a JSON object." }
  }
  const obj = parsed as { schema?: unknown; cards?: unknown }
  if (obj.schema !== WARD_PACK_SCHEMA) {
    return {
      ok: false,
      error: `Unsupported ward pack schema (expected "${WARD_PACK_SCHEMA}").`,
    }
  }
  if (!Array.isArray(obj.cards)) {
    return { ok: false, error: "Ward pack must contain a cards array." }
  }
  if (obj.cards.length > MAX_WARD_PACK_CARDS) {
    return {
      ok: false,
      error: `Ward pack exceeds the ${MAX_WARD_PACK_CARDS}-card limit (${obj.cards.length} found).`,
    }
  }

  const valid: SavedCustomCardEntry[] = []
  const seenIds = new Set<string>()
  const seenSignatures = new Set<string>()
  let skippedCount = 0

  for (let i = 0; i < obj.cards.length; i++) {
    const clean = sanitizeSavedEntryCandidate(
      obj.cards[i],
      () => `pack_${Date.now().toString(36)}_${i}_${Math.random().toString(36).slice(2, 6)}`
    )
    if (!clean) {
      skippedCount += 1
      continue
    }
    const sig = customCardContentSignature(clean)
    if (seenIds.has(clean.id) || seenSignatures.has(sig)) {
      skippedCount += 1
      continue
    }
    seenIds.add(clean.id)
    seenSignatures.add(sig)
    valid.push(clean)
  }

  if (valid.length === 0) {
    return { ok: false, error: "No valid custom ward cards found in pack." }
  }

  return { ok: true, cards: valid, skippedCount }
}

/** Merge validated imported pack cards cleanly into localStorage or module session memory fallback without clobbering existing cards unless duplicate ID. */
export function importWardProtocolPackToStorage(
  rawJson: string,
  storage?: Pick<Storage, "getItem" | "setItem">,
  fallbackExisting?: readonly SavedCustomCardEntry[]
):
  | {
      ok: true
      cards: SavedCustomCardEntry[]
      importedCount: number
      skippedCount: number
      persisted: boolean
    }
  | { ok: false; error: string; cards: SavedCustomCardEntry[]; persisted: boolean } {
  const { store, customMock } = resolveStorageSafe(storage)
  const writeStore = store as Pick<Storage, "getItem" | "setItem"> | undefined
  const read = loadSavedCustomCardsWithStatus(writeStore)
  const existing = read.storageAvailable
    ? read.cards
    : fallbackExisting && fallbackExisting.length > 0 && read.cards.length === 0
      ? [...fallbackExisting]
      : read.cards
  const parsed = parseWardProtocolPackJson(rawJson)
  if (!parsed.ok) {
    return { ok: false, error: parsed.error, cards: existing, persisted: read.storageAvailable }
  }

  const merged = [...existing]
  let importedCount = 0
  let skippedCount = parsed.skippedCount

  for (const incoming of parsed.cards) {
    const taggedIncoming: SavedCustomCardEntry = { ...incoming, fromPack: true }
    const sameIdIdx = merged.findIndex(item => item.id === taggedIncoming.id)
    if (sameIdIdx !== -1) {
      merged[sameIdIdx] = taggedIncoming
      importedCount += 1
      continue
    }
    const duplicateContent = merged.some(
      item => customCardContentSignature(item) === customCardContentSignature(taggedIncoming)
    )
    if (duplicateContent) {
      skippedCount += 1
      continue
    }
    if (merged.length < MAX_WARD_PACK_CARDS) {
      merged.push(taggedIncoming)
      importedCount += 1
    } else {
      skippedCount += 1
    }
  }

  if (!writeStore) {
    setFallbackList(undefined, merged, customMock)
    return { ok: true, cards: merged, importedCount, skippedCount, persisted: false }
  }
  try {
    writeStore.setItem(CUSTOM_CARDS_STORAGE_KEY, JSON.stringify(merged))
    return { ok: true, cards: merged, importedCount, skippedCount, persisted: true }
  } catch {
    setFallbackList(writeStore, merged, customMock)
    return { ok: true, cards: merged, importedCount, skippedCount, persisted: false }
  }
}

function ProtocolMiniIcon({ templateId }: { templateId: TemplateId }) {
  if (templateId === "eye_drop") return <Droplets className="size-4 shrink-0" aria-hidden="true" />
  if (templateId === "maternity_label") return <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
  return <Pill className="size-4 shrink-0" aria-hidden="true" />
}

const INPUT_CLASS =
  "min-h-11 w-full rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#FFFFFF] px-3 py-2 text-sm text-[#07164D] placeholder:text-[#07164D]/55 focus-visible:outline-[3px] focus-visible:outline-[#0E3AD9] focus-visible:outline-offset-2"

export function CustomCardDialog({
  open,
  onOpenChange,
  onSelectTemplate,
  onCardsChanged,
  existingCards = [],
  initialMode = "custom",
  onOrderIssued,
  onWardCasesChanged,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSelectTemplate: (template: Template) => void
  onCardsChanged: (cards: SavedCustomCardEntry[], meta: { persisted: boolean; savedId: string | null }) => void
  existingCards?: readonly SavedCustomCardEntry[]
  initialMode?: "custom" | "doctor"
  onOrderIssued?: (meta: {
    bedLabel: string
    cardTitle: string
    persisted: boolean
    caseCreated: boolean
    fallbackMemory: boolean
  }) => void
  onWardCasesChanged?: (cases: WardCaseRecord[]) => void
}) {
  const defaultBase = getProtocolBaseTemplate("morning_tablet")
  const [protocolId, setProtocolId] = useState<TemplateId>("morning_tablet")
  const [useCustomRegimen, setUseCustomRegimen] = useState(false)
  const [regimenRoute, setRegimenRoute] = useState<CustomRegimenRoute>("TABLET")
  const [regimenTiming, setRegimenTiming] = useState<CustomRegimenTiming>("BEFORE_FOOD")
  const [regimenFrequency, setRegimenFrequency] = useState<CustomRegimenFrequency>(1)
  const [regimenDose, setRegimenDose] = useState<CustomRegimenDose>(0.5)
  const [title, setTitle] = useState("")
  const [titleHi, setTitleHi] = useState("")
  const [order, setOrder] = useState(defaultBase.order)
  const [medicationChange, setMedicationChange] = useState<MedicationChange>(
    defaultBase.medicationChange ?? "NEW"
  )
  const [stoppedHi, setStoppedHi] = useState(defaultBase.stoppedMedicineNote?.hi ?? "")
  const [stoppedEn, setStoppedEn] = useState(defaultBase.stoppedMedicineNote?.en ?? "")
  const [redFlagHi, setRedFlagHi] = useState(defaultBase.redFlagWarning?.hi ?? "")
  const [redFlagEn, setRedFlagEn] = useState(defaultBase.redFlagWarning?.en ?? "")
  const [followUpEn, setFollowUpEn] = useState(defaultBase.followUpWindow?.en ?? "")
  const [wardHelpline, setWardHelpline] = useState(defaultBase.wardHelpline ?? "")
  const [requiresShowMeCheck, setRequiresShowMeCheck] = useState(
    Boolean(defaultBase.requiresShowMeCheck)
  )

  const [orderDirty, setOrderDirty] = useState(false)
  const [nabhDirty, setNabhDirty] = useState(false)
  const [medChangeDirty, setMedChangeDirty] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [orderMismatch, setOrderMismatch] = useState(false)
  const [dictationText, setDictationText] = useState("")
  const [parsedDictation, setParsedDictation] = useState<DictatedOrderParseResult | null>(null)
  const [appliedFeedback, setAppliedFeedback] = useState<string | null>(null)
  const [doctorBedLabel, setDoctorBedLabel] = useState("")
  const [bedLabelDirty, setBedLabelDirty] = useState(false)
  const [doctorDemo, setDoctorDemo] = useState("")
  const [isIssuing, setIsIssuing] = useState(false)
  const [cardDetailsOpen, setCardDetailsOpen] = useState(false)
  const titleInputRef = useRef<HTMLInputElement | null>(null)
  const orderInputRef = useRef<HTMLTextAreaElement | null>(null)
  const dictationInputRef = useRef<HTMLTextAreaElement | null>(null)

  const syncNabhDefaultsFromBase = (base: Template) => {
    setMedicationChange(base.medicationChange ?? "NEW")
    setStoppedHi(base.stoppedMedicineNote?.hi ?? "")
    setStoppedEn(base.stoppedMedicineNote?.en ?? "")
    setRedFlagHi(base.redFlagWarning?.hi ?? "")
    setRedFlagEn(base.redFlagWarning?.en ?? "")
    setFollowUpEn(base.followUpWindow?.en ?? "")
    setWardHelpline(base.wardHelpline ?? "")
    setRequiresShowMeCheck(Boolean(base.requiresShowMeCheck))
  }

  const clearInheritedNabhForCustomRegimen = (base: Template) => {
    if (!medChangeDirty) {
      setMedicationChange("NEW")
    }
    if (stoppedHi === (base.stoppedMedicineNote?.hi ?? "")) setStoppedHi("")
    if (stoppedEn === (base.stoppedMedicineNote?.en ?? "")) setStoppedEn("")
    if (redFlagHi === (base.redFlagWarning?.hi ?? "")) setRedFlagHi("")
    if (redFlagEn === (base.redFlagWarning?.en ?? "")) setRedFlagEn("")
    if (followUpEn === (base.followUpWindow?.en ?? "")) setFollowUpEn("")
    if (wardHelpline === (base.wardHelpline ?? "")) setWardHelpline("")
  }

  const syncRegimenDefaultsForProtocol = (id: TemplateId) => {
    if (id === "eye_drop") {
      setRegimenRoute("DROPS")
      setRegimenTiming("BEFORE_FOOD")
      setRegimenFrequency(2)
      setRegimenDose(1)
    } else if (id === "maternity_label") {
      setRegimenRoute("TABLET")
      setRegimenTiming("BEDTIME")
      setRegimenFrequency(1)
      setRegimenDose(1)
    } else {
      setRegimenRoute("TABLET")
      setRegimenTiming("BEFORE_FOOD")
      setRegimenFrequency(1)
      setRegimenDose(0.5)
    }
  }

  useEffect(() => {
    if (!open) return
    const base = getProtocolBaseTemplate("morning_tablet")
    setProtocolId("morning_tablet")
    setUseCustomRegimen(false)
    syncRegimenDefaultsForProtocol("morning_tablet")
    setTitle("")
    setTitleHi("")
    setOrder(base.order)
    syncNabhDefaultsFromBase(base)
    setOrderDirty(false)
    setNabhDirty(false)
    setMedChangeDirty(false)
    setError(null)
    setOrderMismatch(false)
    setDictationText("")
    setParsedDictation(null)
    setAppliedFeedback(null)
    setDoctorBedLabel("")
    setBedLabelDirty(false)
    setDoctorDemo("")
    setIsIssuing(false)
    setCardDetailsOpen(false)
  }, [open, initialMode])

  useEffect(() => {
    if (!open || initialMode !== "doctor") return
    const trimmed = dictationText.trim()
    if (!trimmed) {
      setParsedDictation(null)
      return
    }
    const timer = setTimeout(() => {
      const parsed = parseDictatedWardOrder(dictationText)
      setParsedDictation(parsed)
      if (!bedLabelDirty && parsed.extracted.suggestedBedLabel !== undefined) {
        setDoctorBedLabel(parsed.extracted.suggestedBedLabel)
      }
      if (parsed.status === "CONFLICT" || parsed.status === "UNRECOGNIZED" || parsed.status === "PARTIAL") {
        setCardDetailsOpen(true)
      }
    }, 120)
    return () => clearTimeout(timer)
  }, [open, initialMode, dictationText, bedLabelDirty])

  const activeBase = getProtocolBaseTemplate(protocolId)
  const activeOption = PROTOCOL_OPTIONS.find(p => p.templateId === protocolId) ?? PROTOCOL_OPTIONS[0]
  const currentRegimen: CustomRegimen = {
    route: regimenRoute,
    timing: regimenTiming,
    frequencyPerDay: regimenFrequency,
    doseUnits: regimenDose,
  }

  const handleSelectProtocol = (nextId: TemplateId) => {
    const nextBase = getProtocolBaseTemplate(nextId)
    setProtocolId(nextId)
    setUseCustomRegimen(false)
    syncRegimenDefaultsForProtocol(nextId)
    setError(null)
    setOrderMismatch(false)
    if (!orderDirty || order.trim().length === 0 || order === activeBase.order) {
      setOrder(nextBase.order)
      setOrderDirty(false)
    }
    if (!nabhDirty && !medChangeDirty) {
      syncNabhDefaultsFromBase(nextBase)
    }
  }

  const updateCustomRegimenField = (patch: Partial<CustomRegimen>) => {
    const next: CustomRegimen = {
      route: patch.route ?? regimenRoute,
      timing: patch.timing ?? regimenTiming,
      frequencyPerDay: patch.frequencyPerDay ?? regimenFrequency,
      doseUnits: patch.doseUnits ?? regimenDose,
    }
    setUseCustomRegimen(true)
    clearInheritedNabhForCustomRegimen(activeBase)
    setRegimenRoute(next.route)
    setRegimenTiming(next.timing)
    setRegimenFrequency(next.frequencyPerDay)
    setRegimenDose(next.doseUnits)
    if (patch.route && (next.route === "DROPS" || next.route === "INHALER")) {
      setRequiresShowMeCheck(true)
    }
    if (!orderDirty) {
      setOrder(buildDefaultRegimenOrder(next))
    }
    setError(null)
    setOrderMismatch(false)
  }

  const handleUseProtocolWording = () => {
    const canonicalOrder = getCanonicalProtocolOrder({
      templateId: protocolId,
      ...(useCustomRegimen ? { customRegimen: currentRegimen } : {}),
    })
    setOrder(canonicalOrder)
    setOrderDirty(false)
    setOrderMismatch(false)
    setError(null)
    orderInputRef.current?.focus()
  }

  const handleApplyDictatedOrder = () => {
    const res = parseDictatedWardOrder(dictationText)
    setParsedDictation(res)
    if (res.status === "UNRECOGNIZED") return

    const ex = res.extracted
    const nextRoute = res.conflicts.includes("CONFLICTING_ROUTE")
      ? regimenRoute
      : (ex.route ?? regimenRoute)
    const nextTiming = res.conflicts.includes("CONFLICTING_TIMING")
      ? regimenTiming
      : (ex.timing ?? regimenTiming)
    const hasFreqConflict =
      res.conflicts.includes("CONFLICTING_FREQUENCY") ||
      res.conflicts.includes("UNSUPPORTED_FREQUENCY")
    const nextFrequency = hasFreqConflict
      ? regimenFrequency
      : (ex.frequencyPerDay ?? regimenFrequency)
    const hasDoseConflict =
      res.conflicts.includes("CONFLICTING_DOSE") || res.conflicts.includes("UNSUPPORTED_DOSE")
    const nextDose = hasDoseConflict ? regimenDose : (ex.doseUnits ?? regimenDose)

    const nextRegimen: CustomRegimen = {
      route: nextRoute,
      timing: nextTiming,
      frequencyPerDay: nextFrequency,
      doseUnits: nextDose,
    }

    setUseCustomRegimen(true)
    setRegimenRoute(nextRoute)
    setRegimenTiming(nextTiming)
    setRegimenFrequency(nextFrequency)
    setRegimenDose(nextDose)
    if (ex.title) {
      setTitle(ex.title)
    }
    setTitleHi("")
    setOrder(buildDefaultRegimenOrder(nextRegimen))
    setOrderDirty(false)
    setOrderMismatch(false)
    setError(null)
    setRequiresShowMeCheck(nextRoute === "DROPS" || nextRoute === "INHALER")

    // Always clear untouched morning_tablet half-dose/helpline defaults cleanly
    const nextMedChange = ex.medicationChange ?? "NEW"
    setMedicationChange(nextMedChange)
    setMedChangeDirty(true)
    if (!nabhDirty) {
      setStoppedHi("")
      setStoppedEn(nextMedChange === "STOP_OLD_MED" ? (ex.stoppedMedicineNoteEn ?? "") : "")
      setRedFlagHi("")
      setRedFlagEn(ex.redFlagWarningEn ?? "")
      setFollowUpEn(ex.followUpWindowEn ?? "")
      setWardHelpline("")
    }
    if (!bedLabelDirty && ex.suggestedBedLabel) {
      setDoctorBedLabel(ex.suggestedBedLabel)
    }

    if (res.status === "PARTIAL") {
      setCardDetailsOpen(true)
    }
    setAppliedFeedback(
      res.status === "PARTIAL"
        ? "Applied detected fields — select missing options below."
        : "Applied structured regimen to card."
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isIssuing) return
    const trimmedFollowUpEn = followUpEn.trim()
    const preservedFollowUpHi =
      trimmedFollowUpEn && trimmedFollowUpEn === activeBase.followUpWindow?.en
        ? activeBase.followUpWindow.hi
        : ""
    const customInput: CustomWardTemplateInput = {
      templateId: protocolId,
      title,
      order,
      titleHi,
      medicationChange,
      ...(medicationChange === "STOP_OLD_MED"
        ? { stoppedMedicineNote: { hi: stoppedHi, en: stoppedEn } }
        : {}),
      redFlagWarning: { hi: redFlagHi, en: redFlagEn },
      followUpWindow: { hi: preservedFollowUpHi, en: followUpEn },
      wardHelpline,
      requiresShowMeCheck,
      ...(useCustomRegimen ? { customRegimen: currentRegimen } : {}),
    }
    const built = buildCustomWardTemplate(customInput)
    if (!built.ok) {
      setOrderMismatch(false)
      setError(built.error)
      if (initialMode === "doctor") {
        setCardDetailsOpen(true)
      }
      const focusField = built.field
      requestAnimationFrame(() => {
        if (focusField === "title") {
          titleInputRef.current?.focus()
        } else {
          orderInputRef.current?.focus()
        }
      })
      return
    }
    if (!isCustomOrderConsistentWithProtocol(built.template)) {
      setOrderMismatch(true)
      setError(ORDER_MISMATCH_ERROR)
      if (initialMode === "doctor") {
        setCardDetailsOpen(true)
      }
      requestAnimationFrame(() => orderInputRef.current?.focus())
      return
    }

    const cleanBed = doctorBedLabel.trim()
    if (initialMode === "doctor" && cleanBed.length > 0 && (cleanBed.length < 2 || cleanBed.length > 40)) {
      setCardDetailsOpen(true)
      setError("Bed / case label must be 2–40 characters.")
      return
    }

    const result = saveCustomCardToStorageWithStatus(customInput, undefined, existingCards)
    onCardsChanged(result.cards, { persisted: result.persisted, savedId: result.savedId })

    if (initialMode === "doctor") {
      setIsIssuing(true)
      try {
        let caseCreated = false
        let fallbackMemory = false
        if (cleanBed.length > 0) {
          const today = getLocalIsoDate()
          const cleanDoc = doctorDemo.trim()
          const wcRes = await upsertWardCase({
            bedCaseLabel: cleanBed,
            treatingDoctorDemo: cleanDoc.length >= 2 ? cleanDoc : "Doctor Order (Demo)",
            procedureNote: (useCustomRegimen
              ? formatCustomRegimenSummary(currentRegimen)
              : built.template.title
            ).slice(0, 60),
            admissionDate: today,
            dischargeDate: today,
            assignedTemplateId: built.template.templateId,
            ...(result.savedId ? { assignedCustomCardId: result.savedId } : {}),
            assignedCardTitle: built.template.title,
            followUpStatus: "PENDING",
          })
          if (!wcRes.ok) {
            setError(wcRes.error)
            setIsIssuing(false)
            return
          }
          caseCreated = true
          fallbackMemory = wcRes.fallbackMemory
          const refreshed = await listWardCases()
          onWardCasesChanged?.(refreshed.cases)
        }
        onOpenChange(false)
        onOrderIssued?.({
          bedLabel: cleanBed,
          cardTitle: built.template.title,
          persisted: result.persisted,
          caseCreated,
          fallbackMemory,
        })
      } finally {
        setIsIssuing(false)
      }
      return
    }

    onOpenChange(false)
    onSelectTemplate(built.template)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        onOpenAutoFocus={
          initialMode === "doctor"
            ? e => {
                e.preventDefault()
                dictationInputRef.current?.focus()
              }
            : undefined
        }
        className="max-h-[90dvh] overflow-y-auto border-[#D8E2EF] bg-[#FFFFFF] text-[#07164D] sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle className="text-xl font-bold text-[#07164D]">
            {initialMode === "doctor" ? "Doctor Order (Wispr) · Ward Handoff" : "Create custom ward card"}
          </DialogTitle>
          <DialogDescription className="text-sm text-[#07164D]/85">
            Dictate directly into any field with Wispr Flow or type manually (non-PHI demo details only).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={e => void handleSubmit(e)} noValidate className="space-y-4">
          {initialMode === "doctor" && (
            <section
              aria-label="Doctor Discharge Order · Wispr Flow"
              className="space-y-3 rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#EEF4FF] p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Mic className="size-4 text-[#0E3AD9]" aria-hidden="true" />
                  <label
                    htmlFor="doctor-wispr-dictation"
                    className="font-[family-name:var(--font-evidence)] text-xs font-bold uppercase tracking-[0.04em] text-[#0E3AD9]"
                  >
                    Doctor Discharge Order · Wispr Flow
                  </label>
                </div>
                <span className="font-[family-name:var(--font-evidence)] text-[11px] text-[#07164D]/75 tabular-nums">
                  {dictationText.length}/500
                </span>
              </div>

              <textarea
                ref={dictationInputRef}
                id="doctor-wispr-dictation"
                aria-label="Dictate discharge order with Wispr Flow"
                maxLength={500}
                rows={2}
                value={dictationText}
                onChange={e => {
                  setDictationText(e.target.value)
                  setAppliedFeedback(null)
                  if (error) setError(null)
                }}
                placeholder="Speak with Wispr Flow: e.g., Metformin 500mg, 1-0-1 after food, stop old 250mg strip, follow up in 7 days, Bed 14"
                className="min-h-20 w-full rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#FFFFFF] px-3 py-2 text-sm text-[#07164D] placeholder:text-[#07164D]/55 focus-visible:outline-[3px] focus-visible:outline-[#0E3AD9] focus-visible:outline-offset-2"
              />

              {parsedDictation && (
                <div className="space-y-2">
                  {parsedDictation.status === "UNRECOGNIZED" ? (
                    <p
                      role="status"
                      className="rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#07164D]"
                    >
                      Couldn&apos;t parse shorthand — fill the manual fields below.
                    </p>
                  ) : (
                    <>
                      {parsedDictation.status === "CONFLICT" && (
                        <div
                          role="status"
                          className="flex items-start gap-2 rounded-[var(--radius-inset)] border border-[#D8E2EF] border-l-4 border-l-[#D97706] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#07164D]"
                        >
                          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[#D97706]" aria-hidden="true" />
                          <span>
                            Conflicting timing/frequency detected — select the intended option below (
                            {parsedDictation.conflicts.join(", ")}).
                          </span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5">
                        {parsedDictation.extracted.title && (
                          <span className="rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-bold text-[#07164D]">
                            Drug: {parsedDictation.extracted.title}
                          </span>
                        )}
                        {parsedDictation.extracted.doseUnits !== undefined && (
                          <span className="rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-bold text-[#07164D]">
                            Dose: {parsedDictation.extracted.doseUnits}{" "}
                            {parsedDictation.extracted.route === "DROPS"
                              ? "drop"
                              : parsedDictation.extracted.route === "INHALER"
                                ? "puff"
                                : "tablet"}
                          </span>
                        )}
                        {parsedDictation.extracted.timing && (
                          <span className="rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-bold text-[#07164D]">
                            Timing:{" "}
                            {parsedDictation.extracted.timing === "AFTER_FOOD"
                              ? "After meal (PC)"
                              : parsedDictation.extracted.timing === "BEDTIME"
                                ? "Bedtime (HS)"
                                : "Before meal (AC)"}
                          </span>
                        )}
                        {parsedDictation.extracted.frequencyPerDay !== undefined && (
                          <span className="rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-bold text-[#07164D]">
                            Freq: {parsedDictation.extracted.frequencyPerDay}× daily
                          </span>
                        )}
                        {parsedDictation.extracted.medicationChange === "STOP_OLD_MED" && (
                          <span className="rounded-[var(--radius-inset)] border border-[#D97706]/40 bg-[#FFF8E6] px-2 py-0.5 text-[11px] font-bold text-[#07164D]">
                            STOP OLD MED
                          </span>
                        )}
                        {parsedDictation.extracted.followUpWindowEn && (
                          <span className="rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-semibold text-[#07164D]">
                            Follow-up: {parsedDictation.extracted.followUpWindowEn}
                          </span>
                        )}
                        {parsedDictation.extracted.suggestedBedLabel && (
                          <span className="rounded-[var(--radius-inset)] border border-[#0E3AD9]/30 bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-bold text-[#0E3AD9]">
                            Bed: {parsedDictation.extracted.suggestedBedLabel}
                          </span>
                        )}
                        {parsedDictation.status === "PARTIAL" &&
                          parsedDictation.missingFields.map(field => (
                            <span
                              key={field}
                              className="rounded-[var(--radius-inset)] border border-[#D97706] bg-[#FFF8E6] px-2 py-0.5 text-[11px] font-bold text-[#07164D]"
                            >
                              Missing: {field}
                            </span>
                          ))}
                      </div>

                      {parsedDictation.status !== "CONFLICT" && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          {parsedDictation.status === "PARTIAL" ? (
                            <span className="text-xs font-semibold text-[#07164D]">
                              Select missing fields below
                            </span>
                          ) : (
                            <span className="text-xs font-semibold text-[#059669]">
                              Ready to populate structured ward card
                            </span>
                          )}
                          <Button
                            type="button"
                            onClick={handleApplyDictatedOrder}
                            className="min-h-11 rounded-[var(--control-radius)] bg-[#0E3AD9] px-4 text-xs font-bold text-[#FFFFFF] hover:bg-[#0B2EB0]"
                          >
                            Apply to card
                          </Button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {appliedFeedback && (
                <p role="status" className="text-xs font-semibold text-[#0E3AD9]">
                  {appliedFeedback}
                </p>
              )}
            </section>
          )}

          {(() => {
            const manualCardFields = (
              <div className="space-y-4">
                {initialMode === "doctor" && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label htmlFor="doctor-bed-label" className="text-xs font-bold text-[#07164D]">
                        Bed / Case Label (Demo)
                      </label>
                      <input
                        id="doctor-bed-label"
                        type="text"
                        aria-label="Bed / Case Label (Demo)"
                        maxLength={40}
                        value={doctorBedLabel}
                        onChange={e => {
                          setDoctorBedLabel(e.target.value)
                          setBedLabelDirty(true)
                          if (error) setError(null)
                        }}
                        placeholder="e.g., Bed 14"
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="doctor-doctor-demo" className="text-xs font-bold text-[#07164D]">
                        Treating Doctor (Demo)
                      </label>
                      <input
                        id="doctor-doctor-demo"
                        type="text"
                        aria-label="Treating Doctor (Demo)"
                        maxLength={40}
                        value={doctorDemo}
                        onChange={e => setDoctorDemo(e.target.value)}
                        placeholder="e.g., Dr. Rao · Unit 1"
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                )}

                {/* 1. Clinical Safety Protocol */}
                <fieldset className="space-y-2">
                  <legend
                    id="custom-protocol-legend"
                    className="text-sm font-bold text-[#07164D]"
                  >
                    1. Clinical Safety Protocol
                  </legend>
                  <div
                    role="radiogroup"
                    aria-labelledby="custom-protocol-legend"
                    className="grid grid-cols-1 gap-2 sm:grid-cols-3"
                  >
                    {PROTOCOL_OPTIONS.map(option => {
                      const selected = !useCustomRegimen && protocolId === option.templateId
                      return (
                        <button
                          key={option.templateId}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => handleSelectProtocol(option.templateId)}
                          className={cn(
                            "flex min-h-12 min-w-12 items-start gap-2 rounded-[var(--control-radius)] border px-3 py-2 text-left text-xs font-semibold transition-colors duration-[140ms] focus-visible:outline-[3px] focus-visible:outline-[#07164D] focus-visible:outline-offset-2",
                            selected
                              ? "border-[#0E3AD9] bg-[#0E3AD9] text-[#FFFFFF]"
                              : "border-[#D8E2EF] bg-[#FFFFFF] text-[#07164D] hover:bg-[#EEF4FF]"
                          )}
                        >
                          <span className="mt-0.5">
                            {selected ? (
                              <Check className="size-4 shrink-0" aria-hidden="true" />
                            ) : (
                              <ProtocolMiniIcon templateId={option.templateId} />
                            )}
                          </span>
                          <span className="leading-[1.3]">{option.label}</span>
                        </button>
                      )
                    })}
                  </div>

                  <div className="space-y-2.5 rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#F8FAFD] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-[family-name:var(--font-evidence)] text-xs font-bold uppercase tracking-[0.04em] text-[#0E3AD9]">
                        Parameterized Ward Regimen
                      </span>
                      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[var(--control-radius)] px-2.5 py-2 text-xs font-semibold text-[#07164D]">
                        <input
                          type="checkbox"
                          aria-label="Use custom regimen rules"
                          checked={useCustomRegimen}
                          onChange={e => {
                            const nextEnabled = e.target.checked
                            setUseCustomRegimen(nextEnabled)
                            if (nextEnabled) {
                              clearInheritedNabhForCustomRegimen(activeBase)
                              if (regimenRoute === "DROPS" || regimenRoute === "INHALER") {
                                setRequiresShowMeCheck(true)
                              }
                              if (!orderDirty) {
                                setOrder(buildDefaultRegimenOrder(currentRegimen))
                              }
                            } else {
                              if (!nabhDirty && !medChangeDirty) {
                                syncNabhDefaultsFromBase(activeBase)
                              }
                              if (!orderDirty) {
                                setOrder(activeBase.order)
                              }
                            }
                          }}
                          className="size-4 shrink-0 accent-[#0E3AD9]"
                        />
                        <span>Apply custom regimen rules</span>
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <div className="space-y-1">
                        <label htmlFor="custom-regimen-route" className="text-xs font-semibold text-[#07164D]">
                          Route
                        </label>
                        <select
                          id="custom-regimen-route"
                          aria-label="Route"
                          value={regimenRoute}
                          onChange={e =>
                            updateCustomRegimenField({ route: e.target.value as CustomRegimenRoute })
                          }
                          className={INPUT_CLASS}
                        >
                          <option value="TABLET">Tablet</option>
                          <option value="DROPS">Drops</option>
                          <option value="INHALER">Inhaler</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="custom-regimen-timing" className="text-xs font-semibold text-[#07164D]">
                          Timing
                        </label>
                        <select
                          id="custom-regimen-timing"
                          aria-label="Timing"
                          value={regimenTiming}
                          onChange={e =>
                            updateCustomRegimenField({ timing: e.target.value as CustomRegimenTiming })
                          }
                          className={INPUT_CLASS}
                        >
                          <option value="BEFORE_FOOD">Before Food</option>
                          <option value="AFTER_FOOD">After Food</option>
                          <option value="BEDTIME">Bedtime</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="custom-regimen-frequency" className="text-xs font-semibold text-[#07164D]">
                          Frequency
                        </label>
                        <select
                          id="custom-regimen-frequency"
                          aria-label="Frequency"
                          value={regimenFrequency}
                          onChange={e =>
                            updateCustomRegimenField({
                              frequencyPerDay: Number(e.target.value) as CustomRegimenFrequency,
                            })
                          }
                          className={INPUT_CLASS}
                        >
                          <option value={1}>1×/day</option>
                          <option value={2}>2×/day</option>
                          <option value={3}>3×/day</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="custom-regimen-dose" className="text-xs font-semibold text-[#07164D]">
                          Dose
                        </label>
                        <select
                          id="custom-regimen-dose"
                          aria-label="Dose"
                          value={regimenDose}
                          onChange={e =>
                            updateCustomRegimenField({
                              doseUnits: Number(e.target.value) as CustomRegimenDose,
                            })
                          }
                          className={INPUT_CLASS}
                        >
                          <option value={0.5}>0.5</option>
                          <option value={1}>1</option>
                          <option value={2}>2</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#EEF4FF] px-3 py-2 text-xs text-[#07164D]">
                    <p className="font-[family-name:var(--font-evidence)] font-semibold uppercase tracking-[0.04em] text-[#0E3AD9]">
                      Stage A · {useCustomRegimen ? formatCustomRegimenSummary(currentRegimen) : activeOption.checksSummary}
                    </p>
                    <p lang="hi-IN" className="mt-1 text-[#07164D]">
                      <span className="font-semibold">Stage B:</span>{" "}
                      {useCustomRegimen ? buildCustomRegimenScenario(currentRegimen).prompt : activeBase.scenario.prompt}
                    </p>
                  </div>
                </fieldset>

                {/* 2. Ward Card Titles (EN + optional HI) */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <label htmlFor="custom-card-title" className="text-xs font-bold text-[#07164D]">
                        2. Ward Card Title (EN)
                      </label>
                      <span className="font-[family-name:var(--font-evidence)] text-[11px] text-[#07164D]/75 tabular-nums">
                        {title.length}/{CUSTOM_TITLE_MAX}
                      </span>
                    </div>
                    <input
                      ref={titleInputRef}
                      id="custom-card-title"
                      type="text"
                      aria-label="Ward card title (English)"
                      maxLength={CUSTOM_TITLE_MAX}
                      value={title}
                      onChange={e => {
                        setTitle(e.target.value)
                        if (error) setError(null)
                      }}
                      placeholder="e.g., Pantoprazole 40mg (Empty Stomach)"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <label htmlFor="custom-card-title-hi" className="text-xs font-bold text-[#07164D]">
                        Hindi Title (Optional)
                      </label>
                      <span className="font-[family-name:var(--font-evidence)] text-[11px] text-[#07164D]/75 tabular-nums">
                        {titleHi.length}/{CUSTOM_TITLE_HI_MAX}
                      </span>
                    </div>
                    <input
                      id="custom-card-title-hi"
                      type="text"
                      lang="hi-IN"
                      aria-label="Ward card title (Hindi, optional)"
                      maxLength={CUSTOM_TITLE_HI_MAX}
                      value={titleHi}
                      onChange={e => setTitleHi(e.target.value)}
                      placeholder="उदा., सुबह खाली पेट की गोली"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>

                {/* 3. Discharge Instruction */}
                <div className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <label htmlFor="custom-card-order" className="text-xs font-bold text-[#07164D]">
                      3. Discharge Instruction in Hindi / Hinglish
                    </label>
                    <span className="font-[family-name:var(--font-evidence)] text-[11px] text-[#07164D]/75 tabular-nums">
                      {order.length}/{CUSTOM_ORDER_MAX}
                    </span>
                  </div>
                  <textarea
                    ref={orderInputRef}
                    id="custom-card-order"
                    lang="hi-IN"
                    aria-label="Discharge instruction in Hindi or Hinglish"
                    rows={2}
                    maxLength={CUSTOM_ORDER_MAX}
                    value={order}
                    onChange={e => {
                      setOrder(e.target.value)
                      setOrderDirty(true)
                      if (error) setError(null)
                      if (orderMismatch) setOrderMismatch(false)
                    }}
                    className="min-h-20 w-full rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#FFFFFF] px-3 py-2 text-sm text-[#07164D] focus-visible:outline-[3px] focus-visible:outline-[#0E3AD9] focus-visible:outline-offset-2"
                  />
                </div>

                {/* 4. Discharge safety details */}
                <fieldset className="space-y-3 rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#F8FAFD] p-3.5">
                  <legend className="px-1 font-[family-name:var(--font-evidence)] text-xs font-bold uppercase tracking-[0.04em] text-[#0E3AD9]">
                    Discharge safety details
                  </legend>

                  <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label htmlFor="custom-med-change" className="text-xs font-bold text-[#07164D]">
                        Medication Change
                      </label>
                      <select
                        id="custom-med-change"
                        aria-label="Medication change status"
                        value={medicationChange}
                        onChange={e => {
                          setMedicationChange(e.target.value as MedicationChange)
                          setMedChangeDirty(true)
                          setNabhDirty(true)
                        }}
                        className={INPUT_CLASS}
                      >
                        <option value="NEW">NEW — New discharge medicine</option>
                        <option value="DOSE_CHANGED">DOSE_CHANGED — Dose updated</option>
                        <option value="STOP_OLD_MED">STOP_OLD_MED — Stop prior strip/dose</option>
                      </select>
                    </div>

                    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#07164D]">
                      <input
                        type="checkbox"
                        aria-label="Show-Me check (AHRQ)"
                        checked={requiresShowMeCheck}
                        onChange={e => {
                          setRequiresShowMeCheck(e.target.checked)
                          setNabhDirty(true)
                        }}
                        className="size-4 shrink-0 accent-[#0E3AD9]"
                      />
                      <span>Show-Me check (AHRQ)</span>
                    </label>
                  </div>

                  {medicationChange === "STOP_OLD_MED" && (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label htmlFor="custom-stopped-hi" className="text-xs font-semibold text-[#07164D]">
                          Stopped Med Note (HI)
                        </label>
                        <input
                          id="custom-stopped-hi"
                          type="text"
                          lang="hi-IN"
                          aria-label="Stopped medicine note (Hindi)"
                          maxLength={CUSTOM_STOPPED_NOTE_MAX}
                          value={stoppedHi}
                          onChange={e => {
                            setStoppedHi(e.target.value)
                            setNabhDirty(true)
                          }}
                          placeholder="उदा., पुरानी पूरी गोली बंद करें"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="custom-stopped-en" className="text-xs font-semibold text-[#07164D]">
                          Stopped Med Note (EN)
                        </label>
                        <input
                          id="custom-stopped-en"
                          type="text"
                          aria-label="Stopped medicine note (English)"
                          maxLength={CUSTOM_STOPPED_NOTE_MAX}
                          value={stoppedEn}
                          onChange={e => {
                            setStoppedEn(e.target.value)
                            setNabhDirty(true)
                          }}
                          placeholder="e.g., Stop old 20mg strip"
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label htmlFor="custom-redflag-hi" className="text-xs font-semibold text-[#07164D]">
                        Red-Flag Warning (HI)
                      </label>
                      <input
                        id="custom-redflag-hi"
                        type="text"
                        lang="hi-IN"
                        aria-label="Red-flag warning (Hindi)"
                        maxLength={CUSTOM_RED_FLAG_MAX}
                        value={redFlagHi}
                        onChange={e => {
                          setRedFlagHi(e.target.value)
                          setNabhDirty(true)
                        }}
                        placeholder="खतरे के लक्षण दिखें तो तुरंत आएं"
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="custom-redflag-en" className="text-xs font-semibold text-[#07164D]">
                        Red-Flag Warning (EN)
                      </label>
                      <input
                        id="custom-redflag-en"
                        type="text"
                        aria-label="Red-flag warning (English)"
                        maxLength={CUSTOM_RED_FLAG_MAX}
                        value={redFlagEn}
                        onChange={e => {
                          setRedFlagEn(e.target.value)
                          setNabhDirty(true)
                        }}
                        placeholder="Return urgently for severe pain or rash"
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label htmlFor="custom-followup-en" className="text-xs font-semibold text-[#07164D]">
                        Follow-Up Window (EN)
                      </label>
                      <input
                        id="custom-followup-en"
                        type="text"
                        aria-label="Follow-up window (English)"
                        maxLength={CUSTOM_FOLLOW_UP_MAX}
                        value={followUpEn}
                        onChange={e => {
                          setFollowUpEn(e.target.value)
                          setNabhDirty(true)
                        }}
                        placeholder="e.g., OPD review in 7 days"
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="custom-helpline" className="text-xs font-semibold text-[#07164D]">
                        24/7 Ward Helpline
                      </label>
                      <input
                        id="custom-helpline"
                        type="text"
                        aria-label="24/7 Ward Helpline"
                        maxLength={CUSTOM_HELPLINE_MAX}
                        value={wardHelpline}
                        onChange={e => {
                          setWardHelpline(e.target.value)
                          setNabhDirty(true)
                        }}
                        placeholder="e.g., 1800-000-0108 (Ward Demo)"
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                </fieldset>
              </div>
            )

            if (initialMode !== "doctor") {
              return manualCardFields
            }

            return (
              <div className="rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#FFFFFF]">
                <button
                  type="button"
                  aria-expanded={cardDetailsOpen}
                  onClick={() => setCardDetailsOpen(prev => !prev)}
                  className="flex min-h-11 w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs font-bold text-[#07164D] hover:bg-[#EEF4FF] focus-visible:outline-[3px] focus-visible:outline-[#0E3AD9] focus-visible:outline-offset-2"
                >
                  <span>Card details</span>
                  <span className="font-semibold text-[#07164D]/75">
                    {cardDetailsOpen ? "Hide manual & bed fields" : "Edit protocol, wording & bed"}
                  </span>
                </button>
                {cardDetailsOpen && (
                  <div className="border-t border-[#D8E2EF] p-3.5">{manualCardFields}</div>
                )}
              </div>
            )
          })()}

          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-inset)] border border-[#D8E2EF] border-l-4 border-l-[#DC2626] bg-[#F8FAFD] px-3.5 py-2.5 text-sm font-semibold text-[#07164D]"
            >
              <p>{error}</p>
              {orderMismatch && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleUseProtocolWording}
                  className="min-h-11 border-[#D8E2EF] bg-[#FFFFFF] px-3.5 text-xs font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
                >
                  Use protocol wording
                </Button>
              )}
            </div>
          )}

          <DialogFooter className="flex flex-wrap justify-end gap-3 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="min-h-12 border-[#D8E2EF] bg-[#FFFFFF] px-5 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isIssuing} className="primary-action min-h-12 px-5 font-bold">
              {initialMode === "doctor" ? "Issue to Nurse Desk" : "Start with this card"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
