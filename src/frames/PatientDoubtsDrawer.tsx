import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { HelpCircle, Square, Volume2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import {
  selectBestHindiVoice,
  selectLocalVoice,
  splitHindiSentences,
  TIER_PROSODY,
  waitForVoices,
} from "../audio/speech"
import type { Locale, Template } from "../domain/contracts"
import { getPatientDoubtsForCard } from "../domain/patientDoubts"

export function PatientDoubtsDrawer({
  card,
  locale = "hi-IN",
  onSpeakText,
  onCancelAudio,
  triggerClassName,
}: {
  card: Template
  locale?: Locale
  onSpeakText?: (text: string, locale: Locale) => Promise<void>
  onCancelAudio?: () => void
  triggerClassName?: string
}) {
  const [open, setOpen] = useState(false)
  const [speakingIndex, setSpeakingIndex] = useState<number | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const genRef = useRef(0)

  const doubts = useMemo(() => getPatientDoubtsForCard(card), [card])

  const stopAudioSynchronously = useCallback(() => {
    genRef.current += 1
    setSpeakingIndex(null)
    onCancelAudio?.()
    if (typeof globalThis.speechSynthesis !== "undefined") {
      try {
        globalThis.speechSynthesis.cancel()
      } catch {
        // Ignore headless synthesis cancel errors.
      }
    }
  }, [onCancelAudio])

  useEffect(() => {
    return () => {
      stopAudioSynchronously()
    }
  }, [stopAudioSynchronously])

  const speakWithFallback = useCallback(
    async (text: string, gen: number) => {
      if (onSpeakText) {
        await onSpeakText(text, locale)
        return
      }
      const synth = typeof globalThis.speechSynthesis !== "undefined" ? globalThis.speechSynthesis : null
      if (!synth || typeof SpeechSynthesisUtterance === "undefined") return
      const voices = await waitForVoices(350)
      if (gen !== genRef.current) return
      const { voice: bestVoice, tier } = selectBestHindiVoice(voices)
      const voice = bestVoice ?? selectLocalVoice(voices, locale)
      if (!voice || gen !== genRef.current) return
      const prosody = TIER_PROSODY[tier]
      const chunks = splitHindiSentences(text)
      for (const chunk of chunks) {
        if (gen !== genRef.current) break
        await new Promise<void>(resolve => {
          const utter = new SpeechSynthesisUtterance(chunk)
          utter.voice = voice
          utter.lang = voice.lang || locale
          utter.rate = prosody.rate
          utter.pitch = prosody.pitch
          utter.volume = prosody.volume
          const done = () => resolve()
          utter.onend = done
          utter.onerror = done
          try {
            synth.speak(utter)
          } catch {
            done()
          }
        })
      }
    },
    [locale, onSpeakText]
  )

  const handleListenItem = (idx: number) => {
    if (speakingIndex === idx) {
      stopAudioSynchronously()
      return
    }
    const item = doubts[idx]
    if (!item) return

    // Synchronously cancel any prior utterance before initiating the newly selected item.
    stopAudioSynchronously()
    const nextGen = genRef.current + 1
    genRef.current = nextGen
    setSpeakingIndex(idx)

    const spokenText = `${item.questionHi} ${item.answerHi}`
    void speakWithFallback(spokenText, nextGen)
      .catch(() => undefined)
      .finally(() => {
        if (genRef.current === nextGen) {
          setSpeakingIndex(null)
        }
      })
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      stopAudioSynchronously()
      setOpen(false)
      requestAnimationFrame(() => triggerRef.current?.focus())
      return
    }
    setOpen(true)
  }

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        onClick={() => setOpen(true)}
        className={cn(
          "min-h-11 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-4 font-semibold text-[#07164D] hover:bg-[#EEF4FF]",
          triggerClassName
        )}
      >
        <HelpCircle className="size-4 text-[#0E3AD9]" aria-hidden="true" />
        <span>Common doubts · सवाल</span>
      </Button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          showCloseButton={false}
          className="max-h-[85dvh] overflow-y-auto border-[#D8E2EF] bg-[#FFFFFF] text-[#07164D] sm:max-w-xl"
        >
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-[#07164D]">
              Common doubts · सवाल
            </DialogTitle>
            <DialogDescription className="text-sm text-[#07164D]/85">
              Safe answers prepared for {card.title}. Ask your ward nurse or doctor before changing any medicine.
            </DialogDescription>
          </DialogHeader>

          <ul className="divide-y divide-[#D8E2EF] border-y border-[#D8E2EF]">
            {doubts.map((item, idx) => {
              const isSpeaking = speakingIndex === idx
              return (
                <li key={item.id} className="space-y-2.5 bg-[#FFFFFF] py-3.5">
                  <div className="space-y-1">
                    <p lang="hi-IN" className="text-base font-bold leading-[1.45] text-[#07164D]">
                      {item.questionHi}
                    </p>
                    <p className="text-xs font-semibold text-[#07164D]/75">{item.questionEn}</p>
                  </div>
                  <div className="space-y-1 rounded-[var(--radius-inset)] border border-[#D8E2EF] bg-[#F8FAFD] px-3.5 py-2.5">
                    <p lang="hi-IN" className="text-sm font-medium leading-[1.55] text-[#07164D]">
                      {item.answerHi}
                    </p>
                    <p className="text-xs leading-[1.45] text-[#07164D]/80">{item.answerEn}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      aria-pressed={isSpeaking}
                      onClick={() => handleListenItem(idx)}
                      className={cn(
                        "min-h-11 rounded-[var(--control-radius)] px-3.5 text-xs font-semibold",
                        isSpeaking
                          ? "border-[#0E3AD9] bg-[#EEF4FF] text-[#07164D]"
                          : "border-[#D8E2EF] bg-[#FFFFFF] text-[#07164D] hover:bg-[#EEF4FF]"
                      )}
                    >
                      {isSpeaking ? (
                        <>
                          <Square className="size-3.5 text-[#0E3AD9]" aria-hidden="true" />
                          <span>Stop</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="size-3.5 text-[#0E3AD9]" aria-hidden="true" />
                          <span>Listen · सुनें</span>
                        </>
                      )}
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              className="min-h-11 rounded-[var(--control-radius)] border-[#D8E2EF] bg-[#FFFFFF] px-5 font-semibold text-[#07164D] hover:bg-[#EEF4FF]"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
