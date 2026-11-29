import type { TemplateId } from "../domain/contracts"
import { getLocalIsoDate } from "../domain/machine"

export const WARD_CASES_DB_NAME = "samajh_ward_cases_v1"
export const WARD_CASES_STORE_NAME = "cases"
const WARD_CASES_META_STORE = "meta"
const SEEDED_META_KEY = "seeded"

export type WardCaseFollowUpStatus = "PENDING" | "NEEDS_FOLLOW_UP" | "CLEARED"

export interface WardCaseRecord {
  caseId: string
  bedCaseLabel: string
  treatingDoctorDemo: string
  procedureNote: string
  admissionDate: string
  dischargeDate: string
  assignedTemplateId: TemplateId
  assignedCustomCardId?: string
  assignedCardTitle?: string
  followUpStatus: WardCaseFollowUpStatus
  lastReceiptId?: string
  updatedAt: string
}

export interface UpsertWardCaseInput {
  caseId?: string
  bedCaseLabel: string
  treatingDoctorDemo: string
  procedureNote?: string
  admissionDate: string
  dischargeDate: string
  assignedTemplateId: TemplateId
  assignedCustomCardId?: string
  assignedCardTitle?: string
  followUpStatus?: WardCaseFollowUpStatus
  lastReceiptId?: string
}

const LOCAL_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const VALID_TEMPLATE_IDS = new Set<TemplateId>(["morning_tablet", "eye_drop", "maternity_label"])
const VALID_FOLLOW_UP_STATUSES = new Set<WardCaseFollowUpStatus>([
  "PENDING",
  "NEEDS_FOLLOW_UP",
  "CLEARED",
])

function stripControlChars(raw: unknown): string {
  if (typeof raw !== "string") return ""
  let out = ""
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i)
    if (code >= 0x20 && code !== 0x7f) {
      out += raw[i]
    }
  }
  return out
}

function isValidLocalCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !LOCAL_DATE_RE.test(value)) return false
  const [y, m, d] = value.split("-").map(Number)
  const parsed = new Date(Date.UTC(y, m - 1, d))
  return (
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() === m - 1 &&
    parsed.getUTCDate() === d
  )
}

function shiftLocalIsoDate(now: Date, deltaDays: number): string {
  const shifted = new Date(now.getFullYear(), now.getMonth(), now.getDate() + deltaDays)
  return getLocalIsoDate(shifted)
}

function generateCaseId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `case-${globalThis.crypto.randomUUID()}`
  }
  const rand = Math.random().toString(16).slice(2, 10)
  return `case-${Date.now().toString(16)}-${rand}`
}

/** Build the 3 fictional, non-PHI demo ward cases (one per built-in protocol). */
export function buildInitialWardCaseSeeds(now = new Date()): WardCaseRecord[] {
  const today = getLocalIsoDate(now)
  const yesterday = shiftLocalIsoDate(now, -1)
  const twoDaysAgo = shiftLocalIsoDate(now, -2)
  const stamp = now.toISOString()
  return [
    {
      caseId: "case-demo-morning-01",
      bedCaseLabel: "Bed 14 · Fictional Case A",
      treatingDoctorDemo: "Dr. Verma · Medicine Unit 2 (Demo)",
      procedureNote: "Oral empty-stomach discharge regimen",
      admissionDate: twoDaysAgo,
      dischargeDate: today,
      assignedTemplateId: "morning_tablet",
      followUpStatus: "PENDING",
      updatedAt: stamp,
    },
    {
      caseId: "case-demo-eyedrop-02",
      bedCaseLabel: "Bed 22 · Fictional Case B",
      treatingDoctorDemo: "Dr. Iyer · Ophthalmology Unit (Demo)",
      procedureNote: "Post-op topical eye drop counseling",
      admissionDate: yesterday,
      dischargeDate: today,
      assignedTemplateId: "eye_drop",
      followUpStatus: "PENDING",
      updatedAt: stamp,
    },
    {
      caseId: "case-demo-maternity-03",
      bedCaseLabel: "Bed 08 · Fictional Case C",
      treatingDoctorDemo: "Dr. Nair · Postnatal Ward (Demo)",
      procedureNote: "Night iron-folate discharge pack",
      admissionDate: yesterday,
      dischargeDate: today,
      assignedTemplateId: "maternity_label",
      followUpStatus: "PENDING",
      updatedAt: stamp,
    },
  ]
}

