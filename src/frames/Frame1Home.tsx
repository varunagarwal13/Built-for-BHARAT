import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { BookOpen, Mic, PlayCircle } from "lucide-react"
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "motion/react"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { DictionaryDialog } from "./Dialogs"
import { NurseMotionButton } from "./NurseMotionPrimitives"
import { PhirHeroBasePrint, PhirHeroSamplePrint } from "./PhirPrintPlate"
import { useReportShellFrame } from "./ShellContinuity"

const CONVERSATION_TURNS = [
  {
    speaker: "NURSE",
    line: "Ghar jaakar kya karengi?",
    gloss: "What will you do when you get home?",
  },
  {
    speaker: "ELDER",
    line: "Ek baar phir batayenge?",
    gloss: "Would you explain it once more?",
  },
  {
    speaker: "NURSE",
    line: "Haan, bilkul.",
    gloss: "Of course.",
  },
] as const

const HERO_LENS_SPRING = {
  stiffness: 260,
  damping: 28,
  mass: 0.55,
} as const

const HERO_REST_RADIUS = 96
const HERO_ACTIVE_RADIUS = 104

function clamp(min: number, max: number, value: number): number {
  return Math.max(min, Math.min(max, value))
}

function SamajhAayaClosingMark() {
  const textRef = useRef<SVGTextElement | null>(null)
  const [viewBox, setViewBox] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const measure = () => {
      const el = textRef.current
      if (!el || cancelled) return
      const box = el.getBBox()
      if (box.width > 0 && box.height > 0) {
        const padX = box.width * 0.032
        const padY = Math.max(8, box.height * 0.06)
        setViewBox(
          `${(box.x - padX).toFixed(1)} ${(box.y - padY).toFixed(1)} ${(box.width + padX * 2).toFixed(1)} ${(box.height + padY * 2).toFixed(1)}`
        )
      }
    }

    const fonts = typeof document !== "undefined" ? document.fonts : undefined
    if (fonts?.ready) {
      void fonts.ready.then(() => {
        if (!cancelled) requestAnimationFrame(measure)
      })
    } else {
      requestAnimationFrame(measure)
    }
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div aria-hidden="true" className="relative pt-8 pb-4 select-none">
      {!viewBox && (
        <div
          className="font-bold text-[#FFFFFF]"
          style={{
            fontSize: "var(--display)",
            lineHeight: 1.02,
            letterSpacing: "-0.04em",
          }}
        >
          Samajh{" "}
          <span className="hero-word">aaya</span>
          ?
        </div>
      )}
      <svg
        data-closing-mark="true"
        viewBox={viewBox ?? "-24 -120 960 160"}
        preserveAspectRatio="xMinYMid meet"
        className={viewBox ? "block w-full h-auto overflow-visible" : "pointer-events-none absolute opacity-0"}
      >
        <text
          ref={textRef}
          x="0"
          y="0"
          fill="#FFFFFF"
          style={{
            fontFamily: '"Plus Jakarta Sans", sans-serif',
            fontWeight: 700,
            fontSize: "192px",
            letterSpacing: "-0.04em",
          }}
        >
          Samajh{" "}
          <tspan
            fill="#FFE066"
            style={{
              fontFamily: '"Instrument Serif", serif',
              fontWeight: 400,
              fontStyle: "italic",
              letterSpacing: "-0.025em",
            }}
          >
            aaya
          </tspan>
          ?
        </text>
      </svg>
    </div>
  )
}

interface HeroRectCache {
  left: number
  top: number
  width: number
  height: number
  restX: number
  restY: number
}

