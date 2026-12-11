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

// A deck of cards fanned on a circle behind an editorial headline. Drag sideways to spin it: it coasts on release, and
// a fast drag fans the deck wider, which then springs back. Cards turning away fade, so depth reads at a glance.

export const MOTION = {
  fanBack: { type: 'spring', stiffness: 120, damping: 20, mass: 1 }, // the extra fan from a fast drag settling back
  coast: 900, // ms of spin momentum after release
  fan: 250, spacing: 36, persp: 1200, spin: 22, auto: 1,
}
export const params = {
  fanBack: { type: 'spring', label: 'Fan return', ...MOTION.fanBack },
  coast: { type: 'ms', label: 'Momentum', value: MOTION.coast, min: 100, max: 2000 },
  fan: { type: 'num', label: 'Fan angle', value: MOTION.fan, min: 15, max: 330, unit: '°', group: 'Deck' },
  spacing: { type: 'num', label: 'Card spacing', value: MOTION.spacing, min: 10, max: 60, unit: 'px', group: 'Deck' },
  persp: { type: 'num', label: 'Perspective depth', value: MOTION.persp, min: 600, max: 2000, step: 10, unit: 'px', group: 'Camera' },
  spin: { type: 'num', label: 'Rotate speed', value: MOTION.spin, min: 4, max: 60, unit: '°/s', group: 'Motion' },
  auto: { type: 'pick', label: 'Auto rotate', value: MOTION.auto, toggle: true, group: 'Motion', options: [{ label: 'Off' }, { label: 'On' }] },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

// card art: Huy's editorial collection, one photo per card
const art = i => `linear-gradient(180deg, transparent 40%, rgba(0,0,0,.5) 70%, rgba(0,0,0,.78)), center / cover no-repeat url(/img/gal/gal-${String(i + 1).padStart(2, '0')}.webp)`
const N = 11, NAMES = ['Lumen', 'Ember', 'Nova', 'Echo', 'Ion', 'Zinc', 'Halo', 'Quartz', 'Opal', 'Aster', 'Vela']

export default function RotaryDeck({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion()
  const box = useRef(null), cards = useRef([]), labels = useRef([]), live = useRef(m)
  live.current = m
  useEffect(() => {
    const el = box.current
    let rot = 0, vel = 0, coast = 0, drag = null, boost = 0, bv = 0, raf = 0, last = 0, detent = 0
    const down = e => { drag = { x: e.clientX, t: performance.now() }; el.setPointerCapture(e.pointerId); el.style.cursor = 'grabbing' }
    const move = e => { if (!drag) return; const dx = e.clientX - drag.x, now = performance.now(); drag.x = e.clientX
      rot += dx * 0.35; vel = (dx * 0.35) / Math.max(0.008, (now - drag.t) / 1000); drag.t = now; boost = Math.min(70, boost + Math.abs(dx) * 0.6) }
    const up = () => { if (!drag) return; drag = null; coast = live.current.coast / 1000; el.style.cursor = 'grab' }
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    const frame = now => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now
      const v = live.current
      if (!drag) {
        if (coast > 0 && !still) { rot += vel * dt; vel *= Math.exp(-dt * 3); coast -= dt }
        else if (v.auto && !still) rot += dt * v.spin
        if (still) boost = 0; else { bv += ((-boost * v.fanBack.stiffness - bv * v.fanBack.damping) / v.fanBack.mass) * dt; boost += bv * dt }
      }
      const fan = Math.min(330, v.fan + Math.max(0, boost)), step = fan / (N - 1), R = 70 + v.spacing * 2.6
      // detent per card that passes the front, only while dragged or coasting (the slow auto spin stays quiet)
      const di = Math.round(rot / step); if (di !== detent) { detent = di; if (drag || coast > 0) cue(el, 'tick', { ...v, gap: 25 }) }
      cards.current.forEach((c, i) => {
        if (!c) return
        const a = (i - (N - 1) / 2) * step + rot, cz = Math.cos((a * Math.PI) / 180)
        c.style.transform = `rotateY(${a}deg) translateZ(${R + i * v.spacing * 0.05}px)`
        c.style.opacity = Math.min(1, Math.max(0.06, 0.12 + (0.88 * (cz + 0.25)) / 1.25)).toFixed(3)
        // a name only reads while its card faces us: it fades past ~37° and is gone by ~57°, so no squeezed or mirrored text
        const lab = labels.current[i]; if (lab) lab.style.opacity = Math.min(1, Math.max(0, (cz - 0.55) / 0.25)).toFixed(3)
      })
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(raf); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up) }
  }, [still])

  return (
    <div ref={box} style={{ position: 'relative', width: 380, height: 260, perspective: m.persp, perspectiveOrigin: '50% 40%', touchAction: 'none', cursor: 'grab', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div aria-hidden="true" style={{ position: 'absolute', top: 18, left: 0, right: 0, textAlign: 'center', font: '600 64px/1 Inter, system-ui, sans-serif', letterSpacing: '-.06em', color: 'var(--demo-ink, #161618)', whiteSpace: 'nowrap', pointerEvents: 'none' }}>
        Your <span style={{ color: 'var(--demo-ink2, #66666d)' }}>Hero</span>
      </div>
      <div style={{ position: 'absolute', left: '50%', top: '62%', transformStyle: 'preserve-3d', transform: 'rotateX(-10deg)' }}>
        {NAMES.map((n, i) => (
          <div key={n} ref={el => (cards.current[i] = el)}
            style={{ position: 'absolute', left: -32, top: -46, width: 64, height: 92, borderRadius: 10, overflow: 'hidden', background: art(i), willChange: 'transform, opacity',
              boxShadow: '0 0 0 1px rgba(255,255,255,.35), 0 10px 22px -10px rgba(0,0,0,.5)', display: 'flex', alignItems: 'flex-end', padding: 8, color: '#fff', font: '600 12px/1.2 Inter, system-ui, sans-serif', textShadow: '0 1px 6px rgba(0,0,0,.45)' }}>
            <span ref={el => (labels.current[i] = el)} style={{ willChange: 'opacity' }}>{n}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
