import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'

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

// AI prompt bar with a directional aura: the bezel is brightest on one side and that peak swings toward the pointer.
// Focus lifts it; Enter sends it into Thinking (the aura orbits the pill for 1.5 s) and the answer expands out of the
// search pill: the card starts as the pill's exact shape tucked under it, then a spring pulls its top and bottom edges
// down to the panel while the corners ease from pill to card (clip-path + translate, no layout). The reply then decodes
// letter by letter: each letter starts as flickering braille pixels in the aura colour and resolves left to right.
// Everything runs in the one rAF loop below, written straight to the DOM; the card always holds its space.

export const MOTION = {
  magnet: { type: 'spring', stiffness: 40, damping: 11, mass: 1 }, // how the bright side swings to the pointer
  think: 1500,  // ms the aura orbits before the answer
  rise: { type: 'spring', stiffness: 170, damping: 24, mass: 1 }, // answer card in (ζ ≈ 0.92: settles, no visible bounce)
  decode: 14,   // ms between letters as the reply decodes
  orbit: 14,    // tenths of a turn per second while thinking (1.4 turns/s)
  theme: 0, bezel: 8, glow: 60, follow: 1,
}
export const params = {
  magnet: { type: 'spring', label: 'Aura swing', ...MOTION.magnet },
  think: { type: 'ms', label: 'Thinking', value: MOTION.think, min: 500, max: 3000, step: 50 },
  rise: { type: 'spring', label: 'Answer rise', ...MOTION.rise },
  decode: { type: 'ms', label: 'Decode per letter', value: MOTION.decode, min: 4, max: 40 },
  orbit: { type: 'num', label: 'Orbit speed', value: MOTION.orbit, min: 5, max: 40, unit: '', group: 'Aura' },
  theme: { type: 'pick', label: 'Aura theme', value: MOTION.theme, group: 'Aura', options: [{ label: 'Cobalt', color: '#0055FF' }, { label: 'Holo', color: '#FF4FD8' }, { label: 'Solar', color: '#FF5A1F' }, { label: 'Mono', color: '#6e6e73' }] },
  bezel: { type: 'num', label: 'Bezel width', value: MOTION.bezel, min: 4, max: 16, unit: 'px', group: 'Aura' },
  glow: { type: 'num', label: 'Glow', value: MOTION.glow, min: 0, max: 100, unit: '%', group: 'Aura' },
  follow: { type: 'pick', label: 'Cursor magnet', value: MOTION.follow, toggle: true, group: 'Motion', options: [{ label: 'Off' }, { label: 'On' }] },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

const REPLY = 'Rise in 620 ms on (0.2, 0.9, 0.25, 1), leave in 450 ms. No bounce on a payment sheet.'
// the answer follows what was asked (a few canned topics, a plain fallback); kept to ~2 lines so the card height holds
const replyFor = q => /da ?lat|weekend|trip|travel/i.test(q) ? 'Sat: Xuan Huong Lake at sunrise, coffee in the pines. Sun: Langbiang hike, then the night market.'
  : /calm|sheet|bounce|soft|ease/i.test(q) || !q.trim() ? REPLY
  : `Three quick ideas for “${q.length > 28 ? q.slice(0, 27) + '…' : q}”, each one step, ready in a minute.`
const WHO = 'Phation AI', WHO_N = WHO.replace(/ /g, '').length
const PIX = '⠁⠂⠄⡀⠈⠐⠠⢀⠃⠘⠤⣀⠿⡇⢸⠶⣤⠛' // braille cells read as tiny lit pixels
// one span per letter: the real letter holds the width (so nothing reflows), a pixel glyph sits on top until it resolves
const Decoded = ({ text, from, refs, ...rest }) => {
  let n = from
  return <div {...rest}>{text.split(' ').map((w, wi, all) => (
    <span key={wi}><span style={{ whiteSpace: 'nowrap' }}>{[...w].map((ch, ci) => { const k = n++; return (
      <span key={ci} ref={el => (refs.current[k] = el)} style={{ position: 'relative', display: 'inline-block' }}>
        <span style={{ opacity: 0 }}>{ch}</span>
        <b aria-hidden="true" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: '1.25em', lineHeight: 1, color: 'var(--acc)', textShadow: '0 0 4px var(--acc), 0 0 10px var(--acc)', opacity: 0 }}>⠿</b>
      </span>) })}</span>{wi < all.length - 1 ? ' ' : ''}</span>))}</div>
}

