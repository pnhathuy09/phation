import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, useMotionValue, useTransform, useMotionValueEvent, useReducedMotion, animate } from 'motion/react'

// ── Sound: tiny Web Audio cues, synthesized in code (no files). A cue only plays right after a real visitor input
// inside this component (auto-played intros stay silent) and never under an element with data-sound="off".
const SND = typeof window === 'undefined' ? null : (window.__cueIn ||= (() => {
  const s = { t: -1e9, el: null, path: null, down: null, last: {} }
  const on = ev => {
    if (!ev.isTrusted) return
    s.t = performance.now()
    const held = ev.type === 'pointermove' && ev.buttons && s.down // a drag keeps belonging to where it started
    if (ev.type === 'pointerdown') s.down = ev.composedPath()
    s.path = held ? s.down : (ev.type === 'pointerup' && s.down) || ev.composedPath(); s.el = s.path[0]
    if (ev.type === 'pointerup') s.down = null
  }
  for (const e of ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'wheel', 'touchstart']) addEventListener(e, on, { capture: true, passive: true })
  return s
})())
function cue(root, kind, { sound = 1, volume = 60, gap = 28, pitch = 1 } = {}) {
  const S = SND, now = performance.now()
  if (!S || !sound || !volume || !root || !(S.path?.includes(root) || root.contains?.(S.el)) || now - S.t > 3000 || root.closest?.('[data-sound="off"]')) return
  if (now - (S.last[kind] || 0) < gap) return; S.last[kind] = now
  const ac = (S.ac ||= new (window.AudioContext || window.webkitAudioContext)()); if (ac.state === 'suspended') ac.resume()
  const t = ac.currentTime, out = ac.createGain(); out.gain.value = (volume / 100) * 0.45; out.connect(ac.destination)
  const tone = (f0, f1, dur, type = 'sine', g = 1, at = 0) => {
    const o = ac.createOscillator(), v = ac.createGain(); o.type = type
    o.frequency.setValueAtTime(f0 * pitch, t + at); o.frequency.exponentialRampToValueAtTime(f1 * pitch, t + at + dur)
    v.gain.setValueAtTime(0.0001, t + at); v.gain.exponentialRampToValueAtTime(g, t + at + 0.005); v.gain.exponentialRampToValueAtTime(0.0001, t + at + dur)
    o.connect(v).connect(out); o.start(t + at); o.stop(t + at + dur + 0.03)
  }
  const air = (dur, f0, f1, g = 1) => { // filtered noise sweep
    const b = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const src = ac.createBufferSource(), bp = ac.createBiquadFilter(), v = ac.createGain(); src.buffer = b; bp.type = 'bandpass'; bp.Q.value = 1.4
    bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f1, t + dur)
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + dur * 0.35); v.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(bp).connect(v).connect(out); src.start(t)
  }
  ;({
    tick: () => tone(2600, 1900, 0.022, 'triangle', 0.3),   // detent, step, letter
    tap: () => tone(640, 520, 0.07, 'sine', 0.6),           // press
    pop: () => tone(900, 460, 0.09, 'sine', 0.7),           // something opens / appears
    thunk: () => tone(170, 85, 0.14, 'sine', 0.9),          // weight, impact
    whoosh: () => air(0.3, 500, 2600, 0.4),                 // big move in
    swish: () => air(0.18, 2200, 800, 0.28),                // quick move / close
    rise: () => tone(300, 780, 0.55, 'sine', 0.3),          // hold / charge
    fall: () => tone(720, 280, 0.32, 'sine', 0.26),         // release / cancel
    chime: () => { tone(1046, 1046, 0.5, 'sine', 0.42); tone(1568, 1568, 0.65, 'sine', 0.28, 0.07) }, // done
    blip: () => tone(1320, 1320, 0.045, 'square', 0.08),    // status, typing
  })[kind]?.()
}

// Swipe cards ("Make friends"): a deck of profile cards you throw right to add, left to skip (Phation Soft).
// The front card follows the finger 1:1 and tilts from a pivot below it, so it swings like a held card. "add" /
// "nah" bloom in with the drag (opacity, scale, focus). Let go past the threshold (or flick) and it is thrown off
// along its own arc with the release velocity; the next card rises on a soft spring and a new one fades in behind.
// The two buttons read the same drag: the add key swells and rings, the skip key warms. Arrow keys work too.
// After an add, a small tooltip springs up from the add key ("<name> added") and leaves on its own.

