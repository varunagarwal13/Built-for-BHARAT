import { useRef, useState } from "react"
import { motion, useMotionValue, useReducedMotion, useSpring } from "motion/react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const TACTILE_SPRING = { stiffness: 320, damping: 30, mass: 0.6 } as const

function clamp(min: number, max: number, v: number): number {
  return Math.max(min, Math.min(max, v))
}

/**
 * Nurse/entry button keeping the outer hitbox completely stationary while applying
 * fine-pointer magnetic spring travel to an inner decorative icon and a 90ms 1px inset press.
 */
export function NurseMotionButton({
  icon,
  children,
  className,
  onClick,
  type = "button",
  variant = "default",
  disabled,
  buttonRef,
  ...rest
}: Omit<React.ComponentProps<typeof Button>, "children" | "ref"> & {
  icon?: React.ReactNode
  children: React.ReactNode
  buttonRef?: React.RefObject<HTMLButtonElement | null>
}) {
  const prefersReduced = useReducedMotion()
  const localRef = useRef<HTMLButtonElement | null>(null)
  const [pressed, setPressed] = useState(false)

  const dx = useMotionValue(0)
  const dy = useMotionValue(0)
  const springX = useSpring(dx, TACTILE_SPRING)
  const springY = useSpring(dy, TACTILE_SPRING)

  const isFinePointer =
    typeof window !== "undefined" &&
    !prefersReduced &&
    (window.matchMedia?.("(pointer: fine)").matches ?? false)

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!isFinePointer || disabled) return
    const target = buttonRef?.current ?? localRef.current
    if (!target) return
    const r = target.getBoundingClientRect()
    if (r.width <= 0 || r.height <= 0) return
    dx.set(clamp(-1, 1, (2 * (e.clientX - r.left)) / r.width - 1) * 3)
    dy.set(clamp(-1, 1, (2 * (e.clientY - r.top)) / r.height - 1) * 3)
  }

  const resetPointer = () => {
    dx.set(0)
    dy.set(0)
    setPressed(false)
  }

  return (
    <Button
      ref={node => {
        localRef.current = node
        if (buttonRef) buttonRef.current = node
      }}
      type={type}
      variant={variant}
      disabled={disabled}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetPointer}
      onPointerCancel={resetPointer}
      onBlur={resetPointer}
      onPointerDown={() => {
        if (!disabled && !prefersReduced) setPressed(true)
      }}
      onPointerUp={() => setPressed(false)}
      onClick={onClick}
      className={cn("relative", className)}
      {...rest}
    >
      <span
        className="inline-flex items-center gap-2"
        style={
          pressed && !prefersReduced
            ? { transform: "translateY(1px)", transition: "transform 90ms var(--ease-out)" }
            : { transform: "translateY(0)", transition: "transform 90ms var(--ease-out)" }
        }
      >
        {icon && (
          <motion.span
            aria-hidden="true"
            className="inline-flex shrink-0 items-center justify-center"
            style={isFinePointer ? { x: springX, y: springY } : undefined}
          >
            {icon}
          </motion.span>
        )}
        <span>{children}</span>
      </span>
    </Button>
  )
}