const TH = [['#0055FF', '#00A3FF', '#A5B4FC', '#E0E7FF'], ['#FF4FD8', '#7DF9FF', '#B794F6', '#FFF3B0'], ['#FF5A1F', '#FFB020', '#FFD6A5', '#FFF1E0'], ['#1d1d1f', '#6e6e73', '#c7c7cc', '#f2f2f7']]
const Spark = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 2.5l1.6 4.9 4.9 1.6-4.9 1.6L9 15.5l-1.6-4.9L2.5 9l4.9-1.6z" /><path d="M17.5 12.5l.95 2.55 2.55.95-2.55.95-.95 2.55-.95-2.55-2.55-.95 2.55-.95z" opacity=".7" /></svg>
const Plane = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d="M21 3L10.5 13.5" /><path d="M21 3l-6.5 18-4-7.5L3 9.5z" /></svg>

export default function AuraInput({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion()
  const wrap = useRef(null), live = useRef(m), [state, setState] = useState('idle'), [q, setQ] = useState(''), [answer, setAnswer] = useState(null), [asked, setAsked] = useState('')
  live.current = m
  const st = useRef(state); st.current = state
  const ans = useRef(answer); ans.current = answer
  const card = useRef(null), surf = useRef(null), chars = useRef([])
  const c = TH[m.theme] || TH[0]

  useEffect(() => {
    let ang = 270, vel = 0, mag = null, think = 0, raf = 0, last = 0
    let p = 0, pv = 0, lift = 0, lv = 0 // card expansion, bar lift (springs)
    let t0 = null, done = false; const shown = [], swap = [] // decode clock, per-letter state
    const step = (x, xv, to, sp, dt, k = 1) => { const a = ((to - x) * sp.stiffness * k - xv * sp.damping * Math.sqrt(k)) / sp.mass; xv += a * dt; return [x + xv * dt, xv] }
    const onMove = e => {
      const r = wrap.current?.getBoundingClientRect(); if (!r || !live.current.follow) { mag = null; return }
      const near = e.clientX > r.left - 120 && e.clientX < r.right + 120 && e.clientY > r.top - 120 && e.clientY < r.bottom + 120
      mag = near ? (Math.atan2((e.clientX - (r.left + r.width / 2)) / (r.width / r.height) * 1.4, -(e.clientY - (r.top + r.height / 2))) * 180 / Math.PI + 360) % 360 : null
    }
    addEventListener('pointermove', onMove)
    const frame = now => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0, t = now / 1000; last = now
      if (!dt) { raf = requestAnimationFrame(frame); return }
      const v = live.current, el = wrap.current
      if (st.current === 'thinking') {
        ang = (ang + dt * 36 * v.orbit) % 360; think += dt * 1000
        if (think >= v.think) { think = 0; cue(el, 'chime', v); setAnswer(true); setState('idle') }
      } else {
        think = 0
        const target = mag ?? 270, d = ((target - ang + 540) % 360) - 180
        if (still) ang = target; else { vel += ((d * v.magnet.stiffness - vel * v.magnet.damping) / v.magnet.mass) * dt; ang = (ang + vel * dt + 360) % 360 }
      }
      const breath = st.current === 'idle' && !still ? 0.78 + 0.22 * Math.sin(t * 1.3) : st.current === 'thinking' ? 1.25 : 1.15
      if (el) { el.style.setProperty('--ang', `${ang}deg`); el.style.setProperty('--breath', breath) }
      // answer card: expands out of the pill on the rise spring, folds back 1.8× stiffer (exits are quicker than entrances)
      const on = ans.current ? 1 : 0, k = on ? 1 : 1.8
      if (still) { p = on; pv = 0; lift = st.current !== 'idle' ? 1 : 0 } else {
        ;[p, pv] = step(p, pv, on, v.rise, dt, k)
        ;[lift, lv] = step(lift, lv, st.current !== 'idle' ? 1 : 0, { stiffness: 300, damping: 28, mass: 1 }, dt)
      }
      if (el) { el.style.transform = `translate3d(0, ${(-2 * lift).toFixed(2)}px, 0)`; el.style.setProperty('--lift', Math.max(0, lift).toFixed(3)) }
      const cEl = card.current, sEl = surf.current
      if (cEl && sEl && el) {
        // geometry: where the pill's inner face sits relative to the card (offsets ignore transforms, so no layout thrash)
        const bz = v.bezel, barH = el.offsetHeight - 2 * bz, dy = el.offsetTop + bz - cEl.offsetTop, H = cEl.offsetHeight
        const e = Math.max(0, p), h = Math.max(barH, barH + (H - barH) * e)
        const side = bz * Math.max(0, 1 - e), r = barH / 2 + (16 - barH / 2) * Math.min(1, e)
        const stretch = still ? 0 : Math.max(-0.012, Math.min(0.02, pv * 0.004)) // optical stretch while it travels
        cEl.style.transform = `translate3d(0, ${(dy * (1 - Math.min(1, e))).toFixed(2)}px, 0) scaleY(${(1 + stretch).toFixed(4)})`
        sEl.style.clipPath = `inset(0px ${side.toFixed(2)}px ${Math.max(0, H - h).toFixed(2)}px round ${r.toFixed(2)}px)`
        cEl.style.opacity = Math.min(1, p * 4).toFixed(3) // visible almost at once: it is born under the pill
        cEl.style.pointerEvents = p > 0.5 ? 'auto' : 'none'
        // decode: starts once the panel is half open, letters resolve left to right with a little jitter
        if (!on) { if (t0 !== null || !done) { t0 = null; done = false; chars.current.forEach((c, n) => { if (c) { c.firstChild.style.opacity = '0'; c.lastChild.style.opacity = '0' } shown[n] = 0 }) } }
        else if (t0 === null && p > 0.5) t0 = now
        if (on && t0 !== null && !done) {
          let all = true
          chars.current.forEach((c, n) => {
            if (!c) return
            const at = t0 + (n < WHO_N ? n * v.decode * 0.6 : 120 + (n - WHO_N) * v.decode) + ((n * 37) % 5) * 9
            const q = still ? 1 : Math.max(0, Math.min(1, (now - at) / 140))
            if (q < 1) all = false
            if (q !== shown[n]) { shown[n] = q; c.firstChild.style.opacity = q.toFixed(3) }
            const pre = now > at - 260 // pixels light up shortly before their letter resolves
            if (q < 1 && pre && now - (swap[n] || 0) > 50 + (n % 3) * 15) {
              swap[n] = now; c.lastChild.textContent = PIX[(Math.random() * PIX.length) | 0]
              c.lastChild.style.opacity = ((0.35 + Math.random() * 0.65) * (1 - q)).toFixed(3)
            } else if (q >= 1 && c.lastChild.style.opacity !== '0') c.lastChild.style.opacity = '0'
          })
          if (all) done = true
        }
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(raf); removeEventListener('pointermove', onMove) }
  }, [still])

  // short intro: the demo asks itself once, then rests
  useEffect(() => { if (window.__phAuto) return; const a = setTimeout(() => { setQ('Make the sheet calmer'); setAsked('Make the sheet calmer'); setState('thinking') }, 700); return () => clearTimeout(a) }, []) // intro (skipped while Auto play drives it)

  const send = e => { e.preventDefault(); cue(e.currentTarget, 'whoosh', m); setAnswer(null); if (!q.trim()) setQ('Make the sheet calmer'); setAsked(q.trim() || 'Make the sheet calmer'); setState('thinking') }
  const ring = `conic-gradient(from calc(var(--ang, 270deg) - 180deg), ${c[3]} 0deg, ${c[2]} 70deg, ${c[1]} 140deg, ${c[0]} 180deg, ${c[1]} 220deg, ${c[2]} 290deg, ${c[3]} 360deg)`
  return (
    <div style={{ width: 300, display: 'flex', flexDirection: 'column', gap: 12, fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div ref={wrap} style={{ position: 'relative', zIndex: 2, height: 52 + m.bezel * 2, willChange: 'transform', transformStyle: 'preserve-3d' }}>
        <div aria-hidden="true" style={{ position: 'absolute', inset: -6, borderRadius: 999, background: ring, filter: 'blur(16px)', opacity: `calc(${m.glow / 100} * var(--breath, 1))` }} />
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: 999, background: ring }} />
        <form onSubmit={send} style={{ position: 'absolute', inset: m.bezel, borderRadius: 999, background: 'var(--demo-card, #ffffff)', display: 'flex', alignItems: 'center', gap: 8, padding: '0 6px 0 14px',
          boxShadow: '0 18px 32px -16px rgba(0,40,140,calc(.45 * var(--lift, 0)))' }}>
          <span style={{ color: c[0], display: 'grid' }}><Spark /></span>
          <input value={q} onChange={e => { setQ(e.target.value); cue(e.currentTarget, 'blip', { ...m, gap: 45 }) }} onFocus={() => state === 'idle' && setState('active')} onBlur={() => state === 'active' && setState('idle')}
            placeholder="Ask me anything..." aria-label="Ask me anything" maxLength={80}
            style={{ flex: 1, minWidth: 0, height: '100%', border: 0, background: 'none', outline: 'none', font: '400 14px Inter, system-ui, sans-serif', color: 'var(--demo-ink, #161618)' }} />
          <motion.button type="submit" aria-label="Send" whileTap={{ scale: 0.97 }} transition={{ type: 'spring', stiffness: 600, damping: 30 }}
            style={{ width: 36, height: 36, borderRadius: 18, border: 0, display: 'grid', placeItems: 'center', cursor: 'pointer', background: 'var(--demo-pill, #161618)', color: '#fff' }}><Plane /></motion.button>
        </form>
      </div>
      {/* answer card: always in the layout (so nothing jumps). The outer layer carries the elevation as drop-shadows so the
          shadow follows the clipped shape; the surface is the 3-layer material: tinted base, sheen, rim. */}
      <div ref={card} role="status" aria-hidden={!answer}
        style={{ position: 'relative', zIndex: 1, opacity: 0, pointerEvents: 'none', transformOrigin: '50% 0%', '--acc': c[0],
          willChange: 'transform, filter, opacity', transformStyle: 'preserve-3d', backfaceVisibility: 'hidden',
          filter: 'drop-shadow(0 22px 26px rgba(15,23,42,.13)) drop-shadow(0 2px 4px rgba(15,23,42,.06))' }}>
        <div ref={surf} style={{ position: 'relative', padding: 16, borderRadius: 16, overflow: 'hidden', clipPath: 'inset(0 0 100% 0 round 26px)',
          background: `linear-gradient(180deg, var(--demo-card, #ffffff) 0%, var(--demo-card, #ffffff) 55%, color-mix(in srgb, var(--demo-card, #ffffff) 93%, ${c[2]}) 100%)`,
          boxShadow: 'inset 0 1px 1.5px color-mix(in srgb, rgba(255,255,255,.85), rgba(255,255,255,.1) var(--demo-dk, 0%)), inset 0 0 0 1px rgba(0,0,0,.04)',
          fontSize: 13, lineHeight: 1.5, color: 'var(--demo-ink, #161618)', fontVariantNumeric: 'tabular-nums' }}>
          <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle at 22% 14%, rgba(255,255,255,.45), transparent 72%)', opacity: 'calc(100% - var(--demo-dk, 0%) * .8)', pointerEvents: 'none' }} />
          <Decoded text={WHO} from={0} refs={chars} style={{ position: 'relative', fontSize: 12, color: 'var(--demo-ink2, #66666d)', marginBottom: 4 }} />
          <Decoded key={asked} text={replyFor(asked)} from={WHO_N} refs={chars} style={{ position: 'relative' }} />
        </div>
      </div>
    </div>
  )
}
