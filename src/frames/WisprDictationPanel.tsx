import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"

interface WisprDictationPanelProps {
  textareaId: "f4-fallback-transcript" | "f5-fallback-transcript"
  visible: boolean
  isListening: boolean
  scopeKey: string
  micStartNonce: number
  disabled?: boolean
  onPrepareManualInput?: () => void
  onSubmitTranscript: (raw: string) => void
}

/** On-demand Wispr Flow / manual transcript disclosure shared by Stage A (F4) and Stage B (F5). */
export function WisprDictationPanel({
  textareaId,
  visible,
  isListening,
  scopeKey,
  micStartNonce,
  disabled = false,
  onPrepareManualInput,
  onSubmitTranscript,
}: WisprDictationPanelProps) {
  const [showWisprInput, setShowWisprInput] = useState(false)
  const [wisprDraft, setWisprDraft] = useState("")
  const wisprTextareaRef = useRef<HTMLTextAreaElement | null>(null)
  const wisprTriggerRef = useRef<HTMLButtonElement | null>(null)
  const prevListeningRef = useRef(isListening)
  const restoreFocusRef = useRef(false)

  useEffect(() => {
    restoreFocusRef.current = false
    setShowWisprInput(false)
    setWisprDraft("")
  }, [scopeKey, micStartNonce])

  useEffect(() => {
    const prevListening = prevListeningRef.current
    prevListeningRef.current = isListening
    const enteredListening = !prevListening && isListening
    if (!visible || enteredListening) {
      restoreFocusRef.current = false
      setShowWisprInput(false)
      setWisprDraft("")
    }
  }, [visible, isListening])

  useEffect(() => {
    if (showWisprInput) {
      const id = window.requestAnimationFrame(() => {
        wisprTextareaRef.current?.focus()
      })
      return () => window.cancelAnimationFrame(id)
    }
    if (restoreFocusRef.current) {
      restoreFocusRef.current = false
      const id = window.requestAnimationFrame(() => {
        wisprTriggerRef.current?.focus()
      })
      return () => window.cancelAnimationFrame(id)
    }
  }, [showWisprInput])

  if (!visible) return null

  return (
    <div className="mt-4 border-t border-[#FFFFFF]/15 pt-4">
      {!showWisprInput ? (
        <Button
          ref={wisprTriggerRef}
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() => {
            onPrepareManualInput?.()
            setShowWisprInput(true)
          }}
          className="h-auto min-h-12 w-full justify-center whitespace-normal rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#F5F8FC] px-4 py-2.5 text-center text-base font-semibold text-[#07164D] hover:bg-[#FFFFFF] hover:text-[#07164D] sm:w-auto"
        >
          Use Wispr Flow / Type answer
        </Button>
      ) : (
        <div className="space-y-3 rounded-[var(--control-radius)] border border-[#D8E2EF] bg-[#FFFFFF] p-4 text-[#07164D]">
          <label
            htmlFor={textareaId}
            className="block text-base font-semibold leading-snug text-[#07164D]"
          >
            Dictate with Wispr Flow or type in Hindi/Hinglish
          </label>
          <textarea
            ref={wisprTextareaRef}
            id={textareaId}
            spellCheck={false}
            dir="auto"
            value={wisprDraft}
            onChange={e => setWisprDraft(e.target.value)}
            placeholder="Press your Wispr Flow hotkey to dictate, or type your Hindi/Hinglish answer..."
            className="min-h-[96px] w-full rounded-[var(--control-radius)] border border-[#07164D]/30 bg-[#FFFFFF] p-3 text-base leading-relaxed text-[#07164D] placeholder:text-[#475569] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#07164D]"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium tabular-nums text-[#334155]">
              {wisprDraft.length} / 2000
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                disabled={!wisprDraft.trim() || disabled}
                onClick={() => {
                  if (!wisprDraft.trim()) return
                  const payload = wisprDraft
                  restoreFocusRef.current = false
                  setShowWisprInput(false)
                  setWisprDraft("")
                  onSubmitTranscript(payload)
                }}
                className="h-auto min-h-12 whitespace-normal rounded-[var(--control-radius)] bg-[#07164D] px-4 py-2.5 text-center text-base font-semibold text-[#FFFFFF] hover:bg-[#0D236F]"
              >
                Submit transcript
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  restoreFocusRef.current = true
                  setShowWisprInput(false)
                  setWisprDraft("")
                }}
                className="h-auto min-h-12 whitespace-normal rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#F5F8FC] px-4 py-2.5 text-center text-base font-semibold text-[#07164D] hover:bg-[#EBF2FA]"
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
