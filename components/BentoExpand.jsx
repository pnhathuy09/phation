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

// Bento expand — a 2 × 2 bento where the tile you hover takes more of the grid. The column split and the row split
// are two springs; every tile is laid out from them, so the neighbours give way together and nothing overlaps. The
// grown tile reveals its second line and its photo eases in closer. One rAF loop with dt.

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
  grow: 64,                       // % of each axis the hovered tile takes
  stiffness: 240, damping: 32,    // split springs (critically damped: tiles never overshoot into each other)
}
export const params = {
  grow: { type: 'num', label: 'Grown share', value: MOTION.grow, min: 50, max: 80, unit: '%', group: 'Layout' },
  stiffness: { type: 'num', label: 'Stiffness', value: MOTION.stiffness, min: 80, max: 700, step: 10, group: 'Spring' },
  damping: { type: 'num', label: 'Damping', value: MOTION.damping, min: 20, max: 60, step: 1, group: 'Spring' },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

const W = 400, H = 340, G = 8
const TILES = [
  { t: 'Live preview', d: 'Every tweak shows up on the stage at once.', img: '/img/gal/gal-05.webp' },
  { t: 'Exports', d: 'MP4 at 60 fps, or the code itself.', img: '/img/gal/gal-09.webp' },
  { t: 'Studio', d: 'Sliders for every spring and curve.', img: '/img/gal/gal-02.webp' },
  { t: 'For agents', d: 'Your AI reads the library over MCP.', img: '/img/gal/gal-11.webp' },
]

export default function BentoExpand({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion()
  const live = useRef(m); live.current = m
  const el = useRef({}), ref = k => n => { el.current[k] = n }
  const [hot, setHot] = useState(-1)
  const st = useRef({ fx: sp(0.5), fy: sp(0.5), open: TILES.map(() => sp(0)) })

  const enter = i => { const s = st.current, g = live.current.grow / 100; s.fx.t = i % 2 === 0 ? g : 1 - g; s.fy.t = i < 2 ? g : 1 - g; if (i !== hot) cue(el.current.root, 'tick', { ...live.current, volume: 30 }); setHot(i) }
  const leave = () => { const s = st.current; s.fx.t = 0.5; s.fy.t = 0.5; setHot(-1) }

  useFrame(dt => {
    const s = st.current, v = live.current, E = el.current
    const g = (q, k, c) => { if (still) { q.x = q.t; q.v = 0 } else stepSpring(q, k, c, 1, dt) }
    g(s.fx, v.stiffness, v.damping); g(s.fy, v.stiffness, v.damping)
    const cw = W - G, ch = H - G, x1 = cw * s.fx.x, y1 = ch * s.fy.x
    const rects = [[0, 0, x1, y1], [x1 + G, 0, cw - x1, y1], [0, y1 + G, x1, ch - y1], [x1 + G, y1 + G, cw - x1, ch - y1]]
    TILES.forEach((_, i) => {
      const [x, y, w, h] = rects[i], n = E[`t${i}`], q = s.open[i]; q.t = hot === i ? 1 : 0; g(q, 300, 35)
      n.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`; n.style.width = `${w.toFixed(2)}px`; n.style.height = `${h.toFixed(2)}px`
      const o = clamp(q.x); E[`d${i}`].style.opacity = o.toFixed(3); E[`d${i}`].style.transform = `translate3d(0,${((1 - o) * 6).toFixed(2)}px,0)`
      E[`i${i}`].style.transform = `scale(${(1.08 - 0.08 * o).toFixed(4)})`
    })
  })

  return (
    <div ref={ref('root')} onPointerLeave={leave} style={{ position: 'relative', width: W, height: H, fontFamily: S.font }}>
      {TILES.map((t, i) => (
        <div key={t.t} ref={ref(`t${i}`)} role="button" tabIndex={0} aria-label={t.t} onPointerEnter={() => enter(i)} onFocus={() => enter(i)} onClick={() => enter(i)}
          style={{ position: 'absolute', left: 0, top: 0, borderRadius: 18, overflow: 'hidden', background: '#111', cursor: 'pointer', willChange: 'transform, width, height' }}>
          <img ref={ref(`i${i}`)} src={t.img} alt="" draggable="false" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', willChange: 'transform' }} />
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(transparent 15%, rgba(0,0,0,.6) 55%, rgba(0,0,0,.86))' }} />
          <div style={{ position: 'absolute', left: 16, right: 16, bottom: 16, color: '#fff', lineHeight: 1.2, textShadow: '0 1px 8px rgba(0,0,0,.5)' }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>{t.t}</div>
            <div ref={ref(`d${i}`)} style={{ fontSize: 13, opacity: 0, marginTop: 4, lineHeight: 1.4, maxWidth: 220 }}>{t.d}</div>
          </div>
        </div>
      ))}
    </div>
  )
}
