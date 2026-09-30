import { useEffect, useId, useRef, useState } from 'react'
import { motion as fm } from 'framer-motion'
import type { AnimationKind, Emotion } from '../../mascot/types'

type EyeStyle = 'open' | 'happy' | 'closed' | 'sleepy' | 'wink'
type Accessory = 'zzz' | 'think' | 'sparkle' | 'magnifier' | 'party' | 'nightcap' | 'sweat'

interface Face {
  eyes: EyeStyle
  pupilX: number
  pupilY: number
  mouth: string
  mouthFilled?: boolean
  /** 0 = none, 1 = full blush. Kawaii reads best with a hint of colour always on. */
  blush?: number
  accessory?: Accessory
}

/* ── Layout ────────────────────────────────────────────────────────────────
   Snip is a little sheet of paper: a rounded-square body with a dog-eared
   top-right corner, two stubby feet and a kawaii face low on the page.
   Kawaii proportions: wide-set eyes set below the body's mid-line, a small
   mouth underneath, and a generous empty forehead. */
const LEFT_EYE = 36
const RIGHT_EYE = 64
const EYE_Y = 49
const EYE_RX = 10.6
const EYE_RY = 12
const PUPIL_R = 5.6
const MAX_LOOK = 3.4

/** Body outline. Top-right corner is cut away for the fold. */
const BODY_PATH =
  'M38,11 L64,11 L82,29 L82,63 Q82,83 62,83 L38,83 Q18,83 18,63 L18,31 Q18,11 38,11 Z'

/** The folded corner, showing the lighter back of the sheet. */
const FOLD_PATH = 'M64,11 L82,29 L64,29 Z'

/** Progress ring, drawn just outside the body. Uses pathLength=100. */
const RING_PATH =
  'M38,5 L62,5 Q88,5 88,31 L88,65 Q88,91 62,91 L38,91 Q12,91 12,65 L12,31 Q12,5 38,5 Z'

const FACE: Record<Emotion, Face> = {
  idle: { eyes: 'open', pupilX: 0, pupilY: 0, mouth: 'M44,66 Q50,72 56,66', blush: 0.35 },
  happy: { eyes: 'happy', pupilX: 0, pupilY: 0, mouth: 'M42,65 Q50,74 58,65', blush: 0.85 },
  excited: { eyes: 'open', pupilX: 0, pupilY: -1, mouth: 'M42,64 Q50,77 58,64', mouthFilled: true, blush: 0.9 },
  curious: { eyes: 'open', pupilX: 2.6, pupilY: -1.6, mouth: 'M45,68 q5,3 10,-1', blush: 0.4 },
  thinking: { eyes: 'open', pupilX: 2.6, pupilY: -2.4, mouth: 'M45,69 q5,-2 10,1', accessory: 'magnifier' },
  confused: { eyes: 'open', pupilX: -2.6, pupilY: 0, mouth: 'M43,70 q3.5,-3 7,0 q3.5,3 7,0' },
  surprised: { eyes: 'open', pupilX: 0, pupilY: -1.5, mouth: 'M50,63 m-3.5,0 a3.5,4.4 0 1,0 7,0 a3.5,4.4 0 1,0 -7,0', mouthFilled: true },
  celebrating: { eyes: 'happy', pupilX: 0, pupilY: 0, mouth: 'M41,64 Q50,77 59,64', mouthFilled: true, blush: 0.9, accessory: 'party' },
  sleepy: { eyes: 'sleepy', pupilX: 0, pupilY: 0, mouth: 'M45,69 q5,3 10,0', accessory: 'nightcap' },
  worried: { eyes: 'open', pupilX: -1.6, pupilY: 2.6, mouth: 'M43,72 Q50,66 57,72', accessory: 'sweat' },
  working: { eyes: 'open', pupilX: 0, pupilY: 2, mouth: 'M45,68 L55,68' },
  loading: { eyes: 'open', pupilX: 0, pupilY: 2, mouth: 'M45,68 L55,68' },
  success: { eyes: 'happy', pupilX: 0, pupilY: 0, mouth: 'M43,66 Q50,75 57,66', blush: 0.75, accessory: 'sparkle' },
  error: { eyes: 'open', pupilX: -1, pupilY: 2, mouth: 'M43,72 Q50,67 57,72', accessory: 'sweat' },
  welcoming: { eyes: 'happy', pupilX: 0, pupilY: 0, mouth: 'M42,65 Q50,76 58,65', mouthFilled: true, blush: 0.85 },
  encouraging: { eyes: 'wink', pupilX: 0, pupilY: 0, mouth: 'M43,66 Q50,74 57,66', blush: 0.7 },
  waving: { eyes: 'happy', pupilX: 0, pupilY: 0, mouth: 'M44,66 Q50,73 56,66', blush: 0.8 },
}

