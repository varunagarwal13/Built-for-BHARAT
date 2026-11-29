import { useEffect, useRef, useState } from "react"
import { Check, Droplets, Pill, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { Template, TemplateId } from "../domain/contracts"
import { SEED } from "../domain/parser"
import { cn } from "@/lib/utils"

export const CUSTOM_CARDS_STORAGE_KEY = "samajh_custom_cards_v1"
export const MAX_SAVED_CUSTOM_CARDS = 5
export const CUSTOM_TITLE_MIN = 3
export const CUSTOM_TITLE_MAX = 60
export const CUSTOM_ORDER_MIN = 10
export const CUSTOM_ORDER_MAX = 180

export interface SavedCustomCardEntry {
  id: string
  templateId: TemplateId
  title: string
  order: string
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

function sanitizePlainField(raw: string, maxLength: number): string {
  // Strip ASCII control characters so custom cards render only safe plain text.
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength)
}

export function getProtocolBaseTemplate(templateId: TemplateId): Template {
  return SEED.templates.find(t => t.templateId === templateId) ?? SEED.templates[0]
}

export function buildCustomWardTemplate(input: {
  templateId: TemplateId
  title: string
  order: string
}): { ok: true; template: Template } | { ok: false; error: string; field: "title" | "order" } {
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
  return {
    ok: true,
    template: {
      ...base,
      title: cleanTitle,
      order: cleanOrder,
    },
  }
}

export function resolveSavedCustomTemplate(entry: SavedCustomCardEntry): Template {
  const base = getProtocolBaseTemplate(entry.templateId)
  return {
    ...base,
    title: sanitizePlainField(entry.title, CUSTOM_TITLE_MAX) || base.title,
    order: sanitizePlainField(entry.order, CUSTOM_ORDER_MAX) || base.order,
  }
}

export function loadSavedCustomCards(storage?: Pick<Storage, "getItem">): SavedCustomCardEntry[] {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined)
  if (!store) return []
  try {
    const raw = store.getItem(CUSTOM_CARDS_STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const valid: SavedCustomCardEntry[] = []
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue
      const row = item as Partial<SavedCustomCardEntry>
      if (
        typeof row.id !== "string" ||
        !row.id.trim() ||
        !row.templateId ||
        !VALID_PROTOCOL_IDS.has(row.templateId) ||
        typeof row.title !== "string" ||
        typeof row.order !== "string"
      ) {
        continue
      }
      const cleanTitle = sanitizePlainField(row.title, CUSTOM_TITLE_MAX)
      const cleanOrder = sanitizePlainField(row.order, CUSTOM_ORDER_MAX)
      if (cleanTitle.length < CUSTOM_TITLE_MIN || cleanOrder.length < CUSTOM_ORDER_MIN) {
        continue
      }
      valid.push({
        id: row.id,
        templateId: row.templateId,
        title: cleanTitle,
        order: cleanOrder,
      })
      if (valid.length >= MAX_SAVED_CUSTOM_CARDS) break
    }
    return valid
  } catch {
    return []
  }
}

