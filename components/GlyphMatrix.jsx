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

// Glyph matrix: a subject (butterfly, bolt, crystal or your own image) is sampled for brightness and redrawn every
// frame out of small glyphs. The wings breathe, characters shimmer, glyphs part around the pointer and a press sends a
// shockwave through the field. Swap the building blocks from the dock at the bottom.

export const MOTION = {
  shock: 900,   // ms one shockwave takes to cross the field
  density: 9,   // px per cell
  wave: 50, force: 60, glow: 40, grain: 25,
  subject: 0, set: 0, palette: 0, split: 0, invert: 0, contrast: 60, dark: 0,
}
export const params = {
  shock: { type: 'ms', label: 'Shockwave', value: MOTION.shock, min: 400, max: 2000 },
  wave: { type: 'num', label: 'Wave motion', value: MOTION.wave, min: 0, max: 100, unit: '%', group: 'Motion' },
  force: { type: 'num', label: 'Pointer force', value: MOTION.force, min: 0, max: 100, unit: '%', group: 'Motion' },
  subject: { type: 'pick', label: 'Subject', value: MOTION.subject, group: 'Subject', options: [{ label: 'Butterfly' }, { label: 'Bolt' }, { label: 'Crystal' }, { label: 'Image' }] },
  split: { type: 'pick', label: 'Half split', value: MOTION.split, toggle: true, group: 'Subject', options: [{ label: 'Off' }, { label: 'On' }] },
  contrast: { type: 'num', label: 'Image contrast', value: MOTION.contrast, min: 0, max: 100, unit: '%', group: 'Subject' },
  invert: { type: 'pick', label: 'Invert luminance', value: MOTION.invert, toggle: true, group: 'Subject', options: [{ label: 'Off' }, { label: 'On' }] },
  set: { type: 'pick', label: 'Elements', value: MOTION.set, group: 'Matrix', options: [{ label: 'Binary' }, { label: 'ASCII' }, { label: 'Pixels' }, { label: 'Cross' }, { label: 'Kana' }] },
  density: { type: 'num', label: 'Grid density', value: MOTION.density, min: 6, max: 18, unit: 'px', group: 'Matrix' },
  palette: { type: 'pick', label: 'Colour', value: MOTION.palette, group: 'Matrix', options: [{ label: 'Ink / Phosphor', color: '#1d1d1f' }, { label: 'Botanical Emerald', color: '#0E9F6E' }, { label: 'Cobalt Cyan', color: '#1F6FFF' }, { label: 'Solar Amber', color: '#E08A00' }, { label: 'Iridescent Holo', color: '#B26BFF' }] },
  glow: { type: 'num', label: 'Glow & bloom', value: MOTION.glow, min: 0, max: 100, unit: '%', group: 'Surface' },
  grain: { type: 'num', label: 'Film grain', value: MOTION.grain, min: 0, max: 100, unit: '%', group: 'Surface' },
  dark: { type: 'pick', label: 'Dark mode', value: MOTION.dark, toggle: true, group: 'Surface', options: [{ label: 'Off' }, { label: 'On' }] },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

// glyph ramps, dim → bright
const SETS = [['.', ':', '0', '1', '0'], ['-', '+', '=', '#', '#'], ['·', '▫', '▪', '◾', '■'], ['·', '+', '×', '✦', '✦'], ['･', 'ｱ', '0', '1', 'ﾈ']]
// [light ink, dark phosphor]
const COL = [['#17171a', '#FFB45A'], ['#0E7A55', '#3DFFA0'], ['#1F4FFF', '#3DD8FF'], ['#B86E00', '#FFC247'], [null, null]]
export const SW = 220, SH = 170 // subject canvas size

export function drawSubject(c, k, img, v) {
  c.fillStyle = '#000'; c.fillRect(0, 0, SW, SH); c.save(); c.translate(SW / 2, SH / 2)
  if (k === 0) { // swallowtail butterfly, drawn once per side
    for (const s of [1, -1]) {
      c.save(); c.scale(s, 1)
      const g = c.createRadialGradient(10, -10, 4, 30, -10, 90); g.addColorStop(0, '#fff'); g.addColorStop(0.6, '#bbb'); g.addColorStop(1, '#666')
      c.fillStyle = g; c.beginPath(); c.moveTo(4, -6); c.bezierCurveTo(20, -70, 90, -82, 100, -52); c.bezierCurveTo(104, -30, 70, -6, 8, 2); c.fill() // fore wing
      c.beginPath(); c.moveTo(6, 4); c.bezierCurveTo(60, 0, 82, 26, 64, 44); c.bezierCurveTo(56, 52, 50, 60, 52, 78); c.bezierCurveTo(40, 66, 38, 58, 30, 58); c.bezierCurveTo(14, 56, 6, 30, 4, 8); c.fill() // hind wing + tail
      c.strokeStyle = '#333'; c.lineWidth = 2.2; c.beginPath() // veins
      for (const [x, y] of [[96, -50], [80, -66], [56, -72], [60, -20], [62, 30], [44, 52]]) { c.moveTo(6, -2); c.quadraticCurveTo(x * 0.5, y * 0.4, x, y) } c.stroke()
      c.fillStyle = '#fff'; for (const [x, y, r] of [[84, -48, 5], [70, -58, 4], [48, 40, 6], [92, -36, 3]]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill() } // spots
      c.fillStyle = '#222'; c.beginPath(); c.arc(40, 44, 3, 0, 7); c.fill()
      c.restore()
    }
    c.fillStyle = '#ddd'; c.beginPath(); c.ellipse(0, 4, 4, 30, 0, 0, 7); c.fill() // body
    c.strokeStyle = '#ccc'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-1, -24); c.quadraticCurveTo(-8, -40, -16, -46); c.moveTo(1, -24); c.quadraticCurveTo(8, -40, 16, -46); c.stroke()
  } else if (k === 1) { // bolt
    const g = c.createLinearGradient(-40, -70, 40, 70); g.addColorStop(0, '#fff'); g.addColorStop(1, '#777')
    c.fillStyle = g; c.beginPath(); c.moveTo(14, -76); c.lineTo(-44, 10); c.lineTo(-4, 10); c.lineTo(-16, 76); c.lineTo(46, -14); c.lineTo(6, -14); c.closePath(); c.fill()
  } else if (k === 2) { // crystal: faceted gem
    const P = [[0, -74], [44, -30], [30, 64], [-30, 64], [-44, -30]], C = [0, -8], shades = ['#fff', '#aaa', '#777', '#ccc', '#eee']
    P.forEach((p, i) => { const q = P[(i + 1) % 5]; c.fillStyle = shades[i]; c.beginPath(); c.moveTo(...C); c.lineTo(...p); c.lineTo(...q); c.fill() })
  } else if (img) { // your image, fitted and graded
    const s = Math.min(SW / img.width, SH / img.height) * 0.95; c.filter = `grayscale(1) contrast(${0.6 + v.contrast / 50})`
    c.drawImage(img, -img.width * s / 2, -img.height * s / 2, img.width * s, img.height * s); c.filter = 'none'
  }
  c.restore()
}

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

