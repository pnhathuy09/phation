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

// Dual-lens optical agent: two glass lenses orbit each other on a figure-eight above a frosted card. A pearl light
// leak on the left rim tracks the pointer's height. Ask something: the lenses tighten and speed up, the status words
// light up letter by letter, then the lenses merge into one bright core when the answer is ready.

export const MOTION = {
  rim: { type: 'spring', stiffness: 90, damping: 16, mass: 1 },     // left rim light following the pointer's height
  merge: { type: 'spring', stiffness: 140, damping: 14, mass: 1 },  // lens gap opening / closing between states
  think: 2700,  // ms from send to Complete (three status words)
  orbit: 10,    // tenths of the base orbit speed (1.0×)
  sweep: 10,    // tenths of the letter sweep speed
  blur: 6.5, glow: 70, state: 0, dark: 0,
}
export const params = {
  rim: { type: 'spring', label: 'Rim follow', ...MOTION.rim },
  merge: { type: 'spring', label: 'Lens merge', ...MOTION.merge },
  think: { type: 'ms', label: 'Thinking', value: MOTION.think, min: 1200, max: 5000, step: 100 },
  state: { type: 'pick', label: 'Agent state', value: MOTION.state, group: 'Agent', options: [{ label: 'Idle' }, { label: 'Thinking' }, { label: 'Complete' }] },
  orbit: { type: 'num', label: 'Orbit speed', value: MOTION.orbit, min: 2, max: 30, unit: '', group: 'Orb' },
  blur: { type: 'num', label: 'Orb blur', value: MOTION.blur, min: 2, max: 16, step: 0.5, unit: 'px', group: 'Orb' },
  glow: { type: 'num', label: 'Rim glow', value: MOTION.glow, min: 0, max: 100, unit: '%', group: 'Glass' },
  sweep: { type: 'num', label: 'Sweep speed', value: MOTION.sweep, min: 5, max: 30, unit: '', group: 'Glass' },
  dark: { type: 'pick', label: 'Dark mode', value: MOTION.dark, toggle: true, group: 'Glass', options: [{ label: 'Off' }, { label: 'On' }] },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

const WORDS = ['Thinking...', 'Analyzing...', 'Synthesizing...']
const CHIPS = ['Summarise this', 'Find risks', 'Draft a reply']
const Up = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
const Check = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>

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

export default function OpticalAgent({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion()
  const box = useRef(null), rimEl = useRef(null), lens = useRef([]), core = useRef(null), chars = useRef([]), live = useRef(m)
  const [state, setState] = useState(['idle', 'thinking', 'complete'][m.state] || 'idle'), [word, setWord] = useState(0), [q, setQ] = useState('')
  const st = useRef(state), timers = useRef([])
  live.current = m; st.current = state
  const siteDark = useSiteDark(box), dk = !!m.dark || siteDark

  const clear = () => { timers.current.forEach(clearTimeout); timers.current = [] }
  const run = () => {
    clear(); setState('thinking'); setWord(0)
    const step = live.current.think / 3
    const v = live.current; cue(box.current, 'whoosh', v)
    timers.current.push(setTimeout(() => { cue(box.current, 'blip', v); setWord(1) }, step), setTimeout(() => { cue(box.current, 'blip', { ...v, pitch: 1.2 }); setWord(2) }, step * 2),
      setTimeout(() => { cue(box.current, 'chime', v); setState('complete') }, live.current.think), setTimeout(() => { setState('idle'); setQ('') }, live.current.think + 2600))
  }
  // Studio's Agent state pick drives the demo directly
  useEffect(() => { clear(); setWord(0); setState(['idle', 'thinking', 'complete'][m.state] || 'idle') }, [m.state])
  useEffect(() => { const a = window.__phAuto ? 0 : setTimeout(run, 700); return () => { clearTimeout(a); clear() } }, []) // intro: one ask (skipped while Auto play drives it)

  useEffect(() => {
    const el = box.current
    let ry = 0.35, rv = 0, ty = 0.35, gap = 1, gv = 0, ph = 0, sw = 0, raf = 0, last = 0
    const move = e => { const r = el.getBoundingClientRect(); ty = Math.min(0.9, Math.max(0.1, (e.clientY - r.top) / r.height)) }
    el.addEventListener('pointermove', move)
    const frame = now => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now
      const v = live.current, s = st.current
      const tgap = s === 'complete' ? 0 : s === 'thinking' ? 0.62 : 1
      if (still) { ry = ty; gap = tgap } else {
        rv += (((ty - ry) * v.rim.stiffness - rv * v.rim.damping) / v.rim.mass) * dt; ry += rv * dt
        gv += (((tgap - gap) * v.merge.stiffness - gv * v.merge.damping) / v.merge.mass) * dt; gap += gv * dt
        ph += dt * 1.1 * (v.orbit / 10) * (s === 'thinking' ? 2.2 : s === 'complete' ? 0.5 : 1)
        sw += dt * 1.6 * (v.sweep / 10)
      }
      if (rimEl.current) rimEl.current.style.background = `radial-gradient(40px 30px at 0% ${ry * 100}%, rgba(170,150,255,${0.9 * v.glow / 100}), transparent 70%),
        linear-gradient(180deg, transparent ${ry * 100 - 30}%, rgba(186,170,255,${0.55 * v.glow / 100}) ${ry * 100 - 8}%, rgba(140,230,255,${0.5 * v.glow / 100}) ${ry * 100 + 8}%, transparent ${ry * 100 + 30}%)`
      // figure-eight (lemniscate) — the two lenses sit half a period apart
      const R = 26 * gap
      lens.current.forEach((l, k) => {
        if (!l) return
        const a = ph + k * Math.PI, x = Math.sin(a) * R * 1.3, y = Math.sin(a * 2) * R * 0.42
        l.style.transform = `translate(${x}px, ${y}px)`; l.style.filter = `blur(${v.blur}px)`
      })
      if (core.current) {
        const near = 1 - gap, pulse = s === 'thinking' ? 0.5 + 0.5 * Math.sin(now / 160) : 0
        core.current.style.opacity = String(Math.min(1, 0.35 + near * 0.9 + pulse * 0.25))
        core.current.style.transform = `scale(${0.7 + near * 0.6 + pulse * 0.12})`
      }
      // letter sweep: a specular head travels across the word and wraps
      const cs = chars.current.filter(Boolean), n = cs.length
      if (n) { const head = ((sw * 8) % (n + 6)) - 3; cs.forEach((c, i) => { const d = Math.abs(i - head); c.style.opacity = String(0.38 + 0.62 * Math.max(0, 1 - d / 2.6)) }) }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(raf); el.removeEventListener('pointermove', move) }
  }, [still])

  const ink = dk ? '#f5f5f7' : '#1d1d1f', ink2 = dk ? '#8e8e93' : '#6e6e73'
  const label = state === 'thinking' ? WORDS[word] : state === 'complete' ? 'Ready · 3 sources' : 'How can I help?'
  chars.current = []
  const send = text => { if (st.current === 'thinking') return; setQ(text); run() }
  return (
    <div ref={box} style={{ position: 'relative', width: 340, fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div aria-hidden="true" style={{ position: 'relative', width: 140, height: 92, marginTop: 14, display: 'grid', placeItems: 'center' }}>
          {[0, 1].map(k => (
            <span key={k} ref={el => (lens.current[k] = el)} style={{ position: 'absolute', width: 62, height: 62, borderRadius: '50%', mixBlendMode: dk ? 'screen' : 'multiply', willChange: 'transform, filter',
              background: k ? 'radial-gradient(circle at 35% 30%, rgba(255,255,255,.9), rgba(120,200,255,.75) 40%, rgba(60,120,255,.35) 75%)'
                : 'radial-gradient(circle at 35% 30%, rgba(255,255,255,.9), rgba(190,150,255,.75) 40%, rgba(120,80,255,.35) 75%)' }} />
          ))}
          <span ref={core} style={{ position: 'absolute', width: 30, height: 30, borderRadius: '50%', background: 'radial-gradient(circle, #fff 0%, rgba(255,255,255,.85) 30%, rgba(200,230,255,0) 70%)',
            mixBlendMode: 'plus-lighter', filter: 'blur(2px)' }} />
        </div>
        <div aria-live="polite" style={{ marginTop: 6, height: 22, fontSize: 17, fontWeight: 500, letterSpacing: '-.01em', color: ink, display: 'flex', alignItems: 'center', gap: 6 }}>
          {state === 'complete' && <span style={{ color: '#34C759', display: 'grid' }}><Check /></span>}
          <span aria-label={label}>{[...label].map((c, i) => <span key={label + i} aria-hidden="true" ref={el => state === 'thinking' && el && chars.current.push(el)} style={{ whiteSpace: 'pre' }}>{c}</span>)}</span>
        </div>
        <div style={{ height: 16, marginTop: 4, fontSize: 12, color: ink2, maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{q && state !== 'idle' ? `“${q}”` : ''}</div>
        <div style={{ marginTop: 22, width: '100%' }}>
          <div style={{ display: 'flex', gap: 6, marginBottom: 8, justifyContent: 'center' }}>
            {CHIPS.map(c => <button key={c} onClick={() => send(c)} style={{ border: 0, cursor: 'pointer', height: 24, padding: '0 10px', borderRadius: 12, fontSize: 11, fontWeight: 500, fontFamily: 'inherit',
              background: dk ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.05)', color: ink2 }}>{c}</button>)}
          </div>
          <form onSubmit={e => { e.preventDefault(); if (q.trim()) send(q.trim()) }} style={{ position: 'relative', overflow: 'hidden', display: 'flex', alignItems: 'center', height: 40, padding: '0 5px 0 14px', borderRadius: 20,
            background: dk ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.85)', boxShadow: dk ? 'inset 0 0 0 1px rgba(255,255,255,.08)' : '0 0 0 1px rgba(0,0,0,.06), 0 4px 12px -6px rgba(0,0,0,.15)' }}>
            <i ref={rimEl} aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 40, pointerEvents: 'none',
              WebkitMask: 'linear-gradient(90deg, #000 0 2px, rgba(0,0,0,.35) 6px, transparent)', mask: 'linear-gradient(90deg, #000 0 2px, rgba(0,0,0,.35) 6px, transparent)' }} />
            <input value={q} onChange={e => { setQ(e.target.value); cue(e.currentTarget, 'blip', { ...live.current, gap: 45 }) }} disabled={state === 'thinking'} placeholder="Ask the agent..." aria-label="Ask the agent"
              style={{ flex: 1, minWidth: 0, border: 0, outline: 0, background: 'none', fontSize: 13, fontFamily: 'inherit', color: ink }} />
            <button type="submit" aria-label="Send" disabled={state === 'thinking'} style={{ width: 30, height: 30, border: 0, borderRadius: '50%', display: 'grid', placeItems: 'center', cursor: 'pointer',
              background: ink, color: dk ? '#111' : '#fff', opacity: state === 'thinking' ? 0.4 : 1 }}><Up /></button>
          </form>
        </div>
      </div>
    </div>
  )
}
