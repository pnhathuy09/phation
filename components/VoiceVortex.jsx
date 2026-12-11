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

// Hold to speak: a soft spectral ring breathes around the mic. Press and hold: it swells, spins 3× faster, tightens
// and pulses like a live voice. Let go and it springs back to calm.

export const MOTION = {
  swell: { type: 'spring', stiffness: 160, damping: 18, mass: 1 }, // grow on hold, settle on release
  speed: 10,  // tenths of the base spin (1.0×)
  boost: 3,   // spin multiplier while listening
  size: 118,  // % the ring grows to while held
  blur: 18, palette: 0,
}
export const params = {
  swell: { type: 'spring', label: 'Swell', ...MOTION.swell },
  speed: { type: 'num', label: 'Rotation speed', value: MOTION.speed, min: 2, max: 50, unit: '', group: 'Vortex' },
  boost: { type: 'num', label: 'Listening boost', value: MOTION.boost, min: 1, max: 5, unit: '×', dots: true, group: 'Vortex' },
  size: { type: 'num', label: 'Hold scale', value: MOTION.size, min: 100, max: 130, unit: '%', group: 'Vortex' },
  blur: { type: 'num', label: 'Diffusion', value: MOTION.blur, min: 8, max: 40, unit: 'px', group: 'Surface' },
  palette: { type: 'pick', label: 'Spectral palette', value: MOTION.palette, group: 'Surface', options: [{ label: 'Azure', color: '#007AFF' }, { label: 'Siri', color: '#7B61FF' }, { label: 'Emerald', color: '#10B981' }, { label: 'White', color: '#d1d1d6' }] },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

const PAL = [['#00F0FF', '#007AFF', '#38BDF8'], ['#FF2D95', '#7B61FF', '#00E0FF'], ['#10B981', '#34D399', '#06B6D4'], ['#d1d1d6', '#ffffff', '#aeaeb2']]
const MASK = 'radial-gradient(closest-side, transparent 60%, #000 69%, #000 84%, transparent 98%)'
const Mic = () => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11.5" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></svg>

export default function VoiceVortex({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion()
  const rings = useRef([]), live = useRef(m), [held, setHeld] = useState(false), heldRef = useRef(false), pressed = useRef(false)
  live.current = m; heldRef.current = held
  useEffect(() => {
    let a = 0, s = 1, sv = 0, raf = 0, last = 0
    const frame = now => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0, t = now / 1000; last = now
      const v = live.current, L = heldRef.current
      a += dt * 60 * (v.speed / 10) * (L ? v.boost : 1)
      const target = L ? v.size / 100 : 1
      if (still) s = target; else { sv += (((target - s) * v.swell.stiffness - sv * v.swell.damping) / v.swell.mass) * dt; s += sv * dt }
      const voice = L && !still ? 0.04 * (Math.sin(t * 9.1) + 0.6 * Math.sin(t * 13.7 + 1) + 0.4 * Math.sin(t * 5.3)) / 2 + 0.02 * Math.abs(Math.sin(t * 3.1)) : 0
      const k = s * (1 + voice + (!L && !still ? 0.015 * Math.sin(t * 1.6) : 0)), b = v.blur * (L ? 0.7 : 1)
      const [r1, r2, r3] = rings.current
      if (r1) { r1.style.transform = `rotate(${a}deg) scale(${k})`; r1.style.filter = `blur(${b * 0.6}px)` }
      if (r2) { r2.style.transform = `rotate(${-a * 0.7 + 40}deg) scale(${k * 1.05})`; r2.style.filter = `blur(${b * 0.7}px)` }
      if (r3) { r3.style.transform = `rotate(${a * 0.35 + 120}deg) scale(${k})`; r3.style.filter = `blur(${b}px)` }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    // intro: one short hold so the tile shows what it does
    const auto = !!window.__phAuto, a1 = auto ? 0 : setTimeout(() => setHeld(true), 600), a2 = auto ? 0 : setTimeout(() => { if (!pressed.current) setHeld(false) }, 1700)
    return () => { cancelAnimationFrame(raf); clearTimeout(a1); clearTimeout(a2) }
  }, [still])

  const c = PAL[m.palette] || PAL[0], bg = `conic-gradient(${c[0]}, ${c[1]}, ${c[2]}, ${c[0]})`
  const ring = (i, extra) => <span ref={el => (rings.current[i] = el)} aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: bg, WebkitMask: MASK, mask: MASK, willChange: 'transform, filter', ...extra }} />
  const press = e => { pressed.current = true; e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); cue(e.currentTarget, 'rise', m); setHeld(true) }
  const let_go = e => { pressed.current = false; if (heldRef.current) cue(e.currentTarget, 'fall', m); setHeld(false) }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, fontFamily: 'Inter, system-ui, sans-serif' }}>
      <button aria-label="Hold to speak" aria-pressed={held} onPointerDown={press} onPointerUp={let_go} onPointerCancel={() => setHeld(false)}
        onKeyDown={e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { cue(e.currentTarget, 'rise', m); setHeld(true) } }} onKeyUp={let_go}
        style={{ position: 'relative', width: 180, height: 180, border: 0, padding: 0, background: 'none', borderRadius: '50%', cursor: 'pointer', touchAction: 'none' }}>
        {ring(2, { inset: '-10%', opacity: 0.45 })}
        {ring(0)}
        {ring(1, { opacity: 0.8 })}
        <span style={{ position: 'absolute', inset: '31%', borderRadius: '50%', background: 'var(--demo-card, #ffffff)', display: 'grid', placeItems: 'center', color: '#8E8E93',
          boxShadow: 'var(--demo-sh-card, 0 0 0 1px rgba(0,0,0,.04), 0 12px 28px -10px rgba(0,0,0,.18))' }}><Mic /></span>
      </button>
      <span style={{ fontSize: 14, fontWeight: 500, lineHeight: 1.2, color: 'var(--demo-ink2, #66666d)' }}>{held ? 'Listening…' : 'Hold to speak'}</span>
    </div>
  )
}
