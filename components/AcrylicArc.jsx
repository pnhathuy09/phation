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

const SCALE = 1.5 // cards are drawn at 84 × 122 and shown 1.5× (126 × 183)
// 16 acrylic collectible cards on a curve. Drag or scroll to turn the set (it coasts, then settles on a card); tap a
// side card to bring it to the centre; tap the centre card and it lifts toward you and tilts with the pointer.

export const MOTION = {
  focus: { type: 'spring', stiffness: 170, damping: 26, mass: 1 }, // turning to a tapped card / settling
  lift: { type: 'spring', stiffness: 300, damping: 26, mass: 1 },  // centre card lifting out
  coast: 420, // ms of drag momentum before it settles
  mode: 0, curve: 42, spread: 104, pitch: 6, dof: 4, rim: 70, sweep: 0,
}
export const params = {
  focus: { type: 'spring', label: 'Focus turn', ...MOTION.focus },
  lift: { type: 'spring', label: 'Card lift', ...MOTION.lift },
  coast: { type: 'ms', label: 'Momentum', value: MOTION.coast, min: 100, max: 1200 },
  mode: { type: 'pick', label: 'Camera mode', value: MOTION.mode, group: 'Camera', options: [{ label: 'Arc' }, { label: 'Spiral' }, { label: 'Side' }] },
  curve: { type: 'num', label: 'Arc curve', value: MOTION.curve, min: 10, max: 90, unit: '°', group: 'Camera' },
  spread: { type: 'num', label: 'Card spread', value: MOTION.spread, min: 40, max: 140, unit: 'px', group: 'Camera' },
  pitch: { type: 'num', label: 'Tilt pitch', value: MOTION.pitch, min: -12, max: 12, step: 6, unit: '°', dots: true, group: 'Camera' },
  dof: { type: 'num', label: 'Depth blur', value: MOTION.dof, min: 0, max: 12, unit: 'px', group: 'Surface' },
  rim: { type: 'num', label: 'Acrylic rim', value: MOTION.rim, min: 0, max: 100, unit: '%', group: 'Surface' },
  sweep: { type: 'pick', label: 'Auto sweep', value: MOTION.sweep, toggle: true, group: 'Motion', options: [{ label: 'Off' }, { label: 'On' }] },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

const N = 16, NAMES = ['Lumen', 'Drift', 'Halo', 'Ember', 'Tide', 'Quartz', 'Nova', 'Fern', 'Opal', 'Echo', 'Prism', 'Aster', 'Ion', 'Moss', 'Vela', 'Zinc']
// card art: Huy's editorial collection (11 photos); the last 5 cards reuse every other one until more are added
const PICS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 2, 4, 6, 8, 10].map(n => `/img/gal/gal-${String(n).padStart(2, '0')}.webp`)
const art = i => `linear-gradient(180deg, transparent 34%, rgba(0,0,0,.5) 66%, rgba(0,0,0,.78)), center / cover no-repeat url(${PICS[i % PICS.length]})`

