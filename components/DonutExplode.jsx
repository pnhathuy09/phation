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

// Donut explode — a donut of spending by category. Hover or tap a slice and it slides out along its own middle angle
// and thickens a little while the others step back in tone; the centre figure crossfades to that slice's amount and
// share. Each slice's offset and weight are springs. One rAF loop with dt.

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
// one colour per category (Huy 2026-12-04), tuned to read on light and dark cards

export const MOTION = {
  out: 10,                        // px a slice slides out
  stiffness: 420, damping: 26,
}
export const params = {
  out: { type: 'num', label: 'Explode distance', value: MOTION.out, min: 0, max: 30, unit: ' px', group: 'Slice' },
  stiffness: { type: 'num', label: 'Stiffness', value: MOTION.stiffness, min: 120, max: 900, step: 10, group: 'Slice' },
  damping: { type: 'num', label: 'Damping', value: MOTION.damping, min: 8, max: 60, step: 1, group: 'Slice' },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

const CATS = [['Rent', 1450, '#2F5BEA'], ['Food', 620, '#F97316'], ['Travel', 410, '#10B981'], ['Other', 280, '#A855F7']]
const TOTAL = CATS.reduce((a, c) => a + c[1], 0), D = 200, R = 70, SW = 26
const money = v => `$${v.toLocaleString('en-US')}`
const arc = (a0, a1, r) => { const p = a => [D / 2 + Math.cos(a) * r, D / 2 + Math.sin(a) * r]; const [x0, y0] = p(a0), [x1, y1] = p(a1); return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}` }

export default function DonutExplode({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion()
  const live = useRef(m); live.current = m
  const el = useRef({}), ref = k => n => { el.current[k] = n }
  const [hot, setHot] = useState(-1)
  const st = useRef({ k: CATS.map(() => sp(0)), lbl: sp(1) })
  let a = -Math.PI / 2
  const segs = CATS.map(([n, v]) => { const span = (v / TOTAL) * Math.PI * 2, s0 = a + 0.02, s1 = a + span - 0.02, mid = a + span / 2; a += span; return { d: arc(s0, s1, R), mid } })

  const pick = i => { if (i !== hot) cue(el.current.root, 'tick', { ...live.current, volume: 40 }); setHot(i); const l = st.current.lbl; if (i !== hot) { l.x = 0.3; l.v = 0 } l.t = 1 }

  useFrame(dt => {
    const s = st.current, v = live.current, E = el.current
    CATS.forEach((_, i) => {
      const q = s.k[i]; q.t = hot === i ? 1 : 0; if (still) q.x = q.t; else stepSpring(q, v.stiffness, v.damping, 1, dt)
      const k = Math.max(0, q.x), mid = segs[i].mid
      E[`s${i}`].setAttribute('transform', `translate(${(Math.cos(mid) * v.out * k).toFixed(2)} ${(Math.sin(mid) * v.out * k).toFixed(2)})`)
      E[`s${i}`].setAttribute('stroke-width', (SW + 6 * clamp(k)).toFixed(2))
      E[`s${i}`].setAttribute('opacity', hot >= 0 && hot !== i ? '0.35' : '1')
    })
    if (still) s.lbl.x = 1; else stepSpring(s.lbl, 420, 32, 1, dt)
    E.center.style.opacity = clamp(s.lbl.x).toFixed(3); E.center.style.transform = `scale(${(0.94 + 0.06 * clamp(s.lbl.x)).toFixed(4)})`
  })

  const c = hot >= 0 ? CATS[hot] : null
  return (
    <div ref={ref('root')} style={{ width: 320, padding: 20, boxSizing: 'border-box', borderRadius: 22, background: S.card, boxShadow: S.shCard, fontFamily: S.font, color: S.ink }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', lineHeight: 1.2 }}>
        <span style={{ fontSize: 15, fontWeight: 600 }}>November spend</span>
        <span style={{ fontSize: 13, color: S.ink2 }}>4 categories</span>
      </div>
      <div onPointerLeave={() => setHot(-1)} style={{ position: 'relative', width: D, height: D, margin: '12px auto 0' }}>
        <svg width={D} height={D} viewBox={`0 0 ${D} ${D}`} style={{ overflow: 'visible' }}>
          {CATS.map(([n, , tone], i) => <path key={n} ref={ref(`s${i}`)} d={segs[i].d} fill="none" stroke={tone} strokeWidth={SW} role="button" aria-label={`${n} ${money(CATS[i][1])}`} onPointerEnter={() => pick(i)} onClick={() => pick(i)} style={{ cursor: 'pointer' }} />)}
        </svg>
        <div ref={ref('center')} style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center', pointerEvents: 'none' }}>
          <div style={{ lineHeight: 1.2, width: 132 }}>{/* fixed width: swapping the figure never jumps the layout */}
            <div style={{ fontSize: 13, color: S.ink2 }}>{c ? c[0] : 'Total'}</div>
            <div style={{ fontSize: 24, fontWeight: 500, letterSpacing: '-0.02em', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>{money(c ? c[1] : TOTAL)}</div>
            <div style={{ fontSize: 12, color: S.ink2, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>{c ? `${Math.round(c[1] / TOTAL * 100)}% of spend` : 'this month'}</div>
          </div>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 16 }}>
        {CATS.map(([n, v, tone], i) => (
          <button key={n} onPointerEnter={() => pick(i)} onClick={() => pick(i)} style={{ all: 'unset', display: 'flex', alignItems: 'center', gap: 8, height: 36, padding: '0 12px', borderRadius: 10, background: hot === i ? S.well : 'transparent', fontSize: 13, cursor: 'pointer' }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: tone, flex: 'none' }} /><span style={{ flex: 1 }}>{n}</span><span style={{ color: S.ink2, fontVariantNumeric: 'tabular-nums' }}>{money(v)}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
