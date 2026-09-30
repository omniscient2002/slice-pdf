import { useRoute } from '../../hooks/useRoute'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Settings2 } from 'lucide-react'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { usePdfStore } from '../../store'
import { isUiBusy, mascot, mascotConfig, useMascotStore } from '../../mascot'
import type { AnimationKind, Emotion } from '../../mascot/types'
import { Character } from './Character'
import { SpeechBubble } from './SpeechBubble'
import { MascotDebugPanel } from './MascotDebugPanel'

const isPrerender = typeof window !== 'undefined' && Boolean((window as any).__PRERENDER__)

const INTRO_MESSAGE =
  'Hi, I’m Snip. I stay quiet unless I’m useful, and your files never leave this browser.'

type Zone = 'br' | 'bl' | 'mr' | 'ml'
const ROAM_ZONES: Zone[] = ['br', 'bl', 'mr', 'ml']
const isZone = (v: unknown): v is Zone => v === 'br' || v === 'bl' || v === 'mr' || v === 'ml'

function pickRoamZone(current: Zone, isMobile: boolean): Zone {
  const pool = isMobile ? (['br', 'bl'] as Zone[]) : ROAM_ZONES
  const options = pool.filter((z) => z !== current)
  return options[Math.floor(Math.random() * options.length)] ?? 'br'
}

