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

// Swipe to confirm — slide to pay. The thumb follows the finger 1:1 (with a rubber band past the end), the label
// shimmers until you start and fades as the thumb covers it. Let go past 85% (or flick) and the thumb runs home to
// the end, the track fills and the thumb becomes a check; let go early and it springs back carrying the release
// speed, with one small overshoot. One rAF loop with dt.
// Liquid (§11 Rule 1, same loop), after the "liquid control" ref: one continuous mass with crisp vector edges, no
// blur filter, no droplet chain. Start a drag and the thumb pulls a neck of liquid out of its home spot (an analytic
// metaball bridge between two circles); the neck thins as it stretches and pinches off at the tension length, the
// left-behind drop shrinks away and the thumb recoils. The thumb's outline is a polar curve with spring-driven modes:
// mode 2 stretches it along its speed and squashes it against either end, modes 2 + 3 ring out after the pinch and
// the impacts, underdamped, like a drop settling. The arrow floats inside the mass a beat behind it.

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
const ACCENT = '#0B8457'

export const MOTION = {
  back: 420, backDamping: 22, // spring back (a small overshoot on purpose)
  commit: 85,                 // % of the track to confirm
  fill: 260, fillDamping: 30, // track filling on success
  tension: 64,                // px the neck stretches before it pinches off
  stretch: 16,                // % the thumb may stretch at full speed
  wobble: 9,                  // outline damping (lower = jellier)
}
export const params = {
  back: { type: 'num', label: 'Return stiffness', value: MOTION.back, min: 120, max: 900, step: 10, group: 'Thumb' },
  backDamping: { type: 'num', label: 'Return damping', value: MOTION.backDamping, min: 8, max: 60, step: 1, group: 'Thumb' },
  commit: { type: 'num', label: 'Confirm at', value: MOTION.commit, min: 50, max: 98, unit: '%', group: 'Thumb' },
  tension: { type: 'num', label: 'Neck length', value: MOTION.tension, min: 30, max: 160, step: 2, unit: 'px', group: 'Liquid' },
  stretch: { type: 'num', label: 'Stretch', value: MOTION.stretch, min: 0, max: 30, unit: '%', group: 'Liquid' },
  wobble: { type: 'num', label: 'Wobble damping', value: MOTION.wobble, min: 4, max: 30, step: 0.5, group: 'Liquid' },
  fill: { type: 'num', label: 'Fill stiffness', value: MOTION.fill, min: 80, max: 700, step: 10, group: 'Success' },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

const TW = 276, TH = 56, K = 48, PAD = 4, END = TW - K - PAD * 2
const RB = K / 2, CY = TH / 2, C0 = PAD + RB // thumb radius, centre line, centre at rest
const f2 = n => n.toFixed(2)
// Thumb outline: polar curve r(θ) = R(1 + a2·cos2θ + a3·cos3θ), mode 2 = stretch/squash along x, mode 3 = wobble
function outline(cx, a2, a3, N = 72) {
  let d = ''
  for (let i = 0; i < N; i++) { const t = (i / N) * Math.PI * 2, r = RB * (1 + a2 * Math.cos(2 * t) + a3 * Math.cos(3 * t)); d += `${i ? 'L' : 'M'}${f2(cx + r * Math.cos(t))} ${f2(CY + r * Math.sin(t))}` }
  return d + 'Z'
}
// Metaball bridge between two circles (after Varun Vachhar's SVG metaballs): v ∈ (0,1] sets how wide the neck
// meets each circle; the chords it closes with sit inside the circles, which are drawn on their own.
function bridge(x1, r1, x2, r2, v, hs = 2.4) {
  const d = Math.abs(x2 - x1); if (!r1 || !r2 || d <= Math.abs(r1 - r2) + 0.5) return ''
  const c1 = [x1, CY], c2 = [x2, CY], vec = (c, a, r) => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]
  const u1 = d < r1 + r2 ? Math.acos((r1 * r1 + d * d - r2 * r2) / (2 * r1 * d)) : 0
  const u2 = d < r1 + r2 ? Math.acos((r2 * r2 + d * d - r1 * r1) / (2 * r2 * d)) : 0
  const ab = Math.atan2(0, x2 - x1), spread = Math.acos(clamp((r1 - r2) / d, -1, 1))
  const a1 = ab + u1 + (spread - u1) * v, a2 = ab - u1 - (spread - u1) * v
  const a3 = ab + Math.PI - u2 - (Math.PI - u2 - spread) * v, a4 = ab - Math.PI + u2 + (Math.PI - u2 - spread) * v
  const p1 = vec(c1, a1, r1), p2 = vec(c1, a2, r1), p3 = vec(c2, a3, r2), p4 = vec(c2, a4, r2)
  const k = Math.min(v * hs, Math.hypot(p1[0] - p3[0], p1[1] - p3[1]) / (r1 + r2)) * Math.min(1, (d * 2) / (r1 + r2))
  const h1 = vec(p1, a1 - Math.PI / 2, r1 * k), h2 = vec(p2, a2 + Math.PI / 2, r1 * k), h3 = vec(p3, a3 + Math.PI / 2, r2 * k), h4 = vec(p4, a4 - Math.PI / 2, r2 * k)
  const P = q => `${f2(q[0])} ${f2(q[1])}`
  return `M${P(p1)}C${P(h1)} ${P(h3)} ${P(p3)}L${P(p4)}C${P(h4)} ${P(h2)} ${P(p2)}Z`
}

