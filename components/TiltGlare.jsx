import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'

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

// Tilt + glare — a photo card that turns toward the pointer in real 3D. The tilt is two springs (rotateX / rotateY);
// a soft glare slides across the face opposite the tilt, the shadow shifts the other way, and the caption floats on
// its own depth layer. Leave and it settles flat with one small overshoot. One rAF loop with dt.

// ── Phation Soft · material tokens ──
const S = {
  card: 'var(--demo-card, #ffffff)', tray: 'var(--demo-tray, #ececee)', well: 'var(--demo-well, #f4f4f5)',
  ink: 'var(--demo-ink, #161618)', ink2: 'var(--demo-ink2, #66666d)', ink3: 'var(--demo-ink3, #b9b9bf)', line: 'var(--demo-line, rgba(0,0,0,.06))',
  shCard: 'var(--demo-sh-card, 0 0 0 1px rgba(0,0,0,.04), 0 1px 2px rgba(0,0,0,.04), 0 12px 28px -10px rgba(0,0,0,.14))',
  shFloat: 'var(--demo-sh-float, 0 0 0 1px rgba(0,0,0,.04), 0 2px 4px rgba(0,0,0,.05), 0 28px 56px -18px rgba(0,0,0,.28))',
  key: 'var(--demo-well, #f2f2f3)', pill: 'var(--demo-pill, #161618)',
  font: 'Inter, "SF Pro Text", system-ui, sans-serif',
}
const tint = (hex, amt = 14) => `color-mix(in srgb, ${hex} ${amt}%, var(--demo-card, #fff))`
// ── physics kit (§11 Rule 1): springs stepped at 240 Hz inside one rAF loop with clamped dt ──
const stepSpring = (s, k, c, m, dt) => { for (let t = dt; t > 1e-6; t -= 1 / 240) { const h = Math.min(t, 1 / 240); s.v += ((-k * (s.x - s.t) - c * s.v) / m) * h; s.x += s.v * h } }
const sp = (x = 0) => ({ x, v: 0, t: x })
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const ease3 = k => 1 - Math.pow(1 - clamp(k), 3)
function useFrame(fn, deps = []) { // fn(dt, now) every frame; writes go straight to the DOM, React never re-renders for motion
  const f = useRef(fn); f.current = fn
  useEffect(() => { let raf = 0, last = performance.now(); const tick = now => { raf = requestAnimationFrame(tick); const dt = Math.min(0.05, (now - last) / 1000); last = now; f.current(dt, now) }; raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf) }, deps) // eslint-disable-line react-hooks/exhaustive-deps
}
function makePress() { // press = scale .97 on a spring (k600 c30); call .step(dt) in the frame loop
  const m = new Map()
  return { on: to => e => { let p = m.get(e.currentTarget); if (!p) m.set(e.currentTarget, p = sp(1)); p.t = to },
    step: dt => { for (const [n, p] of m) { stepSpring(p, 600, 30, 1, dt); n.style.transform = `scale(${p.x.toFixed(4)})`; if (p.t === 1 && Math.abs(p.x - 1) < 1e-4) { n.style.transform = ''; m.delete(n) } } } }
}
const pressProps = P => ({ onPointerDown: P.on(0.97), onPointerUp: P.on(1), onPointerLeave: P.on(1) })
// layout position of a node inside a positioned root, in the root's CSS px (stage scale and transforms don't skew it)
const offIn = (n, root) => { let x = 0, y = 0; while (n && n !== root) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent } return [x, y] }