// ── Phation Soft · material tokens ──
const S = {
  card: 'var(--demo-card, #ffffff)', well: 'var(--demo-well, #f2f2f3)',
  ink: 'var(--demo-ink, #161618)', ink2: 'var(--demo-ink2, #66666d)', ink3: 'var(--demo-ink3, #b9b9bf)',
  pill: 'var(--demo-pill, #161618)', pillInk: '#ffffff',
  shCard: 'var(--demo-sh-card, 0 0 0 1px rgba(0,0,0,.04), 0 1px 2px rgba(0,0,0,.04), 0 12px 28px -10px rgba(0,0,0,.14))',
  font: 'Inter, "SF Pro Text", system-ui, sans-serif',
}
const ACCENT = '#15803d' // the one accent: add, green (white on it 5.0 : 1)
const ICON = {
  adduser: "<path fill-rule=\"evenodd\" clip-rule=\"evenodd\" d=\"M9.87663 15.2062C6.03263 15.2062 2.74963 15.7872 2.74963 18.1152C2.74963 20.4432 6.01263 21.0452 9.87663 21.0452C13.7216 21.0452 17.0036 20.4632 17.0036 18.1362C17.0036 15.8092 13.7416 15.2062 9.87663 15.2062Z\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/> <path fill-rule=\"evenodd\" clip-rule=\"evenodd\" d=\"M9.8766 11.8859C12.3996 11.8859 14.4446 9.84088 14.4446 7.31788C14.4446 4.79488 12.3996 2.74988 9.8766 2.74988C7.3546 2.74988 5.3096 4.79488 5.3096 7.31788C5.3006 9.83188 7.3306 11.8769 9.8456 11.8859H9.8766Z\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/> <path d=\"M19.2037 8.66907V12.6791\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/> <path d=\"M21.2497 10.674H17.1597\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>",
  hide: "<path d=\"M9.76057 14.3668C9.18557 13.7928 8.83557 13.0128 8.83557 12.1378C8.83557 10.3848 10.2476 8.9718 11.9996 8.9718C12.8666 8.9718 13.6646 9.3228 14.2296 9.8968\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/> <path d=\"M15.1047 12.6989C14.8727 13.9889 13.8567 15.0069 12.5677 15.2409\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/> <path d=\"M6.65451 17.4723C5.06751 16.2263 3.72351 14.4063 2.74951 12.1373C3.73351 9.85829 5.08651 8.02829 6.68351 6.77229C8.27051 5.51629 10.1015 4.83429 11.9995 4.83429C13.9085 4.83429 15.7385 5.52629 17.3355 6.79129\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/> <path d=\"M19.4475 8.99078C20.1355 9.90478 20.7405 10.9598 21.2495 12.1368C19.2825 16.6938 15.8065 19.4388 11.9995 19.4388C11.1365 19.4388 10.2855 19.2988 9.46753 19.0258\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/> <path d=\"M19.8868 4.24957L4.11279 20.0236\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>",
  location: "<path fill-rule=\"evenodd\" clip-rule=\"evenodd\" d=\"M14.5 10.5005C14.5 9.11924 13.3808 8 12.0005 8C10.6192 8 9.5 9.11924 9.5 10.5005C9.5 11.8808 10.6192 13 12.0005 13C13.3808 13 14.5 11.8808 14.5 10.5005Z\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/> <path fill-rule=\"evenodd\" clip-rule=\"evenodd\" d=\"M11.9995 21C10.801 21 4.5 15.8984 4.5 10.5633C4.5 6.38664 7.8571 3 11.9995 3C16.1419 3 19.5 6.38664 19.5 10.5633C19.5 15.8984 13.198 21 11.9995 21Z\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>",
}
const Ic = ({ name, size = 20 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICON[name] }} />

