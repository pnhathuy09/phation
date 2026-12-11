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

// Agent thinking suite: six circular telemetry loaders drawn on canvas, one hero on top and a 2 × 3 matrix below.
// Tap a loader: it moves up into the hero and fires one pulse ring. Status changes the tempo for all six at once.

export const MOTION = {
  burst: 700,   // ms the pulse ring takes to expand and fade
  speed: 10,    // tenths of the base tempo
  status: 0, aperture: 100, contrast: 88, accent: 0, dark: 0,
}
export const params = {
  burst: { type: 'ms', label: 'Pulse burst', value: MOTION.burst, min: 300, max: 1500 },
  status: { type: 'pick', label: 'Agent status', value: MOTION.status, group: 'Agent', options: [{ label: 'Thinking' }, { label: 'Synthesizing' }, { label: 'Idle' }] },
  speed: { type: 'num', label: 'Speed', value: MOTION.speed, min: 2, max: 30, unit: '', group: 'Loader' },
  aperture: { type: 'num', label: 'Aperture size', value: MOTION.aperture, min: 70, max: 120, unit: '%', group: 'Loader' },
  contrast: { type: 'num', label: 'Contrast', value: MOTION.contrast, min: 20, max: 100, unit: '%', group: 'Loader' },
  accent: { type: 'pick', label: 'Accent', value: MOTION.accent, group: 'Surface', options: [{ label: 'Mono', color: '#e5e5ea' }, { label: 'Cobalt', color: '#3D7BFF' }, { label: 'Mint', color: '#2EE6A6' }, { label: 'Amber', color: '#FFB020' }] },
  dark: { type: 'pick', label: 'Dark mode', value: MOTION.dark, toggle: true, group: 'Surface', options: [{ label: 'Off' }, { label: 'On' }] },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

const NAMES = ['Latitude scan', 'Harmonic beads', 'Telemetry', 'Equalizer', 'Orbital aperture', 'Quantum lattice']
const ACC = [null, '#3D7BFF', '#2EE6A6', '#FFB020']
const TEMPO = [1, 1.7, 0.3] // Thinking, Synthesizing, Idle

// each variant draws inside a circle of radius r centred at 0,0; a(x) = alpha 0..1 for the current contrast
const DRAW = [
  (c, r, t, a) => { // latitude bands, luminance sweeps north → south
    const head = ((t * 0.55) % 1.4 - 0.2) * 2 - 1
    for (let i = -6; i <= 6; i++) { const y = (i / 6.6) * r, w = Math.sqrt(Math.max(0, r * r - y * y)), lit = Math.exp(-(((y / r) - head) ** 2) / 0.04)
      c.globalAlpha = a(0.18 + 0.82 * lit); c.beginPath(); c.ellipse(0, y, w, w * 0.12, 0, 0, Math.PI * 2); c.stroke() }
  },
  (c, r, t, a) => { // meridians with phase-shifted beads
    for (let i = -4; i <= 4; i++) { const x = (i / 4.6) * r, h = Math.sqrt(Math.max(0, r * r - x * x)) * 0.92
      c.globalAlpha = a(0.16); c.beginPath(); c.moveTo(x, -h); c.lineTo(x, h); c.stroke()
      const y = Math.sin(t * 2.4 + i * 0.7) * h * 0.85; c.globalAlpha = a(1); c.beginPath(); c.arc(x, y, r * 0.055, 0, Math.PI * 2); c.fill() }
  },
  (c, r, t, a) => { // horizontal scanlines with data pulses at their own speeds
    for (let i = -5; i <= 5; i++) { const y = (i / 5.6) * r, w = Math.sqrt(Math.max(0, r * r - y * y))
      c.globalAlpha = a(0.14); c.beginPath(); c.moveTo(-w, y); c.lineTo(w, y); c.stroke()
      const sp = 0.35 + ((i * 7919) % 11 + 11) % 11 / 14, p = ((t * sp + i * 0.37) % 1.3) - 0.15, x = -w + p * 2 * w, len = r * 0.35
      const g = c.createLinearGradient(x - len, 0, x, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, c.strokeStyle)
      c.save(); c.strokeStyle = g; c.globalAlpha = a(1); c.lineWidth *= 1.6; c.beginPath(); c.moveTo(Math.max(-w, x - len), y); c.lineTo(Math.min(w, x), y); c.stroke(); c.restore() }
  },
  (c, r, t, a) => { // meridians with sliding pill bars (equaliser)
    for (let i = -4; i <= 4; i++) { const x = (i / 4.6) * r, h = Math.sqrt(Math.max(0, r * r - x * x)) * 0.9
      c.globalAlpha = a(0.14); c.beginPath(); c.moveTo(x, -h); c.lineTo(x, h); c.stroke()
      const len = h * (0.3 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2.1 + i * 1.3))), cy = Math.sin(t * 1.3 + i * 0.6) * (h - len / 2) * 0.6
      c.save(); c.globalAlpha = a(1); c.lineWidth = r * 0.07; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, cy - len / 2); c.lineTo(x, cy + len / 2); c.stroke(); c.restore() }
  },
  (c, r, t, a) => { // counter-rotating arcs + radar sweep
    for (let k = 0; k < 4; k++) { const rr = r * (0.3 + k * 0.2), s = t * (k % 2 ? -0.9 : 1.2) * (1 + k * 0.15)
      c.globalAlpha = a(0.16); c.beginPath(); c.arc(0, 0, rr, 0, Math.PI * 2); c.stroke()
      c.globalAlpha = a(0.95); c.beginPath(); c.arc(0, 0, rr, s, s + Math.PI * (0.35 + k * 0.12)); c.stroke() }
    const sw = t * 1.8
    for (let j = 0; j < 14; j++) { c.globalAlpha = a(0.22 * (1 - j / 14)); c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, r * 0.92, sw - (j + 1) * 0.045, sw - j * 0.045); c.closePath(); c.fill() }
  },
  (c, r, t, a) => { // dot lattice, a diagonal harmonic wave passes through
    const n = 9, g = (2 * r) / n
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = -r + g * (i + 0.5), y = -r + g * (j + 0.5); if (x * x + y * y > r * r * 0.9) continue
      const w = 0.5 + 0.5 * Math.sin(t * 3 - (i + j) * 0.55); c.globalAlpha = a(0.2 + 0.8 * w); c.beginPath(); c.arc(x, y, g * (0.12 + 0.24 * w), 0, Math.PI * 2); c.fill() }
  },
]

