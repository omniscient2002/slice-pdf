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
  blush?: boolean
  accessory?: Accessory
}

const LEFT_EYE = 37
const RIGHT_EYE = 63
const EYE_Y = 47
const EYE_RX = 11
const EYE_RY = 12.5
const PUPIL_R = 5.4
const MAX_LOOK = 3.8
const RING_R = 43
const RING_C = 2 * Math.PI * RING_R

const FACE: Record<Emotion, Face> = {
  idle: { eyes: 'open', pupilX: 0, pupilY: 0, mouth: 'M43,71 Q50,77 57,71' },
  happy: { eyes: 'happy', pupilX: 0, pupilY: 0, mouth: 'M41,69 Q50,80 59,69', blush: true },
  excited: { eyes: 'open', pupilX: 0, pupilY: -1, mouth: 'M41,68 Q50,83 59,68', mouthFilled: true, blush: true },
  curious: { eyes: 'open', pupilX: 2.5, pupilY: -1.5, mouth: 'M45,72 q5,3 10,-1' },
  thinking: { eyes: 'open', pupilX: 2.5, pupilY: -2.5, mouth: 'M45,73 q5,-2 10,1', accessory: 'magnifier' },
  confused: { eyes: 'open', pupilX: -2.5, pupilY: 0, mouth: 'M43,73 q3.5,-3 7,0 q3.5,3 7,0' },
  surprised: { eyes: 'open', pupilX: 0, pupilY: -1, mouth: 'M50,68 m-4,0 a4,5 0 1,0 8,0 a4,5 0 1,0 -8,0', mouthFilled: true },
  celebrating: { eyes: 'happy', pupilX: 0, pupilY: 0, mouth: 'M40,68 Q50,82 60,68', mouthFilled: true, blush: true, accessory: 'party' },
  sleepy: { eyes: 'sleepy', pupilX: 0, pupilY: 0, mouth: 'M46,73 q4,2 8,0', accessory: 'nightcap' },
  worried: { eyes: 'open', pupilX: -1.5, pupilY: 2.5, mouth: 'M43,75 Q50,69 57,75', accessory: 'sweat' },
  working: { eyes: 'open', pupilX: 0, pupilY: 2, mouth: 'M45,72 L55,72' },
  loading: { eyes: 'open', pupilX: 0, pupilY: 2, mouth: 'M45,72 L55,72' },
  success: { eyes: 'happy', pupilX: 0, pupilY: 0, mouth: 'M42,70 Q50,79 58,70', blush: true, accessory: 'sparkle' },
  error: { eyes: 'open', pupilX: -1, pupilY: 2, mouth: 'M43,75 Q50,70 57,75', accessory: 'sweat' },
  welcoming: { eyes: 'happy', pupilX: 0, pupilY: 0, mouth: 'M41,69 Q50,80 59,69', blush: true },
  encouraging: { eyes: 'happy', pupilX: 0, pupilY: 0, mouth: 'M42,70 Q50,79 58,70' },
  waving: { eyes: 'happy', pupilX: 0, pupilY: 0, mouth: 'M41,69 Q50,80 59,69', blush: true },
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
      return { animate: { rotate: [-4, 4, -4] }, transition: { duration: 3.2, repeat: Infinity, ease: 'easeInOut' as const } }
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
  const gradientId = useId().replace(/[:]/g, '')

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
      return <circle cx={cx} cy={EYE_Y} r={10} fill="var(--snip-ball-dark)" opacity="0.92" />
    }
    const happy = face.eyes === 'happy' || (face.eyes === 'wink' && cx === LEFT_EYE)
    if (happy) {
      return (
        <path
          d={`M${cx - 9},${EYE_Y + 2} Q${cx},${EYE_Y - 8} ${cx + 9},${EYE_Y + 2}`}
          fill="none"
          stroke="var(--snip-ink)"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      )
    }
    if (face.eyes === 'closed' || face.eyes === 'sleepy') {
      const d = face.eyes === 'sleepy'
        ? `M${cx - 8},${EYE_Y} Q${cx},${EYE_Y + 4} ${cx + 8},${EYE_Y}`
        : `M${cx - 8},${EYE_Y} L${cx + 8},${EYE_Y}`
      return <path d={d} fill="none" stroke="var(--snip-ink)" strokeWidth="3" strokeLinecap="round" />
    }
    return <ellipse cx={cx} cy={EYE_Y} rx={EYE_RX} ry={EYE_RY * eyeOpenScale} fill="var(--snip-eye)" />
  }

  function renderEyes() {
    return (
      <>
        <EyeBack cx={LEFT_EYE} />
        <EyeBack cx={RIGHT_EYE} />
        {(face.eyes === 'open' || face.eyes === 'wink') && !covering && (
          <g ref={pupilRef}>
            {[LEFT_EYE, RIGHT_EYE].filter(isOpenEye).map((cx) => (
              <g key={cx}>
                <circle cx={cx} cy={EYE_Y} r={PUPIL_R * (blink ? 0.2 : 1)} fill="var(--snip-ink)" />
                <circle cx={cx - 1.6} cy={EYE_Y - 1.8} r={1.7 * (blink ? 0.2 : 1)} fill="#fff" opacity="0.9" />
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
          <g fill="var(--snip-ink)" opacity="0.75">
            <fm.text x="74" y="26" fontSize="10" fontWeight="700" animate={motion && !reducedMotion ? { opacity: [0.2, 0.85, 0.2], y: [26, 22, 26] } : {}} transition={{ duration: 2.6, repeat: Infinity }}>z</fm.text>
            <fm.text x="82" y="18" fontSize="7" fontWeight="700" animate={motion && !reducedMotion ? { opacity: [0.1, 0.6, 0.1] } : {}} transition={{ duration: 2.6, repeat: Infinity, delay: 0.6 }}>z</fm.text>
          </g>
        )
      case 'think':
        return (
          <g fill="var(--snip-ink)" opacity="0.65">
            <fm.circle cx="76" cy="28" r="1.8" animate={motion && !reducedMotion ? { opacity: [0.2, 0.8, 0.2] } : {}} transition={{ duration: 1.6, repeat: Infinity }} />
            <fm.circle cx="82" cy="22" r="2.3" animate={motion && !reducedMotion ? { opacity: [0.2, 0.8, 0.2] } : {}} transition={{ duration: 1.6, repeat: Infinity, delay: 0.25 }} />
            <fm.circle cx="89" cy="15" r="2.8" animate={motion && !reducedMotion ? { opacity: [0.2, 0.8, 0.2] } : {}} transition={{ duration: 1.6, repeat: Infinity, delay: 0.5 }} />
          </g>
        )
      case 'magnifier':
        return (
          <fm.g
            style={{ transformOrigin: '74px 26px' }}
            animate={motion && !reducedMotion ? { rotate: [0, -8, 8, 0] } : {}}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          >
            <circle cx="74" cy="26" r="8" fill="rgba(255,255,255,0.35)" stroke="var(--snip-ink)" strokeWidth="2.4" />
            <line x1="80" y1="32" x2="86" y2="38" stroke="var(--snip-ink)" strokeWidth="3" strokeLinecap="round" />
          </fm.g>
        )
      case 'party':
        return (
          <g>
            <path d="M50,4 L42,22 L58,22 Z" fill="var(--snip-ball-dark)" />
            <circle cx="50" cy="4" r="3" fill="var(--snip-blush)" />
          </g>
        )
      case 'nightcap':
        return (
          <g>
            <path d="M32,24 Q44,-2 68,16 Q58,20 50,24 Z" fill="var(--snip-ball-dark)" />
            <circle cx="68" cy="16" r="4" fill="var(--snip-eye)" />
          </g>
        )
      case 'sweat':
        return (
          <fm.path
            d="M72,24 q5,7 0,11 q-5,-4 0,-11"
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
        <radialGradient id={gradientId} cx="34%" cy="28%" r="80%">
          <stop offset="0%" stopColor="var(--snip-ball-light)" />
          <stop offset="100%" stopColor="var(--snip-ball-dark)" />
        </radialGradient>
      </defs>

      <fm.g animate={{ y: bob }} transition={{ type: 'spring', stiffness: 200, damping: 20 }}>
        {showParticles && (
          <g>
            {[
              { x: 20, y: 30, c: '#B59DFF', d: 0 },
              { x: 80, y: 24, c: '#6FE0A8', d: 0.08 },
              { x: 28, y: 16, c: '#F6D46B', d: 0.16 },
              { x: 72, y: 14, c: '#FFAA70', d: 0.24 },
              { x: 12, y: 54, c: '#6FE0A8', d: 0.12 },
              { x: 90, y: 52, c: '#B59DFF', d: 0.2 },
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
          cy="92"
          rx="20"
          ry="4.5"
          fill="rgba(0,0,0,0.22)"
          style={{ transformOrigin: '50px 92px' }}
          animate={
            reducedMotion
              ? { opacity: 0.2 }
              : animation === 'jump' || animation === 'bounce'
                ? { scaleX: 0.72, opacity: 0.14 }
                : { scaleX: 1, opacity: 0.2 }
          }
          transition={{ duration: 0.4 }}
        />

        {/* Progress ring (tied to real progress) */}
        {working && (
          <fm.g
            style={{ transformOrigin: '50px 52px', rotate: -90 }}
            animate={progress === null && motion && !reducedMotion ? { rotate: [0, 360] } : {}}
            transition={progress === null ? { duration: 1.2, repeat: Infinity, ease: 'linear' } : undefined}
          >
            <circle cx="50" cy="52" r={RING_R} fill="none" stroke="var(--border-color)" strokeWidth="3" opacity="0.5" />
            <circle
              cx="50"
              cy="52"
              r={RING_R}
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={RING_C}
              strokeDashoffset={progress === null ? RING_C * 0.75 : RING_C * (1 - Math.max(0, Math.min(1, progress)))}
            />
          </fm.g>
        )}

        <fm.g
          style={{ transformOrigin: '50px 52px' }}
          animate={{
            rotate: lean,
            scaleY: landing ? 0.86 : shy ? 0.95 : 1,
            scaleX: landing ? 1.14 : shy ? 1.03 : 1,
          }}
          transition={{ type: 'spring', stiffness: 180, damping: 16 }}
        >
          <fm.g style={{ transformOrigin: '50px 52px' }} {...bodyAnimation(animation, reducedMotion, motion)}>
            <circle cx="50" cy="52" r="36" fill={`url(#${gradientId})`} />
            <ellipse cx="37" cy="35" rx="11" ry="7" fill="var(--snip-gloss)" opacity="0.55" />
            <ellipse cx="26" cy="61" rx="4.6" ry="2.9" fill="var(--snip-blush)" opacity={face.blush ? 0.8 : 0} />
            <ellipse cx="74" cy="61" rx="4.6" ry="2.9" fill="var(--snip-blush)" opacity={face.blush ? 0.8 : 0} />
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
                cy={90}
                r={4}
                fill="var(--snip-ball-dark)"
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