function useViewport() {
  const [vp, setVp] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }))
  useEffect(() => {
    const onResize = () => setVp({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return vp
}

export function Mascot() {
  const enabled = useMascotStore((s) => s.enabled)
  const hints = useMascotStore((s) => s.hints)
  const seenIntro = useMascotStore((s) => s.seenIntro)
  const emotion = useMascotStore((s) => s.emotion)
  const animation = useMascotStore((s) => s.animation)
  const message = useMascotStore((s) => s.message)
  const bubbleVisible = useMascotStore((s) => s.bubbleVisible)
  const working = useMascotStore((s) => s.working)
  const progress = useMascotStore((s) => s.progress)
  const prefMovement = useMascotStore((s) => s.movement)
  const prefReactions = useMascotStore((s) => s.reactions)
  const prefPeekaboo = useMascotStore((s) => s.peekaboo)
  const focusMode = useMascotStore((s) => s.focusMode)
  const setEnabled = useMascotStore((s) => s.setEnabled)
  const setHints = useMascotStore((s) => s.setHints)
  const setMovement = useMascotStore((s) => s.setMovement)
  const setReactions = useMascotStore((s) => s.setReactions)
  const setPeekaboo = useMascotStore((s) => s.setPeekaboo)
  const setFocusMode = useMascotStore((s) => s.setFocusMode)
  const setFavoriteZone = useMascotStore((s) => s.setFavoriteZone)
  const markIntroSeen = useMascotStore((s) => s.markIntroSeen)
  const hideBubble = useMascotStore((s) => s.hideBubble)
  const setEmotion = useMascotStore((s) => s.setEmotion)
  const userPos = useMascotStore((s) => s.position)
  const setUserPos = useMascotStore((s) => s.setPosition)

  const reducedMotion = useReducedMotion()
  const { w: vw, h: vh } = useViewport()
  const isMobile = vw < 480
  const size = isMobile ? 54 : 72
  const dockWidth = size + 28
  const cfg = mascotConfig.movement
  // Position movement across the page is off (movement.enabled = false), so the
  // companion stays put; it is still alive in place (eyes/blink/idle) via
  // mascotConfig.motion, and the user can drag it.
  const canMove = mascotConfig.enabled && cfg.enabled && prefMovement && !focusMode && !reducedMotion
  const canReact = mascotConfig.enabled && cfg.enabled && prefReactions && !focusMode && !reducedMotion
  const canBob = mascotConfig.enabled && cfg.enabled && !focusMode && !reducedMotion && cfg.scrollBob

  const [introVisible, setIntroVisible] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [zone, setZone] = useState<Zone>(() => {
    const fav = useMascotStore.getState().favoriteZone
    return isZone(fav) ? fav : 'br'
  })
  const [zonePos, setZonePos] = useState(() => ({
    x: typeof window !== 'undefined' ? Math.max(12, window.innerWidth - 20 - (window.innerWidth < 480 ? 82 : 100)) : 1100,
    y: typeof window !== 'undefined' ? Math.max(80, window.innerHeight - 92) : 680,
  }))
  const [perch, setPerch] = useState<{ x: number; y: number } | null>(null)
  const [peek, setPeek] = useState<{ x: number; y: number } | null>(null)
  const [travelDir, setTravelDir] = useState(0)
  const [landing, setLanding] = useState(false)
  const [bob, setBob] = useState(0)
  const [covering, setCovering] = useState(false)
  // Drag-to-position (user moves the companion; it then stays there).
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null)
  const dragPosRef = useRef<{ x: number; y: number } | null>(null)
  const dragRef = useRef<{ startX: number; startY: number; originX: number; originY: number; moved: boolean } | null>(null)
  const suppressClickRef = useRef(false)

  // Attention management: Snip should be helpful without being in the way.
  const [hovered, setHovered] = useState(false)
  const [dimmed, setDimmed] = useState(false)
  const [obscured, setObscured] = useState(false)

  const rootRef = useRef<HTMLDivElement>(null)
  const zoneRef = useRef<Zone>(zone)
  zoneRef.current = zone
  const perchTargetRef = useRef<{ el: Element; emotion: Emotion; animation: AnimationKind } | null>(null)
  const landTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const computePos = useCallback((target: Zone) => {
    const margin = isMobile ? 12 : 20
    const headerH = vw >= 768 ? 80 : 0
    const footerRaw = typeof document !== 'undefined'
      ? getComputedStyle(document.documentElement).getPropertyValue('--tool-footer-height')
      : ''
    const footerH = parseFloat(footerRaw) || 0
    const safeTop = headerH + 10
    const safeBottom = Math.max(safeTop + size, vh - footerH - 10)
    const maxX = Math.max(margin, vw - margin - dockWidth)
    const maxY = Math.max(safeTop, safeBottom - size)
    const midY = Math.max(safeTop, Math.min(maxY, (safeTop + safeBottom) / 2 - size / 2))
    switch (target) {
      case 'bl':
        return { x: margin, y: maxY }
      case 'mr':
        return { x: maxX, y: midY }
      case 'ml':
        return { x: margin, y: midY }
      case 'br':
      default:
        return { x: maxX, y: maxY }
    }
  }, [vw, vh, isMobile, size, dockWidth])

  // Keep a dragged position inside the viewport (and clear of the header/footer).
  const clampPos = useCallback((x: number, y: number) => {
    const margin = 8
    const headerH = vw >= 768 ? 80 : 0
    const footerRaw = typeof document !== 'undefined'
      ? getComputedStyle(document.documentElement).getPropertyValue('--tool-footer-height')
      : ''
    const footerH = parseFloat(footerRaw) || 0
    const maxX = Math.max(margin, vw - margin - dockWidth)
    const maxY = Math.max(headerH + margin, vh - footerH - margin - size)
    return {
      x: Math.min(Math.max(margin, x), maxX),
      y: Math.min(Math.max(headerH + margin, y), maxY),
    }
  }, [vw, vh, size, dockWidth])

  // Re-clamp a saved position when the viewport changes.
  useEffect(() => {
    if (!userPos) return
    const clamped = clampPos(userPos.x, userPos.y)
    if (clamped.x !== userPos.x || clamped.y !== userPos.y) setUserPos(clamped)
  }, [vw, vh, userPos, clampPos, setUserPos])

  const onDragStart = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    const origin = dragPosRef.current ?? userPos ?? zonePos
    dragRef.current = { startX: e.clientX, startY: e.clientY, originX: origin.x, originY: origin.y, moved: false }
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  }

  const onDragMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current
    if (!d) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    if (!d.moved && Math.hypot(dx, dy) < 6) return
    d.moved = true
    const next = clampPos(d.originX + dx, d.originY + dy)
    dragPosRef.current = next
    setDragPos(next)
  }

  const onDragEnd = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current
    dragRef.current = null
    ;(e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId)
    if (d?.moved) {
      suppressClickRef.current = true
      const final = dragPosRef.current ?? clampPos(d.originX, d.originY)
      setUserPos(final)
    }
    dragPosRef.current = null
    setDragPos(null)
  }

  useEffect(() => { setZonePos(computePos(zone)) }, [zone, computePos])

  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return
    const observer = new MutationObserver(() => setZonePos(computePos(zoneRef.current)))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] })
    return () => observer.disconnect()
  }, [computePos])

  // Remember the resting corner across sessions.
  useEffect(() => {
    if (cfg.favoriteCorner) setFavoriteZone(zone)
  }, [zone, cfg.favoriteCorner, setFavoriteZone])

  // ?mascot=on / ?mascot=off override.
  useEffect(() => {
    try {
      const param = new URLSearchParams(window.location.search).get('mascot')
      if (param === 'on') setEnabled(true)
      else if (param === 'off') setEnabled(false)
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // First-time introduction.
  useEffect(() => {
    if (!enabled || seenIntro || isPrerender) return
    const timer = setTimeout(() => {
      setIntroVisible(true)
      setEmotion('welcoming', reducedMotion ? 'none' : 'wave')
    }, 700)
    return () => clearTimeout(timer)
  }, [enabled, seenIntro, reducedMotion, setEmotion])

  // Escape closes the menu/bubble.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setMenuOpen(false)
      if (!introVisible) hideBubble()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [hideBubble, introVisible])

  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [menuOpen])

  // Roll + squash + dust on every move.
  const prevPosRef = useRef(zonePos)
  useEffect(() => {
    const pos = peek ?? perch ?? zonePos
    const dx = pos.x - prevPosRef.current.x
    const dy = pos.y - prevPosRef.current.y
    if (Math.abs(dx) < 3 && Math.abs(dy) < 3) return
    prevPosRef.current = pos
    if (reducedMotion) return
    setTravelDir(Math.abs(dx) > 6 ? Math.sign(dx) : 0)
    setLanding(false)
    if (landTimer.current) clearTimeout(landTimer.current)
    landTimer.current = setTimeout(() => {
      setTravelDir(0)
      setLanding(true)
      landTimer.current = setTimeout(() => setLanding(false), 430)
    }, 620)
  }, [peek, perch, zonePos, reducedMotion])

  // Cute: move up to watch while a job runs, drop near the result on a win.
  useEffect(() => {
    if (!canMove) return
    if (working) setZone(isMobile ? 'br' : 'mr')
  }, [working, canMove, isMobile])
  useEffect(() => {
    if (!canMove) return
    if (emotion === 'celebrating' || emotion === 'success') setZone('br')
  }, [emotion, canMove])

  // Idle wandering.
  useEffect(() => {
    if (!canMove || !cfg.roam || working || introVisible || bubbleVisible) return
    const [min, max] = cfg.roamIntervalMs
    let timer: ReturnType<typeof setTimeout>
    const schedule = () => {
      timer = setTimeout(() => {
        if (!isUiBusy()) setZone((prev) => pickRoamZone(prev, isMobile))
        schedule()
      }, min + Math.random() * (max - min))
    }
    schedule()
    return () => clearTimeout(timer)
  }, [canMove, cfg.roam, cfg.roamIntervalMs, working, introVisible, bubbleVisible, isMobile])

  // Drift to the side the user is working on.
  useEffect(() => {
    if (!canMove || !cfg.followCursor) return
    let stopTimer: ReturnType<typeof setTimeout>
    let lastMove = 0
    const onMove = (e: PointerEvent) => {
      clearTimeout(stopTimer)
      stopTimer = setTimeout(() => {
        const now = Date.now()
        if (now - lastMove < cfg.followCooldownMs) return
        if (isUiBusy() || useMascotStore.getState().working) return
        lastMove = now
        setZone(e.clientX < window.innerWidth / 2 ? 'bl' : 'br')
      }, 1400)
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onMove)
      clearTimeout(stopTimer)
    }
  }, [canMove, cfg.followCursor, cfg.followCooldownMs])

  // Perch on hovered targets (tiles, dropzone, process button, level cards).
  const perchOn = useCallback((entry: { el: Element; emotion: Emotion; animation: AnimationKind }) => {
    perchTargetRef.current = entry
    const rect = entry.el.getBoundingClientRect()
    const headerH = vw >= 768 ? 80 : 0
    const x = Math.min(Math.max(8, rect.right - size * 0.7), Math.max(8, vw - dockWidth - 8))
    const y = Math.min(Math.max(headerH + 8, rect.top - size * 0.45), Math.max(headerH + 8, vh - size - 8))
    setPeek(null)
    setPerch({ x, y })
    setEmotion(entry.emotion, reducedMotion ? 'none' : entry.animation)
  }, [vw, vh, size, dockWidth, reducedMotion, setEmotion])

  const perchOff = useCallback(() => {
    if (!perchTargetRef.current) return
    perchTargetRef.current = null
    setPerch(null)
    setEmotion('idle', 'breathe')
  }, [setEmotion])

  useEffect(() => {
    if (!canReact || !cfg.perchOnHover) return
    let enterTimer: ReturnType<typeof setTimeout> | undefined
    let leaveTimer: ReturnType<typeof setTimeout> | undefined
    const findTarget = (target: EventTarget | null) => {
      const el = target as Element | null
      if (!el?.closest) return null
      for (const t of cfg.perchTargets) {
        const match = el.closest(t.selector)
        if (match) return { el: match, emotion: t.emotion, animation: t.animation }
      }
      return null
    }
    const onOver = (e: Event) => {
      const found = findTarget(e.target)
      if (!found) return
      clearTimeout(leaveTimer)
      clearTimeout(enterTimer)
      enterTimer = setTimeout(() => {
        if (!isUiBusy()) perchOn(found)
      }, 160)
    }
    const onOut = (e: Event) => {
      if (!findTarget(e.target)) return
      clearTimeout(enterTimer)
      clearTimeout(leaveTimer)
      leaveTimer = setTimeout(() => perchOff(), 300)
    }
    document.addEventListener('pointerover', onOver)
    document.addEventListener('pointerout', onOut)
    window.addEventListener('blur', perchOff)
    return () => {
      clearTimeout(enterTimer)
      clearTimeout(leaveTimer)
      document.removeEventListener('pointerover', onOver)
      document.removeEventListener('pointerout', onOut)
      window.removeEventListener('blur', perchOff)
    }
  }, [canReact, cfg.perchOnHover, cfg.perchTargets, perchOn, perchOff])

  // Keep the perch glued while scrolling/resizing; release if the target is gone.
  useEffect(() => {
    if (!perch) return
    const follow = () => {
      const target = perchTargetRef.current
      if (!target) return
      if (!target.el.isConnected) { perchOff(); return }
      perchOn(target)
    }
    window.addEventListener('scroll', follow, { passive: true })
    window.addEventListener('resize', follow)
    return () => {
      window.removeEventListener('scroll', follow)
      window.removeEventListener('resize', follow)
    }
  }, [perch, perchOn, perchOff])

  const route = useRoute()
  useEffect(() => { perchOff() }, [route.path, perchOff])

  // Peekaboo from the nearest edge.
  useEffect(() => {
    if (!canMove || !prefPeekaboo || !cfg.peekaboo || working || introVisible || bubbleVisible) return
    const [min, max] = cfg.peekIntervalMs
    let holdTimer: ReturnType<typeof setTimeout>
    let loopTimer: ReturnType<typeof setTimeout>
    const schedule = () => {
      loopTimer = setTimeout(() => {
        if (isUiBusy() || document.hidden) { schedule(); return }
        const side = zonePos.x + dockWidth / 2 < vw / 2 ? 'left' : 'right'
        const off = size * 0.55
        setPeek({ x: side === 'left' ? -off : vw - dockWidth + off, y: zonePos.y })
        setEmotion('curious', reducedMotion ? 'none' : 'tilt')
        holdTimer = setTimeout(() => {
          setPeek(null)
          setEmotion('idle', 'breathe')
          schedule()
        }, 1800)
      }, min + Math.random() * (max - min))
    }
    schedule()
    return () => { clearTimeout(loopTimer); clearTimeout(holdTimer) }
  }, [canMove, prefPeekaboo, cfg.peekaboo, cfg.peekIntervalMs, working, introVisible, bubbleVisible, zonePos, vw, dockWidth, size, reducedMotion, setEmotion])

  // Scroll bob — very subtle, and only reacts to real scrolling.
  useEffect(() => {
    if (!canBob) return
    let last = window.scrollY
    let decay: ReturnType<typeof setTimeout>
    const onScroll = () => {
      const current = window.scrollY
      const delta = current - last
      last = current
      if (Math.abs(delta) < 4) return
      setBob(Math.max(-3, Math.min(3, -delta * 0.15)))
      clearTimeout(decay)
      decay = setTimeout(() => setBob(0), 110)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); clearTimeout(decay) }
  }, [canBob])

  // Type-cover: hide the eyes while a password field is focused.
  useEffect(() => {
    const isPassword = (t: EventTarget | null) => t instanceof HTMLInputElement && t.type === 'password'
    const onFocus = (e: Event) => { if (isPassword(e.target)) setCovering(true) }
    const onBlur = (e: Event) => { if (isPassword(e.target)) setCovering(false) }
    document.addEventListener('focusin', onFocus)
    document.addEventListener('focusout', onBlur)
    return () => {
      document.removeEventListener('focusin', onFocus)
      document.removeEventListener('focusout', onBlur)
    }
  }, [])

  // Quiet presence: after a spell of nothing happening, fade back so the
  // companion stops competing with the page. Any activity brings it back.
  useEffect(() => {
    if (introVisible || bubbleVisible || working || hovered) {
      setDimmed(false)
      return
    }
    const timer = setTimeout(() => setDimmed(true), 9000)
    return () => clearTimeout(timer)
  }, [introVisible, bubbleVisible, working, hovered, emotion])

  // Step aside whenever a modal is open — never cover the thing the user is
  // being asked to act on. Throttled to one check per frame.
  useEffect(() => {
    const hasModal = () =>
      Array.from(document.querySelectorAll('dialog[open], [aria-modal="true"]')).some((el) => {
        if (el.closest('[data-mascot-ignore]')) return false
        const style = window.getComputedStyle(el as HTMLElement)
        return style.display !== 'none' && style.visibility !== 'hidden'
      })
    const sync = () => setObscured(hasModal())
    sync()
    let frame = 0
    const observer = new MutationObserver(() => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        sync()
      })
    })
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open', 'aria-modal', 'hidden'],
    })
    return () => {
      observer.disconnect()
      if (frame) cancelAnimationFrame(frame)
    }
  }, [])

  // Hover perks it up. Only from a truly idle state, so it never fights the
  // controller for the current emotion.
  const onHoverIn = useCallback(() => {
    setHovered(true)
    if (useMascotStore.getState().emotion === 'idle') {
      setEmotion('curious', reducedMotion ? 'none' : 'tilt')
    }
  }, [reducedMotion, setEmotion])

  const onHoverOut = useCallback(() => {
    setHovered(false)
    if (useMascotStore.getState().emotion !== 'curious') return
    setTimeout(() => {
      if (useMascotStore.getState().emotion === 'curious') {
        setEmotion('idle', reducedMotion ? 'none' : 'breathe')
      }
    }, 500)
  }, [reducedMotion, setEmotion])

  // Nap & wake: startle awake if it was asleep.
  useEffect(() => {
    const wake = () => {
      if (useMascotStore.getState().emotion !== 'sleepy') return
      setEmotion('surprised', reducedMotion ? 'none' : 'bounce')
      setTimeout(() => {
        if (useMascotStore.getState().emotion === 'surprised') setEmotion('idle', 'breathe')
      }, 900)
    }
    window.addEventListener('pointerdown', wake, { passive: true })
    window.addEventListener('keydown', wake)
    return () => {
      window.removeEventListener('pointerdown', wake)
      window.removeEventListener('keydown', wake)
    }
  }, [reducedMotion, setEmotion])

  if (!enabled || isPrerender) return null

  const finishIntro = (mute: boolean) => {
    setIntroVisible(false)
    markIntroSeen()
    if (mute) { setEnabled(false); return }
    setEmotion('happy', reducedMotion ? 'none' : 'bounce')
    setTimeout(() => setEmotion('idle', 'breathe'), 1500)
  }

  const basePos = userPos ?? zonePos
  const pos = peek ?? perch ?? dragPos ?? basePos
  const showBubble = introVisible || bubbleVisible
  const bubbleAlign = pos.x + size / 2 < vw / 2 ? 'left' : 'right'
  const bubblePos = pos.y < vh / 2 ? 'below' : 'above'

  return (
    <>
      {mascotConfig.debug && <MascotDebugPanel />}
      <motion.div
        className="mascot-root"
        ref={rootRef}
        data-bubble-align={bubbleAlign}
        data-bubble-pos={bubblePos}
        data-perched={perch || peek ? 'true' : 'false'}
        data-emotion={emotion}
        data-covering={covering ? 'true' : 'false'}
        data-working={working ? 'true' : 'false'}
        data-dim={dimmed ? 'true' : 'false'}
        data-obscured={obscured ? 'true' : 'false'}
        initial={false}
        animate={{ x: pos.x, y: pos.y }}
        transition={dragPos || reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 130, damping: 18, mass: 0.7 }}
      >
        <AnimatePresence mode="wait">
          {showBubble && (
            <SpeechBubble
              key={introVisible ? 'intro' : 'message'}
              reducedMotion={reducedMotion}
              message={introVisible ? INTRO_MESSAGE : (message ?? '')}
              onDismiss={() => (introVisible ? finishIntro(false) : hideBubble())}
              actions={
                introVisible ? (
                  <>
                    <button className="mascot-btn mascot-btn-primary" onClick={() => finishIntro(false)}>Let&apos;s go</button>
                    <button className="mascot-btn" onClick={() => finishIntro(true)}>Mute me</button>
                  </>
                ) : undefined
              }
            />
          )}
        </AnimatePresence>

        <div className="mascot-dock">
          <button
            className="mascot-character"
            onPointerDown={onDragStart}
            onPointerMove={onDragMove}
            onPointerUp={onDragEnd}
            onPointerCancel={onDragEnd}
            onPointerEnter={onHoverIn}
            onPointerLeave={onHoverOut}
            onClick={() => {
              // Ignore the click that ends a drag.
              if (suppressClickRef.current) { suppressClickRef.current = false; return }
              setMenuOpen(false)
              mascot.reactToClick()
            }}
            aria-label={`${mascotConfig.name}, your PDF companion. Click for a reaction, drag to move.`}
            title={`${mascotConfig.name} — click for a reaction, drag to move`}
            style={{ touchAction: 'none', cursor: 'grab' }}
          >
            <Character
              emotion={introVisible ? 'welcoming' : emotion}
              animation={introVisible ? 'wave' : animation}
              reducedMotion={reducedMotion}
              size={72}
              travelDir={mascotConfig.motion ? travelDir : 0}
              landing={mascotConfig.motion ? landing : false}
              bob={bob}
              covering={covering}
              personalSpace={cfg.enabled && cfg.personalSpace}
              working={working}
              progress={progress}
              motion={mascotConfig.motion}
              center={{ x: pos.x + size / 2, y: pos.y + size / 2 }}
            />
          </button>
          <button
            className="mascot-settings"
            aria-label="Companion settings"
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            onClick={() => setMenuOpen((v) => !v)}
          >
            <Settings2 size={13} strokeWidth={2.5} />
          </button>
        </div>

        <AnimatePresence>
          {menuOpen && (
            <div className="mascot-menu" role="menu" aria-label="Companion settings">
              <button role="menuitemcheckbox" aria-checked={prefMovement && !focusMode} onClick={() => setMovement(!prefMovement)}>
                {prefMovement ? 'Movement: on' : 'Movement: off'}
              </button>
              <button role="menuitemcheckbox" aria-checked={prefReactions} onClick={() => setReactions(!prefReactions)}>
                {prefReactions ? 'Reactions: on' : 'Reactions: off'}
              </button>
              <button role="menuitemcheckbox" aria-checked={prefPeekaboo} onClick={() => setPeekaboo(!prefPeekaboo)}>
                {prefPeekaboo ? 'Peekaboo: on' : 'Peekaboo: off'}
              </button>
              <button role="menuitemcheckbox" aria-checked={hints} onClick={() => setHints(!hints)}>
                {hints ? 'Tips: on' : 'Tips: off'}
              </button>
              <button role="menuitemcheckbox" aria-checked={focusMode} onClick={() => setFocusMode(!focusMode)}>
                {focusMode ? 'Focus mode: on' : 'Focus mode: off'}
              </button>
              <button
                role="menuitem"
                onClick={() => { setMenuOpen(false); setEnabled(false) }}
              >
                Mute {mascotConfig.name}
              </button>
            </div>
          )}
        </AnimatePresence>
      </motion.div>
    </>
  )
}
