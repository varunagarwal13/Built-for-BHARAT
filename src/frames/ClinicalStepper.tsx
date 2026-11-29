import { useLayoutEffect, useRef, type ReactNode } from "react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { Check } from "lucide-react"
import { cn } from "@/lib/utils"
import { useReportStepperAnchor } from "./ShellContinuity"

const MILESTONES = [
  { num: 1, label: "Card" },
  { num: 2, label: "Setup" },
  { num: 3, label: "Voice" },
  { num: 4, label: "Seal" },
] as const

export function ClinicalStepper({
  activeStep,
  actions,
}: {
  activeStep: 1 | 2 | 3 | 4
  actions?: ReactNode
}) {
  const prefersReduced = useReducedMotion()
  const reportStepperAnchor = useReportStepperAnchor()
  const activeItemRef = useRef<HTMLDivElement | null>(null)

  useLayoutEffect(() => {
    reportStepperAnchor?.(activeItemRef.current, activeStep)
    return () => {
      reportStepperAnchor?.(null)
    }
  }, [activeStep, reportStepperAnchor])

  return (
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D8E2EF] pb-4">
      <div className="flex flex-wrap items-center gap-6">
        <div className="flex items-center gap-2">
          <span className="text-base font-bold tracking-tight text-[#07164D]">
            Samajh <span className="font-[family-name:var(--font-editorial)] text-lg font-normal italic text-[#0E3AD9]">aaya</span>?
          </span>
        </div>

                < nav aria-label="Teach-back progress" className = "flex flex-wrap items-center gap-4 sm:gap-6" >
                {
                  MILESTONES.map((step, idx) => {
                    const isActive = step.num === activeStep
                    const isComplete = step.num < activeStep

            return (
                            <div key={step.num} className="inline-flex items-center gap-4 sm:gap-6">
                              <div
                                ref={isActive ? activeItemRef : undefined}
                                className="relative flex flex-col pb-1"
                              >
                                <span
                                  aria-current={isActive ? "step" : undefined}
                                  className={cn(
                                    "inline-flex items-center gap-1.5 text-sm leading-none",
                                    isActive
                                      ? "font-bold text-[#0E3AD9]"
                                      : isComplete
                                        ? "font-semibold text-[#07164D]"
                                        : "font-normal text-[#07164D]/80"
                                  )}
                                >
                                  {prefersReduced ? (
                                    isComplete ? (
                                      <Check className="size-3.5 text-[#059669]" aria-hidden="true" />
                                    ) : (
                        <span className="tabular-nums">{step.num}.</span>
                                  )
                                ) : (
                                <AnimatePresence initial={false} mode="wait">
                                  {isComplete ? (
                                    <motion.span
                                      key="check"
                                      aria-hidden="true"
                                      initial={{ opacity: 0 }}
                                      animate={{ opacity: 1 }}
                                      exit={{ opacity: 0 }}
                                      transition={{ duration: 0.12 }}
                                      className="inline-flex"
                                    >
                                      <Check className="size-3.5 text-[#059669]" />
                                    </motion.span>
                                  ) : (
                                    <motion.span
                                      key="num"
                                      aria-hidden="true"
                                      initial={{ opacity: 0 }}
                                      animate={{ opacity: 1 }}
                                      exit={{ opacity: 0 }}
                                      transition={{ duration: 0.12 }}
                                      className="tabular-nums"
                                    >
                                      {step.num}.
                                    </motion.span>
                                  )}
                                </AnimatePresence>
                    )}
                              <span>{step.label}</span>
                          </span>
                        </div>

        {idx < MILESTONES.length - 1 && (
          <span aria-hidden="true" className="text-xs text-[#D8E2EF]">
            /
          </span>
        )}
      </div>
      )
          })}
    </nav>
      </div >

    { actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>
}
    </header >
  )
}
