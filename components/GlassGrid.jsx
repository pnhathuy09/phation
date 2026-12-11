import { useEffect, useRef } from 'react'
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

// Glass grid: 72 frosted tiles over three blurred lights. The lights lean toward the pointer, follow the finger while
// you drag (paint), and a press sends a ripple out through the tiles by distance. One expressive moment: the ripple.

export const MOTION = {
  follow: { type: 'spring', stiffness: 60, damping: 14, mass: 1 },  // lights drifting toward the pointer
  paint: { type: 'spring', stiffness: 170, damping: 22, mass: 1 },  // lights under a dragging finger
  ripple: 560, // ms one tile takes to dip and return
  wave: 46,    // ms per tile of distance from the press
  depth: 9,    // % the pressed tile sinks (scale 1 → .91)
  palette: 0, diffusion: 60, frost: 55, gap: 3, drift: 1,
}
export const params = {
  follow: { type: 'spring', label: 'Light follow', ...MOTION.follow },
  paint: { type: 'spring', label: 'Paint follow', ...MOTION.paint },
  ripple: { type: 'ms', label: 'Ripple', value: MOTION.ripple, min: 200, max: 1200 },
  wave: { type: 'ms', label: 'Wave delay', value: MOTION.wave, min: 0, max: 120, step: 2 },
  depth: { type: 'num', label: 'Press depth', value: MOTION.depth, min: 2, max: 20, unit: '%', group: 'Press' },
  palette: { type: 'pick', label: 'Palette', value: MOTION.palette, group: 'Light', options: [{ label: 'Cyan', color: '#00E5FF' }, { label: 'Aurora', color: '#A78BFA' }, { label: 'Sunset', color: '#FF4D8D' }, { label: 'Mono', color: '#9CA3AF' }] },
  diffusion: { type: 'num', label: 'Diffusion', value: MOTION.diffusion, min: 20, max: 90, unit: 'px', group: 'Light' },
  frost: { type: 'num', label: 'Frost', value: MOTION.frost, min: 0, max: 100, unit: '%', group: 'Surface' },
  gap: { type: 'num', label: 'Grid gap', value: MOTION.gap, min: 1, max: 6, unit: 'px', dots: true, group: 'Surface' },
  drift: { type: 'pick', label: 'Ambient drift', value: MOTION.drift, toggle: true, group: 'Motion', options: [{ label: 'Off' }, { label: 'On' }] },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

const PAL = [['#00E5FF', '#10B981', '#3B82F6'], ['#7CF5C8', '#A78BFA', '#38BDF8'], ['#FFB020', '#FF4D8D', '#FF7A3D'], ['#FFFFFF', '#9CA3AF', '#D1D5DB']]
const BASE = [[0.5, 0.18], [0.82, 0.84], [0.18, 0.84]] // top-centre, bottom-right, bottom-left

export default function GlassGrid({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion()
  const box = useRef(null), orbs = useRef([]), tiles = useRef([]), live = useRef(m)
  live.current = m
  const ripple = i => {
    const v = live.current, r0 = Math.floor(i / 9), c0 = i % 9
    tiles.current.forEach((t, k) => {
      const d = Math.hypot(Math.floor(k / 9) - r0, (k % 9) - c0); if (!t || d > 7) return
      const s = d === 0 ? 1 - v.depth / 100 : Math.min(0.995, 1 - v.depth / 100 + d * 0.022)
      t.animate([{ transform: 'scale(1)' }, { transform: `scale(${s})`, offset: 0.32 }, { transform: 'scale(1)' }],
        { duration: still ? 1 : v.ripple, delay: still ? 0 : d * v.wave, easing: 'cubic-bezier(.16,1,.3,1)' })
    })
  }
  useEffect(() => {
    const el = box.current, S = BASE.map(([x, y]) => ({ x, y, vx: 0, vy: 0 }))
    let ptr = null, painting = false, raf = 0, last = 0
    const rel = e => { const r = el.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height } }
    let lastTile = -1
    const move = e => { ptr = rel(e); if (painting) { const t = e.target.closest?.('[data-i]'); if (t && +t.dataset.i !== lastTile) { lastTile = +t.dataset.i; cue(el, 'tick', { ...live.current, gap: 45, pitch: 0.8 + (lastTile % 9) * 0.05 }) } } }, leave = () => { if (!painting) ptr = null }
    const down = e => { painting = true; ptr = rel(e); el.setPointerCapture(e.pointerId); const t = e.target.closest?.('[data-i]'); lastTile = t ? +t.dataset.i : -1; if (t) { cue(el, 'tap', { ...live.current, pitch: 0.8 + (+t.dataset.i % 9) * 0.05 }); ripple(+t.dataset.i) } }
    const up = () => { painting = false }
    el.addEventListener('pointermove', move); el.addEventListener('pointerleave', leave); el.addEventListener('pointerdown', down)
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    const intro = window.__phAuto ? 0 : setTimeout(() => ripple(40), 600) // centre tile, once
    const frame = now => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0, t = now / 1000; last = now
      const v = live.current, W = el.clientWidth, H = el.clientHeight
      S.forEach((s, k) => {
        let tx = BASE[k][0], ty = BASE[k][1]
        if (v.drift && !still) { tx += Math.sin(t * 0.32 + k * 2.1) * 0.07; ty += Math.cos(t * 0.27 + k * 1.3) * 0.06 }
        if (ptr && painting) { const o = [[0, -0.06], [0.07, 0.05], [-0.07, 0.05]][k]; tx = ptr.x + o[0]; ty = ptr.y + o[1] }
        else if (ptr) { tx += (ptr.x - tx) * 0.22; ty += (ptr.y - ty) * 0.22 }
        const sp = painting ? v.paint : v.follow
        if (still) { s.x = tx; s.y = ty } else {
          s.vx += (((tx - s.x) * sp.stiffness - s.vx * sp.damping) / sp.mass) * dt; s.vy += (((ty - s.y) * sp.stiffness - s.vy * sp.damping) / sp.mass) * dt
          s.x += s.vx * dt; s.y += s.vy * dt
        }
        if (orbs.current[k]) orbs.current[k].style.transform = `translate3d(${s.x * W}px,${s.y * H}px,0) translate(-50%,-50%)`
      })
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(raf); clearTimeout(intro); el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); el.removeEventListener('pointerdown', down); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up) }
  }, [still])

  const f = m.frost / 100, pal = PAL[m.palette] || PAL[0]
  return (
    <div ref={box} style={{ position: 'relative', width: 288, height: 256, padding: 8, borderRadius: 22, overflow: 'hidden', isolation: 'isolate', touchAction: 'none', cursor: 'crosshair',
      background: 'color-mix(in srgb, var(--demo-card, #ffffff) 40%, transparent)', boxShadow: 'var(--demo-sh-card, 0 0 0 1px rgba(0,0,0,.05), 0 12px 28px -10px rgba(0,0,0,.14))' }}>
      {pal.map((c, k) => (
        <i key={k} ref={el => (orbs.current[k] = el)} style={{ position: 'absolute', left: 0, top: 0, width: '58%', aspectRatio: '1', borderRadius: '50%', pointerEvents: 'none',
          background: `radial-gradient(circle, ${c} 0%, transparent 68%)`, filter: `blur(${m.diffusion * 0.5}px)`, willChange: 'transform' }} />
      ))}
      <div style={{ position: 'relative', display: 'grid', gridTemplateColumns: 'repeat(9, 1fr)', gridTemplateRows: 'repeat(8, 1fr)', gap: m.gap, height: '100%' }}>
        {Array.from({ length: 72 }, (_, i) => (
          <div key={i} data-i={i} ref={el => (tiles.current[i] = el)} style={{ borderRadius: 7,
            background: `color-mix(in srgb, var(--demo-card, #ffffff) ${Math.round(f * 62)}%, transparent)`,
            backdropFilter: `blur(${f * 10}px) saturate(1.5)`, WebkitBackdropFilter: `blur(${f * 10}px) saturate(1.5)`,
            boxShadow: 'inset 0 1px 1px rgba(255,255,255,.5)' }} />
        ))}
      </div>
    </div>
  )
}