function Loader({ k, size, live, clock, onPick, active, hero }) {
  const cv = useRef(null), ring = useRef(null)
  useEffect(() => {
    const el = cv.current, c = el.getContext('2d'), dpr = Math.min(3, (window.devicePixelRatio || 1) * Math.max(1, el.getBoundingClientRect().width / (el.offsetWidth || 1))); let raf = 0
    el.width = size * dpr; el.height = size * dpr
    const frame = () => {
      const v = live.current, ink = v.dark ? '#f5f5f7' : '#111113', col = ACC[v.accent] || ink, cn = v.contrast / 100
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, size, size); c.translate(size / 2, size / 2)
      c.strokeStyle = col; c.fillStyle = col; c.lineWidth = Math.max(1, size / 70)
      const r = (size / 2 - 2) * Math.min(1, v.aperture / 100)
      c.save(); c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.clip()
      DRAW[k](c, r, clock.current + k * 0.7, x => Math.min(1, x * (0.35 + cn * 0.9)))
      c.restore(); c.globalAlpha = 1
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [k, size])
  useEffect(() => { if (hero && ring.current) ring.current.animate([{ transform: 'scale(.6)', opacity: 0.8 }, { transform: 'scale(1.6)', opacity: 0 }], { duration: live.current.burst, easing: 'cubic-bezier(.16,1,.3,1)' }) }, [k, hero])
  const scale = hero ? Math.max(0.7, live.current.aperture / 100) : 1
  return (
    <span style={{ position: 'relative', width: size, height: size, display: 'grid', placeItems: 'center' }}>
      {hero && <i ref={ring} aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: `1.5px solid ${ACC[live.current.accent] || (live.current.dark ? '#fff' : '#111')}`, opacity: 0 }} />}
      <canvas ref={cv} onClick={onPick} style={{ width: size, height: size, transform: `scale(${scale})`, cursor: onPick ? 'pointer' : 'default', opacity: active === false ? 0.55 : 1, transition: 'opacity .3s' }} />
    </span>
  )
}

// Follows the page theme: --demo-dk is 100% on a dark page or dark canvas and unset on a light one.
function useSiteDark(ref) {
  const [dark, setDark] = useState(false)
  useEffect(() => {
    const read = () => setDark(!!ref.current && getComputedStyle(ref.current).getPropertyValue('--demo-dk').trim() === '100%')
    read(); const mo = new MutationObserver(read)
    mo.observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['data-theme'] })
    return () => mo.disconnect()
  }, [])
  return dark
}

export default function ThinkingSuite({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion()
  const root = useRef(null), siteDark = useSiteDark(root), live = useRef(m), clock = useRef(0), [hero, setHero] = useState(4)
  live.current = { ...m, dark: m.dark || siteDark }
  useEffect(() => {
    let raf = 0, last = 0
    const tick = now => { const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now
      if (!still) clock.current += dt * (live.current.speed / 10) * TEMPO[live.current.status]; raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    const a = window.__phAuto ? 0 : setTimeout(() => setHero(0), 1400) // intro (skipped while Auto play drives it): one switch so the tile shows the tap
    return () => { cancelAnimationFrame(raf); clearTimeout(a) }
  }, [still])
  const dk = !!live.current.dark, ink = dk ? '#f5f5f7' : '#111113', ink2 = dk ? '#8e8e96' : '#6e6e73'
  const status = ['Agent thinking..', 'Synthesizing..', 'Agent idle'][m.status]
  return (
    <div ref={root} style={{ width: 320, fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '10px 12px 14px' }}>
        <Loader key={'h' + hero} k={hero} size={84} live={live} clock={clock} hero />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 11, fontWeight: 500, letterSpacing: '.06em', textTransform: 'uppercase', color: ink2 }}>{String(hero + 1).padStart(2, '0')} · {NAMES[hero]}</div>
          <div aria-live="polite" style={{ marginTop: 4, fontSize: 19, fontWeight: 500, letterSpacing: '-.01em', color: ink }}>{status}</div>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', rowGap: 6 }}>
        {NAMES.map((n, k) => (
          <button key={k} onClick={e => { cue(e.currentTarget, 'pop', { ...live.current, pitch: 0.85 + k * 0.08 }); setHero(k) }} aria-label={`Show ${n}`} aria-pressed={hero === k}
            style={{ border: 0, padding: '12px 4px 10px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, cursor: 'pointer', fontFamily: 'inherit',
              background: 'none' }}>
            <Loader k={k} size={40} live={live} clock={clock} active={hero === k} />
            <span style={{ fontSize: 10.5, fontWeight: 500, color: hero === k ? ink : ink2 }}>Agent thinking..</span>
          </button>
        ))}
      </div>
    </div>
  )
}
