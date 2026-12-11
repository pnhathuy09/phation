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

// Liquid voice split button: two pill hulls under an SVG metaball filter (blur → alpha threshold → composite), so they
// fuse and pinch apart like droplets. Tap the mic: the capsule springs out to a waveform pill and the cancel droplet
// is ejected to the right, stretching a liquid bridge until it snaps. Tap the pill to send, tap × to pull it back in.
// The icons, bars and timer sit on a second, unfiltered layer so they stay sharp.

export const MOTION = {
  capsule: { type: 'spring', stiffness: 260, damping: 22, mass: 1 }, // main pill 64 → 168 px
  droplet: { type: 'spring', stiffness: 170, damping: 15, mass: 1 }, // cancel droplet eject / retract (lags → bridge)
  eject: 104,   // px the cancel droplet travels right — close enough that a liquid neck stays at rest
  goo: 11,      // feGaussianBlur stdDeviation
  bars: 5, tone: 0, dark: 0, wave: 0,
}
export const params = {
  capsule: { type: 'spring', label: 'Capsule', ...MOTION.capsule },
  droplet: { type: 'spring', label: 'Droplet', ...MOTION.droplet },
  eject: { type: 'num', label: 'Eject distance', value: MOTION.eject, min: 90, max: 160, unit: 'px', group: 'Liquid' },
  goo: { type: 'num', label: 'Viscosity', value: MOTION.goo, min: 4, max: 18, step: 0.5, unit: '', group: 'Liquid' },
  bars: { type: 'num', label: 'Waveform bars', value: MOTION.bars, min: 3, max: 9, unit: '', dots: true, group: 'Liquid' },
  tone: { type: 'pick', label: 'Hull', value: MOTION.tone, group: 'Surface', options: [{ label: 'Light', color: '#ffffff' }, { label: 'Obsidian', color: '#111113' }, { label: 'Cobalt', color: '#2F6BFF' }] },
  wave: { type: 'pick', label: 'Waveform', value: MOTION.wave, group: 'Surface', options: [{ label: 'Mint', color: '#34C77B' }, { label: 'Ink', color: '#1d1d1f' }, { label: 'Cobalt', color: '#2F6BFF' }] },
  dark: { type: 'pick', label: 'Dark mode', value: MOTION.dark, toggle: true, group: 'Surface', options: [{ label: 'Off' }, { label: 'On' }] },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

const H = 64, CW = 52, WIDE = 150
const PROMPT = '“Allocate $500 to S&P 500”'
// 3-layer material per hull: base gradient + top-left specular sheen; rim + elevation come from the filter / wrapper
const SHEEN = 'radial-gradient(circle at 22% 14%, rgba(255,255,255,.45), transparent 72%)'
const HULLS = [
  { bg: `${SHEEN}, linear-gradient(180deg, #ffffff 0%, #f7f7f9 55%, #eceef2 100%)`, fg: '#1d1d1f', rim: 'rgba(15,23,42,.08)' },
  { bg: 'radial-gradient(circle at 22% 14%, rgba(255,255,255,.16), transparent 72%), linear-gradient(180deg, #2c2c31 0%, #17171a 60%, #0b0b0d 100%)', fg: '#ffffff', rim: 'rgba(255,255,255,.1)' },
  { bg: `${SHEEN}, linear-gradient(160deg, #EEF3FF 0%, #8FB0FF 30%, #2F6BFF 70%, #1E4FD8 100%)`, fg: '#ffffff', rim: 'rgba(255,255,255,.35)' },
]
const WAVES = ['#34C77B', '#1d1d1f', '#2F6BFF']
// Iconly Light: Voice + the cross from Close Square (square dropped so the droplet itself is the frame)
const Mic = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 22v-3.16" /><path fillRule="evenodd" d="M12 14.85c-2.24 0-4.06-1.83-4.06-4.08V6.08C7.94 3.83 9.76 2 12 2c2.24 0 4.06 1.83 4.06 4.08v4.69c0 2.25-1.82 4.08-4.06 4.08Z" /><path d="M20 10.8c0 4.44-3.58 8.04-8 8.04s-8-3.6-8-8.04" /></svg>
const Cross = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M15.2 8.8 8.8 15.2M15.2 15.2 8.8 8.8" /></svg>
const Tick = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7.5 12.4l3 3 6-6.4" /></svg>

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

export default function GooeyVoice({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion()
  const fid = 'liquid-gooey-' + useId().replace(/[^a-z0-9]/gi, '')
  const root = useRef(null), group = useRef(null), mainHull = useRef(null), dropHull = useRef(null), mainFg = useRef(null), dropFg = useRef(null)
  const micEl = useRef(null), waveEl = useRef(null), sentEl = useRef(null), bars = useRef([]), timer = useRef(null), capEl = useRef(null), capAt = useRef(0)
  const [state, setState] = useState('idle') // idle · rec · sent
  const st = useRef(state), live = useRef(m), t0 = useRef(0), timers = useRef([])
  if (st.current !== state) capAt.current = performance.now()
  st.current = state; live.current = m
  const siteDark = useSiteDark(root), dk = !!m.dark || siteDark
  const nBars = Math.round(m.bars)
  bars.current.length = nBars

  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms))
  const start = () => { if (st.current !== 'idle') return; cue(root.current, 'pop', live.current); t0.current = performance.now(); setState('rec') }
  const cancel = () => { if (st.current !== 'rec') return; cue(root.current, 'fall', live.current); setState('idle') }
  const send = () => { if (st.current !== 'rec') return; cue(root.current, 'chime', live.current); setState('sent'); later(() => setState('idle'), 1100) }

  useEffect(() => { // intro: one record → cancel so the tile shows the split and the re-merge
    if (!window.__phAuto) { later(() => { t0.current = performance.now(); setState('rec') }, 700); later(() => setState('idle'), 2900) } // skipped while Auto play drives it
    return () => timers.current.forEach(clearTimeout)
  }, [])

  useEffect(() => {
    // spring state: w = capsule width, o = droplet offset, s = droplet scale
    let w = H, wv = 0, o = 0, ov = 0, s = 0.4, sv = 0, raf = 0, last = 0, fade = 0, sf = 0
    const frame = now => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now
      const v = live.current, S = st.current, rec = S === 'rec'
      const tw = S === 'idle' ? H : WIDE, to = rec ? v.eject : 0, ts = rec ? 1 : 0.4
      const step = (x, xv, tx, sp) => { const a = ((tx - x) * sp.stiffness - xv * sp.damping) / sp.mass; xv += a * dt; return [x + xv * dt, xv] }
      if (still) { w = tw; o = to; s = ts } else {
        ;[w, wv] = step(w, wv, tw, v.capsule); [o, ov] = step(o, ov, to, v.droplet); [s, sv] = step(s, sv, ts, v.droplet)
      }
      fade += ((rec ? 1 : 0) - fade) * (1 - Math.pow(0.0001, dt)) // content cross-fade (exponential, frame-rate independent)
      sf += ((S === 'sent' ? 1 : 0) - sf) * (1 - Math.pow(0.0001, dt))
      // keep the pair visually centred: shift by half the extra span on the right
      const span = Math.max(w / 2, o + CW / 2 * s) - w / 2, shift = -span / 2
      if (group.current) group.current.style.transform = `translate3d(${shift}px, 0, 0)`
      for (const el of [mainHull.current, mainFg.current]) if (el) { el.style.width = `${w}px`; el.style.transform = `translate3d(${-w / 2}px, ${-H / 2}px, 0)` }
      for (const el of [dropHull.current, dropFg.current]) if (el) el.style.transform = `translate3d(${o - CW / 2}px, ${-CW / 2}px, 0) scale(${s})`
      if (dropFg.current) { dropFg.current.style.opacity = String(Math.max(0, Math.min(1, (o - 70) / 40))); dropFg.current.style.pointerEvents = rec ? 'auto' : 'none' }
      if (micEl.current) micEl.current.style.opacity = String(S === 'idle' ? Math.max(0, 1 - (w - H) / 30) : 0)
      if (waveEl.current) waveEl.current.style.opacity = String(S === 'rec' ? Math.max(0, Math.min(1, (w - 120) / 40)) * fade : 0)
      if (sentEl.current) sentEl.current.style.opacity = String(sf)
      if (capEl.current) { const k = still ? 1 : Math.min(1, (now - capAt.current) / 320), e = 1 - Math.pow(1 - k, 3) // ease-out cubic, rAF-driven
        capEl.current.style.opacity = String(e); capEl.current.style.transform = `translate3d(0, ${(1 - e) * 6}px, 0)` }
      // five summed-sine voice bars + elapsed time
      const t = now / 1000
      bars.current.forEach((b, i) => {
        if (!b) return
        const a = rec && !still ? Math.abs(Math.sin(t * (7.3 + i * 1.9) + i * 1.1) * 0.65 + Math.sin(t * (3.1 + i * 0.7) + i * 2.3) * 0.35) : 0.25
        b.style.transform = `scaleY(${0.18 + a * 0.82})`
      })
      if (timer.current && rec) { const e = Math.floor((now - t0.current) / 1000); timer.current.textContent = `${Math.floor(e / 60)}:${String(e % 60).padStart(2, '0')}` }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [still])

  const hullOf = HULLS[m.tone] || HULLS[0], hull = hullOf.bg, fg = hullOf.fg
  const waveCol = m.tone === 2 ? '#ffffff' : m.tone === 1 && m.wave === 1 ? '#ffffff' : WAVES[m.wave] || WAVES[0]
  const shadow = dk ? 'drop-shadow(0 18px 26px rgba(0,0,0,.45)) drop-shadow(0 1px 2px rgba(0,0,0,.4))'
    : 'drop-shadow(0 18px 28px rgba(15,23,42,.14)) drop-shadow(0 2px 4px rgba(15,23,42,.06))' // deep ambient elevation + contact
  const ink2 = dk ? '#8e8e93' : '#6e6e73'
  const caption = state === 'rec' ? <>Listening: {PROMPT} · Tap pill to execute</> : state === 'sent' ? <>Executed · {PROMPT}</> : 'Tap the mic to speak'
  const abs = { position: 'absolute', left: 0, top: 0, willChange: 'transform, filter, opacity', transformStyle: 'preserve-3d' }
  const btn = { border: 0, padding: 0, margin: 0, background: 'none', color: fg, fontFamily: 'inherit', cursor: 'pointer', display: 'grid', placeItems: 'center' }
  return (
    <div ref={root} style={{ position: 'relative', width: 400, height: 200, fontFamily: 'Inter, system-ui, sans-serif', userSelect: 'none' }}>
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
        <filter id={fid} x="-50%" y="-50%" width="200%" height="200%" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceGraphic" stdDeviation={m.goo} result="blur" />
          <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9" result="goo" />
          <feComposite in="SourceGraphic" in2="goo" operator="atop" result="body" />
          {/* crisp rim traced on the merged shape, so the liquid neck gets the same edge as the pills */}
          <feMorphology in="goo" operator="erode" radius="1" result="inner" />
          <feComposite in="goo" in2="inner" operator="out" result="edge" />
          <feFlood floodColor={hullOf.rim} result="ink" />
          <feComposite in="ink" in2="edge" operator="in" result="rim" />
          <feMerge><feMergeNode in="body" /><feMergeNode in="rim" /></feMerge>
        </filter>
      </svg>
      <div ref={group} style={{ position: 'absolute', left: '50%', top: '42%', willChange: 'transform', transformStyle: 'preserve-3d' }}>
        {/* Layer 1: metaball hulls (filtered) */}
        <div aria-hidden="true" style={{ ...abs, filter: shadow }}>
          <div style={{ ...abs, left: -120, top: -120, width: 420, height: 240, filter: `url(#${fid})` }}>
            <div style={{ position: 'absolute', left: 120, top: 120 }}>
              <span ref={dropHull} style={{ ...abs, width: CW, height: CW, borderRadius: CW / 2, background: hull, transformOrigin: '50% 50%' }} />
              <span ref={mainHull} style={{ ...abs, width: H, height: H, borderRadius: H / 2, background: hull }} />
            </div>
          </div>
        </div>
        {/* Layer 2: crisp foreground — icons, bars, timer, hit targets */}
        <button ref={dropFg} aria-label="Cancel recording" tabIndex={state === 'rec' ? 0 : -1} onClick={cancel}
          style={{ ...abs, ...btn, width: CW, height: CW, borderRadius: CW / 2, opacity: 0, transformOrigin: '50% 50%' }}><Cross /></button>
        <button ref={mainFg} onClick={() => (st.current === 'idle' ? start() : send())} aria-label={state === 'idle' ? 'Start voice input' : state === 'rec' ? 'Send voice command' : 'Executed'}
          style={{ ...abs, ...btn, width: H, height: H, borderRadius: H / 2, overflow: 'hidden' }}>
          <span ref={micEl} style={{ position: 'absolute', display: 'grid' }}><Mic /></span>
          <span ref={waveEl} style={{ position: 'absolute', display: 'flex', alignItems: 'center', gap: 14, opacity: 0 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 4.5, height: 26 }}>
              {Array.from({ length: nBars }, (_, i) => <i key={i} ref={el => (bars.current[i] = el)} style={{ width: 3.5, height: 26, borderRadius: 2, background: waveCol, willChange: 'transform' }} />)}
            </span>
            <span ref={timer} style={{ fontSize: 16, fontWeight: 500, fontVariantNumeric: 'tabular-nums', minWidth: 34, color: fg }}>0:00</span>
          </span>
          <span ref={sentEl} style={{ position: 'absolute', display: 'flex', alignItems: 'center', gap: 4, fontSize: 15, fontWeight: 500, opacity: 0 }}><Tick />Executed</span>
        </button>
      </div>
      <div ref={capEl} aria-live="polite" style={{ position: 'absolute', left: 0, right: 0, top: '42%', marginTop: 62, textAlign: 'center', whiteSpace: 'nowrap', fontSize: 13, fontWeight: 500, color: ink2, fontVariantNumeric: 'tabular-nums', willChange: 'transform, opacity' }}>{caption}</div>
    </div>
  )
}
