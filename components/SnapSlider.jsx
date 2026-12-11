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

// Snap slider — drag the thumb and a value bubble rides above it, leaning into the drag with its speed. The ticks
// near the thumb grow as it passes (proximity). Let go and the thumb is pulled onto the nearest tick by a spring that
// keeps the release speed, so a flick carries a little further before it settles. One rAF loop with dt.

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
const ACCENT = '#2F5BEA'

export const MOTION = {
  follow: 520, followDamping: 36, // thumb under the finger
  snap: 380, snapDamping: 26,     // onto the nearest tick
  lean: 100,                      // % bubble tilt with speed
  reach: 2,                       // ticks of proximity growth
}
export const params = {
  follow: { type: 'num', label: 'Follow stiffness', value: MOTION.follow, min: 150, max: 1000, step: 10, group: 'Thumb' },
  snap: { type: 'num', label: 'Snap stiffness', value: MOTION.snap, min: 100, max: 800, step: 10, group: 'Thumb' },
  snapDamping: { type: 'num', label: 'Snap damping', value: MOTION.snapDamping, min: 8, max: 60, step: 1, group: 'Thumb' },
  lean: { type: 'num', label: 'Bubble lean', value: MOTION.lean, min: 0, max: 250, unit: '%', group: 'Bubble' },
  reach: { type: 'num', label: 'Tick reach', value: MOTION.reach, min: 0.5, max: 5, step: 0.5, group: 'Ticks' },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

const TW = 260, N = 11 // 0, 10, … 100
const xOf = v => (v / 100) * TW

export default function SnapSlider({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion()
  const live = useRef(m); live.current = m
  const el = useRef({}), ref = k => n => { el.current[k] = n }
  const st = useRef({ x: sp(xOf(60)), drag: false, ptr: 0, samples: [], last: 6, b: sp(0) })

  const local = e => { const r = el.current.track.getBoundingClientRect(); return clamp((e.clientX - r.left) * TW / r.width, 0, TW) }
  const down = e => { const s = st.current; e.currentTarget.setPointerCapture?.(e.pointerId); s.drag = true; s.ptr = local(e); s.samples = [[performance.now(), s.ptr]]; s.b.t = 1 }
  const move = e => { const s = st.current; if (!s.drag) return; s.ptr = local(e); const now = performance.now(); s.samples.push([now, s.ptr]); while (s.samples.length > 2 && now - s.samples[0][0] > 90) s.samples.shift() }
  const up = () => {
    const s = st.current; if (!s.drag) return; s.drag = false; s.b.t = 0
    const a = s.samples[0], b = s.samples[s.samples.length - 1], vel = b[0] > a[0] ? (b[1] - a[1]) / (b[0] - a[0]) * 1000 : 0
    const proj = clamp(s.x.x + vel * 0.12, 0, TW) // a flick carries a little further
    s.x.t = Math.round(proj / (TW / (N - 1))) * (TW / (N - 1)); s.x.v = vel
    cue(el.current.root, 'tap', live.current)
  }

  useFrame(dt => {
    const s = st.current, v = live.current, E = el.current
    if (s.drag) s.x.t = s.ptr
    if (s.drag) { const a = s.samples[0], b = s.samples[s.samples.length - 1]; s.x.v = b[0] > a[0] ? (b[1] - a[1]) / (b[0] - a[0]) * 1000 : 0; s.x.x = s.x.t } // 1:1 under the finger
    else if (still) { s.x.x = s.x.t; s.x.v = 0 } else stepSpring(s.x, v.snap, v.snapDamping, 1, dt)
    if (still) s.b.x = s.b.t; else stepSpring(s.b, 520, 34, 1, dt)
    const x = clamp(s.x.x, 0, TW), val = Math.round(x / TW * 100)
    const tick = Math.round(x / (TW / (N - 1))); if (tick !== s.last) { s.last = tick; cue(E.root, 'tick', { ...v, volume: (v.volume ?? 60) * 0.5 }) }
    E.thumb.style.transform = `translate3d(${x.toFixed(2)}px,0,0) scale(${(1 + 0.12 * clamp(s.b.x)).toFixed(4)})`
    E.fill.style.transform = `scaleX(${(x / TW).toFixed(4)})`
    const lean = clamp(s.x.v / 1600, -1, 1) * 14 * v.lean / 100
    E.bubble.style.transform = `translate3d(${x.toFixed(2)}px,${((1 - clamp(s.b.x)) * 6).toFixed(2)}px,0) translateX(-50%) rotate(${(-lean).toFixed(2)}deg)`
    E.bubble.style.opacity = (0.35 + 0.65 * clamp(s.b.x)).toFixed(3)
    E.val.textContent = `${val}%`; E.big.textContent = `${val}%`
    for (let i = 0; i < N; i++) { const d = Math.abs(x - i * TW / (N - 1)) / (TW / (N - 1)), g = clamp(1 - d / v.reach); E[`t${i}`].style.transform = `scaleY(${(1 + g * 1.4).toFixed(3)})`; E[`t${i}`].style.background = i * TW / (N - 1) <= x + 0.5 ? ACCENT : 'var(--demo-ink3, #b9b9bf)' }
  })

  return (
    <div ref={ref('root')} style={{ width: 320, padding: 20, boxSizing: 'border-box', borderRadius: 22, background: S.card, boxShadow: S.shCard, fontFamily: S.font, color: S.ink }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', lineHeight: 1.2 }}>
        <span style={{ fontSize: 15, fontWeight: 600 }}>Volume</span>
        <span ref={ref('big')} style={{ fontSize: 13, color: S.ink2, fontVariantNumeric: 'tabular-nums' }}>60%</span>
      </div>
      <div ref={ref('track')} role="slider" aria-label="Volume" aria-valuemin={0} aria-valuemax={100} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        style={{ position: 'relative', width: TW, height: 96, margin: '8px auto 0', touchAction: 'none', cursor: 'ew-resize' }}>
        <div ref={ref('bubble')} style={{ position: 'absolute', left: 0, top: 8, height: 28, padding: '0 12px', borderRadius: 999, display: 'grid', placeItems: 'center', background: S.pill, color: '#fff', fontSize: 13, fontWeight: 500, fontVariantNumeric: 'tabular-nums', transformOrigin: '50% 100%', willChange: 'transform, opacity' }}>
          <span ref={ref('val')}>60%</span>
        </div>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 52, height: 6, borderRadius: 999, background: S.well, overflow: 'hidden' }}>
          <div ref={ref('fill')} style={{ height: '100%', background: ACCENT, transformOrigin: '0 50%', willChange: 'transform' }} />
        </div>
        <div ref={ref('thumb')} style={{ position: 'absolute', left: -12, top: 43, width: 24, height: 24, borderRadius: 999, background: '#fff', boxShadow: '0 0 0 1px rgba(0,0,0,.06), 0 2px 6px rgba(0,0,0,.18)', willChange: 'transform' }} />
        {Array.from({ length: N }, (_, i) => <span key={i} ref={ref(`t${i}`)} style={{ position: 'absolute', left: i * TW / (N - 1) - 1, top: 76, width: 2, height: 6, borderRadius: 1, transformOrigin: '50% 0', willChange: 'transform' }} />)}
      </div>
    </div>
  )
}
