import { useEffect, useRef, useState } from 'react'
import { motion, useMotionValue, useTransform, animate } from 'motion/react'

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

// Light dimmer: a tall pill slider dims the room. The fill follows the finger 1:1, the room photo
// darkens and warms with it, and the percentage updates live. Let go past the ends and it springs back.
const H = 220

// Motion values. Phation Studio exports this object: paste a tuned one over it.
export const MOTION = {
  intro: [0.16, 1, 0.3, 1], // demo's opening move 35% → 80%
  introMs: 1100,
  back: { type: 'spring', stiffness: 500, damping: 30, mass: 1 }, // overdrag spring-back
}
export const params = {
  intro: { type: 'ease', label: 'Intro curve', value: MOTION.intro },
  back: { type: 'spring', label: 'Spring-back', ...MOTION.back },
  introMs: { type: 'ms', label: 'Intro move', value: MOTION.introMs, min: 200, max: 2500 },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

export default function LightDimmer({ values }) {
  const m = { ...MOTION, ...values }
  const v = useMotionValue(0.35) // 0..1 brightness
  const track = useRef(null), [pct, setPct] = useState(35)
  useEffect(() => v.on('change', x => setPct(Math.round(Math.min(1, Math.max(0, x)) * 100))), [])
  useEffect(() => { if (window.__phAuto) return; const c = animate(v, 0.8, { duration: m.introMs / 1000, ease: m.intro, delay: 0.6 }); return () => c.stop() }, [])
  const fillH = useTransform(v, x => Math.min(1.08, Math.max(-0.05, x)) * H)
  const bright = useTransform(v, x => `brightness(${0.35 + 0.75 * Math.min(1, Math.max(0, x))}) saturate(${0.7 + 0.4 * x})`)
  const glow = useTransform(v, x => Math.min(1, Math.max(0, x)) * 0.55)
  const step = useRef(-1)
  const setFrom = e => { const r = track.current.getBoundingClientRect(), x = 1 - (e.clientY - r.top) / r.height; v.set(x)
    const k = Math.round(Math.min(1, Math.max(0, x)) * 20); if (k !== step.current) { step.current = k; cue(track.current, 'tick', { ...m, gap: 20, pitch: 0.7 + k / 25 }) } } // a detent every 5%
  const release = () => { const x = v.get(); if (x > 1 || x < 0) { cue(track.current, 'thunk', m); } if (x > 1 || x < 0) animate(v, Math.min(1, Math.max(0, x)), { type: 'spring', ...m.back }) }
  return (
    <div style={{ position: 'relative', width: 420, height: 300, borderRadius: 22, overflow: 'hidden', fontFamily: 'Inter, system-ui, sans-serif', userSelect: 'none' }}>
      <motion.img src="/img/gal/gal-13.webp" alt="Café interior" draggable="false" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 70%', filter: bright }} />
      <motion.div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(60% 50% at 52% 28%, rgba(255,190,110,.9), transparent 70%)', mixBlendMode: 'soft-light', opacity: glow, pointerEvents: 'none' }} />
      <div aria-hidden style={{ position: 'absolute', left: 0, bottom: 0, width: 280, height: 140, background: 'radial-gradient(120% 100% at 0% 100%, rgba(20,14,10,.78), rgba(20,14,10,.35) 45%, rgba(20,14,10,0) 75%)', pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', left: 20, bottom: 18, color: '#fff', textShadow: '0 1px 10px rgba(0,0,0,.4)' }}>
        <div style={{ fontSize: 12, opacity: 0.92 }}>Café · Ceiling lights</div>
        <div style={{ fontSize: 38, fontWeight: 500, letterSpacing: '-.03em', fontVariantNumeric: 'tabular-nums' }}>{pct}%</div>
      </div>
      <div ref={track} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); setFrom(e) }} onPointerMove={e => e.buttons && setFrom(e)} onPointerUp={release}
        style={{ position: 'absolute', right: 22, top: 40, width: 64, height: H, borderRadius: 26, overflow: 'hidden', cursor: 'ns-resize', touchAction: 'none',
          background: 'rgba(30,22,18,.35)', backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.2)' }}>
        <motion.div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: fillH, background: 'rgba(255,255,255,.92)' }} />
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#3a2a20" strokeWidth="1.8" strokeLinecap="round" style={{ position: 'absolute', left: 21, bottom: 16, pointerEvents: 'none' }}><path d="M12 3v3M5 9h14l-2 6H7zM10 19h4" /></svg>
      </div>
    </div>
  )
}