export default function AcrylicArc({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion()
  const box = useRef(null), rig = useRef(null), cards = useRef([]), labels = useRef([]), live = useRef(m)
  live.current = m
  useEffect(() => {
    const el = box.current
    let rot = 0, rv = 0, target = 0, vel = 0, coastLeft = 0, drag = null, moved = 0, pop = 0, popV = 0, popT = 0, tilt = { x: 0, y: 0 }, tiltT = { x: 0, y: 0 }, wheel = 0, raf = 0, last = 0, detent = 0
    const wrap = p => ((p % N) + N + N / 2) % N - N / 2
    const down = e => { drag = { x: e.clientX, rot, t: performance.now() }; moved = 0; vel = 0; el.setPointerCapture(e.pointerId); el.style.cursor = 'grabbing' }
    const move = e => {
      const r = el.getBoundingClientRect(); tiltT = { x: ((e.clientY - r.top) / r.height - 0.5) * -16, y: ((e.clientX - r.left) / r.width - 0.5) * 22 }
      if (!drag) return
      const dx = e.clientX - drag.x; moved = Math.max(moved, Math.abs(dx)); if (moved > 4) popT = 0
      const now = performance.now(), nr = drag.rot - dx / (live.current.spread * 0.55 + 30)
      vel = (nr - rot) / Math.max(0.008, (now - (drag.lt || drag.t)) / 1000); drag.lt = now; rot = nr; target = rot; rv = 0
    }
    const up = e => {
      if (!drag) return; el.style.cursor = 'grab'
      if (moved <= 4) { const c = e.target.closest?.('[data-i]'); if (c) { const p = wrap(+c.dataset.i - rot); if (Math.abs(p) < 0.5) { popT = popT ? 0 : 1; cue(el, popT ? 'pop' : 'swish', live.current) } else { popT = 0; target = rot + p } } vel = 0 }
      else { // project the coast (∫ v·e^(−5t) over the momentum window), snap to that card, and let the spring carry the throw into it
        const T = live.current.coast / 1000; target = Math.round(rot + vel * (1 - Math.exp(-5 * T)) / 5); rv = vel; vel = 0 }
      drag = null
    }
    const onWheel = e => { e.preventDefault(); popT = 0; rot += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) / 260; target = null; vel = 0; wheel = 0.18 }
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    el.addEventListener('wheel', onWheel, { passive: false })
    const intro = window.__phAuto ? 0 : setTimeout(() => { target = 2 }, 500) // turn two cards once, then rest
    const frame = now => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now
      const v = live.current
      if (!drag) {
        if (coastLeft > 0 && !still) { rot += vel * dt; vel *= Math.exp(-dt * 5); coastLeft -= dt; if (coastLeft <= 0) target = Math.round(rot) }
        else if (v.sweep && !still && !popT) { rot += dt * 0.35; target = null }
        else if (wheel > 0) wheel -= dt
        else {
          if (target == null) target = Math.round(rot)
          if (still) rot = target; else { rv += (((target - rot) * v.focus.stiffness - rv * v.focus.damping) / v.focus.mass) * dt; rot += rv * dt }
        }
      }
      // a soft detent each time a card passes the centre, only while the visitor is turning the set
      if (Math.round(rot) !== detent) { detent = Math.round(rot); if (drag || coastLeft > 0 || wheel > 0 || Math.abs(rv) > 0.3) cue(el, 'tick', { ...v, gap: 30 }) }
      if (still) pop = popT; else { popV += (((popT - pop) * v.lift.stiffness - popV * v.lift.damping) / v.lift.mass) * dt; pop += popV * dt }
      tilt.x += (tiltT.x - tilt.x) * (1 - Math.exp(-dt * 8)); tilt.y += (tiltT.y - tilt.y) * (1 - Math.exp(-dt * 8))
      const dist = 64 + v.spread * 0.5, step = (v.curve / 5.5) * Math.PI / 180, R = dist / Math.max(0.02, step)
      cards.current.forEach((c, i) => {
        if (!c) return
        const p = wrap(i - rot), ap = Math.abs(p)
        let tf
        if (v.mode === 0) { const th = p * step; tf = `translate3d(${R * Math.sin(th)}px,0,${R * Math.cos(th) - R}px) rotateY(${th}rad)` }
        else if (v.mode === 1) { const th = p * 0.55, r = 170; tf = `translate3d(${r * Math.sin(th)}px,${p * (12 + v.spread * 0.18)}px,${r * Math.cos(th) - r}px) rotateY(${th}rad)` }
        else tf = `translate3d(${p * v.spread * 0.32}px,0,${-ap * 14}px) rotateY(-58deg)`
        if (ap < 0.5 && pop > 0.001) tf += ` translateZ(${pop * 70}px) rotateX(${tilt.x * pop}deg) rotateY(${tilt.y * pop}deg)`
        c.style.transform = tf
        const b = ap < 0.5 ? 0 : (Math.min(ap, 5) / 5) * v.dof
        c.style.filter = b > 0.05 ? `blur(${b.toFixed(2)}px)` : 'none'
        c.style.opacity = ap > 5 ? Math.max(0, 1 - (ap - 5) * 0.8) : 1
        // copy only reads near the front: number and name read on the front three cards and are gone before a card reaches the stage edge, so the stage edge never cuts a word
        const lo = Math.min(1, Math.max(0, 1 - (ap - 1.2) / 0.6)).toFixed(3); for (const t of labels.current[i] || []) if (t) t.style.opacity = lo
      })
      if (rig.current) rig.current.style.transform = `scale(${SCALE}) rotateX(${-v.pitch}deg)` // SCALE: the whole set reads larger in the frame
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(raf); clearTimeout(intro); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); el.removeEventListener('wheel', onWheel) }
  }, [still])

  const rim = m.rim / 100
  return (
    <div ref={box} style={{ position: 'relative', width: 380, height: 280, perspective: 900, perspectiveOrigin: '50% 45%', touchAction: 'none', cursor: 'grab', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div ref={rig} style={{ position: 'absolute', left: '50%', top: '50%', transformStyle: 'preserve-3d' }}>
        {NAMES.map((n, i) => (
          <div key={n} data-i={i} ref={el => (cards.current[i] = el)}
            style={{ position: 'absolute', left: -42, top: -61, width: 84, height: 122, padding: 3, borderRadius: 11, display: 'flex', flexDirection: 'column', gap: 3, cursor: 'pointer', backfaceVisibility: 'hidden', willChange: 'transform, filter',
              background: 'rgba(255,255,255,.28)', border: `1px solid rgba(255,255,255,${rim})`,
              boxShadow: `inset 0 0 0 1px rgba(255,255,255,${rim * 0.5}), 2px 2px 0 0 rgba(220,224,232,${rim * 0.75}), 0 14px 24px -12px rgba(0,0,0,.45)` }}>
            <div style={{ flex: 1, borderRadius: 8, background: art(i), display: 'flex', alignItems: 'flex-end', padding: 8, color: '#ffffff', textShadow: '0 1px 6px rgba(0,0,0,.45)', font: '600 15px/1 Inter, system-ui, sans-serif', letterSpacing: '-.04em' }}>{<span ref={el => { (labels.current[i] ||= [])[0] = el }}>{String(i + 1).padStart(2, '0')}</span>}</div>
            <div style={{ height: 20, borderRadius: 7, background: '#ffffff', color: '#161618', display: 'flex', alignItems: 'center', padding: '0 8px', fontSize: 9, fontWeight: 600 }}><span ref={el => { (labels.current[i] ||= [])[1] = el }}>{n}</span></div>
            <span aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: 'inherit', background: `linear-gradient(118deg, rgba(255,255,255,${rim * 0.55}) 0%, transparent 36%)`, pointerEvents: 'none' }} />
          </div>
        ))}
      </div>
    </div>
  )
}