// Motion values. Phation Studio exports this object: paste a tuned one over it.
export const MOTION = {
  rise: { type: 'spring', stiffness: 260, damping: 22, mass: 1 }, // next card steps forward
  release: { type: 'spring', stiffness: 500, damping: 30, mass: 1 }, // let go short of the threshold
  tilt: 11, // px of drag per degree of tilt
  threshold: 90, // px past which a release throws the card
  flick: 600, // px/s that throws it regardless of distance
  throw: 700, // ms the thrown card takes to leave
}
export const params = {
  rise: { type: 'spring', label: 'Next card rises', ...MOTION.rise },
  release: { type: 'spring', label: 'Snap back', ...MOTION.release },
  tilt: { type: 'num', label: 'Tilt (px per °)', value: MOTION.tilt, min: 4, max: 30 },
  threshold: { type: 'num', label: 'Throw distance', value: MOTION.threshold, min: 40, max: 160, unit: ' px' },
  flick: { type: 'num', label: 'Flick speed', value: MOTION.flick, min: 200, max: 1500, unit: ' px/s' },
  throw: { type: 'ms', label: 'Throw', value: MOTION.throw, min: 300, max: 1200 },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

const FRIENDS = [
  { name: 'Maya Chen', at: '@mayachen', img: '/img/gal/gal-03.webp', city: 'Singapore', n: '860' },
  { name: 'Linh Nguyen', at: '@linh.ng', img: '/img/gal/gal-01.webp', city: 'Da Lat', n: '1.2k' },
  { name: 'Ana Ruiz', at: '@anaruiz', img: '/img/gal/gal-05.webp', city: 'Lisbon', n: '2.4k' },
  { name: 'Kai Tanaka', at: '@kai.t', img: '/img/gal/gal-07.webp', city: 'Osaka', n: '540' },
]
const DEPTH = [{ scale: 1, y: 0, rotate: 0 }, { scale: 0.94, y: 16, rotate: -3 }, { scale: 0.88, y: 30, rotate: 2 }]
const ENT = [0.16, 1, 0.3, 1]
const clamp01 = v => Math.min(1, Math.max(0, v))
const W = 300, H = 136

function Card({ f, d, m, dx, dy, gone, onDown }) {
  const front = d === 0
  const tilt = useTransform(dx, v => v / m.tilt)
  const yes = useTransform(dx, v => clamp01((v - 14) / 60)), no = useTransform(dx, v => clamp01((-v - 14) / 50))
  const yesS = useTransform(yes, v => 0.7 + 0.3 * v), noS = useTransform(no, v => 0.7 + 0.3 * v)
  const yesB = useTransform(yes, v => `blur(${(1 - v) * 6}px)`), noB = useTransform(no, v => `blur(${(1 - v) * 6}px)`)
  const live = front ? { x: dx, y: dy, rotate: tilt, opacity: gone } : {}
  return (
    <motion.div style={{ position: 'absolute', inset: 0, zIndex: 3 - d, transformOrigin: '50% 100%' }}
      initial={{ opacity: 0, scale: 0.82, y: 44, rotate: 0 }} animate={{ opacity: 1, ...DEPTH[Math.min(d, 2)] }} transition={{ type: 'spring', ...m.rise }}>
      <motion.div onPointerDown={front ? onDown : undefined} aria-hidden={!front}
        style={{ ...live, position: 'absolute', inset: 0, padding: 16, borderRadius: 22, background: S.card, boxShadow: S.shCard, transformOrigin: '50% 160%',
          cursor: front ? 'grab' : 'default', touchAction: 'none', userSelect: 'none', overflow: 'hidden', willChange: 'transform, opacity' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <img src={f.img} alt="" draggable="false" style={{ width: 64, height: 64, borderRadius: 16, objectFit: 'cover', flex: 'none' }} />
          <div style={{ minWidth: 0, lineHeight: 1.2 }}>
            <b style={{ display: 'block', fontSize: 17, fontWeight: 600, letterSpacing: '-.01em' }}>{f.name}</b>
            <span style={{ display: 'block', marginTop: 4, fontSize: 13, color: S.ink2 }}>{f.at}</span>
            <span style={{ display: 'block', marginTop: 8, fontSize: 13, color: S.ink2 }}><b style={{ fontWeight: 600, color: S.ink }}>{f.n}</b> friends</span>
          </div>
        </div>
        <p style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '16px 0 0', fontSize: 13, color: S.ink2 }}><Ic name="location" size={16} />{f.city}</p>
        {front && <>
          <motion.span aria-hidden="true" style={{ position: 'absolute', right: 20, bottom: 12, fontSize: 40, fontWeight: 600, letterSpacing: '-.04em', lineHeight: 1, color: ACCENT, opacity: yes, scale: yesS, filter: yesB, rotate: -8, transformOrigin: '30% 70%', pointerEvents: 'none' }}>add</motion.span>
          <motion.span aria-hidden="true" style={{ position: 'absolute', right: 20, bottom: 12, fontSize: 40, fontWeight: 600, letterSpacing: '-.04em', lineHeight: 1, color: S.ink3, opacity: no, scale: noS, filter: noB, rotate: 8, transformOrigin: '70% 70%', pointerEvents: 'none' }}>nah</motion.span>
        </>}
      </motion.div>
    </motion.div>
  )
}

export default function SwipeCards({ values }) {
  const m = { ...MOTION, ...values }
  const still = useReducedMotion()
  const [i, setI] = useState(0), [toast, setToast] = useState(null)
  const dx = useMotionValue(0), dy = useMotionValue(0), gone = useMotionValue(1)
  const busy = useRef(false), touched = useRef(false), root = useRef(null), drag = useRef(null)
  const deck = [0, 1, 2].map(k => ({ f: FRIENDS[(i + k) % FRIENDS.length], key: i + k }))

  // buttons read the front card's drag
  const addS = useTransform(dx, v => 1 + 0.12 * clamp01(v / m.threshold))
  const addRing = useTransform(dx, v => `0 0 0 ${8 * clamp01(v / m.threshold)}px rgba(21,128,61,.2)`)
  const noS = useTransform(dx, v => 1 + 0.1 * clamp01(-v / (m.threshold * 0.7)))
  const noTint = useTransform(dx, v => clamp01(-v / (m.threshold * 0.7)))
  const [over, setOver] = useState(0) // which side the drag has crossed, for a tick as it crosses
  useMotionValueEvent(dx, 'change', v => { const s = v > m.threshold ? 1 : v < -m.threshold ? -1 : 0; if (s !== over) { setOver(s); if (s) cue(root.current, 'tick', m) } })

  // a new front card starts at rest (runs before paint, so the thrown card never flashes back)
  useLayoutEffect(() => { dx.set(0); dy.set(0); gone.set(1); busy.current = false }, [i])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 2000); return () => clearTimeout(t) }, [toast])

  const fling = (dir, vx = 0, vy = 0) => {
    if (busy.current) return
    busy.current = true
    const who = deck[0].f.name
    cue(root.current, 'swish', m)
    const t = { duration: m.throw / 1000, ease: [0.25, 0.8, 0.35, 1] }
    const tx = dir * (520 + Math.min(400, Math.abs(vx) * 0.2)), ty = dy.get() + vy * 0.18 - 70
    if (still) { setI(n => n + 1); if (dir > 0) setToast({ who, id: Date.now() }); return }
    animate(dx, tx, t); animate(dy, ty, t)
    animate(gone, 0, { duration: m.throw / 1000, ease: [0.4, 0, 1, 1] }).then(() => setI(n => n + 1))
    if (dir > 0) setTimeout(() => { setToast({ who, id: Date.now() }); cue(root.current, 'pop', m) }, m.throw * 0.35)
  }

  const onDown = e => {
    if (busy.current) return
    touched.current = true
    e.currentTarget.setPointerCapture?.(e.pointerId)
    dx.stop(); dy.stop()
    drag.current = { x0: e.clientX - dx.get(), y0: e.clientY - dy.get(), t: performance.now(), x: e.clientX, y: e.clientY, vx: 0, vy: 0 }
    e.currentTarget.style.cursor = 'grabbing'
  }
  useEffect(() => {
    const move = e => {
      const g = drag.current; if (!g) return
      const now = performance.now(), dt = Math.max(1, now - g.t)
      g.vx = g.vx * 0.6 + ((e.clientX - g.x) / dt) * 1000 * 0.4; g.vy = g.vy * 0.6 + ((e.clientY - g.y) / dt) * 1000 * 0.4
      g.t = now; g.x = e.clientX; g.y = e.clientY
      dx.set(e.clientX - g.x0); dy.set((e.clientY - g.y0) * 0.6)
    }
    const up = e => {
      const g = drag.current; if (!g) return
      drag.current = null
      if (e.target?.style) e.target.style.cursor = ''
      const x = dx.get()
      if (Math.abs(x) > m.threshold || (Math.abs(g.vx) > m.flick && Math.sign(g.vx) === Math.sign(x || g.vx))) fling(Math.sign(x || g.vx), g.vx, g.vy)
      else { animate(dx, 0, { type: 'spring', ...m.release, velocity: g.vx }); animate(dy, 0, { type: 'spring', ...m.release, velocity: g.vy }) }
    }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
    return () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up) }
  })

  // intro hint: the front card leans toward "add" and settles back (≤ 1.3 s, then still)
  useEffect(() => {
    if (still || window.__phAuto) return // Auto play acts it out instead
    const t = setTimeout(() => { if (!touched.current) animate(dx, [0, 56, 0], { duration: 1.1, times: [0, 0.45, 1], ease: [[0.45, 0, 0.55, 1], [0.16, 1, 0.3, 1]] }) }, 350)
    return () => clearTimeout(t)
  }, [])

  const key = e => { if (e.key === 'ArrowRight') { e.preventDefault(); fling(1) } if (e.key === 'ArrowLeft') { e.preventDefault(); fling(-1) } }
  const btn = { width: 52, height: 52, border: 0, padding: 0, borderRadius: 999, display: 'grid', placeItems: 'center', cursor: 'pointer', font: 'inherit' }

  return (
    <div ref={root} style={{ position: 'relative', width: W, paddingBottom: 56, fontFamily: S.font, color: S.ink, userSelect: 'none' }}>
      <div tabIndex={0} role="group" aria-roledescription="card deck" aria-label={`${deck[0].f.name}. Arrow right to add, arrow left to skip`} onKeyDown={key}
        style={{ position: 'relative', height: H, outlineOffset: 4, borderRadius: 22 }}>
        <AnimatePresence initial={false}>
          {deck.slice().reverse().map(({ f, key: k }) => {
            const d = k - i
            return <Card key={k} f={f} d={d} m={m} dx={dx} dy={dy} gone={gone} onDown={onDown} />
          })}
        </AnimatePresence>
      </div>
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', gap: 24, marginTop: 48 }}>
        <motion.button aria-label="Skip" onClick={() => fling(-1)} style={{ ...btn, position: 'relative', overflow: 'hidden', background: S.well, color: S.ink2, scale: noS }}>
          <motion.i style={{ position: 'absolute', inset: 0, borderRadius: 999, background: '#ffd6c8', opacity: noTint }} />
          <span style={{ position: 'relative', display: 'grid' }}><Ic name="hide" size={22} /></span>
        </motion.button>
        <motion.button aria-label="Add friend" onClick={() => fling(1)} style={{ ...btn, background: ACCENT, color: '#fff', scale: addS, boxShadow: addRing }}>
          <Ic name="adduser" size={22} />
        </motion.button>
        <div role="status" aria-live="polite" style={{ position: 'absolute', left: '50%', top: '100%', marginLeft: 12 + 26, width: 0, pointerEvents: 'none' }}>
          <AnimatePresence>
            {toast && (
              <motion.div key={toast.id} initial={{ opacity: 0, y: -6, scale: 0.86, filter: 'blur(4px)' }} animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: -4, scale: 0.94, filter: 'blur(2px)', transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } }}
                transition={{ type: 'spring', stiffness: 520, damping: 26 }}
                style={{ position: 'absolute', top: 14, left: 0, x: '-50%', transformOrigin: '50% 0%', display: 'flex', alignItems: 'center', gap: 8, height: 36, padding: '0 14px 0 8px',
                  borderRadius: 999, background: S.pill, color: S.pillInk, fontSize: 14, fontWeight: 500, whiteSpace: 'nowrap', boxShadow: '0 10px 24px -10px rgba(0,0,0,.35)', willChange: 'transform, opacity, filter' }}>
                <i aria-hidden="true" style={{ position: 'absolute', left: '50%', top: -4, width: 10, height: 10, marginLeft: -5, borderRadius: 2, background: S.pill, transform: 'rotate(45deg)' }} />
                <motion.span initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 600, damping: 18, delay: 0.08 }}
                  style={{ position: 'relative', width: 22, height: 22, borderRadius: 999, display: 'grid', placeItems: 'center', background: ACCENT, color: '#fff' }}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                </motion.span>
                <span style={{ position: 'relative' }}>{toast.who} added</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}