function bodyAnimation(animation: AnimationKind, reduced: boolean, motion: boolean) {
  if (reduced) return { animate: { opacity: 1 }, transition: { duration: 0.2 } }
  if (!motion) {
    // Static by default; only brief, user-triggered reactions play.
    switch (animation) {
      case 'bounce':
        return { animate: { y: [0, -8, 0], scaleY: [1, 0.92, 1], scaleX: [1, 1.06, 1] }, transition: { duration: 0.55, ease: 'easeOut' as const } }
      case 'jump':
        return { animate: { y: [0, -16, 0], rotate: [0, -8, 8, 0] }, transition: { duration: 0.85, ease: 'easeOut' as const } }
      case 'shake':
        return { animate: { x: [0, -3.5, 3.5, -2, 0] }, transition: { duration: 0.45 } }
      case 'nod':
        return { animate: { rotate: [0, 5, 0] }, transition: { duration: 0.6 } }
      case 'pulse':
        return { animate: { scale: [1, 1.1, 1] }, transition: { duration: 0.5 } }
      case 'wave':
        return { animate: { rotate: [0, -6, 6, 0], y: [0, -3, 0] }, transition: { duration: 0.9 } }
      default:
        return { animate: { y: 0 }, transition: { duration: 0.2 } }
    }
  }
  switch (animation) {
    case 'breathe':
      return { animate: { y: [0, -2.5, 0] }, transition: { duration: 3.8, repeat: Infinity, ease: 'easeInOut' as const } }
    case 'bounce':
      return { animate: { y: [0, -8, 0], scaleY: [1, 0.92, 1], scaleX: [1, 1.06, 1] }, transition: { duration: 0.55, ease: 'easeOut' as const } }
    case 'jump':
      return { animate: { y: [0, -16, 0], rotate: [0, -8, 8, 0] }, transition: { duration: 0.85, ease: 'easeOut' as const } }
    case 'tilt':
      return { animate: { rotate: [-3.5, 3.5, -3.5] }, transition: { duration: 3.2, repeat: Infinity, ease: 'easeInOut' as const } }
    case 'shake':
      return { animate: { x: [0, -3.5, 3.5, -2, 0] }, transition: { duration: 0.45 } }
    case 'nod':
      return { animate: { rotate: [0, 5, 0] }, transition: { duration: 0.6 } }
    case 'pulse':
      return { animate: { scale: [1, 1.1, 1] }, transition: { duration: 0.5 } }
    case 'wave':
      return { animate: { rotate: [0, -6, 6, 0], y: [0, -3, 0] }, transition: { duration: 0.9 } }
    default:
      return { animate: { y: 0 }, transition: { duration: 0.3 } }
  }
}

interface CharacterProps {
  emotion: Emotion
  animation: AnimationKind
  reducedMotion: boolean
  size?: number
  /** -1 leaning left, 1 leaning right, 0 still. */
  travelDir?: number
  landing?: boolean
  /** Vertical bob (px) e.g. from scrolling. */
  bob?: number
  /** Hide the eyes (typing in a password field). */
  covering?: boolean
  personalSpace?: boolean
  working?: boolean
  progress?: number | null
  /** When false the ball is static (no idle loop, blink or eye tracking). */
  motion?: boolean
  /** Viewport-space centre of the ball, supplied by the parent to avoid per-frame layout reads. */
  center?: { x: number; y: number }
}

