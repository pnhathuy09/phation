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

// Editorial card stack (Stack 7—01), Phation Soft cards. Six cards share ONE continuous index. Every frame the rAF loop writes
// translate3d / rotateZ / scale, z-index, opacity and a light depth blur straight onto each card (no React state per
// frame). Drag the deck 1:1 (pointer is low-pass filtered), the rear cards spread like an accordion while you pull,
// and the release momentum is projected and snapped with a near-critically-damped spring. The front card leaves on a
// downward arc and tucks behind the top of the deck. Only the cards are drawn: they float on the page canvas.

export const MOTION = {
  snap: { type: 'spring', stiffness: 110, damping: 19.5, mass: 1 }, // release snap (×tension, damping ×√tension)
  dwell: 2600,  // ms the deck rests before Auto cycle deals the next card
  spread: 24,   // px between stacked card tops
  taper: 0.085, // scale lost per card of depth
  tension: 1,   // spring tension multiplier
  auto: 1,
}
export const params = {
  snap: { type: 'spring', label: 'Release snap', ...MOTION.snap },
  dwell: { type: 'ms', label: 'Cycle rest', value: MOTION.dwell, min: 1200, max: 6000, step: 100 },
  spread: { type: 'num', label: 'Cascade offset', value: MOTION.spread, min: 12, max: 38, unit: 'px', group: 'Stack' },
  taper: { type: 'num', label: 'Depth taper', value: MOTION.taper, min: 0.04, max: 0.14, step: 0.005, unit: '', group: 'Stack' },
  tension: { type: 'num', label: 'Spring tension', value: MOTION.tension, min: 0.5, max: 1.8, step: 0.05, unit: '×', group: 'Physics' },
  auto: { type: 'pick', label: 'Auto cycle', value: MOTION.auto, toggle: true, group: 'Physics', options: [{ label: 'Off' }, { label: 'On' }] },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

const N = 6, W = 400, H = 480, CW = 356, CH = 236, TOP = 140, PX_PER_CARD = 175, FONT = 'Inter, system-ui, sans-serif'
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

// Phation Soft material (one font, flat inside, only the card has depth). Values read --demo-* tokens, light fallbacks.
const S = {
  card: 'var(--demo-card, #ffffff)', ink: 'var(--demo-ink, #161618)', line: 'var(--demo-line, rgba(0,0,0,.06))',
  shCard: 'var(--demo-sh-card, 0 0 0 1px rgba(0,0,0,.04), 0 1px 2px rgba(0,0,0,.04), 0 12px 28px -10px rgba(0,0,0,.14))',
}
// Six collection cards: white card · real photo inset 8 px (radius 14) · one title line under it, on the 4/8 grid.
const PAD = 8, PH = 176
const ART = [
  { name: 'Solar Profile', img: 1, pos: '50% 35%' },
  { name: 'Soft Bloom', img: 4, pos: '50% 30%' },
  { name: 'Prism', img: 7, pos: '50% 30%' },
  { name: 'Quiet Rooms', img: 13, pos: '50% 60%' },
  { name: 'Glass Wing', img: 6, pos: '50% 45%' },
  { name: 'Wildflower', img: 9, pos: '50% 35%' },
]
const pad2 = n => String(n).padStart(2, '0')

function Card({ name, img, pos }) {
  return (
    <>
      <img src={`/img/gal/gal-${pad2(img)}.webp`} alt="" draggable="false"
        style={{ position: 'absolute', left: PAD, top: PAD, width: CW - PAD * 2, height: PH, borderRadius: 14, objectFit: 'cover', objectPosition: pos, pointerEvents: 'none', display: 'block' }} />
      <div style={{ position: 'absolute', left: PAD + 12, right: PAD + 12, top: PAD + PH + 16, font: `600 15px/20px ${FONT}`, color: S.ink, letterSpacing: '-.01em' }}>{name}</div>
    </>
  )
}

export default function SwissStack({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion()
  const root = useRef(null), cards = useRef([])
  const live = useRef(m)
  live.current = m

  useEffect(() => {
    const el = root.current
    let idx = 0, vel = 0, target = 0, last = 0, raf = 0, front = 0
    let drag = null, rawPx = 0, smPx = 0, wheelAt = -1e9, restAt = performance.now(), hover = false
    const blurs = new Array(N).fill(-1)
    const now0 = () => performance.now()
    const step = d => { target = Math.round(target) + d; restAt = now0() }
    const down = e => {
      if (e.button !== 0 || e.target.closest('button')) return
      drag = { x0: e.clientX, y0: e.clientY, start: idx }; rawPx = 0; el.setPointerCapture(e.pointerId); el.style.cursor = 'grabbing'; cue(el, 'tap', live.current)
    }
    const move = e => { if (!drag) return; const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0; rawPx = Math.abs(dx) > Math.abs(dy) ? dx : dy } // either axis deals: up or left = next card
    const up = () => {
      if (!drag) return
      target = Math.round(idx + vel * 0.14) // project the flick, then snap to the nearest card
      drag = null; restAt = now0(); el.style.cursor = 'grab'
      if (Math.abs(vel) > 1.2) cue(el, 'swish', live.current)
    }
    const wheel = e => {
      e.preventDefault()
      const d = clamp(e.deltaY, -90, 90) / 300 // trackpad spikes clamped
      target += d; vel += d * 4; wheelAt = restAt = now0()
    }
    const key = e => {
      const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]
      if (d) { e.preventDefault(); step(d); cue(el, 'tick', live.current) }
    }
    const enter = () => (hover = true), leave = () => (hover = false)
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('keydown', key)
    el.addEventListener('pointerenter', enter); el.addEventListener('pointerleave', leave)

    const frame = now => {
      const dt = last ? Math.min(0.032, Math.max(0.004, (now - last) / 1000)) : 0.016; last = now
      const v = live.current, ten = v.tension, sp = v.snap
      if (drag) {
        smPx += (rawPx - smPx) * (1 - Math.exp(-38 * dt)) // 1:1 pull, low-pass filtered
        const ni = drag.start + smPx / PX_PER_CARD
        vel += ((ni - idx) / dt - vel) * (1 - Math.exp(-20 * dt)); idx = ni; target = idx
      } else {
        if (now - wheelAt > 140) target += (Math.round(target) - target) * (1 - Math.exp(-14 * dt)) // bias to a whole card
        if (v.auto && !hover && !still && now - restAt > v.dwell && Math.abs(target - idx) < 0.01 && Math.abs(vel) < 0.05) step(1)
        if (still) { idx = target; vel = 0 } else {
          const K = sp.stiffness * ten, C = sp.damping * Math.sqrt(ten) // near-critical spring toward the target card
          vel += (((target - idx) * K - vel * C) / sp.mass) * dt; idx += vel * dt
          if (now - wheelAt < 140) vel *= Math.pow(0.04, dt) // wheel momentum damping
        }
        smPx += (0 - smPx) * (1 - Math.exp(-14 * dt)) // the accordion relaxes after release
      }
      const mod = ((idx % N) + N) % N, spread = v.spread, taper = v.taper
      const pull = still ? 0 : clamp(Math.abs(smPx) / 260, 0, 0.6)
      const stretch = still ? 0 : Math.min(0.035, Math.abs(vel) * 0.006) // optical stretch while the deck is moving
      const blurMax = (N - 1 - 0.35) * 0.55
      for (let i = 0; i < N; i++) {
        const c = cards.current[i]; if (!c) continue
        const d = (((i - mod) % N) + N) % N
        let ty, sc, z, op, blur, f
        if (d <= N - 1) {
          const dyn = spread * (1 + pull * (1 - d / N))
          ty = -d * dyn; sc = Math.max(0.64, 1 - d * taper); z = Math.round(60 - d * 9)
          op = 1 - Math.max(0, d - 3.5) * 0.35; blur = Math.max(0, (d - 0.35) * 0.55); f = Math.max(0, 1 - d)
        } else { // the card travelling between front and back: dips on an arc and tucks behind the top
          const w = N - d, s = w * w * (3 - 2 * w), arch = Math.sin(w * Math.PI)
          ty = arch * 98 - s * ((N - 1) * spread); sc = Math.max(0.64, 1 - s * ((N - 1) * taper))
          z = w < 0.48 ? 65 : 5; op = 1 - s * 0.525; blur = s * blurMax; f = 1 - w
        }
        const rot = (smPx / 180) * 2.2 * f
        const sx = sc * (1 - stretch * 0.5 * f), sy = sc * (1 + stretch * f)
        c.style.transform = `translate3d(0px, ${ty.toFixed(2)}px, 0px) rotateZ(${rot.toFixed(2)}deg) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`
        c.style.zIndex = String(z); c.style.opacity = op.toFixed(3)
        const b = Math.round(blur * 10) / 10
        if (b !== blurs[i]) { blurs[i] = b; c.style.filter = b > 0 ? `blur(${b}px)` : 'none' }
      }
      // the front card names itself to screen readers; a tick marks each card passing the front
      const fr = Math.round(mod) % N
      if (fr !== front) {
        front = fr
        el.setAttribute('aria-label', `Card stack, ${fr + 1} of ${N}: ${ART[fr].name}. Drag, scroll or use the arrow keys.`)
        if (drag || Math.abs(vel) > 0.6) cue(el, 'tick', { ...v, gap: 40 })
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up)
      el.removeEventListener('wheel', wheel); el.removeEventListener('keydown', key); el.removeEventListener('pointerenter', enter); el.removeEventListener('pointerleave', leave)
    }
  }, [still])

  const gpu = { willChange: 'transform, filter, opacity', transformStyle: 'preserve-3d', backfaceVisibility: 'hidden' }
  return (
    <div ref={root} tabIndex={0} role="group" aria-roledescription="card stack" aria-label={`Card stack, 1 of ${N}: ${ART[0].name}. Drag, scroll or use the arrow keys.`}
      style={{ position: 'relative', width: W, height: H, fontFamily: FONT, touchAction: 'none', cursor: 'grab', userSelect: 'none', outlineOffset: 4, borderRadius: 20 }}>

      <div style={{ position: 'absolute', left: (W - CW) / 2, top: TOP, width: CW, height: CH, transformStyle: 'preserve-3d' }}>
        {ART.map((c, i) => (
          <div key={c.name} ref={el => (cards.current[i] = el)} aria-hidden="true"
            style={{ ...gpu, position: 'absolute', inset: 0, borderRadius: 22, overflow: 'hidden', transformOrigin: 'center top', background: S.card, boxShadow: S.shCard,
              transform: `translate3d(0px, ${-i * m.spread}px, 0px) scale(${Math.max(0.64, 1 - i * m.taper)})`, zIndex: 60 - i * 9 }}>
            <Card {...c} />
          </div>
        ))}
      </div>

    </div>
  )
}