export function validateWardCaseInput(
  input: UpsertWardCaseInput
): { ok: true; record: WardCaseRecord } | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Invalid ward case input." }
  }
  const bedCaseLabel = stripControlChars(input.bedCaseLabel).trim()
  if (bedCaseLabel.length < 2 || bedCaseLabel.length > 40) {
    return { ok: false, error: "Bed / case label must be 2–40 characters." }
  }

  const treatingDoctorDemo = stripControlChars(input.treatingDoctorDemo).trim()
  if (treatingDoctorDemo.length < 2 || treatingDoctorDemo.length > 40) {
    return { ok: false, error: "Treating doctor (Demo) must be 2–40 characters." }
  }

  const procedureNote = stripControlChars(input.procedureNote).trim()
  if (procedureNote.length > 60) {
    return { ok: false, error: "Procedure note must be at most 60 characters." }
  }

  const admissionDate = typeof input.admissionDate === "string" ? input.admissionDate.trim() : ""
  const dischargeDate = typeof input.dischargeDate === "string" ? input.dischargeDate.trim() : ""
  if (!isValidLocalCalendarDate(admissionDate)) {
    return { ok: false, error: "Admission date must be a valid YYYY-MM-DD calendar date." }
  }
  if (!isValidLocalCalendarDate(dischargeDate)) {
    return { ok: false, error: "Discharge date must be a valid YYYY-MM-DD calendar date." }
  }
  if (dischargeDate < admissionDate) {
    return { ok: false, error: "Discharge date cannot be before admission date." }
  }

  if (!VALID_TEMPLATE_IDS.has(input.assignedTemplateId)) {
    return { ok: false, error: "Select a built-in discharge card." }
  }

  const followUpStatus: WardCaseFollowUpStatus = input.followUpStatus ?? "PENDING"
  if (!VALID_FOLLOW_UP_STATUSES.has(followUpStatus)) {
    return { ok: false, error: "Invalid follow-up status." }
  }

  const cleanCaseId = stripControlChars(input.caseId).trim()
  const caseId = cleanCaseId.length > 0 ? cleanCaseId.slice(0, 64) : generateCaseId()
  const cleanLastReceiptId = stripControlChars(input.lastReceiptId).trim()
  const cleanCustomCardId = stripControlChars(input.assignedCustomCardId).trim().slice(0, 64)
  const cleanAssignedCardTitle = stripControlChars(input.assignedCardTitle).trim().slice(0, 60)

  const record: WardCaseRecord = {
    caseId,
    bedCaseLabel,
    treatingDoctorDemo,
    procedureNote,
    admissionDate,
    dischargeDate,
    assignedTemplateId: input.assignedTemplateId,
    ...(cleanCustomCardId.length > 0 ? { assignedCustomCardId: cleanCustomCardId } : {}),
    ...(cleanAssignedCardTitle.length > 0 ? { assignedCardTitle: cleanAssignedCardTitle } : {}),
    followUpStatus,
    ...(cleanLastReceiptId.length > 0 ? { lastReceiptId: cleanLastReceiptId.slice(0, 64) } : {}),
    updatedAt: new Date().toISOString(),
  }
  return { ok: true, record }
}

function isValidStoredWardCase(item: unknown): item is WardCaseRecord {
  if (!item || typeof item !== "object" || Array.isArray(item)) return false
  const c = item as Partial<WardCaseRecord>
  return (
    typeof c.caseId === "string" &&
    c.caseId.length > 0 &&
    typeof c.bedCaseLabel === "string" &&
    c.bedCaseLabel.length >= 2 &&
    c.bedCaseLabel.length <= 40 &&
    typeof c.treatingDoctorDemo === "string" &&
    c.treatingDoctorDemo.length >= 2 &&
    c.treatingDoctorDemo.length <= 40 &&
    typeof c.procedureNote === "string" &&
    c.procedureNote.length <= 60 &&
    isValidLocalCalendarDate(c.admissionDate) &&
    isValidLocalCalendarDate(c.dischargeDate) &&
    c.dischargeDate >= c.admissionDate &&
    typeof c.assignedTemplateId === "string" &&
    VALID_TEMPLATE_IDS.has(c.assignedTemplateId as TemplateId) &&
    (c.assignedCustomCardId === undefined ||
      (typeof c.assignedCustomCardId === "string" && c.assignedCustomCardId.length <= 64)) &&
    (c.assignedCardTitle === undefined ||
      (typeof c.assignedCardTitle === "string" && c.assignedCardTitle.length <= 60)) &&
    typeof c.followUpStatus === "string" &&
    VALID_FOLLOW_UP_STATUSES.has(c.followUpStatus as WardCaseFollowUpStatus) &&
    typeof c.updatedAt === "string"
  )
}