export function Character({
  emotion,
  animation,
  reducedMotion,
  size = 72,
  travelDir = 0,
  landing = false,
  bob = 0,
  covering = false,
  personalSpace = false,
  working = false,
  progress = null,
  motion = true,
  center,
}: CharacterProps) {
  const face = FACE[emotion] ?? FACE.idle
  const [blink, setBlink] = useState(false)
  const [shy, setShy] = useState(false)
  const blinkTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const shyTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const svgRef = useRef<SVGSVGElement | null>(null)
  const pupilRef = useRef<SVGGElement | null>(null)
  const rafRef = useRef<number | null>(null)
  const uid = useId().replace(/[:]/g, '')
  const gradientId = `snip-body-${uid}`
  const foldId = `snip-fold-${uid}`
  const eyeClipId = `snip-eye-clip-${uid}`

  // Occasional, low-frequency blink (open eyes only).
  useEffect(() => {
    if (reducedMotion || !motion || face.eyes !== 'open' || covering) return
    let cancelled = false
    const schedule = () => {
      const delay = 3000 + Math.random() * 3000
      blinkTimer.current = setTimeout(() => {
        if (cancelled) return
        setBlink(true)
        setTimeout(() => {
          if (!cancelled) setBlink(false)
          schedule()
        }, 120)
      }, delay)
    }
    schedule()
    return () => {
      cancelled = true
      if (blinkTimer.current) clearTimeout(blinkTimer.current)
    }
  }, [reducedMotion, motion, face.eyes, covering])

  // The eyes watch the pointer; if it rushes too close, lean away (personal space).
  useEffect(() => {
    // With motion off the eyes stay still (no cursor tracking / personal space).
    if (covering || !motion) return
    const onMove = (e: PointerEvent) => {
      const svg = svgRef.current
      if (!svg) return
      if (rafRef.current !== null) return
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null
        // Prefer the centre supplied by the parent (no forced layout). Fall back
        // to a single measurement only when it is not provided.
        let cx: number
        let cy: number
        if (center) {
          cx = center.x
          cy = center.y
        } else {
          const rect = svg.getBoundingClientRect()
          if (!rect.width || !rect.height) return
          cx = rect.left + rect.width / 2
          cy = rect.top + rect.height / 2
        }
        const radius = size / 2
        const dx = Math.max(-1, Math.min(1, (e.clientX - cx) / radius))
        const dy = Math.max(-1, Math.min(1, (e.clientY - cy) / radius))
        if (face.eyes === 'open' && pupilRef.current) {
          pupilRef.current.setAttribute(
            'transform',
            `translate(${(dx * MAX_LOOK).toFixed(2)} ${(dy * MAX_LOOK).toFixed(2)})`
          )
        }
        if (personalSpace && !reducedMotion) {
          const distance = Math.hypot(e.clientX - cx, e.clientY - cy)
          if (distance < radius * 2.3) {
            setShy(true)
            if (shyTimer.current) clearTimeout(shyTimer.current)
            shyTimer.current = setTimeout(() => setShy(false), 700)
          }
        }
      })
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onMove)
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
        // Must reset the ref, otherwise the pending-frame guard blocks every
        // future update (the effect re-runs on each render).
        rafRef.current = null
      }
      if (shyTimer.current) clearTimeout(shyTimer.current)
    }
    // Depend on the centre's coordinates (not the object identity) so the effect
    // does not tear down and re-attach on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [face.eyes, covering, personalSpace, reducedMotion, motion, center?.x, center?.y, size])

  const isOpenEye = (cx: number) => !covering && (face.eyes === 'open' || (face.eyes === 'wink' && cx === RIGHT_EYE))
  const eyeOpenScale = blink ? 0.08 : 1

  function EyeBack({ cx }: { cx: number }) {
    if (covering) {
      // Paws over the eyes.
      return <circle cx={cx} cy={EYE_Y} r={10} fill="var(--snip-page-back)" opacity="0.95" />
    }
    const happy = face.eyes === 'happy' || (face.eyes === 'wink' && cx === LEFT_EYE)
    if (happy) {
      return (
        <path
          d={`M${cx - 9},${EYE_Y + 3} Q${cx},${EYE_Y - 7} ${cx + 9},${EYE_Y + 3}`}
          fill="none"
          stroke="var(--snip-ink)"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      )
    }
    if (face.eyes === 'closed' || face.eyes === 'sleepy') {
      const d = face.eyes === 'sleepy'
        ? `M${cx - 8},${EYE_Y} Q${cx},${EYE_Y + 5} ${cx + 8},${EYE_Y}`
        : `M${cx - 8},${EYE_Y} L${cx + 8},${EYE_Y}`
      return <path d={d} fill="none" stroke="var(--snip-ink)" strokeWidth="3" strokeLinecap="round" />
    }
    return <ellipse cx={cx} cy={EYE_Y} rx={EYE_RX} ry={EYE_RY * eyeOpenScale} fill="var(--snip-eye)" />
  }

  function renderEyes() {
    return (
      <>
        <defs>
          <clipPath id={eyeClipId}>
            {[LEFT_EYE, RIGHT_EYE].map((cx) => (
              <ellipse key={cx} cx={cx} cy={EYE_Y} rx={EYE_RX} ry={EYE_RY * eyeOpenScale} />
            ))}
          </clipPath>
        </defs>
        <EyeBack cx={LEFT_EYE} />
        <EyeBack cx={RIGHT_EYE} />
        {/* Soft lid shadow gives the eyes depth instead of a flat cut-out. */}
        <g clipPath={`url(#${eyeClipId})`} pointerEvents="none">
          <ellipse cx={50} cy={EYE_Y - 13} rx={40} ry={8} fill="var(--snip-ink)" opacity="0.09" />
        </g>
        {(face.eyes === 'open' || face.eyes === 'wink') && !covering && (
          <g ref={pupilRef}>
            {[LEFT_EYE, RIGHT_EYE].filter(isOpenEye).map((cx) => (
              <g key={cx}>
                <circle cx={cx} cy={EYE_Y + 0.6} r={PUPIL_R * (blink ? 0.2 : 1)} fill="var(--snip-ink)" />
                <circle cx={cx - 1.8} cy={EYE_Y - 2} r={2.2 * (blink ? 0.2 : 1)} fill="#fff" />
                <circle cx={cx + 1.9} cy={EYE_Y + 2.6} r={1.1 * (blink ? 0.2 : 1)} fill="#fff" opacity="0.7" />
              </g>
            ))}
          </g>
        )}
      </>
    )
  }

  function Accessory() {
    switch (face.accessory) {
      case 'zzz':
        return (
          <g fill="var(--snip-ink)" opacity="0.7">
            <fm.text x="20" y="22" fontSize="11" fontWeight="700" animate={motion && !reducedMotion ? { opacity: [0.25, 0.85, 0.25], y: [22, 17, 22] } : {}} transition={{ duration: 2.6, repeat: Infinity }}>z</fm.text>
            <fm.text x="12" y="13" fontSize="8" fontWeight="700" animate={motion && !reducedMotion ? { opacity: [0.1, 0.6, 0.1] } : {}} transition={{ duration: 2.6, repeat: Infinity, delay: 0.6 }}>z</fm.text>
          </g>
        )
      case 'think':
        return (
          <g fill="var(--snip-ink)" opacity="0.6">
            <fm.circle cx="22" cy="24" r="1.8" animate={motion && !reducedMotion ? { opacity: [0.2, 0.8, 0.2] } : {}} transition={{ duration: 1.6, repeat: Infinity }} />
            <fm.circle cx="16" cy="18" r="2.3" animate={motion && !reducedMotion ? { opacity: [0.2, 0.8, 0.2] } : {}} transition={{ duration: 1.6, repeat: Infinity, delay: 0.25 }} />
            <fm.circle cx="9" cy="11" r="2.8" animate={motion && !reducedMotion ? { opacity: [0.2, 0.8, 0.2] } : {}} transition={{ duration: 1.6, repeat: Infinity, delay: 0.5 }} />
          </g>
        )
      case 'magnifier':
        return (
          <fm.g
            style={{ transformOrigin: '22px 20px' }}
            animate={motion && !reducedMotion ? { rotate: [0, -8, 8, 0] } : {}}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          >
            <circle cx="22" cy="20" r="8" fill="rgba(255,255,255,0.4)" stroke="var(--snip-ink)" strokeWidth="2.4" />
            <line x1="28" y1="26" x2="34" y2="32" stroke="var(--snip-ink)" strokeWidth="3" strokeLinecap="round" />
          </fm.g>
        )
      case 'party':
        return (
          <g>
            <path d="M50,11 L42,29 L58,29 Z" fill="var(--snip-ink)" opacity="0.9" />
            <circle cx="50" cy="11" r="3" fill="var(--snip-blush)" />
          </g>
        )
      case 'nightcap':
        return (
          <g>
            <path d="M30,22 Q40,-4 64,13 Q52,19 46,23 Z" fill="var(--snip-page-back)" />
            <circle cx="64" cy="13" r="4" fill="var(--snip-eye)" />
          </g>
        )
      case 'sweat':
        return (
          <fm.path
            d="M78,28 q5,7 0,11 q-5,-4 0,-11"
            fill="#7cc4ff"
            animate={motion && !reducedMotion ? { y: [0, 3, 0], opacity: [0.9, 0.6, 0.9] } : {}}
            transition={{ duration: 1.6, repeat: Infinity }}
          />
        )
      case 'sparkle':
        return null
      default:
        return null
    }
  }

  const showParticles = face.accessory === 'sparkle' && motion && !reducedMotion
  const lean = travelDir * 8
  const blushOpacity = face.blush ?? 0
  const pct = progress === null ? 0 : Math.max(0, Math.min(1, progress))

  return (
    <svg
      ref={svgRef}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-hidden="true"
      focusable="false"
      className="mascot-svg"
    >
      <defs>
        <linearGradient id={gradientId} x1="18%" y1="4%" x2="86%" y2="96%">
          <stop offset="0%" stopColor="var(--snip-body-light)" />
          <stop offset="100%" stopColor="var(--snip-body-dark)" />
        </linearGradient>
        <linearGradient id={foldId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--snip-page-back)" />
          <stop offset="100%" stopColor="var(--snip-body-light)" />
        </linearGradient>
      </defs>

      <fm.g animate={{ y: bob }} transition={{ type: 'spring', stiffness: 200, damping: 20 }}>
        {showParticles && (
          <g>
            {[
              { x: 16, y: 28, c: '#B59DFF', d: 0 },
              { x: 86, y: 34, c: '#6FE0A8', d: 0.08 },
              { x: 24, y: 12, c: '#F6D46B', d: 0.16 },
              { x: 78, y: 14, c: '#FFAA70', d: 0.24 },
              { x: 8, y: 52, c: '#6FE0A8', d: 0.12 },
              { x: 92, y: 56, c: '#B59DFF', d: 0.2 },
            ].map((p, i) => (
              <fm.rect
                key={i}
                x={p.x}
                y={p.y}
                width={5}
                height={5}
                rx={1.4}
                fill={p.c}
                initial={{ opacity: 0, y: p.y, rotate: 0 }}
                animate={{ opacity: [0, 1, 0], y: [p.y, p.y - 16], rotate: 180 }}
                transition={{ duration: 1.1, delay: p.d, ease: 'easeOut' }}
              />
            ))}
          </g>
        )}

        {/* Grounding shadow */}
        <fm.ellipse
          cx="50"
          cy="89"
          rx="19"
          ry="4"
          fill="rgba(0,0,0,0.2)"
          style={{ transformOrigin: '50px 89px' }}
          animate={
            reducedMotion
              ? { opacity: 0.18 }
              : animation === 'jump' || animation === 'bounce'
                ? { scaleX: 0.72, opacity: 0.12 }
                : { scaleX: 1, opacity: 0.2 }
          }
          transition={{ duration: 0.4 }}
        />

        {/* Progress ring (tied to real progress) */}
        {working && (
          <path
            d={RING_PATH}
            fill="none"
            stroke="var(--border-color)"
            strokeWidth="3"
            opacity="0.5"
            pathLength={100}
          />
        )}
        {working && (
          <fm.path
            d={RING_PATH}
            fill="none"
            stroke="var(--color-accent)"
            strokeWidth="3"
            strokeLinecap="round"
            pathLength={100}
            style={{ rotate: -90, transformOrigin: '50px 48px' }}
            initial={false}
            animate={{ strokeDasharray: '100 100', strokeDashoffset: 100 - (progress === null ? 0 : pct * 100) }}
            transition={progress === null ? { duration: 1.1, repeat: Infinity, ease: 'linear' } : { duration: 0.3 }}
          />
        )}

        <fm.g
          style={{ transformOrigin: '50px 50px' }}
          animate={{
            rotate: lean,
            scaleY: landing ? 0.86 : shy ? 0.95 : 1,
            scaleX: landing ? 1.14 : shy ? 1.03 : 1,
          }}
          transition={{ type: 'spring', stiffness: 180, damping: 16 }}
        >
          <fm.g style={{ transformOrigin: '50px 60px' }} {...bodyAnimation(animation, reducedMotion, motion)}>
            {/* Feet sit behind the page and squash with it. */}
            <ellipse cx="37" cy="84" rx="7.5" ry="5.4" fill="var(--snip-body-dark)" />
            <ellipse cx="63" cy="84" rx="7.5" ry="5.4" fill="var(--snip-body-dark)" />
            {/* The page itself */}
            <path d={BODY_PATH} fill={`url(#${gradientId})`} />
            <path d={FOLD_PATH} fill={`url(#${foldId})`} />
            <path d="M64,11 L64,29" stroke="var(--snip-body-dark)" strokeWidth="1.6" opacity="0.35" />
            {/* Soft sheen along the top edge — a highlight, not a smudge. */}
            <path
              d="M30,17 Q40,13 54,13"
              fill="none"
              stroke="var(--snip-gloss)"
              strokeWidth="3"
              strokeLinecap="round"
              opacity="0.5"
            />
            <ellipse cx="27" cy="61" rx="5.4" ry="3.4" fill="var(--snip-blush)" opacity={blushOpacity} />
            <ellipse cx="73" cy="61" rx="5.4" ry="3.4" fill="var(--snip-blush)" opacity={blushOpacity} />
            {renderEyes()}
            <path
              d={face.mouth}
              fill={face.mouthFilled ? 'var(--snip-ink)' : 'none'}
              stroke={face.mouthFilled ? 'none' : 'var(--snip-ink)'}
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Accessory />
          </fm.g>
        </fm.g>

        {/* Landing dust puff */}
        {landing && !reducedMotion && (
          <g>
            {[-14, 0, 14].map((dx, i) => (
              <fm.circle
                key={i}
                cx={50 + dx}
                cy={87}
                r={4}
                fill="var(--snip-body-dark)"
                initial={{ opacity: 0.5, scale: 0.4 }}
                animate={{ opacity: 0, scale: 1.6, y: -4 }}
                transition={{ duration: 0.5, delay: i * 0.04, ease: 'easeOut' }}
              />
            ))}
          </g>
        )}
      </fm.g>
    </svg>
  )
}