export function saveCustomCardToStorage(
  entry: { templateId: TemplateId; title: string; order: string },
  storage?: Pick<Storage, "getItem" | "setItem">
): SavedCustomCardEntry[] {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined)
  const existing = loadSavedCustomCards(store)
  const built = buildCustomWardTemplate(entry)
  if (!built.ok) return existing

  const cleanTitle = built.template.title
  const cleanOrder = built.template.order
  const deduped = existing.filter(
    item =>
      !(
        item.templateId === built.template.templateId &&
        item.title.toLowerCase() === cleanTitle.toLowerCase() &&
        item.order === cleanOrder
      )
  )
  const id = `cc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
  const next: SavedCustomCardEntry[] = [
    { id, templateId: built.template.templateId, title: cleanTitle, order: cleanOrder },
    ...deduped,
  ].slice(0, MAX_SAVED_CUSTOM_CARDS)

  try {
    store?.setItem(CUSTOM_CARDS_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Ignore storage quota / private-browsing failures; card still launches immediately.
  }
  return next
}

export function removeCustomCardFromStorage(
  id: string,
  storage?: Pick<Storage, "getItem" | "setItem">
): SavedCustomCardEntry[] {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined)
  const existing = loadSavedCustomCards(store)
  const next = existing.filter(item => item.id !== id)
  try {
    store?.setItem(CUSTOM_CARDS_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Ignore write failures safely.
  }
  return next
}

function ProtocolMiniIcon({ templateId }: { templateId: TemplateId }) {
  if (templateId === "eye_drop") return <Droplets className="size-4 shrink-0" aria-hidden="true" />
  if (templateId === "maternity_label") return <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
  return <Pill className="size-4 shrink-0" aria-hidden="true" />
}

export function CustomCardDialog({
  open,
  onOpenChange,
  onSelectTemplate,
  onCardsChanged,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSelectTemplate: (template: Template) => void
  onCardsChanged: (cards: SavedCustomCardEntry[]) => void
}) {
  const defaultTemplate = getProtocolBaseTemplate("morning_tablet")
  const [protocolId, setProtocolId] = useState<TemplateId>("morning_tablet")
  const [title, setTitle] = useState("")
  const [order, setOrder] = useState(defaultTemplate.order)
  const [orderDirty, setOrderDirty] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const titleInputRef = useRef<HTMLInputElement | null>(null)
  const orderInputRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    if (!open) return
    const base = getProtocolBaseTemplate("morning_tablet")
    setProtocolId("morning_tablet")
    setTitle("")
    setOrder(base.order)
    setOrderDirty(false)
    setError(null)
  }, [open])

  const activeBase = getProtocolBaseTemplate(protocolId)
  const activeOption = PROTOCOL_OPTIONS.find(p => p.templateId === protocolId) ?? PROTOCOL_OPTIONS[0]

  const handleSelectProtocol = (nextId: TemplateId) => {
    const nextBase = getProtocolBaseTemplate(nextId)
    setProtocolId(nextId)
    setError(null)
    if (!orderDirty || order.trim().length === 0 || order === activeBase.order) {
      setOrder(nextBase.order)
      setOrderDirty(false)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const built = buildCustomWardTemplate({ templateId: protocolId, title, order })
    if (!built.ok) {
      setError(built.error)
      if (built.field === "title") {
        titleInputRef.current?.focus()
      } else {
        orderInputRef.current?.focus()
      }
      return
    }
    const updated = saveCustomCardToStorage({
      templateId: built.template.templateId,
      title: built.template.title,
      order: built.template.order,
    })
    onCardsChanged(updated)
    onOpenChange(false)
    onSelectTemplate(built.template)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[90dvh] overflow-y-auto border-[#D8E2EF] bg-[#FFFFFF] text-[#07164D] sm:max-w-xl"
      >
        <DialogHeader>
          <DialogTitle className="text-xl font-bold text-[#07164D]">
            Create custom ward card
          </DialogTitle>
          <DialogDescription className="text-sm text-[#07164D]/85">
            Non-PHI sample card only. Type or dictate with Wispr Flow — checked by the local deterministic safety protocol.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          {/* 1. Clinical Safety Protocol */}
          <fieldset className="space-y-2.5">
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
                const selected = protocolId === option.templateId
                return (
                  <button
                    key={option.templateId}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => handleSelectProtocol(option.templateId)}
                    className={cn(
                      "flex min-h-12 min-w-12 items-start gap-2 rounded-[var(--control-radius)] border px-3 py-2.5 text-left text-xs font-semibold transition-colors duration-[140ms] focus-visible:outline-[3px] focus-visible:outline-[#07164D] focus-visible:outline-offset-2",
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

            <div className="rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#EEF4FF] p-3 text-xs text-[#07164D]">
              <p className="font-[family-name:var(--font-evidence)] font-semibold uppercase tracking-[0.04em] text-[#0E3AD9]">
                Stage A checks · {activeOption.checksSummary}
              </p>
              <p lang="hi-IN" className="mt-1.5 text-[#07164D]">
                <span className="font-semibold">Stage B scenario:</span> {activeBase.scenario.prompt}
              </p>
            </div>
          </fieldset>

          {/* 2. Ward Card Title */}
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor="custom-card-title" className="text-sm font-bold text-[#07164D]">
                2. Ward Card Title
              </label>
              <span className="font-[family-name:var(--font-evidence)] text-xs text-[#07164D]/75 tabular-nums">
                {title.length}/{CUSTOM_TITLE_MAX}
              </span>
            </div>
            <input
              ref={titleInputRef}
              id="custom-card-title"
              type="text"
              maxLength={CUSTOM_TITLE_MAX}
              value={title}
              onChange={e => {
                setTitle(e.target.value)
                if (error) setError(null)
              }}
              placeholder="e.g., Post-op Thyroid Tablet (Ward 4)"
              className="min-h-12 w-full rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#FFFFFF] px-3.5 py-2.5 text-base text-[#07164D] placeholder:text-[#07164D]/55 focus-visible:outline-[3px] focus-visible:outline-[#0E3AD9] focus-visible:outline-offset-2"
            />
          </div>

          {/* 3. Discharge Instruction in Hindi / Hinglish */}
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor="custom-card-order" className="text-sm font-bold text-[#07164D]">
                3. Discharge Instruction in Hindi / Hinglish
              </label>
              <span className="font-[family-name:var(--font-evidence)] text-xs text-[#07164D]/75 tabular-nums">
                {order.length}/{CUSTOM_ORDER_MAX}
              </span>
            </div>
            <textarea
              ref={orderInputRef}
              id="custom-card-order"
              lang="hi-IN"
              rows={3}
              maxLength={CUSTOM_ORDER_MAX}
              value={order}
              onChange={e => {
                setOrder(e.target.value)
                setOrderDirty(true)
                if (error) setError(null)
              }}
              className="min-h-24 w-full rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#FFFFFF] px-3.5 py-2.5 text-base text-[#07164D] focus-visible:outline-[3px] focus-visible:outline-[#0E3AD9] focus-visible:outline-offset-2"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-[var(--radius-inset)] border border-[#D8E2EF] border-l-4 border-l-[#DC2626] bg-[#F8FAFD] px-3.5 py-2.5 text-sm font-semibold text-[#07164D]"
            >
              {error}
            </p>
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
            <Button type="submit" className="primary-action min-h-12 px-5 font-bold">
              Start with this card
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
