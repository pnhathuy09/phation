import { useEffect, useId, useRef, useState } from 'react'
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


// Scrub line chart — drag across the chart and a dot rides the line on a follow spring; the value, change and date
// read out live in tabular figures, and the line behind the dot is ink while the line ahead goes quiet. Near a data
// point the dot is pulled onto it (magnet). Flick and release: the dot coasts on momentum decay, settles onto the
// nearest point, holds, then glides home to the latest value. Switching range re-shapes the line point by point, each
// on its own spring, in a wave from the left. One rAF loop with dt writes the SVG directly.

// ── Phation Soft · material tokens ──
const S = {
  card: 'var(--demo-card, #ffffff)', tray: 'var(--demo-tray, #ececee)', well: 'var(--demo-well, #f4f4f5)',
  ink: 'var(--demo-ink, #161618)', ink2: 'var(--demo-ink2, #66666d)', ink3: 'var(--demo-ink3, #b9b9bf)',
  shCard: 'var(--demo-sh-card, 0 0 0 1px rgba(0,0,0,.04), 0 1px 2px rgba(0,0,0,.04), 0 12px 28px -10px rgba(0,0,0,.14))',
  font: 'Inter, "SF Pro Text", system-ui, sans-serif',
}
const ACCENT = '#0B8457' // gain green (line, dot, tint)
const ACCENT_INK = '#066B43' // gain copy: AA on the 14% tint
const tint = (hex, amt = 14) => `color-mix(in srgb, ${hex} ${amt}%, var(--demo-card, #fff))`