function sortWardCases(rows: WardCaseRecord[]): WardCaseRecord[] {
  return [...rows].sort((a, b) => {
    const byTime = b.updatedAt.localeCompare(a.updatedAt)
    if (byTime !== 0) return byTime
    return a.caseId.localeCompare(b.caseId)
  })
}

// Module-level session fallback store used whenever IndexedDB is unavailable, blocked, or fails.
const fallbackCases = new Map<string, WardCaseRecord>()
let fallbackSeeded = false

function ensureFallbackSeeded(): void {
  if (fallbackSeeded) return
  fallbackSeeded = true
  for (const seed of buildInitialWardCaseSeeds()) {
    fallbackCases.set(seed.caseId, seed)
  }
}

export function resetWardCasesFallback(): void {
  fallbackCases.clear()
  fallbackSeeded = false
}

function openWardCasesIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let idbFactory: IDBFactory | undefined
    try {
      idbFactory = globalThis.indexedDB
    } catch (err) {
      reject(err instanceof Error ? err : new Error("IndexedDB unavailable"))
      return
    }
    if (!idbFactory) {
      reject(new Error("IndexedDB unavailable"))
      return
    }

    let req: IDBOpenDBRequest
    try {
      req = idbFactory.open(WARD_CASES_DB_NAME, 1)
    } catch (err) {
      reject(err instanceof Error ? err : new Error("IndexedDB open rejected"))
      return
    }

    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(WARD_CASES_STORE_NAME)) {
        db.createObjectStore(WARD_CASES_STORE_NAME, { keyPath: "caseId" })
      }
      if (!db.objectStoreNames.contains(WARD_CASES_META_STORE)) {
        db.createObjectStore(WARD_CASES_META_STORE, { keyPath: "key" })
      }
    }
    req.onblocked = () => {
      reject(new Error("IndexedDB open blocked"))
    }
    req.onerror = () => {
      reject(req.error ?? new Error("IndexedDB open failed"))
    }
    req.onsuccess = () => {
      const db = req.result
      db.onversionchange = () => {
        db.close()
      }
      resolve(db)
    }
  })
}

async function ensureSeededAndReadIdb(db: IDBDatabase): Promise<WardCaseRecord[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([WARD_CASES_STORE_NAME, WARD_CASES_META_STORE], "readwrite")
    const casesStore = tx.objectStore(WARD_CASES_STORE_NAME)
    const metaStore = tx.objectStore(WARD_CASES_META_STORE)

    let allCases: unknown[] = []
    let seededMarker: unknown = undefined

    const casesReq = casesStore.getAll()
    const metaReq = metaStore.get(SEEDED_META_KEY)

    casesReq.onsuccess = () => {
      allCases = Array.isArray(casesReq.result) ? casesReq.result : []
    }
    metaReq.onsuccess = () => {
      seededMarker = metaReq.result
    }

    metaReq.onerror = () => {
      // Handled by tx.onerror
    }
    casesReq.onerror = () => {
      // Handled by tx.onerror
    }

    const trySeed = () => {
      const valid = allCases.filter(isValidStoredWardCase)
      if (valid.length === 0 && !seededMarker) {
        const seeds = buildInitialWardCaseSeeds()
        for (const seed of seeds) {
          casesStore.put(seed)
        }
        metaStore.put({ key: SEEDED_META_KEY, at: new Date().toISOString() })
        allCases = seeds
      }
    }

    // Run seed check once both initial get requests resolve
    let doneCount = 0
    const onOneDone = () => {
      doneCount += 1
      if (doneCount === 2) {
        trySeed()
      }
    }
    casesReq.addEventListener("success", onOneDone, { once: true })
    metaReq.addEventListener("success", onOneDone, { once: true })

    tx.oncomplete = () => {
      resolve(sortWardCases(allCases.filter(isValidStoredWardCase)))
    }
    tx.onabort = () => {
      reject(tx.error ?? new Error("Ward cases transaction aborted"))
    }
    tx.onerror = () => {
      reject(tx.error ?? new Error("Ward cases transaction error"))
    }
  })
}

/** List all fictional ward cases, seeding 3 demo rows on first open. */
export async function listWardCases(): Promise<{
  cases: WardCaseRecord[]
  fallbackMemory: boolean
}> {
  let db: IDBDatabase | null = null
  try {
    db = await openWardCasesIdb()
    const cases = await ensureSeededAndReadIdb(db)
    return { cases, fallbackMemory: false }
  } catch {
    ensureFallbackSeeded()
    return {
      cases: sortWardCases(Array.from(fallbackCases.values())),
      fallbackMemory: true,
    }
  } finally {
    db?.close()
  }
}