export default function GlyphMatrix({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion()
  const cv = useRef(null), live = useRef(m), set = m.set, [img, setImg] = useState(null), file = useRef(null)
  const siteDark = useSiteDark(cv)
  live.current = { ...m, set, dark: m.dark || siteDark }
  // Picking "Image" in the Studio opens the file chooser (the Studio click is the user gesture); dropping an image on
  // the field works too. Nothing is drawn on the canvas itself.
  const first = useRef(true)
  useEffect(() => { if (first.current) { first.current = false; return } if (m.subject === 3 && !img) file.current?.click() }, [m.subject])
  const subject = m.subject === 3 && !img ? 0 : m.subject

  useEffect(() => {
    const el = cv.current, c = el.getContext('2d'), dpr = Math.min(3, (window.devicePixelRatio || 1) * Math.max(1, el.getBoundingClientRect().width / (el.offsetWidth || 1)))
    const Wd = el.clientWidth, Ht = el.clientHeight; el.width = Wd * dpr; el.height = Ht * dpr
    const sc = document.createElement('canvas'); sc.width = SW; sc.height = SH; const sx = sc.getContext('2d', { willReadFrequently: true })
    drawSubject(sx, subject, img, live.current); const lum = sx.getImageData(0, 0, SW, SH).data
    const bloom = document.createElement('canvas'); bloom.width = el.width; bloom.height = el.height; const bx = bloom.getContext('2d')
    let ptr = null, raf = 0, t0 = performance.now(), shocks = [], held = null, vis = true
    const io = new IntersectionObserver(([e]) => (vis = e.isIntersecting)); io.observe(el)
    const rel = e => { const r = el.getBoundingClientRect(), k = r.width / (el.clientWidth || r.width) || 1; return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k } } // screen px → canvas px (the stage scales it)
    const move = e => { ptr = rel(e) }, leave = () => { ptr = null; held = null }
    const down = e => { const p = rel(e); cue(el, 'thunk', live.current); shocks.push({ ...p, t: performance.now() }); held = { ...p, t: performance.now() } }
    const up = () => { held = null }
    el.addEventListener('pointermove', move); el.addEventListener('pointerleave', leave); el.addEventListener('pointerdown', down); window.addEventListener('pointerup', up)
    const intro = window.__phAuto ? 0 : setTimeout(() => shocks.push({ x: Wd * 0.62, y: Ht * 0.4, t: performance.now() }), 900)
    // subject is fitted into the field, centred
    const dockH = 0, fit = Math.min(Wd / SW, (Ht - dockH) / SH) * 0.96, ox = (Wd - SW * fit) / 2, oy = (Ht - dockH - SH * fit) / 2 + 4
    const frame = now => {
      raf = requestAnimationFrame(frame); if (!vis) return
      const v = live.current, t = still ? 0 : (now - t0) / 1000, g = v.density, dk = !!v.dark
      const cols = Math.floor(Wd / g), rows = Math.floor(Ht / g), ramp = SETS[v.set] || SETS[0]
      const [lc, dc] = COL[v.palette] || COL[0], base = dk ? dc : lc
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, Wd, Ht)
      c.font = `500 ${g * 1.05}px "DM Mono", ui-monospace, Menlo, monospace`; c.textAlign = 'center'; c.textBaseline = 'middle'
      shocks = shocks.filter(s => now - s.t < v.shock * 1.4)
      if (held && now - held.t > 380 && !still) { cue(el, 'thunk', { ...v, volume: (v.volume ?? 60) * 0.5, pitch: 1.2 }); shocks.push({ x: held.x, y: held.y, t: now }); held.t = now } // hold = repeating shockwaves
      const flap = still ? 1 : 1 - (v.wave / 100) * 0.16 * (0.5 + 0.5 * Math.sin(t * 2.2))
      const R = 60, F = v.force / 100 * 14
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        let x = (i + 0.5) * g, y = (j + 0.5) * g + 2
        // sample the subject: wings fold toward the body with the flutter
        const u0 = (x - ox) / fit, vv = (y - oy) / fit, du = u0 - SW / 2, u = SW / 2 + du / (subject === 0 ? flap : 1 + (flap - 1) * 0.3)
        if (u < 0 || u >= SW || vv < 0 || vv >= SH) continue
        if (v.split && u0 < SW / 2) continue
        let L = lum[((vv | 0) * SW + (u | 0)) * 4] / 255; if (v.invert && subject === 3) L = 1 - L
        if (subject === 3) L = Math.max(0, (L - 0.5) * (0.6 + v.contrast / 40) + 0.5)
        if (L < 0.08) continue
        // pointer dispersion + shock fronts push glyphs outward
        let px = 0, py = 0
        if (ptr && F) { const dx = x - ptr.x, dy = y - ptr.y, d = Math.hypot(dx, dy); if (d < R && d > 0.1) { const k = (1 - d / R) ** 2 * F; px += (dx / d) * k; py += (dy / d) * k } }
        for (const s of shocks) { const age = (now - s.t) / v.shock, front = age * 260, dx = x - s.x, dy = y - s.y, d = Math.hypot(dx, dy), w = Math.exp(-((d - front) ** 2) / 260) * (1 - Math.min(1, age))
          if (w > 0.02 && d > 0.1) { px += (dx / d) * w * 9; py += (dy / d) * w * 9; L = Math.min(1, L + w * 0.6) } }
        const shimmer = still ? 0 : (Math.sin(i * 12.9898 + j * 78.233 + Math.floor(t * 9) * 3.1) * 43758.5453) % 1
        const idx = Math.min(ramp.length - 1, Math.floor(L * ramp.length + (Math.abs(shimmer) > 0.93 ? 1 : 0)))
        c.globalAlpha = 0.25 + 0.75 * L
        c.fillStyle = base || `hsl(${(i / cols) * 220 + 200 + t * 20 + j * 2}, ${dk ? 90 : 70}%, ${dk ? 66 : 46}%)`
        c.fillText(ramp[idx], x + px, y + py)
      }
      c.globalAlpha = 1
      if (v.glow > 0) { // bloom: blurred copy added on top
        bx.clearRect(0, 0, bloom.width, bloom.height); bx.filter = `blur(${2 + v.glow / 12}px)`; bx.drawImage(el, 0, 0); bx.filter = 'none'
        c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = dk ? 'lighter' : 'source-over'; c.globalAlpha = (v.glow / 100) * (dk ? 0.9 : 0.3); c.drawImage(bloom, 0, 0)
        c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.setTransform(dpr, 0, 0, dpr, 0, 0)
      }
      if (v.grain > 0) { const n = (v.grain / 100) * 900; c.fillStyle = dk ? '#000' : '#fff'; c.globalCompositeOperation = 'source-atop'
        for (let k = 0; k < n; k++) { c.globalAlpha = Math.random() * 0.08; c.fillRect(Math.random() * Wd, Math.random() * Ht, 1, 1) } c.globalAlpha = 1; c.globalCompositeOperation = 'source-over' }
    }
    raf = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(raf); clearTimeout(intro); io.disconnect(); el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); el.removeEventListener('pointerdown', down); window.removeEventListener('pointerup', up) }
  }, [still, subject, img, m.subject === 3 ? m.contrast : 0])

  const take = f => { if (!f || !/^image\//.test(f.type)) return; const url = URL.createObjectURL(f), im = new Image(); im.onload = () => setImg(im); im.src = url }
  return (
    <div onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); take(e.dataTransfer.files?.[0]) }} style={{ position: 'relative', width: 380, height: 300 }}>
      <canvas ref={cv} aria-label="Glyph matrix — move to disperse, press to send a shockwave" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', touchAction: 'none', cursor: 'crosshair' }} />
      <input ref={file} type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" onChange={e => take(e.target.files?.[0])} hidden />
    </div>
  )
}