export function Frame1Home({
  headingRef,
  onStartLive,
  onStartEvaluator,
}: {
  headingRef: React.RefObject<HTMLHeadingElement | null>
  onStartLive: () => void
  onStartEvaluator: () => void
}) {
  useReportShellFrame("F1")

  const [dictOpen, setDictOpen] = useState(false)
  const prefersReduced = useReducedMotion()
  const dictTriggerRef = useRef<HTMLButtonElement | null>(null)
  const heroRef = useRef<HTMLElement | null>(null)
  const phirPlateRef = useRef<HTMLDivElement | null>(null)

  const [isDesktopViewport, setIsDesktopViewport] = useState(() =>
    typeof window !== "undefined" ? (window.matchMedia?.("(min-width: 960px)").matches ?? true) : true
  )
  const [finePointer, setFinePointer] = useState(() =>
    typeof window !== "undefined" ? (window.matchMedia?.("(pointer: fine)").matches ?? false) : false
  )

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return
    const mqDesktop = window.matchMedia("(min-width: 960px)")
    const mqFine = window.matchMedia("(pointer: fine)")
    const sync = () => {
      setIsDesktopViewport(mqDesktop.matches)
      setFinePointer(mqFine.matches)
    }
    sync()
    mqDesktop.addEventListener?.("change", sync)
    mqFine.addEventListener?.("change", sync)
    return () => {
      mqDesktop.removeEventListener?.("change", sync)
      mqFine.removeEventListener?.("change", sync)
    }
  }, [])

  const lensActive = isDesktopViewport && finePointer && !prefersReduced

  const rectRef = useRef<HeroRectCache>({
    left: 0,
    top: 0,
    width: 1200,
    height: 760,
    restX: 900,
    restY: 380,
  })
  const initializedRef = useRef(false)
  const hoveringRef = useRef(false)

  const rawX = useMotionValue(rectRef.current.restX)
  const rawY = useMotionValue(rectRef.current.restY)
  const radius = useMotionValue(HERO_REST_RADIUS)

  const smoothX = useSpring(rawX, HERO_LENS_SPRING)
  const smoothY = useSpring(rawY, HERO_LENS_SPRING)
  const smoothR = useSpring(radius, HERO_LENS_SPRING)

  const clipPath = useMotionTemplate`circle(${smoothR}px at ${smoothX}px ${smoothY}px)`
  const lensBackground = useMotionTemplate`radial-gradient(circle ${smoothR}px at ${smoothX}px ${smoothY}px, rgba(255, 224, 102, 0.08) 0%, #1444EC 68%, #0E3AD9 100%)`

  const rimDiameter = useTransform(smoothR, r => r * 2)
  const rimX = useTransform(() => smoothX.get() - smoothR.get())
  const rimY = useTransform(() => smoothY.get() - smoothR.get())

  const measureHero = useCallback(
    (jumpToRest: boolean) => {
      const heroEl = heroRef.current
      if (!heroEl) return
      const heroRect = heroEl.getBoundingClientRect()
      if (heroRect.width <= 0 || heroRect.height <= 0) return

      const plateRect = phirPlateRef.current?.getBoundingClientRect()
      const restX =
        plateRect && plateRect.width > 0
          ? plateRect.left - heroRect.left + plateRect.width * 0.54
          : heroRect.width * 0.76
      const restY =
        plateRect && plateRect.height > 0
          ? plateRect.top - heroRect.top + plateRect.height * 0.52
          : heroRect.height * 0.5

      rectRef.current = {
        left: heroRect.left,
        top: heroRect.top,
        width: heroRect.width,
        height: heroRect.height,
        restX,
        restY,
      }

      if (!initializedRef.current || jumpToRest) {
        initializedRef.current = true
        rawX.set(restX)
        rawY.set(restY)
        radius.set(HERO_REST_RADIUS)
        smoothX.jump(restX)
        smoothY.jump(restY)
        smoothR.jump(HERO_REST_RADIUS)
      } else if (!hoveringRef.current) {
        rawX.set(restX)
        rawY.set(restY)
      }
    },
    [rawX, rawY, radius, smoothX, smoothY, smoothR]
  )

  useLayoutEffect(() => {
    if (!lensActive || typeof window === "undefined") {
      initializedRef.current = false
      hoveringRef.current = false
      return
    }
    measureHero(true)

    let rafId: number | null = null
    const scheduleMeasure = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId)
      rafId = window.requestAnimationFrame(() => {
        rafId = null
        measureHero(false)
      })
    }

    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => scheduleMeasure())
        : null
    if (heroRef.current) ro?.observe(heroRef.current)
    if (phirPlateRef.current) ro?.observe(phirPlateRef.current)

    const onResize = () => scheduleMeasure()
    const onScroll = () => scheduleMeasure()
    window.addEventListener("resize", onResize, { passive: true })
    window.addEventListener("scroll", onScroll, { passive: true })

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId)
      ro?.disconnect()
      window.removeEventListener("resize", onResize)
      window.removeEventListener("scroll", onScroll)
    }
  }, [lensActive, measureHero])

  const handlePointerEnter = (e: React.PointerEvent<HTMLElement>) => {
    if (!lensActive || e.pointerType === "touch") return
    hoveringRef.current = true
    measureHero(false)
    const rect = rectRef.current
    rawX.set(clamp(0, rect.width, e.clientX - rect.left))
    rawY.set(clamp(0, rect.height, e.clientY - rect.top))
    radius.set(HERO_ACTIVE_RADIUS)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!lensActive || e.pointerType === "touch") return
    hoveringRef.current = true
    const rect = rectRef.current
    if (rect.width <= 0 || rect.height <= 0) return
    rawX.set(clamp(0, rect.width, e.clientX - rect.left))
    rawY.set(clamp(0, rect.height, e.clientY - rect.top))
    radius.set(HERO_ACTIVE_RADIUS)
  }

  const handlePointerLeave = () => {
    if (!lensActive) return
    hoveringRef.current = false
    const rect = rectRef.current
    rawX.set(rect.restX)
    rawY.set(rect.restY)
    radius.set(HERO_REST_RADIUS)
  }

  const handleDictOpenChange = (open: boolean) => {
    setDictOpen(open)
    if (!open) {
      requestAnimationFrame(() => dictTriggerRef.current?.focus())
    }
  }

  return (
    <main data-frame="F1" data-voice-state="setup">
      {/* A. Cobalt Opening: responsive 7/5 content/art grid >=960px; single col + shallow crop below */}
      <section
        ref={heroRef}
        onPointerEnter={lensActive ? handlePointerEnter : undefined}
        onPointerMove={lensActive ? handlePointerMove : undefined}
        onPointerLeave={lensActive ? handlePointerLeave : undefined}
        onPointerCancel={lensActive ? handlePointerLeave : undefined}
        className="cobalt-blueprint-hero relative isolate flex min-h-[88svh] flex-col justify-between overflow-x-clip overflow-y-clip px-[var(--surface-gutter)] pb-10"
      >
        <div
          aria-hidden="true"
          className="cobalt-grid-pattern cobalt-grid-margins pointer-events-none absolute inset-0 z-0 select-none"
        />

        <header className="relative mx-auto flex h-16 w-full max-w-[1344px] items-center justify-between gap-4 border-b border-[#FFFFFF]/20">
          <span className="px-1 text-base font-bold tracking-tight text-[#FFFFFF]">
            Samajh <span className="hero-word text-lg">aaya</span>?
          </span>
        </header>

        <div className="relative mx-auto my-auto grid w-full max-w-[1344px] grid-cols-1 items-center gap-6 py-8 min-[960px]:grid-cols-12">
          {/* Left 7 columns: headline, one sentence, three real actions */}
          <div className="min-w-0 min-[960px]:col-span-7">
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="hero-display text-[#FFFFFF] outline-none"
            >
              <span className="block">What comes</span>
              <span className="mt-1 block">
                after <span className="hero-word whitespace-nowrap">‘haan ji’?</span>
              </span>
            </h1>

            <p className="mt-6 max-w-[46ch] text-[18px] leading-[1.5] text-[#FFFFFF] sm:text-[20px]">
              Say the discharge plan back in your own words, in Hindi or Hinglish.
            </p>

            {/* Real interactive Hero buttons stay at z-30 so they remain crisp and clickable */}
            <div className="relative z-30 mt-8 flex flex-col items-start gap-4 sm:flex-row sm:flex-wrap sm:items-center">
              <NurseMotionButton
                type="button"
                onClick={onStartLive}
                icon={<Mic className="size-4" />}
                className="elder-action min-h-12 rounded-[var(--control-radius)] px-6 py-3 text-base font-bold"
              >
                Start teach-back
              </NurseMotionButton>

              <NurseMotionButton
                type="button"
                variant="outline"
                onClick={onStartEvaluator}
                icon={<PlayCircle className="size-4" />}
                className="min-h-12 rounded-[var(--control-radius)] border-[#FFFFFF]/75 bg-[#0E3AD9] px-6 py-3 text-base font-semibold text-[#FFFFFF] hover:bg-[#07164D] hover:text-[#FFFFFF]"
              >
                Try a Recorded Request
              </NurseMotionButton>
            </div>

            <p className="mt-3 text-[14px] text-[#FFFFFF]">
              Scripted answers · no microphone needed.
            </p>

            <div className="relative z-30 mt-4">
              <NurseMotionButton
                buttonRef={dictTriggerRef}
                type="button"
                variant="ghost"
                onClick={() => setDictOpen(true)}
                icon={<BookOpen className="size-4" />}
                className="min-h-12 -ml-2 bg-transparent px-2 text-left text-sm font-semibold text-[#FFFFFF] underline decoration-[#FFFFFF]/65 underline-offset-4 hover:bg-[#07164D] hover:text-[#FFFFFF]"
              >
                Export Wispr Flow 60-Word Medical Dictionary
              </NurseMotionButton>
            </div>
          </div>

          {/* Right 5 columns desktop (>=960px): static Ice phir base plate (optical swap handled by lens) */}
          {isDesktopViewport && (
            <div
              ref={phirPlateRef}
              aria-hidden="true"
              data-hero-plate="true"
              className="relative min-w-0 aspect-[4/3] w-full overflow-hidden select-none min-[960px]:col-span-5"
            >
              <PhirHeroBasePrint className="block size-full" />
            </div>
          )}

          {/* Mobile (<960px): shallow <=128px static art crop after all three actions */}
          {!isDesktopViewport && (
            <div
              aria-hidden="true"
              data-hero-plate="true"
              className="mt-2 h-[116px] w-[212px] overflow-hidden select-none"
            >
              <div className="pointer-events-none relative -mt-[26px] aspect-[4/3] w-full overflow-hidden select-none">
                <PhirHeroBasePrint className="block size-full" />
              </div>
            </div>
          )}
        </div>

        {/* Hero-wide pixel-aligned color-swap optical lens + single circular rim (desktop fine pointer only) */}
        {lensActive && (
          <>
            <motion.div
              data-hero-lens-overlay="true"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between px-[var(--surface-gutter)] pb-10 select-none"
              style={{
                clipPath,
                background: lensBackground,
                willChange: "clip-path",
              }}
            >
              <div className="cobalt-grid-pattern cobalt-grid-margins pointer-events-none absolute inset-0 select-none" />

              <header className="relative mx-auto flex h-16 w-full max-w-[1344px] items-center justify-between gap-4 border-b border-[#FFE066]/35">
                <span className="px-1 text-base font-bold tracking-tight text-[#FFE066]">
                  Samajh{" "}
                  <span className="hero-word text-lg" style={{ color: "#FFFFFF" }}>
                    aaya
                  </span>
                  ?
                </span>
              </header>

              <div className="relative mx-auto my-auto grid w-full max-w-[1344px] grid-cols-1 items-center gap-6 py-8 min-[960px]:grid-cols-12">
                <div className="min-w-0 min-[960px]:col-span-7">
                  <div className="hero-display outline-none" style={{ color: "#FFE066" }}>
                    <span className="block">What comes</span>
                    <span className="mt-1 block">
                      after{" "}
                      <span className="hero-word whitespace-nowrap" style={{ color: "#FFFFFF" }}>
                        ‘haan ji’?
                      </span>
                    </span>
                  </div>

                  <p
                    className="mt-6 max-w-[46ch] text-[18px] leading-[1.5] sm:text-[20px]"
                    style={{ color: "#FFE066" }}
                  >
                    Say the discharge plan back in your own words, in Hindi or Hinglish.
                  </p>

                  {/* Invisible spacers matching exact rendered button geometry */}
                  <div className="mt-8 flex flex-col items-start gap-4 sm:flex-row sm:flex-wrap sm:items-center">
                    <div
                      className={cn(
                        buttonVariants({ variant: "default" }),
                        "pointer-events-none min-h-12 rounded-[var(--control-radius)] px-6 py-3 text-base font-bold opacity-0"
                      )}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Mic className="size-4" />
                        <span>Start teach-back</span>
                      </span>
                    </div>

                    <div
                      className={cn(
                        buttonVariants({ variant: "outline" }),
                        "pointer-events-none min-h-12 rounded-[var(--control-radius)] px-6 py-3 text-base font-semibold opacity-0"
                      )}
                    >
                      <span className="inline-flex items-center gap-2">
                        <PlayCircle className="size-4" />
                        <span>Try a Recorded Request</span>
                      </span>
                    </div>
                  </div>

                  <p className="mt-3 text-[14px]" style={{ color: "#FFE066" }}>
                    Scripted answers · no microphone needed.
                  </p>

                  <div className="mt-4">
                    <div
                      className={cn(
                        buttonVariants({ variant: "ghost" }),
                        "pointer-events-none min-h-12 -ml-2 px-2 text-left text-sm font-semibold opacity-0"
                      )}
                    >
                      <span className="inline-flex items-center gap-2">
                        <BookOpen className="size-4" />
                        <span>Export Wispr Flow 60-Word Medical Dictionary</span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right 5 columns: pixel-matched Butter Yellow phir artwork */}
                <div className="relative min-w-0 aspect-[4/3] w-full overflow-hidden select-none min-[960px]:col-span-5">
                  <PhirHeroSamplePrint className="block size-full" />
                </div>
              </div>
            </motion.div>

            {/* Single crisp circular optical rim positioned cleanly at (smoothX - smoothR, smoothY - smoothR) */}
            <motion.div
              data-hero-lens-rim="true"
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 z-20 select-none"
              style={{
                width: rimDiameter,
                height: rimDiameter,
                x: rimX,
                y: rimY,
                willChange: "transform",
              }}
            >
              <svg viewBox="0 0 200 200" className="block size-full overflow-visible" aria-hidden="true">
                <circle
                  cx="100"
                  cy="100"
                  r="100"
                  fill="none"
                  stroke="rgba(255,255,255,0.65)"
                  strokeWidth="1"
                  vectorEffect="non-scaling-stroke"
                />
                <circle
                  cx="100"
                  cy="100"
                  r="100"
                  fill="none"
                  stroke="#C8DCF8"
                  strokeWidth="1.5"
                  strokeDasharray="84 545"
                  strokeDashoffset="-42"
                  strokeLinecap="round"
                  opacity="0.75"
                  vectorEffect="non-scaling-stroke"
                />
                <circle
                  cx="100"
                  cy="100"
                  r="100"
                  fill="none"
                  stroke="#FFE066"
                  strokeWidth="1.5"
                  strokeDasharray="66 563"
                  strokeDashoffset="-274"
                  strokeLinecap="round"
                  opacity="0.6"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            </motion.div>
          </>
        )}
      </section>

      {/* B. Single short Ice connective line */}
      <section className="border-y border-[#D8E2EF] bg-[#DCE9FC] px-[var(--surface-gutter)] py-5 text-[#07164D]">
        <div className="mx-auto w-full max-w-[1344px]">
          <p className="text-xl font-bold leading-[1.3] tracking-[-0.02em] sm:text-2xl">
            In your own words ·{" "}
            <span lang="hi-IN" className="font-[family-name:var(--font-editorial)] font-normal italic">
              Apne shabdon mein.
            </span>
          </p>
        </div>
      </section>

      {/* C. Compact 46/54 Navy/Ice conversation spread */}
      <section className="grid grid-cols-1 border-b border-[#D8E2EF] min-[960px]:min-h-[clamp(400px,46svh,440px)] min-[960px]:grid-cols-[46fr_54fr]">
        <div className="flex flex-col justify-center bg-[#07164D] p-5 text-[#FFFFFF] min-[960px]:p-[clamp(1.5rem,3vw,3rem)]">
          <div className="max-w-[38ch] space-y-2.5">
            <span className="font-[family-name:var(--font-evidence)] text-[13px] font-semibold uppercase tracking-[0.12em] text-[#EEF4FF]">
              THE NURSE
            </span>
            <h2
              className="font-bold tracking-[-0.035em] text-[#FFFFFF]"
              style={{ fontSize: "clamp(2.25rem, 4vw, 3.5rem)", lineHeight: 1.05 }}
            >
              Take your{" "}
              <span className="hero-word">time.</span>
            </h2>
            <p className="text-base leading-[1.5] text-[#EEF4FF]">
              A second sentence gives room for doubts that a polite nod hides.
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-center bg-[#DCE9FC] p-5 text-[#07164D] min-[960px]:p-[clamp(1.5rem,3vw,3rem)]">
          <div className="divide-y divide-[#D8E2EF]">
            {CONVERSATION_TURNS.map(turn => (
              <article key={turn.line} className="py-4">
                <div className="grid gap-1.5 sm:grid-cols-12 sm:items-baseline sm:gap-4">
                  <div className="font-[family-name:var(--font-evidence)] text-[13px] font-semibold uppercase tracking-[0.12em] text-[#0E3AD9] sm:col-span-3">
                    {turn.speaker}
                  </div>
                  <div className="min-w-0 sm:col-span-9">
                    <p
                      lang="hi-IN"
                      className="text-xl font-bold leading-[1.2] tracking-[-0.02em] text-[#07164D] sm:text-2xl"
                    >
                      {turn.line}
                    </p>
                    <p className="mt-1 text-sm leading-[1.45] text-[#07164D]/85 sm:text-base">
                      {turn.gloss}
                    </p>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* D. Compact Breakfast Dialogue */}
      <section className="border-b border-[#D8E2EF] bg-[#EEF4FF] px-[var(--surface-gutter)] py-7 text-[#07164D] sm:py-8">
        <div className="mx-auto grid w-full max-w-[1344px] gap-6 min-[960px]:grid-cols-12 min-[960px]:items-center">
          <div className="min-w-0 min-[960px]:col-span-4">
            <h2 className="nurse-h1 text-[#07164D]">
              Bring tomorrow into the room.
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-5 min-[960px]:col-span-8 min-[960px]:grid-cols-[minmax(0,1fr)_1px_minmax(0,1fr)] min-[960px]:items-center min-[960px]:gap-8">
            <div className="min-w-0">
              <p
                lang="hi-IN"
                className="font-[family-name:var(--font-editorial)] text-2xl font-normal italic leading-[1.18] text-[#07164D] sm:text-3xl"
              >
                Aur agar chai ho gayi?
              </p>
              <p className="mt-1.5 text-sm leading-[1.5] text-[#07164D]/85 sm:text-base">
                What if you’ve already had tea?
              </p>
            </div>

            <div aria-hidden="true" className="h-px w-16 bg-[#D8E2EF] min-[960px]:h-14 min-[960px]:w-px" />

            <div className="min-w-0">
              <p
                lang="hi-IN"
                className="font-[family-name:var(--font-editorial)] text-2xl font-normal italic leading-[1.18] text-[#0E3AD9] sm:text-3xl"
              >
                Main nurse se poochhungi.
              </p>
              <p className="mt-1.5 text-sm leading-[1.5] text-[#07164D]/85 sm:text-base">
                I’ll ask the nurse.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* E. Navy Close */}
      <footer className="overflow-hidden bg-[#07164D] px-[var(--surface-gutter)] pt-12 pb-8 text-[#FFFFFF] lg:pt-14">
        <div className="mx-auto w-full max-w-[1344px]">
          <div className="flex flex-col items-start justify-between gap-6 pb-6 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-[family-name:var(--font-editorial)] text-4xl font-normal italic leading-[1.1] text-[#FFFFFF] sm:text-5xl">
                Before you go, say it your way.
              </h2>
              <div aria-hidden="true" className="mt-4 h-[1px] w-48 bg-[#FFFFFF]/45" />
            </div>

            <NurseMotionButton
              type="button"
              onClick={onStartLive}
              icon={<Mic className="size-4" />}
              className="elder-action min-h-12 shrink-0 rounded-[var(--control-radius)] px-7 py-3 text-base font-bold"
            >
              Start teach-back
            </NurseMotionButton>
          </div>

          <SamajhAayaClosingMark />
        </div>
      </footer>

      <DictionaryDialog open={dictOpen} onOpenChange={handleDictOpenChange} />
    </main>
  )
}
