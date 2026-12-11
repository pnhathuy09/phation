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

// Text on path — a line of type that rides a wave. It drifts along on its own; drag it and it follows the finger 1:1
// along the curve, then coasts on its release speed (momentum that decays) back into the drift. Hover and the wave's
// amplitude swells on a spring, so the line bends harder. The path is redrawn every frame. One rAF loop with dt.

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
  drift: 40,        // px/s along the path
  decay: 0.08,      // momentum kept per second after a flick
  wave: 18,         // px amplitude at rest
  swell: 34,        // px amplitude on hover
}
export const params = {
  drift: { type: 'num', label: 'Drift', value: MOTION.drift, min: 0, max: 160, unit: ' px/s', group: 'Text' },
  decay: { type: 'num', label: 'Flick decay', value: MOTION.decay, min: 0.005, max: 0.5, step: 0.005, group: 'Text' },
  wave: { type: 'num', label: 'Wave', value: MOTION.wave, min: 0, max: 50, unit: ' px', group: 'Path' },
  swell: { type: 'num', label: 'Hover wave', value: MOTION.swell, min: 0, max: 60, unit: ' px', group: 'Path' },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

const W = 440, H = 220, LINE = 'MOTION THAT EXPLAINS A CHANGE · ONE DOMINANT MOVE AT A TIME · '

export default function TextOnPath({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion()
  const live = useRef(m); live.current = m
  const el = useRef({}), ref = k => n => { el.current[k] = n }
  const pid = useId().replace(/[^a-z0-9]/gi, '')
  const st = useRef({ off: 0, vel: 0, amp: sp(MOTION.wave), t: 0, drag: null, len: 1 })

  const down = e => { const s = st.current; e.currentTarget.setPointerCapture?.(e.pointerId); s.drag = { x0: e.clientX, o0: s.off, samples: [[performance.now(), e.clientX]] }; cue(el.current.root, 'tap', live.current) }
  const move = e => { const s = st.current, d = s.drag; if (!d) return; const r = el.current.root.getBoundingClientRect(), k = W / r.width; s.off = d.o0 + (e.clientX - d.x0) * k; const now = performance.now(); d.samples.push([now, e.clientX * k]); while (d.samples.length > 2 && now - d.samples[0][0] > 90) d.samples.shift() }
  const up = () => { const s = st.current, d = s.drag; if (!d) return; s.drag = null; const a = d.samples[0], b = d.samples[d.samples.length - 1]; s.vel = b[0] > a[0] ? (b[1] - a[1]) / (b[0] - a[0]) * 1000 : 0 }

  useFrame(dt => {
    const s = st.current, v = live.current, E = el.current
    s.t += dt
    if (!s.drag && !still) { s.vel = -v.drift + (s.vel + v.drift) * Math.pow(v.decay, dt); s.off += s.vel * dt }
    if (still) s.amp.x = s.amp.t; else stepSpring(s.amp, 160, 14, 1, dt)
    const a = s.amp.x, ph = still ? 0 : s.t * 1.2
    let d = `M -40 ${H / 2}`
    for (let x = -40; x <= W + 40; x += 10) d += ` L ${x} ${(H / 2 + Math.sin(x / 70 + ph) * a).toFixed(2)}`
    E.path.setAttribute('d', d)
    const len = E.text.getComputedTextLength() / 3 || 600 // the line is written three times: wrap by one copy
    s.off = ((s.off % len) - len) % len
    E.tp.setAttribute('startOffset', s.off.toFixed(2))
  })

  return (
    <div ref={ref('root')} onPointerEnter={() => { st.current.amp.t = live.current.swell }} onPointerLeave={() => { st.current.amp.t = live.current.wave }}
      style={{ width: W, height: H, borderRadius: 22, background: S.card, boxShadow: S.shCard, overflow: 'hidden', fontFamily: S.font, color: S.ink, position: 'relative' }}>
      <svg data-runs-off="" role="img" aria-label="Text on a wave, drag to scroll it" width={W} height={H} viewBox={`0 0 ${W} ${H}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{ display: 'block', cursor: 'grab', touchAction: 'pan-y', userSelect: 'none' }}>
        <defs><path ref={ref('path')} id={`${pid}p`} d={`M -40 ${H / 2} L ${W + 40} ${H / 2}`} /></defs>
        <text ref={ref('text')} style={{ fontSize: 20, fontWeight: 600, letterSpacing: '.04em', fill: 'var(--demo-ink, #161618)' }}>
          <textPath ref={ref('tp')} href={`#${pid}p`} startOffset="0">{LINE + LINE + LINE}</textPath>
        </text>
      </svg>
    </div>
  )
}
