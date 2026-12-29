import type { Transition, Variants } from 'framer-motion'

/** Shared motion physics for Seylofi so every transition feels cohesive and calm. */
export const EASE_SMOOTH = [0.22, 1, 0.36, 1] as const

export const SPRING_PILL: Transition = {
  type: 'spring',
  stiffness: 440,
  damping: 36,
  mass: 0.78,
}

export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 34,
  mass: 0.7,
}

export const TRANSITION_FAST: Transition = {
  duration: 0.18,
  ease: EASE_SMOOTH,
}

export const TRANSITION_SMOOTH: Transition = {
  duration: 0.28,
  ease: EASE_SMOOTH,
}

export const PAGE_VARIANTS: Variants = {
  initial: { opacity: 0, y: 10 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.26, ease: EASE_SMOOTH },
  },
}

export const DISCLOSURE_VARIANTS: Variants = {
  initial: { opacity: 0, y: -6, scale: 0.985 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.22, ease: EASE_SMOOTH },
  },
  exit: {
    opacity: 0,
    y: -4,
    scale: 0.985,
    transition: { duration: 0.15, ease: EASE_SMOOTH },
  },
}

export const POPOVER_VARIANTS: Variants = {
  initial: { opacity: 0, y: -6, scale: 0.97 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.18, ease: EASE_SMOOTH },
  },
  exit: {
    opacity: 0,
    y: -4,
    scale: 0.97,
    transition: { duration: 0.12, ease: EASE_SMOOTH },
  },
}