export default function SwipeConfirm({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion()
  const live = useRef(m); live.current = m
  const el = useRef({}), ref = k => n => { el.current[k] = n }
  const [done, setDone] = useState(false)
  const st = useRef({ x: sp(0), f: sp(0), drag: null, samples: [], t: 0, chk: sp(0), px: 0, vel: 0, a2: sp(0), a3: sp(0), home: sp(0), att: true, ix: sp(C0) })

  const local = e => { const r = el.current.track.getBoundingClientRect(); return (e.clientX - r.left) * TW / r.width }
  const down = e => { const s = st.current; if (done) return; e.currentTarget.setPointerCapture?.(e.pointerId); s.drag = { x0: local(e), k0: s.x.x }; s.samples = [[performance.now(), s.x.x]]; s.a2.v -= 1.2; cue(el.current.root, 'tap', live.current) }
  const move = e => {
    const s = st.current, d = s.drag; if (!d) return
    const raw = d.k0 + local(e) - d.x0
    s.x.x = s.x.t = raw > END ? END + (raw - END) * 0.25 : Math.max(0, raw) // rubber band past the end
    const now = performance.now(); s.samples.push([now, s.x.x]); while (s.samples.length > 2 && now - s.samples[0][0] > 90) s.samples.shift()
  }
  const up = () => {
    const s = st.current, d = s.drag; if (!d) return; s.drag = null
    if (s.samples.length < 3 && s.x.x < 4) { s.x.t = 0; s.x.v = 520; return } // a tap: the thumb nudges toward the end and springs back, showing the swipe
    const a = s.samples[0], b = s.samples[s.samples.length - 1], vel = b[0] > a[0] ? (b[1] - a[1]) / (b[0] - a[0]) * 1000 : 0
    s.x.v = vel
    if (s.x.x >= END * live.current.commit / 100 || (vel > 900 && s.x.x > END * 0.4)) { s.x.t = END; s.x.v = Math.min(vel, 600); s.f.t = 1; s.chk.t = 1; setDone(true); cue(el.current.root, 'chime', live.current) }
    else { s.x.t = 0; s.x.v = Math.max(vel, -900); cue(el.current.root, 'swish', live.current) }
  }
  const reset = () => { const s = st.current; s.x.t = 0; s.f.t = 0; s.chk.t = 0; setDone(false) }

  useFrame(dt => {
    const s = st.current, v = live.current, E = el.current
    s.t += dt
    const g = (q, k, c) => { if (still) { q.x = q.t; q.v = 0 } else stepSpring(q, k, c, 1, dt) }
    if (!s.drag) g(s.x, v.back, v.backDamping); g(s.f, v.fill, v.fillDamping); g(s.chk, 400, 20)
    const xr = s.x.x // raw spring/drag position; past either end it is shown as a few px of travel + a squash against the wall
    const x = xr < 0 ? -3 * (1 - Math.exp(xr / 24)) : xr > END ? END + 4 * (1 - Math.exp(-(xr - END) / 30)) : xr, p = clamp(x / END)
    // ── liquid ──
    const cx = C0 + x, dist = cx - C0
    if (dt > 0) s.vel += ((x - s.px) / dt - s.vel) * 0.3; s.px = x // smoothed speed, drag or spring alike
    // neck: armed while the thumb sits home, pinches off past the tension length
    if (!s.drag && x < 1.5) s.att = true
    if (s.att && dist > v.tension) { s.att = false; s.a2.v -= 2.6; s.a3.v += 1.4; cue(E.root, 'tick', v) } // pinch: the thumb recoils and rings
    const tt = clamp(dist / v.tension)
    s.home.t = s.att ? RB * 0.7 * clamp(dist / 16) * (1 - 0.35 * tt) : 0
    s.a2.t = xr > END ? -Math.min(0.08, (xr - END) / 90) : xr < 0 ? -Math.min(0.08, -xr / 90) // squash on the wall
      : Math.min(v.stretch / 100, Math.abs(s.vel) / 2600 * (v.stretch / 16)) // stretch along the speed
    s.ix.t = cx
    if (still) { for (const q of [s.a2, s.a3, s.home]) { q.x = 0; q.v = 0 } s.ix.x = cx; s.ix.v = 0 }
    else { stepSpring(s.a2, 380, v.wobble, 1, dt); stepSpring(s.a3, 620, v.wobble * 1.2, 1, dt); stepSpring(s.home, s.att ? 600 : 320, s.att ? 40 : 20, 1, dt); stepSpring(s.ix, 520, 26, 1, dt) }
    const rh = Math.max(0, s.home.x)
    E.blob.setAttribute('d', outline(cx, clamp(s.a2.x, -0.1, 0.3), clamp(s.a3.x, -0.08, 0.08)))
    E.home.setAttribute('r', f2(rh))
    E.neck.setAttribute('d', s.att && rh > 0.5 ? bridge(cx, RB, C0, rh, 0.42 + 0.14 * (1 - tt), 3) : '')
    E.thumb.style.transform = `translate3d(${f2(cx + clamp(s.ix.x - cx, -5, 5) - RB)}px,0,0)` // floats, never leaves the mass
    E.fill.style.width = `${(PAD + x + K + (TW - (PAD + x + K)) * clamp(s.f.x)).toFixed(2)}px`
    E.fill.style.background = `color-mix(in srgb, ${ACCENT} ${(100 * clamp(s.f.x)).toFixed(1)}%, transparent)`
    E.label.style.opacity = (1 - clamp(p * 1.6) ) * (1 - clamp(s.f.x)) + ''
    E.label.style.backgroundPosition = `${(-(s.t * 70) % 200).toFixed(1)}% 0` // shimmer: ambient, linear
    E.paid.style.opacity = clamp(s.f.x).toFixed(3)
    const c = Math.max(0, s.chk.x); E.arrow.style.opacity = (1 - clamp(c)).toFixed(3); E.check.style.transform = `scale(${c.toFixed(4)})`
  })

  return (
    <div ref={ref('root')} style={{ width: 316, padding: 20, boxSizing: 'border-box', borderRadius: 22, background: S.card, boxShadow: S.shCard, fontFamily: S.font, color: S.ink }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', lineHeight: 1.2 }}>
        <span style={{ fontSize: 15, fontWeight: 600 }}>Pro · yearly</span>
        <span style={{ fontSize: 15, fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>$288.00</span>
      </div>
      <div style={{ fontSize: 13, color: S.ink2, marginTop: 4, lineHeight: 1.2 }}>Visa ending 4242</div>
      <div ref={ref('track')} role="slider" aria-label="Slide to pay" aria-valuemin={0} aria-valuemax={100} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        style={{ position: 'relative', width: TW, height: TH, marginTop: 20, borderRadius: 999, background: S.pill, overflow: 'hidden', touchAction: 'none', cursor: done ? 'default' : 'grab' }}>
        <div ref={ref('fill')} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 999, willChange: 'width' }} />
        <span ref={ref('label')} style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', paddingLeft: K, fontSize: 15, fontWeight: 500, color: 'transparent', backgroundImage: 'linear-gradient(90deg, rgba(255,255,255,.45) 0%, rgba(255,255,255,.45) 40%, #fff 50%, rgba(255,255,255,.45) 60%, rgba(255,255,255,.45) 100%)', backgroundSize: '200% 100%', WebkitBackgroundClip: 'text', backgroundClip: 'text', pointerEvents: 'none' }}>Slide to pay</span>
        <span ref={ref('paid')} style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', paddingRight: K, fontSize: 15, fontWeight: 500, color: '#fff', opacity: 0, pointerEvents: 'none' }}>Paid</span>
        <svg width={TW} height={TH} viewBox={`0 0 ${TW} ${TH}`} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', overflow: 'visible', willChange: 'transform, filter, opacity' }} aria-hidden="true">
          <g fill="#fff">
            <circle ref={ref('home')} cx={C0} cy={CY} r={0} />
            <path ref={ref('neck')} d="" />
            <path ref={ref('blob')} d={outline(C0, 0, 0)} />
          </g>
        </svg>
        <div ref={ref('thumb')} style={{ position: 'absolute', left: 0, top: PAD, width: K, height: K, borderRadius: 999, display: 'grid', placeItems: 'center', color: '#161618', willChange: 'transform', pointerEvents: 'none' }}>
          <svg ref={ref('arrow')} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ position: 'absolute' }} aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          <svg ref={ref('check')} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={ACCENT} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" style={{ position: 'absolute', transform: 'scale(0)' }} aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
        </div>
      </div>
      <button onClick={reset} disabled={!done} style={{ all: 'unset', display: 'block', margin: '12px auto 0', fontSize: 13, color: S.ink2, visibility: done ? 'visible' : 'hidden', cursor: done ? 'pointer' : 'default', padding: '4px 8px' }}>Reset</button>
    </div>
  )
}
