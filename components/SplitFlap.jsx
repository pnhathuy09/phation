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

// Split-flap — a departures board. Change the row and every cell flips through the characters in between until it
// reaches its new one: the top flap falls (rotateX), the next character is revealed underneath, cells start a beat
// apart from left to right and each flip clicks. One rAF loop with dt drives every flap.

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
  flip: 70,      // ms per flap
  stagger: 30,   // ms between cells
  max: 8,        // most flips a cell makes before it lands
}
export const params = {
  flip: { type: 'num', label: 'Flap time', value: MOTION.flip, min: 30, max: 200, step: 5, unit: ' ms', group: 'Flaps' },
  stagger: { type: 'num', label: 'Cell stagger', value: MOTION.stagger, min: 0, max: 120, step: 5, unit: ' ms', group: 'Flaps' },
  max: { type: 'num', label: 'Flips per cell', value: MOTION.max, min: 1, max: 20, step: 1, group: 'Flaps' },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

const ABC = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:'
const ROWS = [['LISBON', '09:40'], ['PORTO', '10:15'], ['SINTRA', '11:05'], ['FARO', '12:30']]
const N = 12, CW = 22, CH = 32
const pad = ([c, t]) => (c.padEnd(6) + ' ' + t).slice(0, N).padEnd(N)

export default function SplitFlap({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion()
  const live = useRef(m); live.current = m
  const el = useRef({}), ref = k => n => { el.current[k] = n }
  const [row, setRow] = useState(0)
  const st = useRef({ cur: [...pad(ROWS[0])], to: [...pad(ROWS[0])], t0: 0, plan: [] })

  const go = () => {
    const s = st.current, n = (row + 1) % ROWS.length, to = [...pad(ROWS[n])], now = performance.now()
    s.plan = to.map((c, i) => { const a = ABC.indexOf(s.cur[i]), b = ABC.indexOf(c); let steps = (b - a + ABC.length) % ABC.length; if (steps > live.current.max) steps = live.current.max; return { from: a, steps, start: now + i * live.current.stagger, target: c } })
    s.to = to; setRow(n); cue(el.current.root, 'tap', live.current)
  }

  useFrame((dt, now) => {
    const s = st.current, v = live.current, E = el.current
    s.plan.forEach((p, i) => {
      if (!p) return
      const t = still ? 1e9 : now - p.start, k = Math.floor(t / v.flip), f = (t % v.flip) / v.flip
      let showTop, showNext, phase
      if (t < 0 || p.steps === 0) { showTop = s.cur[i]; showNext = showTop; phase = 0 }
      else if (k >= p.steps) { s.cur[i] = p.target; s.plan[i] = null; showTop = showNext = p.target; phase = 0; cue(E.root, 'tick', { ...v, volume: 20, gap: 12 }) }
      else { const c0 = k === p.steps - 1 ? null : null; showTop = ABC[(p.from + k) % ABC.length]; showNext = k === p.steps - 1 ? p.target : ABC[(p.from + k + 1) % ABC.length]; phase = f; void c0; if (f < 0.2) cue(E.root, 'tick', { ...v, volume: 12, gap: 25 }) }
      E[`top${i}`].textContent = showTop; E[`bot${i}`].textContent = showNext; E[`flap${i}`].textContent = phase > 0.5 ? showNext : showTop
      // the flap: top half falls to −90°, then the next character's top half lands from 90° to 0
      const ang = phase < 0.5 ? -phase * 180 : 90 - (phase - 0.5) * 180
      E[`flap${i}`].style.visibility = phase > 0 ? 'visible' : 'hidden'; E[`flap${i}`].style.transform = `rotateX(${ang.toFixed(1)}deg)`; E[`flap${i}`].style.transformOrigin = phase < 0.5 ? '50% 100%' : '50% 0%'
      E[`flap${i}`].style.top = phase < 0.5 ? '0px' : `${CH / 2}px`; E[`flap${i}`].style.backgroundPosition = phase < 0.5 ? '0 0' : `0 -${CH / 2}px`
      E[`flapIn${i}`].style.top = phase < 0.5 ? '0px' : `-${CH / 2}px`
    })
  })

  const cell = (i, ch) => (
    <span key={i} data-runs-off="" style={{ position: 'relative', width: CW, height: CH, borderRadius: 5, overflow: 'hidden', background: '#1c1c1f', color: '#F5F5F0', fontSize: 20, fontWeight: 600, fontVariantNumeric: 'tabular-nums', perspective: 200, flex: 'none' }}>
      <span style={{ position: 'absolute', inset: 0, height: CH / 2, overflow: 'hidden' }}><span ref={ref(`top${i}`)} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: CH, lineHeight: `${CH}px`, textAlign: 'center' }}>{ch}</span></span>
      <span style={{ position: 'absolute', left: 0, right: 0, top: CH / 2, height: CH / 2, overflow: 'hidden' }}><span ref={ref(`bot${i}`)} style={{ position: 'absolute', left: 0, right: 0, top: -CH / 2, height: CH, lineHeight: `${CH}px`, textAlign: 'center' }}>{ch}</span></span>
      <span ref={ref(`flap${i}`)} aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: CH / 2, overflow: 'hidden', background: '#1c1c1f', backfaceVisibility: 'hidden', visibility: 'hidden' }}><span ref={ref(`flapIn${i}`)} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: CH, lineHeight: `${CH}px`, textAlign: 'center' }}>{ch}</span></span>
      <span aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, top: CH / 2 - 0.5, height: 1, background: 'rgba(0,0,0,.45)' }} />
    </span>
  )
  const text = pad(ROWS[0])
  return (
    <div ref={ref('root')} style={{ width: N * (CW + 3) + 37, padding: 20, boxSizing: 'border-box', borderRadius: 22, background: '#0f0f11', boxShadow: S.shCard, fontFamily: S.font, color: '#F5F5F0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 600, letterSpacing: '.06em', color: 'rgba(245,245,240,.7)', lineHeight: 1.2 }}><span>DEPARTURES</span><span>TRAIN 4</span></div>
      <div aria-live="polite" aria-label={`${ROWS[row][0]} ${ROWS[row][1]}`} style={{ display: 'flex', gap: 3, marginTop: 12 }}>{[...text].map((c, i) => cell(i, c))}</div>
      <button onClick={go} style={{ all: 'unset', boxSizing: 'border-box', width: '100%', height: 40, marginTop: 16, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'rgba(255,255,255,.1)', color: '#F5F5F0', fontSize: 13, fontWeight: 500, cursor: 'pointer' }}>Next departure</button>
    </div>
  )
}
