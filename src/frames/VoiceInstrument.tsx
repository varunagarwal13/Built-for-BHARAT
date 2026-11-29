import { useEffect, useState } from "react"
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "motion/react"
import type { VoiceState } from "../domain/contracts"

function arcPath(radius: number, startDeg: number, endDeg: number): string {
  const s = (startDeg * Math.PI) / 180
  const e = (endDeg * Math.PI) / 180
  const x1 = (120 + radius * Math.cos(s)).toFixed(2)
  const y1 = (120 + radius * Math.sin(s)).toFixed(2)
  const x2 = (120 + radius * Math.cos(e)).toFixed(2)
  const y2 = (120 + radius * Math.sin(e)).toFixed(2)
  const largeArc = endDeg - startDeg > 180 ? 1 : 0
  return `M ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2}`
}

const ARC_INNER = arcPath(86, 208, 322)
const ARC_OUTER = arcPath(98, 18, 116)

function markerAngleForState(voiceState: VoiceState): number {
  if (voiceState === "a_listening" || voiceState === "b_listening") return 218
  if (
    voiceState === "a_review" ||
    voiceState === "a_repair" ||
    voiceState === "b_review" ||
    voiceState === "clip_review"
  ) {
    return 290
  }
  if (voiceState === "mic_release" || voiceState === "clip_recording" || voiceState === "clip_encoding") {
    return 264
  }
  if (voiceState === "clip_ready") return 242
  return 208
}

function clamp(min: number, max: number, v: number): number {
  return Math.max(min, Math.min(max, v))
}

const VOICE_RMS_SPRING = { stiffness: 240, damping: 30, mass: 0.7 } as const

function readDocumentVisible(): boolean {
  if (typeof document === "undefined") return true
  return document.visibilityState === "visible"
}

/**
 * Quiet bedside SVG state indicator derived from the phir aperture arcs.
 * Shows fixed rim arcs, a single 6px Butter position marker (180ms 208->218deg on listen),
 * and maps real App.tsx recorder rmsLevel to an inner rim during visible clip_recording only.
 */
export function VoiceInstrument({
  voiceState,
  rmsLevel,
  markerRadius = 3,
  className,
}: {
  voiceState: VoiceState
  rmsLevel?: number
  markerRadius?: number
  className?: string
}) {
  const prefersReduced = useReducedMotion()
  const [isVisible, setIsVisible] = useState(readDocumentVisible)

  useEffect(() => {
    if (typeof document === "undefined") return
    const onVisibilityChange = () => setIsVisible(readDocumentVisible())
    document.addEventListener("visibilitychange", onVisibilityChange)
    return () => document.removeEventListener("visibilitychange", onVisibilityChange)
  }, [])

  const targetAngle = markerAngleForState(voiceState)
  const angleMv = useMotionValue(targetAngle)

  useEffect(() => {
    if (prefersReduced) {
      angleMv.set(targetAngle)
      return
    }
    const ctrl = animate(angleMv, targetAngle, {
      duration: 0.18,
      ease: [0.22, 1, 0.36, 1],
    })
    return () => ctrl.stop()
  }, [angleMv, targetAngle, prefersReduced])

  const markerCx = useTransform(angleMv, deg => 120 + 86 * Math.cos((deg * Math.PI) / 180))
  const markerCy = useTransform(angleMv, deg => 120 + 86 * Math.sin((deg * Math.PI) / 180))

  const isClipRecording = voiceState === "clip_recording"
  const activeRms =
    isClipRecording && isVisible && !prefersReduced && typeof rmsLevel === "number" && Number.isFinite(rmsLevel)
  const u = activeRms ? clamp(0, 1, 4 * rmsLevel) : 0
  const innerRadiusTarget = isClipRecording && !prefersReduced ? 66 + 12 * u : 66
  const innerStrokeTarget = isClipRecording && !prefersReduced ? 2 + 2 * u : 2

  const radiusMv = useMotionValue(66)
  const strokeWidthMv = useMotionValue(2)
  const smoothRadius = useSpring(radiusMv, VOICE_RMS_SPRING)
  const smoothStrokeWidth = useSpring(strokeWidthMv, VOICE_RMS_SPRING)

  useEffect(() => {
    if (!isClipRecording || !isVisible || prefersReduced) {
      radiusMv.set(66)
      strokeWidthMv.set(2)
      return
    }
    radiusMv.set(innerRadiusTarget)
    strokeWidthMv.set(innerStrokeTarget)
    return () => {
      radiusMv.set(66)
      strokeWidthMv.set(2)
    }
}, [radiusMv, strokeWidthMv, innerRadiusTarget, innerStrokeTarget, isClipRecording, isVisible, prefersReduced])

return (
  <svg
    aria-hidden="true"
    viewBox="0 0 240 240"
    className={className}
  >
    {/* Pure Navy center air; two fixed outer rim arcs */}
    <path d={ARC_INNER} fill="none" stroke="#C8DCF8" strokeWidth="2" strokeLinecap="round" />
    <path
      d={ARC_OUTER}
      fill="none"
      stroke="#FFFFFF"
      strokeOpacity="0.35"
      strokeWidth="1"
      strokeLinecap="round"
    />

    {/* Inner rim active strictly during F5 clip_recording using real rmsLevel */}
    {isClipRecording && (
      prefersReduced ? (
        <circle
          cx="120"
          cy="120"
          r="66"
          fill="none"
          stroke="#FFE066"
          strokeOpacity="0.7"
          strokeWidth="2"
        />
      ) : (
        <motion.circle
          cx="120"
          cy="120"
          r={smoothRadius}
          fill="none"
          stroke="#FFE066"
          strokeOpacity="0.85"
          strokeWidth={smoothStrokeWidth}
        />
      )
    )}

    {/* Single Butter position mark */}
    <motion.circle cx={markerCx} cy={markerCy} r={markerRadius} fill="#FFE066" />
  </svg>
)
}
