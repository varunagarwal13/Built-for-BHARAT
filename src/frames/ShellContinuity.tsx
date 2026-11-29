import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { LayoutGroup, animate, motion, useMotionValue, useReducedMotion } from "motion/react"
import type { FrameId } from "../domain/contracts"

const STEP_SPRING = { stiffness: 340, damping: 33, mass: 0.62 } as const

interface StepRect {
  left: number
  top: number
  width: number
}

interface ShellContinuityContextValue {
  reportFrame: (frame: FrameId) => void
  reportStepperAnchor: (el: HTMLElement | null, stepKey?: number) => void
}

const ShellContinuityContext = createContext<ShellContinuityContextValue | null>(null)

export function ShellContinuityProvider({ children }: { children: ReactNode }) {
  const prefersReduced = useReducedMotion()

  const anchorElRef = useRef<HTMLElement | null>(null)
  const lastStepKeyRef = useRef<number | null>(null)
  const pendingSpringStepRef = useRef(false)
  const [stepRect, setStepRect] = useState<StepRect | null>(null)
  const [hasStepperTarget, setHasStepperTarget] = useState(false)

  const stepLeftMv = useMotionValue(0)
  const stepTopMv = useMotionValue(0)
  const stepWidthMv = useMotionValue(0)
  const initializedMvRef = useRef(false)

  const measureAnchor = useCallback(
    (shouldSpring = false) => {
      const el = anchorElRef.current
      if (!el || !el.isConnected) {
        setStepRect(null)
        initializedMvRef.current = false
        return
      }
      const r = el.getBoundingClientRect()
      if (r.width <= 0 || r.height <= 0) {
        setStepRect(null)
        initializedMvRef.current = false
        return
      }
      const next = {
        left: Math.round(r.left * 10) / 10,
        top: Math.round((r.bottom - 2) * 10) / 10,
        width: Math.round(r.width * 10) / 10,
      }
      const doSpring = shouldSpring && !prefersReduced && initializedMvRef.current
      if (doSpring) {
        animate(stepLeftMv, next.left, STEP_SPRING)
        animate(stepTopMv, next.top, STEP_SPRING)
        animate(stepWidthMv, next.width, STEP_SPRING)
      } else {
        stepLeftMv.jump(next.left)
        stepTopMv.jump(next.top)
        stepWidthMv.jump(next.width)
        initializedMvRef.current = true
      }
      setStepRect(prev => {
        if (prev && prev.left === next.left && prev.top === next.top && prev.width === next.width) {
          return prev
        }
        return next
      })
    },
    [prefersReduced, stepLeftMv, stepTopMv, stepWidthMv]
  )

  const reportFrame = useCallback((frame: FrameId) => {
    if (frame === "F1" || frame === "F4" || frame === "F5") {
      anchorElRef.current = null
      lastStepKeyRef.current = null
      pendingSpringStepRef.current = false
      initializedMvRef.current = false
      setHasStepperTarget(false)
      setStepRect(null)
    }
  }, [])

  const reportStepperAnchor = useCallback(
    (el: HTMLElement | null, stepKey?: number) => {
      anchorElRef.current = el
      setHasStepperTarget(Boolean(el))
      if (!el) {
        setStepRect(null)
        return
      }
      const stepChanged =
        typeof stepKey === "number" &&
        lastStepKeyRef.current !== null &&
        lastStepKeyRef.current !== stepKey
      if (typeof stepKey === "number") {
        lastStepKeyRef.current = stepKey
      }
      if (stepChanged) pendingSpringStepRef.current = true
      const springNow = pendingSpringStepRef.current
      pendingSpringStepRef.current = false
      measureAnchor(springNow)
    },
    [measureAnchor]
  )

  useEffect(() => {
    if (!hasStepperTarget) return
    const el = anchorElRef.current
    if (!el) return
    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => measureAnchor()) : null
    ro?.observe(el)
    if (document.body) ro?.observe(document.body)
    const onViewportChange = () => measureAnchor()
    window.addEventListener("resize", onViewportChange, { passive: true })
    window.addEventListener("scroll", onViewportChange, { passive: true })
    window.visualViewport?.addEventListener("resize", onViewportChange)
    return () => {
      ro?.disconnect()
      window.removeEventListener("resize", onViewportChange)
      window.removeEventListener("scroll", onViewportChange)
      window.visualViewport?.removeEventListener("resize", onViewportChange)
    }
  }, [hasStepperTarget, measureAnchor])

  return (
    <ShellContinuityContext.Provider value={{ reportFrame, reportStepperAnchor }}>
      <LayoutGroup id="rehearsal-shell">
        {children}

        {/* Persistent milestone indicator layer only; redundant route bands retired */}
        <div
          aria-hidden="true"
          data-shell-fx="true"
          className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
        >
          {hasStepperTarget &&
            stepRect &&
            (prefersReduced ? (
              <span
                style={{
                  position: "fixed",
                  left: stepRect.left,
                  top: stepRect.top,
                  width: stepRect.width,
                  height: 2,
                  backgroundColor: "#0E3AD9",
                }}
              />
            ) : (
              <motion.span
                layoutId="nurse-current-step"
                style={{
                  position: "fixed",
                  left: stepLeftMv,
                  top: stepTopMv,
                  width: stepWidthMv,
                  height: 2,
                  backgroundColor: "#0E3AD9",
                }}
              />
            ))}
        </div>
      </LayoutGroup>
    </ShellContinuityContext.Provider>
  )
}

export function useReportShellFrame(frame: FrameId) {
  const ctx = useContext(ShellContinuityContext)
  useLayoutEffect(() => {
    ctx?.reportFrame(frame)
  }, [ctx, frame])
}

export function useReportStepperAnchor() {
  const ctx = useContext(ShellContinuityContext)
  return ctx?.reportStepperAnchor ?? null
}