export const MOTION = {
  follow: 420, followDamping: 34, followMass: 0.6, // dot following the pointer (Phation `follow`)
  magnet: 60,     // % pull onto the nearest data point
  decay: 0.04,    // flick momentum kept per second
  morph: 260, morphDamping: 22, // per-point reshape spring
  wave: 8,        // ms between points in the reshape wave
  hold: 900,      // ms the dot rests on its point before going home
}
export const params = {
  follow: { type: 'num', label: 'Follow stiffness', value: MOTION.follow, min: 120, max: 900, step: 10, group: 'Scrub' },
  followDamping: { type: 'num', label: 'Follow damping', value: MOTION.followDamping, min: 10, max: 60, step: 1, group: 'Scrub' },
  followMass: { type: 'num', label: 'Follow mass', value: MOTION.followMass, min: 0.2, max: 2, step: 0.1, group: 'Scrub' },
  magnet: { type: 'num', label: 'Magnet', value: MOTION.magnet, min: 0, max: 100, unit: '%', group: 'Scrub' },
  decay: { type: 'num', label: 'Momentum decay', value: MOTION.decay, min: 0.005, max: 0.3, step: 0.005, group: 'Release' },
  hold: { type: 'num', label: 'Hold', value: MOTION.hold, min: 0, max: 2000, step: 50, unit: ' ms', group: 'Release' },
  morph: { type: 'num', label: 'Reshape stiffness', value: MOTION.morph, min: 80, max: 600, step: 10, group: 'Reshape' },
  morphDamping: { type: 'num', label: 'Reshape damping', value: MOTION.morphDamping, min: 8, max: 50, step: 1, group: 'Reshape' },
  wave: { type: 'num', label: 'Wave', value: MOTION.wave, min: 0, max: 25, step: 1, unit: ' ms', group: 'Reshape' },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

const CW = 280, CH = 128, PADY = 12, N = 41, TW = (CW - 8) / 4
const RANGES = ['1D', '1W', '1M', '1Y']
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const stepSpring = (s, k, c, m, dt) => { for (let t = dt; t > 1e-6; t -= 1 / 240) { const h = Math.min(t, 1 / 240); s.v += ((-k * (s.x - s.t) - c * s.v) / m) * h; s.x += s.v * h } }
const rnd = seed => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
// one deterministic random walk per range, ending on the same balance
const DATA = Object.fromEntries(RANGES.map((r, ri) => {
  const R = rnd(7 + ri * 31), vol = [18, 60, 160, 520][ri], drift = [4, 9, 22, 70][ri]
  const out = [12480.32]; for (let i = 1; i < N; i++) out.unshift(out[0] - drift + (R() - 0.5) * vol * 2)
  return [r, out]
}))
const LABEL = {
  '1D': i => { const m = 9 * 60 + Math.round(i * (8.5 * 60) / (N - 1)); return `Today, ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` },
  '1W': i => `${['Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'][Math.round(i / (N - 1) * 7)]}, ${String(9 + (i * 5) % 9).padStart(2, '0')}:00`,
  '1M': i => `Nov ${Math.round(3 + i * 27 / (N - 1))}`,
  '1Y': i => `${['Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Math.round(i * 12 / (N - 1))]} ${i * 12 / (N - 1) < 0.5 ? 2025 : 2026}`,
}
const money = v => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const px = i => (i / (N - 1)) * CW
const toY = (vals, v) => { const lo = Math.min(...vals), hi = Math.max(...vals); return PADY + (1 - (v - lo) / (hi - lo || 1)) * (CH - PADY * 2) }
// Catmull-Rom → cubic Bézier through the points
const pathOf = P => { let d = `M${P[0][0].toFixed(2)} ${P[0][1].toFixed(2)}`; for (let i = 0; i < P.length - 1; i++) { const a = P[i - 1] || P[i], b = P[i], c = P[i + 1], e = P[i + 2] || c; d += `C${(b[0] + (c[0] - a[0]) / 6).toFixed(2)} ${(b[1] + (c[1] - a[1]) / 6).toFixed(2)} ${(c[0] - (e[0] - b[0]) / 6).toFixed(2)} ${(c[1] - (e[1] - b[1]) / 6).toFixed(2)} ${c[0].toFixed(2)} ${c[1].toFixed(2)}` } return d }

export default function ScrubChart({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion()
  const live = useRef(m); live.current = m
  const el = useRef({}), ref = k => n => { el.current[k] = n }
  const [range, setRange] = useState('1D')
  const uid = useId().replace(/:/g, '')
  const st = useRef(null)
  if (!st.current) {
    const vals = DATA['1D']
    st.current = {
      range: '1D', t0: performance.now(),
      py: vals.map(() => ({ x: CH / 2, v: 0, t: CH / 2, at: 0 })), // start flat: the intro is the first reshape
      val: vals.map(v => ({ x: v, v: 0, t: v, at: 0 })),
      cx: { x: CW, v: 0, t: CW }, pointer: null, mode: 'home', coastV: 0, holdUntil: 0,
      pill: { x: 0, v: 0, t: 0 }, dirty: true,
    }
    const s = st.current; s.py.forEach((p, i) => { p.t = toY(vals, vals[i]); p.at = 120 + i * MOTION.wave })
  }

  useEffect(() => {
    const s = st.current
    let raf = 0, last = performance.now()
    const frame = now => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.05, (now - last) / 1000); last = now
      const v = live.current, el0 = now - s.t0
      let moving = s.dirty
      // reshape: every point is its own spring, released in a wave
      for (const arr of [s.py, s.val]) for (const p of arr) {
        if (el0 < p.at && !still) { moving = true; continue }
        if (still) { p.x = p.t; p.v = 0; continue }
        if (Math.abs(p.x - p.t) > 1e-3 || Math.abs(p.v) > 1e-3) { stepSpring(p, v.morph, v.morphDamping, 1, dt); moving = true } else { p.x = p.t; p.v = 0 }
      }
      // dot: follow the pointer · coast after a flick · settle on a point · hold · glide home
      const c = s.cx
      if (s.mode === 'drag' && s.pointer != null) {
        const near = px(Math.round(s.pointer / CW * (N - 1))), pull = v.magnet / 100 * Math.max(0, 1 - Math.abs(near - s.pointer) / (CW / (N - 1) * 0.5))
        c.t = s.pointer + (near - s.pointer) * pull
      } else if (s.mode === 'coast') {
        c.x += s.coastV * dt; s.coastV *= Math.pow(v.decay, dt); c.v = s.coastV
        if (c.x < 0 || c.x > CW) { c.x = clamp(c.x, 0, CW); s.coastV = 0 }
        if (Math.abs(s.coastV) < 40) { s.mode = 'settle'; c.t = px(Math.round(c.x / CW * (N - 1))); s.holdUntil = now + v.hold }
      } else if (s.mode === 'settle' && now > s.holdUntil && Math.abs(c.x - c.t) < 0.5) { s.mode = 'home'; c.t = CW }
      if (s.mode !== 'coast') {
        const home = s.mode === 'home'
        if (still) { c.x = c.t; c.v = 0 } else stepSpring(c, home ? 170 : v.follow, home ? 26 : v.followDamping, home ? 1 : v.followMass, dt)
        if (Math.abs(c.x - c.t) < 0.02 && Math.abs(c.v) < 0.05) { c.x = c.t; c.v = 0 } else moving = true
      } else moving = true
      if (s.mode === 'settle') moving = true
      const pl = s.pill; if (still) pl.x = pl.t; else stepSpring(pl, 420, 32, 1, dt)
      if (Math.abs(pl.x - pl.t) > 0.02) moving = true; else pl.x = pl.t
      if (!moving) return
      s.dirty = false
      paint()
    }
    const paint = () => {
      const E = el.current, P = s.py.map((p, i) => [px(i), p.x]), x = clamp(s.cx.x, 0, CW)
      const d = pathOf(P); E.lineA.setAttribute('d', d); E.lineB.setAttribute('d', d)
      E.clipA.setAttribute('width', (x + 8).toFixed(2)); /* the rect starts at -8: +8 so the ink line reaches the dot */ E.clipB.setAttribute('x', x.toFixed(2)); E.clipB.setAttribute('width', (CW - x + 8).toFixed(2))
      // value under the dot: interpolate the point springs
      const f = x / CW * (N - 1), i0 = Math.min(N - 2, Math.floor(f)), k = f - i0
      const idx = Math.round(f); if (idx !== s.lastIdx) { if (s.mode === 'drag' || s.mode === 'coast') cue(E.root, 'tick', { ...live.current, volume: (live.current.volume ?? 60) * 0.5 }); s.lastIdx = idx }
      const y = P[i0][1] + (P[i0 + 1][1] - P[i0][1]) * k
      const val = s.val[i0].x + (s.val[i0 + 1].x - s.val[i0].x) * k, first = s.val[0].x
      E.dot.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`)
      E.rule.setAttribute('transform', `translate(${x.toFixed(2)} 0)`)
      E.rule.setAttribute('opacity', s.mode === 'home' ? Math.min(1, (CW - x) / 24).toFixed(2) : '1')
      E.value.textContent = money(val)
      const ch = (val - first) / first * 100, up = ch >= 0
      E.delta.textContent = `${up ? '+' : '−'}${Math.abs(ch).toFixed(2)}%`
      E.delta.style.color = up ? ACCENT_INK : S.ink2; E.delta.style.background = up ? tint(ACCENT, 14) : S.well
      E.date.textContent = x > CW - 1 ? 'Now' : LABEL[s.range](Math.round(f))
      s.lq = (s.lq || 0) + (Math.min(0.35, Math.abs(s.pill.v) / 1600) - (s.lq || 0)) * (1 - Math.exp(-Math.min(0.05, 1 / 60) * 22)); const lq = s.lq // liquid: stretched toward its travel, then it gathers
      E.pill.style.transformOrigin = s.pill.v > 0 ? '0% 50%' : '100% 50%'
      E.pill.style.transform = `translate3d(${s.pill.x.toFixed(2)}px,0,0) scale(${(1 + lq).toFixed(4)}, ${(1 - lq * 0.25).toFixed(4)})`
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [still])

  const pick = r => {
    const s = st.current; if (r === s.range) return
    const vals = DATA[r], now = performance.now(), origin = Math.round(clamp(s.cx.x, 0, CW) / CW * (N - 1))
    s.range = r; s.t0 = now; setRange(r); cue(el.current.root, 'swish', live.current)
    // the wave starts where the dot is (the cause), and spreads outwards
    s.py.forEach((p, i) => { p.t = toY(vals, vals[i]); p.at = Math.abs(i - origin) * live.current.wave })
    s.val.forEach((p, i) => { p.t = vals[i]; p.at = Math.abs(i - origin) * live.current.wave })
    s.pill.t = RANGES.indexOf(r) * TW
  }
  const local = e => { const r = el.current.svg.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width * CW, 0, CW) }
  const down = e => {
    const s = st.current; e.currentTarget.setPointerCapture?.(e.pointerId)
    s.mode = 'drag'; s.pointer = local(e); s.samples = [[performance.now(), s.pointer]]
  }
  const move = e => {
    const s = st.current, x = local(e)
    if (s.mode !== 'drag') { if (e.pointerType === 'mouse' && !e.buttons) { s.mode = 'drag'; s.pointer = x; s.samples = [[performance.now(), x]] } else return } // hover scrubs too
    const now = performance.now(); s.pointer = x; s.samples.push([now, x]); while (s.samples.length > 2 && now - s.samples[0][0] > 90) s.samples.shift()
  }
  const release = () => {
    const s = st.current; if (s.mode !== 'drag') return
    const a = s.samples[0], b = s.samples[s.samples.length - 1], vel = b[0] - a[0] > 0 ? (b[1] - a[1]) / (b[0] - a[0]) * 1000 : 0
    s.pointer = null
    if (Math.abs(vel) > 220) { s.mode = 'coast'; s.coastV = vel; s.cx.x = clamp(s.cx.x, 0, CW) }
    else { s.mode = 'settle'; s.cx.t = px(Math.round(clamp(s.cx.x, 0, CW) / CW * (N - 1))); s.holdUntil = performance.now() + live.current.hold }
  }

  return (
    <div ref={ref('root')} style={{ width: 320, padding: 20, boxSizing: 'border-box', borderRadius: 22, background: S.card, boxShadow: S.shCard, fontFamily: S.font, color: S.ink, userSelect: 'none' }}>
      <div style={{ fontSize: 13, color: S.ink2, lineHeight: 1.2 }}>Balance</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 4, lineHeight: 1.2 }}>
        <span ref={ref('value')} style={{ fontSize: 32, fontWeight: 500, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>{money(DATA['1D'][N - 1])}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, lineHeight: 1.2 }}>
        <span ref={ref('delta')} style={{ fontSize: 13, fontWeight: 500, padding: '4px 8px', borderRadius: 999, fontVariantNumeric: 'tabular-nums', color: ACCENT_INK, background: tint(ACCENT, 14) }}>+0.00%</span>
        <span ref={ref('date')} style={{ display: 'inline-block', width: 128, whiteSpace: 'nowrap', fontSize: 13, color: S.ink2, fontVariantNumeric: 'tabular-nums' }}>Now</span>{/* fixed box: the label swaps text, never width */}
      </div>

      <svg ref={ref('svg')} role="img" aria-label="Price chart" width={CW} height={CH} viewBox={`0 0 ${CW} ${CH}`}
        onPointerDown={down} onPointerMove={move} onPointerUp={release} onPointerCancel={release} onPointerLeave={release}
        style={{ display: 'block', marginTop: 16, overflow: 'visible', cursor: 'ew-resize', touchAction: 'none' }}>
        <defs>
          <clipPath id={`${uid}a`}><rect ref={ref('clipA')} x="-8" y="-8" width={CW} height={CH + 16} /></clipPath>
          <clipPath id={`${uid}b`}><rect ref={ref('clipB')} x={CW} y="-8" width="8" height={CH + 16} /></clipPath>
        </defs>
        <rect x="0" y="0" width={CW} height={CH} fill="transparent" />
        <g ref={ref('rule')}><line y1="0" y2={CH} stroke={S.ink3} strokeWidth="1" strokeDasharray="2 3" /></g>
        <path ref={ref('lineB')} clipPath={`url(#${uid}b)`} fill="none" stroke={S.ink3} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <path ref={ref('lineA')} clipPath={`url(#${uid}a)`} fill="none" stroke={S.ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <g ref={ref('dot')} style={{ willChange: 'transform' }}><circle r="10" fill={ACCENT} opacity=".14" /><circle r="5" fill={ACCENT} stroke={S.card} strokeWidth="2" /></g>
      </svg>

      <div style={{ position: 'relative', display: 'flex', marginTop: 16, padding: 4, borderRadius: 14, background: S.tray, width: CW, boxSizing: 'border-box' }}>
        <div ref={ref('pill')} style={{ position: 'absolute', left: 4, top: 4, width: TW, height: 32, borderRadius: 10, background: S.card, willChange: 'transform' }} />
        {RANGES.map(r => (
          <button key={r} onClick={() => pick(r)} aria-pressed={range === r}
            style={{ all: 'unset', position: 'relative', width: TW, height: 32, display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 500, cursor: 'pointer', color: range === r ? S.ink : S.ink2, transition: 'color 160ms' }}>{r}</button>
        ))}
      </div>
    </div>
  )
}
