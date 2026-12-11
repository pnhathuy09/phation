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

// Spatial holographic analytics: six metric cards on one continuous position. Drag, scroll or tap to move it; it
// coasts with momentum, drifts on its own and, with drift off, snaps magnetically to the nearest card. Six 3D engines
// read the same position: cylindrical carousel, liquid refraction, orbital helix, prism accordion, zero-G grid and
// portal vortex. Three charts scrub under the pointer. Everything moves in one rAF loop with dt — no CSS transitions.

export const MOTION = {
  drift: 24,     // hundredths of a card per second while auto-drifting (0.24 cards/s)
  damping: 4,    // hundredths: velocity keeps this share per second (vel *= 0.04^dt)
  snap: 7,       // magnetic snap rate once velocity settles (drift off)
  follow: 12,    // how fast each card settles onto its target (mode switches, grid push)
  mode: 0, palette: 0, warp: 72, depth: 1150, auto: 1, dark: 0,
}
const MODES = ['Carousel', 'Refraction', 'Helix', 'Prism', 'Grid', 'Vortex']
export const params = {
  drift: { type: 'num', label: 'Drift speed', value: MOTION.drift, min: 0, max: 80, unit: '', group: 'Physics' },
  damping: { type: 'num', label: 'Momentum keep', value: MOTION.damping, min: 1, max: 30, unit: '%', group: 'Physics' },
  snap: { type: 'num', label: 'Magnetic snap', value: MOTION.snap, min: 2, max: 16, unit: '', group: 'Physics' },
  follow: { type: 'num', label: 'Card settle', value: MOTION.follow, min: 4, max: 24, unit: '', group: 'Physics' },
  mode: { type: 'pick', label: 'Motion engine', value: MOTION.mode, group: 'Space', options: MODES.map(label => ({ label })) },
  warp: { type: 'num', label: 'Optical warp & blur', value: MOTION.warp, min: 0, max: 100, unit: '%', group: 'Space' },
  depth: { type: 'num', label: 'Perspective depth', value: MOTION.depth, min: 700, max: 1800, step: 25, unit: 'px', group: 'Space' },
  auto: { type: 'pick', label: 'Auto-drift', value: MOTION.auto, toggle: true, group: 'Motion', options: [{ label: 'Off' }, { label: 'On' }] },
  palette: { type: 'pick', label: 'Palette', value: MOTION.palette, group: 'Surface', options: [{ label: 'Neon', color: '#F59E0B' }, { label: 'Pastel', color: '#86EFAC' }, { label: 'Obsidian', color: '#4C1D95' }] },
  dark: { type: 'pick', label: 'Dark stage', value: MOTION.dark, toggle: true, group: 'Surface', options: [{ label: 'Off' }, { label: 'On' }] },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

const PAL = ['custom', 'pastel', 'obsidian']
const CARDS = [
  { id: 'efficiency', title: 'Neural Efficiency', period: 'Live', metric: '94.2', unit: '%', subtitle: 'Compute allocation index', footer: 'Synaptic routing efficiency rose +6.4% across active inference nodes.', accent: '#D97706',
    themes: { custom: 'linear-gradient(145deg, #FFFBEB 0%, #FDE68A 35%, #F59E0B 82%, #D97706 100%)', pastel: 'linear-gradient(145deg, #F0FDF4 0%, #BBF7D0 45%, #86EFAC 100%)', obsidian: 'linear-gradient(145deg, #272012 0%, #78350F 55%, #B45309 100%)' } },
  { id: 'latency', title: 'Latency Index', period: 'Realtime', metric: '12.4', unit: 'ms', subtitle: 'P99 Edge Response', footer: 'Sub-millisecond cache hits are active across all global edge clusters.', accent: '#7C3AED',
    themes: { custom: 'linear-gradient(145deg, #F5F3FF 0%, #DDD6FE 40%, #8B5CF6 88%, #6D28D9 100%)', pastel: 'linear-gradient(145deg, #FDF4FF 0%, #F5D0FE 45%, #E879F9 100%)', obsidian: 'linear-gradient(145deg, #1E1633 0%, #4C1D95 58%, #6D28D9 100%)' } },
  { id: 'memory', title: 'Memory Throughput', period: 'Hourly', metric: '1.8', unit: 'TB/s', subtitle: 'HBM3e Bandwidth', footer: 'Tensor memory bus saturation stabilized within optimal thermal bounds.', accent: '#059669',
    themes: { custom: 'linear-gradient(145deg, #ECFDF5 0%, #A7F3D0 42%, #10B981 88%, #059669 100%)', pastel: 'linear-gradient(145deg, #EFF6FF 0%, #BFDBFE 45%, #60A5FA 100%)', obsidian: 'linear-gradient(145deg, #0D261E 0%, #065F46 58%, #059669 100%)' } },
  { id: 'agents', title: 'Active Agents', period: 'Swarm', metric: '1,024', unit: '', subtitle: 'Concurrent Workers', footer: 'Autonomous orchestration mesh scaled up by 128 parallel threads.', accent: '#E11D48',
    themes: { custom: 'linear-gradient(145deg, #FFF1F2 0%, #FECDD3 40%, #F43F5E 88%, #E11D48 100%)', pastel: 'linear-gradient(145deg, #FFF7ED 0%, #FED7AA 45%, #FB923C 100%)', obsidian: 'linear-gradient(145deg, #2B1219 0%, #881337 58%, #BE123C 100%)' } },
  { id: 'tokens', title: 'Token Velocity', period: 'Stream +', metric: '48', unit: 'k/s', subtitle: 'Generation Rate', footer: 'Speculative decoding boosted output throughput by 2.3x this session.', accent: '#0284C7',
    themes: { custom: 'linear-gradient(145deg, #F0F9FF 0%, #BAE6FD 40%, #0EA5E9 88%, #0284C7 100%)', pastel: 'linear-gradient(145deg, #ECFEFF 0%, #A5F3FC 45%, #22D3EE 100%)', obsidian: 'linear-gradient(145deg, #0E2233 0%, #075985 58%, #0284C7 100%)' } },
  { id: 'cluster', title: 'Cluster Load', period: 'Weekly', metric: '78.5', unit: '°', subtitle: 'Core Thermal Equilibrium', footer: 'Liquid cooling loop maintains steady headroom under peak batch load.', accent: '#9333EA',
    themes: { custom: 'linear-gradient(145deg, #FAF5FF 0%, #E9D5FF 38%, #C084FC 76%, #F472B6 100%)', pastel: 'linear-gradient(145deg, #FDF2F8 0%, #FBCFE8 45%, #F472B6 100%)', obsidian: 'linear-gradient(145deg, #251536 0%, #6B21A8 58%, #9D174D 100%)' } },
]
const N = CARDS.length, CW = 280, CH = 400, BOX_W = 820, BOX_H = 500
const TAB = { fontVariantNumeric: 'tabular-nums' }
const big = (size, extra) => ({ fontSize: size, fontWeight: 600, letterSpacing: '-0.035em', lineHeight: 1, ...TAB, ...extra })
const Chevron = () => <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.7 }} aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
const Arrow = () => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
const wrap = (i, p) => { let d = (((i - p) % N) + N) % N; if (d > N / 2) d -= N; return d }