export const MOTION = {
  tilt: 14,                      // ° at the card's edge
  follow: 220, followDamping: 18, // tilt springs
  glare: 100,                    // % glare strength
  depth: 40,                     // px the caption floats
}
export const params = {
  tilt: { type: 'num', label: 'Max tilt', value: MOTION.tilt, min: 0, max: 30, unit: '°', group: 'Tilt' },
  follow: { type: 'num', label: 'Tilt stiffness', value: MOTION.follow, min: 60, max: 700, step: 10, group: 'Tilt' },
  followDamping: { type: 'num', label: 'Tilt damping', value: MOTION.followDamping, min: 6, max: 50, step: 1, group: 'Tilt' },
  glare: { type: 'num', label: 'Glare', value: MOTION.glare, min: 0, max: 200, unit: '%', group: 'Light' },
  depth: { type: 'num', label: 'Caption depth', value: MOTION.depth, min: 0, max: 100, unit: ' px', group: 'Depth' },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

const CW = 260, CH = 340

export default function TiltGlare({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion()
  const live = useRef(m); live.current = m
  const el = useRef({}), ref = k => n => { el.current[k] = n }
  const st = useRef({ rx: sp(0), ry: sp(0), gx: sp(0.5), gy: sp(0.3), on: sp(0), entered: false })

  const move = e => {
    const s = st.current, v = live.current, r = el.current.card.getBoundingClientRect()
    const px = clamp((e.clientX - r.left) / r.width), py = clamp((e.clientY - r.top) / r.height)
    s.ry.t = (px - 0.5) * 2 * v.tilt; s.rx.t = -(py - 0.5) * 2 * v.tilt; s.gx.t = 1 - px; s.gy.t = 1 - py; s.on.t = 1
    if (!s.entered) { s.entered = true; cue(el.current.root, 'tick', { ...v, volume: 25 }) }
  }
  const leave = () => { const s = st.current; s.rx.t = s.ry.t = 0; s.on.t = 0; s.gx.t = 0.5; s.gy.t = 0.3; s.entered = false }

  useFrame(dt => {
    const s = st.current, v = live.current, E = el.current
    for (const q of [s.rx, s.ry, s.gx, s.gy]) { if (still) { q.x = q.t; q.v = 0 } else stepSpring(q, v.follow, v.followDamping, 1, dt) }
    if (still) s.on.x = s.on.t; else stepSpring(s.on, 200, 26, 1, dt)
    const o = clamp(s.on.x)
    E.card.style.transform = `rotateX(${s.rx.x.toFixed(2)}deg) rotateY(${s.ry.x.toFixed(2)}deg) scale(${(1 + 0.03 * o).toFixed(4)})`
    E.card.style.boxShadow = `${(-s.ry.x * 1.2).toFixed(1)}px ${(18 + s.rx.x * 1.2).toFixed(1)}px 40px -16px rgba(0,0,0,${(0.28 + 0.12 * o).toFixed(3)}), 0 0 0 1px rgba(0,0,0,.04)`
    E.glare.style.background = `radial-gradient(70% 55% at ${(s.gx.x * 100).toFixed(1)}% ${(s.gy.x * 100).toFixed(1)}%, rgba(255,255,255,${(0.42 * o * v.glare / 100).toFixed(3)}), transparent 70%)`
    E.cap.style.transform = `translateZ(${(v.depth * o).toFixed(1)}px)`
  })

  return (
    <div ref={ref('root')} onPointerMove={move} onPointerLeave={leave} style={{ width: CW + 120, height: CH + 80, display: 'grid', placeItems: 'center', perspective: 900, fontFamily: S.font }}>
      <div ref={ref('card')} style={{ position: 'relative', width: CW, height: CH, borderRadius: 22, transformStyle: 'preserve-3d', willChange: 'transform' }}>
        {/* clipping lives on an inner layer: overflow on the 3D card itself would flatten the caption's depth */}
        <div style={{ position: 'absolute', inset: 0, borderRadius: 22, overflow: 'hidden', background: '#222' }}>
          <img src="/img/gal/gal-04.webp" alt="" draggable="false" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
          <span ref={ref('glare')} aria-hidden="true" style={{ position: 'absolute', inset: 0, mixBlendMode: 'overlay', pointerEvents: 'none' }} />
        </div>
        <div ref={ref('cap')} style={{ position: 'absolute', left: 16, right: 16, bottom: 16, padding: 16, borderRadius: 16, background: 'rgba(22,22,24,.55)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', color: '#fff', lineHeight: 1.2, willChange: 'transform' }}>
          <div style={{ fontSize: 15, fontWeight: 600 }}>Morning study</div>
          <div style={{ fontSize: 13, opacity: 0.75, marginTop: 4 }}>Print · 40 × 50 cm</div>
        </div>
      </div>
    </div>
  )
}
