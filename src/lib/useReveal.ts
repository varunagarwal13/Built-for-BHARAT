import { useEffect, useRef, useState } from "react"

/**
 * One-shot GPU IntersectionObserver hook for scroll choreography.
 * Immediately reveals elements when reduced motion is preferred or already visible.
 */
export function useReveal<T extends HTMLElement = HTMLDivElement>(rootMargin = "0px 0px 24px 0px") {
  const ref = useRef<T | null>(null)
  const [revealed, setRevealed] = useState(() => {
    if (typeof window === "undefined") return true
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
  })

  useEffect(() => {
    if (revealed) return
    const el = ref.current
    if (!el || typeof IntersectionObserver === "undefined") {
      setRevealed(true)
      return
    }
    const rect = el.getBoundingClientRect()
    if (rect.top <= window.innerHeight * 1.05) {
      setRevealed(true)
      return
    }
    const observer = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top <= window.innerHeight) {
            setRevealed(true)
            observer.disconnect()
            break
          }
        }
      },
      { threshold: 0.06, rootMargin }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [revealed, rootMargin])

  return { ref, revealed }
}