/** Create or update one fictional ward case with strict validation and non-throwing fallback. */
export async function upsertWardCase(
  input: UpsertWardCaseInput
): Promise<
  | { ok: true; record: WardCaseRecord; fallbackMemory: boolean }
  | { ok: false; error: string }
> {
  const checked = validateWardCaseInput(input)
  if (!checked.ok) return checked

  let db: IDBDatabase | null = null
  try {
    db = await openWardCasesIdb()
    await ensureSeededAndReadIdb(db)
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction([WARD_CASES_STORE_NAME, WARD_CASES_META_STORE], "readwrite")
      tx.objectStore(WARD_CASES_STORE_NAME).put(checked.record)
      tx.objectStore(WARD_CASES_META_STORE).put({ key: SEEDED_META_KEY, at: new Date().toISOString() })
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error ?? new Error("Ward case write aborted"))
      tx.onerror = () => reject(tx.error ?? new Error("Ward case write failed"))
    })
    return { ok: true, record: checked.record, fallbackMemory: false }
  } catch {
    ensureFallbackSeeded()
    fallbackCases.set(checked.record.caseId, checked.record)
    return { ok: true, record: checked.record, fallbackMemory: true }
  } finally {
    db?.close()
  }
}

/** Update followUpStatus and lastReceiptId for a stored case after sealing a receipt. */
export async function updateWardCaseStatus(
  caseId: string,
  followUpStatus: WardCaseFollowUpStatus,
  lastReceiptId?: string
): Promise<WardCaseRecord | null> {
  const cleanId = stripControlChars(caseId).trim()
  if (!cleanId) return null

  let db: IDBDatabase | null = null
  try {
    db = await openWardCasesIdb()
    await ensureSeededAndReadIdb(db)
    const existing = await new Promise<WardCaseRecord | null>((resolve, reject) => {
      const tx = db!.transaction([WARD_CASES_STORE_NAME], "readonly")
      const req = tx.objectStore(WARD_CASES_STORE_NAME).get(cleanId)
      req.onsuccess = () => resolve(isValidStoredWardCase(req.result) ? req.result : null)
      req.onerror = () => reject(req.error ?? new Error("Ward case read failed"))
      tx.onabort = () => reject(tx.error ?? new Error("Ward case read aborted"))
    })
    if (!existing) return null
    const updated: WardCaseRecord = {
      ...existing,
      followUpStatus,
      ...(lastReceiptId ? { lastReceiptId } : {}),
      updatedAt: new Date().toISOString(),
    }
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction([WARD_CASES_STORE_NAME], "readwrite")
      tx.objectStore(WARD_CASES_STORE_NAME).put(updated)
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error ?? new Error("Ward case status update aborted"))
      tx.onerror = () => reject(tx.error ?? new Error("Ward case status update failed"))
    })
    return updated
  } catch {
    ensureFallbackSeeded()
    const existing = fallbackCases.get(cleanId)
    if (!existing) return null
    const updated: WardCaseRecord = {
      ...existing,
      followUpStatus,
      ...(lastReceiptId ? { lastReceiptId } : {}),
      updatedAt: new Date().toISOString(),
    }
    fallbackCases.set(cleanId, updated)
    return updated
  } finally {
    db?.close()
  }
}

/** Delete a stored ward case cleanly without touching sealed receipts. */
export async function deleteWardCase(
  caseId: string
): Promise<{ deleted: boolean; fallbackMemory: boolean }> {
  const cleanId = stripControlChars(caseId).trim()
  if (!cleanId) return { deleted: false, fallbackMemory: false }

  let db: IDBDatabase | null = null
  try {
    db = await openWardCasesIdb()
    await ensureSeededAndReadIdb(db)
    const existed = await new Promise<boolean>((resolve, reject) => {
      const tx = db!.transaction([WARD_CASES_STORE_NAME], "readwrite")
      const store = tx.objectStore(WARD_CASES_STORE_NAME)
      const getReq = store.get(cleanId)
      let found = false
      getReq.onsuccess = () => {
        found = getReq.result !== undefined
        if (found) store.delete(cleanId)
      }
      tx.oncomplete = () => resolve(found)
      tx.onabort = () => reject(tx.error ?? new Error("Ward case delete aborted"))
      tx.onerror = () => reject(tx.error ?? new Error("Ward case delete failed"))
    })
    return { deleted: existed, fallbackMemory: false }
  } catch {
    ensureFallbackSeeded()
    const existed = fallbackCases.delete(cleanId)
    return { deleted: existed, fallbackMemory: true }
  } finally {
    db?.close()
  }
}