// Card content. Scrubbing a chart stops the pointer from also dragging the carousel.
function Card({ card, k, theme, obsidian, focused, snd }) {
  const step = useRef(-1), [r, setR] = useState(0.62), gid = 'hm' + useId().replace(/[^a-z0-9]/gi, '')
  const scrub = e => { e.stopPropagation(); const b = e.currentTarget.getBoundingClientRect(), x = Math.min(1, Math.max(0.05, (e.clientX - b.left) / b.width)); setR(x)
    const s = Math.round(x * 24); if (s !== step.current) { step.current = s; cue(e.currentTarget, 'tick', { ...snd, gap: 18, pitch: 0.8 + x * 0.5 }) } }
  const scrubbable = { 'data-scrub': '', onPointerDown: scrub, onPointerMove: e => e.buttons === 1 && scrub(e), style: { cursor: 'ew-resize', touchAction: 'none' } }
  const ink = obsidian ? '#fff' : '#1D1D1F'
  const sub = { fontSize: 11, opacity: 0.72, marginTop: 4 }
  return (
    <div style={{ position: 'relative', width: CW, height: CH, padding: 22, boxSizing: 'border-box', borderRadius: 28, overflow: 'hidden', display: 'flex', flexDirection: 'column', userSelect: 'none', color: ink,
      background: card.themes[theme] || card.themes.custom, border: `1px solid ${obsidian ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.75)'}`,
      boxShadow: focused
        ? (obsidian ? '0 32px 70px -16px rgba(0,0,0,.75), inset 0 1px 1px rgba(255,255,255,.28)' : '0 30px 64px -16px rgba(15,23,42,.18), inset 0 1px 1.5px rgba(255,255,255,.85)')
        : (obsidian ? '0 20px 44px -14px rgba(0,0,0,.6), inset 0 1px 1px rgba(255,255,255,.18)' : '0 18px 42px -14px rgba(15,23,42,.10), inset 0 1px 1px rgba(255,255,255,.7)') }}>
      {/* specular sheen, top-left */}
      <i aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: 'radial-gradient(circle at 22% 14%, rgba(255,255,255,.45) 0%, rgba(255,255,255,.06) 46%, transparent 72%)' }} />
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 13.5, fontWeight: 600, letterSpacing: '-0.015em', opacity: 0.92 }}>{card.title}</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 999, fontSize: 11, fontWeight: 500,
          background: obsidian ? 'rgba(255,255,255,.14)' : 'rgba(255,255,255,.55)', border: `1px solid ${obsidian ? 'rgba(255,255,255,.14)' : 'rgba(255,255,255,.6)'}` }}>{card.period}<Chevron /></span>
      </div>

      <div style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', margin: '8px 0', minHeight: 0 }}>
        {k === 0 && (
          <div {...scrubbable} style={{ ...scrubbable.style, width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', paddingTop: 8 }}>
            <div style={{ textAlign: 'right', paddingRight: 4 }}>
              <div style={big(42)}>{(82 + r * 17.5).toFixed(1)}<span style={{ fontSize: 22, fontWeight: 500, opacity: 0.8 }}>%</span></div>
              <div style={sub}>{card.subtitle}</div>
            </div>
            <svg viewBox="0 0 260 110" style={{ width: '100%', height: 108, overflow: 'visible' }}>
              <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#fff" stopOpacity=".55" /><stop offset="100%" stopColor="#fff" stopOpacity="0" /></linearGradient></defs>
              <path d="M 0 88 L 42 78 L 85 82 L 130 52 L 175 56 L 218 28 L 260 22 L 260 110 L 0 110 Z" fill={`url(#${gid})`} />
              <path d="M 0 88 L 42 78 L 85 82 L 130 52 L 175 56 L 218 28 L 260 22" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              <line x1={r * 260} y1={16} x2={r * 260} y2={106} stroke="rgba(255,255,255,.55)" strokeDasharray="3 3" />
              <circle cx={r * 260} cy={88 - r * 64} r="5.5" fill="#fff" stroke={card.accent} strokeWidth="2.5" />
            </svg>
          </div>
        )}
        {k === 1 && (
          <div style={{ position: 'relative', width: 168, height: 168, display: 'grid', placeItems: 'center' }}>
            <i className="hm-pulse" aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: '50%', filter: 'blur(8px)', background: 'radial-gradient(circle, rgba(255,255,255,.65) 0%, rgba(167,139,250,.35) 55%, transparent 74%)' }} />
            <div style={{ position: 'relative', width: 132, height: 132, borderRadius: '50%', border: '3px solid rgba(255,255,255,.8)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              background: 'rgba(255,255,255,.15)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', boxShadow: '0 0 32px rgba(255,255,255,.45)' }}>
              <div style={big(34)}>{card.metric}<span style={{ fontSize: 15, fontWeight: 500, marginLeft: 2, opacity: 0.85 }}>{card.unit}</span></div>
              <div style={{ ...sub, fontSize: 10.5, marginTop: 6 }}>{card.subtitle}</div>
            </div>
          </div>
        )}
        {k === 2 && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ textAlign: 'center', marginBottom: 12 }}>
              <div style={big(40)}>{card.metric}<span style={{ fontSize: 18, fontWeight: 500, marginLeft: 4, opacity: 0.85 }}>{card.unit}</span></div>
              <div style={sub}>{card.subtitle}</div>
            </div>
            <svg viewBox="0 0 140 110" style={{ width: 126, height: 98, overflow: 'visible' }}>
              <polygon points="70,12 114,32 70,52 26,32" fill="rgba(255,255,255,.82)" />
              <polygon points="26,32 70,52 70,102 26,82" fill="rgba(255,255,255,.46)" />
              <polygon points="114,32 70,52 70,102 114,82" fill="rgba(255,255,255,.26)" />
              <polyline points="26,32 70,52 114,32" fill="none" stroke="#fff" strokeWidth="1.5" />
              <line x1="70" y1="52" x2="70" y2="102" stroke="#fff" strokeWidth="1.5" />
            </svg>
          </div>
        )}
        {k === 3 && (
          <div style={{ position: 'relative', width: 176, height: 176 }}>
            <svg viewBox="0 0 180 180" style={{ width: '100%', height: '100%' }}>
              {Array.from({ length: 36 }, (_, i) => { const a = (i / 36) * Math.PI * 2 - Math.PI / 2
                return <g key={i}><circle cx={90 + Math.cos(a) * 74} cy={90 + Math.sin(a) * 74} r={i % 3 === 0 ? 2.4 : 1.5} fill="#fff" opacity={i < 29 ? 0.92 : 0.32} />
                  <circle cx={90 + Math.cos(a + 0.08) * 60} cy={90 + Math.sin(a + 0.08) * 60} r={1.3} fill="#fff" opacity={0.55} /></g> })}
            </svg>
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
              <div style={big(34)}>{card.metric}</div>
              <div style={{ ...sub, fontSize: 10.5, marginTop: 6 }}>{card.subtitle}</div>
            </div>
          </div>
        )}
        {k === 4 && (
          <div {...scrubbable} style={{ ...scrubbable.style, width: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <div style={{ marginBottom: 16 }}>
              <div style={big(44, { letterSpacing: '-0.04em' })}>{Math.round(24 + r * 48)}<span style={{ fontSize: 21, fontWeight: 500, marginLeft: 2, opacity: 0.85 }}>k/s</span></div>
              <div style={sub}>{card.subtitle}</div>
            </div>
            <div style={{ height: 54, display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', padding: '0 4px' }}>
              {Array.from({ length: 25 }, (_, i) => { const major = i % 4 === 0, h = major ? 34 : 18, hot = Math.abs(i / 24 - r) < 0.12
                return <span key={i} style={{ width: 2, borderRadius: 2, background: '#fff', height: hot ? h + 10 : h, opacity: hot ? 1 : major ? 0.65 : 0.35 }} /> })}
            </div>
          </div>
        )}
        {k === 5 && (
          <div {...scrubbable} style={{ ...scrubbable.style, width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ fontSize: 11, fontWeight: 500, opacity: 0.75, marginBottom: 4 }}>{card.subtitle}</div>
            <div style={big(44, { letterSpacing: '-0.04em', marginBottom: 12 })}>{(64 + r * 24).toFixed(1)}<span style={{ fontSize: 26, fontWeight: 400, opacity: 0.85 }}>°</span></div>
            <svg viewBox="0 0 260 72" style={{ width: '100%', height: 70, overflow: 'visible' }}>
              <path d={`M 0 54 C 65 54, ${60 + r * 90} 10, ${100 + r * 90} 10 C ${140 + r * 90} 10, 195 54, 260 54`} fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" />
              <circle cx={100 + r * 90} cy={10} r="5.5" fill="#fff" stroke={card.accent} strokeWidth="2.5" />
            </svg>
          </div>
        )}
      </div>

      <div style={{ position: 'relative', borderRadius: 18, padding: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
        background: obsidian ? 'rgba(0,0,0,.25)' : 'rgba(255,255,255,.6)', border: `1px solid ${obsidian ? 'rgba(255,255,255,.12)' : 'rgba(255,255,255,.75)'}`,
        backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)' }}>
        <p style={{ margin: 0, fontSize: 11, lineHeight: 1.38, fontWeight: 500, opacity: obsidian ? 0.85 : 0.8 }}>{card.footer}</p>
        <span style={{ width: 28, height: 28, flexShrink: 0, borderRadius: '50%', display: 'grid', placeItems: 'center', background: obsidian ? 'rgba(255,255,255,.15)' : '#fff', color: ink }}><Arrow /></span>
      </div>
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', gap: 6, marginTop: 12 }}>
        {CARDS.map((c, i) => <span key={c.id} style={{ height: 3, borderRadius: 3, width: i === k ? 20 : 8, background: obsidian ? (i === k ? '#fff' : 'rgba(255,255,255,.3)') : (i === k ? 'rgba(29,29,31,.8)' : 'rgba(29,29,31,.2)') }} />)}
      </div>
    </div>
  )
}

// One engine = target transform for a card at signed distance d from the focus (ring = 0..N for the vortex).
function target(M, i, p, w, hov) {
  const d = wrap(i, p), a = Math.abs(d)
  const T = { x: 0, y: 0, z: 0, ry: 0, rz: 0, sx: 1, sy: 1, blur: 0, op: 1, zi: Math.round(100 - a * 20) }
  if (M === 0) { // cylindrical carousel: edge cards stretch tall and narrow like a lens
    const ang = d * (0.52 + w * 0.22)
    Object.assign(T, { x: Math.sin(ang) * 420, z: (Math.cos(ang) - 1) * (320 + w * 180), ry: -d * (28 + w * 24),
      sy: 1 + Math.pow(Math.min(a, 2), 1.6) * 0.14 * w, sx: 1 - Math.min(a, 2) * 0.08 * w, blur: Math.max(0, (a - 0.35) * 5.5 * w), op: a > 2.35 ? 0 : Math.max(0.25, 1 - a * 0.32) })
  } else if (M === 1) { // liquid refraction stack
    Object.assign(T, { x: d * 150, y: a * 14, z: -a * (170 + w * 110), rz: d * 6 * w, ry: -d * 14, blur: Math.max(0, (a - 0.25) * 6.5 * w), op: a > 2.6 ? 0 : Math.max(0.18, 1 - a * 0.34) })
  } else if (M === 2) { // orbital helix, rising to the right
    const th = d * 1.05
    Object.assign(T, { x: Math.sin(th) * (300 + w * 80), y: d * (44 + w * 20), z: (Math.cos(th) - 1) * 290, ry: -th * (180 / Math.PI) * 0.65, blur: Math.max(0, (a - 0.4) * 4.5 * w), op: a > 2.5 ? 0 : Math.max(0.2, 1 - a * 0.32) })
  } else if (M === 3) { // hinged prism accordion
    const s = d === 0 ? 0 : d > 0 ? 1 : -1
    Object.assign(T, { x: d * (230 - w * 55), z: -a * (130 + w * 120), ry: -s * Math.min(a, 1.5) * (42 + w * 24), blur: Math.max(0, (a - 0.5) * 4 * w), op: a > 2.6 ? 0 : Math.max(0.25, 1 - a * 0.28) })
  } else if (M === 4) { // zero-G 3 × 2 grid: the hovered card lifts, neighbours drift away and soften
    const col = (i % 3) - 1, row = Math.floor(i / 3) - 0.5, on = hov === i, any = hov != null
    let px = 0, py = 0
    if (any && !on) { px = (col - ((hov % 3) - 1)) * 24 * w; py = (row - (Math.floor(hov / 3) - 0.5)) * 24 * w }
    const sc = on ? 0.64 : 0.55
    Object.assign(T, { x: col * 200 + px, y: row * 236 + py, z: on ? 90 : 0, sx: sc, sy: sc, blur: any && !on ? 2.2 * w : 0, op: 1, zi: on ? 120 : 50 + i })
  } else { // portal vortex: cards come out of a vanishing point and pass the viewer
    const ring = (((i - p) % N) + N) % N, ang = ring * 1.15
    Object.assign(T, { x: Math.sin(ang) * (110 + ring * 38), y: Math.cos(ang) * (60 + ring * 22), z: 140 - ring * (240 + w * 80), rz: ring * 8,
      blur: Math.max(0, (ring - 0.6) * 3.2 * w), op: ring > 4.6 ? 0 : Math.max(0.15, 1 - ring * 0.2), zi: Math.round(120 - ring * 20) })
  }
  return T
}
const KEYS = ['x', 'y', 'z', 'ry', 'rz', 'sx', 'sy', 'blur', 'op']

export default function HoloMetrics({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion()
  const box = useRef(null), els = useRef([]), live = useRef(m), md = useRef(m.mode)
  const pos = useRef(0), vel = useRef(0), drag = useRef(null), hov = useRef(null), [active, setActive] = useState(0)
  live.current = m; md.current = m.mode

  const focus = i => { vel.current = wrap(i, pos.current) * 4.5 }

  useEffect(() => {
    const el = box.current, cur = CARDS.map(() => null)
    let raf = 0, last = 0, shown = -1
    const down = e => { if (e.button || e.target.closest?.('[data-scrub]')) return; drag.current = { x: e.clientX, moved: 0 }; vel.current = 0 }
    const move = e => { const g = drag.current; if (!g) return; const dx = e.clientX - g.x; g.x = e.clientX; g.moved += Math.abs(dx)
      const dc = -dx / 320; pos.current += dc; vel.current = dc * 18 }
    const up = e => { const g = drag.current; drag.current = null; if (g && g.moved < 6) { const c = e.target.closest?.('[data-i]'); if (c) { cue(el, 'tap', live.current); focus(+c.dataset.i) } } }
    // horizontal wheel / trackpad turns the set; vertical wheel keeps scrolling the page
    const wheel = e => { if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; e.preventDefault(); vel.current += e.deltaX * 0.0028 }
    el.addEventListener('pointerdown', down); window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up)
    el.addEventListener('wheel', wheel, { passive: false })
    const frame = now => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now
      const v = live.current, M = md.current, w = v.warp / 100
      if (!drag.current && !still) {
        if (v.auto && M !== 4 && Math.abs(vel.current) < 0.08 && hov.current == null) pos.current += dt * (v.drift / 100)
        else {
          pos.current += vel.current * dt; vel.current *= Math.pow(v.damping / 100, dt)
          if ((!v.auto || hov.current != null) && Math.abs(vel.current) < 0.06) { const n = Math.round(pos.current); pos.current += (n - pos.current) * Math.min(1, dt * v.snap) }
        }
      }
      const k = still ? 1 : 1 - Math.exp(-dt * v.follow)
      CARDS.forEach((_, i) => {
        const c = els.current[i]; if (!c) return
        const T = target(M, i, pos.current, w, hov.current)
        let s = cur[i]
        // a card that is hidden on both sides of a wrap jumps instead of flying across the stage
        if (!s || (s.op < 0.02 && T.op < 0.02)) s = cur[i] = { ...T }
        else KEYS.forEach(key => { s[key] += (T[key] - s[key]) * k })
        c.style.transform = `translate3d(${s.x.toFixed(2)}px, ${s.y.toFixed(2)}px, ${s.z.toFixed(2)}px) rotateY(${s.ry.toFixed(2)}deg) rotateZ(${s.rz.toFixed(2)}deg) scale(${s.sx.toFixed(4)}, ${s.sy.toFixed(4)})`
        c.style.filter = s.blur > 0.1 ? `blur(${s.blur.toFixed(1)}px)` : 'none'
        c.style.opacity = s.op.toFixed(3); c.style.zIndex = String(T.zi); c.style.visibility = s.op < 0.01 ? 'hidden' : 'visible'
      })
      const a = ((Math.round(pos.current) % N) + N) % N; if (a !== shown) { if (shown >= 0 && (drag.current || Math.abs(vel.current) > 0.1)) cue(el, 'tick', { ...v, gap: 30 }); shown = a; setActive(a) }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(raf); el.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); el.removeEventListener('wheel', wheel) }
  }, [still])

  const dk = !!m.dark, theme = dk && m.palette !== 2 ? 'obsidian' : PAL[m.palette] || 'custom', obs = theme === 'obsidian'
  return (
    <div style={{ position: 'relative', width: BOX_W, height: BOX_H, fontFamily: 'Inter, system-ui, sans-serif', userSelect: 'none' }}>
      <style>{`.hm-pulse{animation:hm-pulse 2s cubic-bezier(.4,0,.6,1) infinite}@keyframes hm-pulse{50%{opacity:.5}}@media (prefers-reduced-motion: reduce){.hm-pulse{animation:none}}`}</style>
      <div ref={box} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: BOX_H, perspective: m.depth, cursor: 'grab', touchAction: 'pan-y' }}>
        <div style={{ position: 'absolute', left: '50%', top: '50%', transformStyle: 'preserve-3d' }}>
          {CARDS.map((card, i) => (
            <div key={card.id} data-i={i} ref={el => (els.current[i] = el)} onPointerEnter={() => (hov.current = i)} onPointerLeave={() => (hov.current = null)}
              style={{ position: 'absolute', left: -CW / 2, top: -CH / 2, transformStyle: 'preserve-3d', willChange: 'transform, filter, opacity' }}>
              <Card card={card} k={i} theme={theme} obsidian={obs} focused={active === i} snd={m} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
