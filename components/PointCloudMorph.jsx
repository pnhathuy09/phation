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

// Point cloud morph — calm high-tech. 2,200 points and up to 40 glowing nodes hold one volumetric form at a time:
// a "#" lattice of cubes, a swallowtail butterfly, a faceted lightning bolt, a hexagonal crystal cluster, or your own
// image. Points are drawn as crisp binary glyphs (0 1 : .) or as micro dots. Drag turns it a full 360° and it coasts
// on momentum into a slow drift; the pointer parts the points; tap flows it into the next form top to bottom;
// double-click sends a shockwave that disperses it and lets it settle back. Every point rides its own critically
// damped spring (ζ = 1), so nothing overshoots.

export const MOTION = {
  settle: 5.5,   // ω, rad/s — each point's spring toward its form
  stagger: 800,  // ms — the morph sweeps from top to bottom
  drift: 30,     // % idle auto-turn
  force: 50,     // % pointer push
  depthBlur: 20, // % blur on the far side only
  size: 50,      // % glyph / dot size
  shape: 1, render: 1, palette: 0, // default look: Butterfly · Micro dots · Mono
}
export const params = {
  stagger: { type: 'ms', label: 'Morph sweep', value: MOTION.stagger, min: 0, max: 2000 },
  settle: { type: 'num', label: 'Settle (ω)', value: MOTION.settle, min: 2, max: 12, step: 0.5, unit: ' rad/s', group: 'Motion' },
  drift: { type: 'num', label: 'Auto-drift', value: MOTION.drift, min: 0, max: 100, unit: '%', group: 'Motion' },
  force: { type: 'num', label: 'Pointer push', value: MOTION.force, min: 0, max: 100, unit: '%', group: 'Motion' },
  shape: { type: 'pick', label: 'Form', value: MOTION.shape, group: 'Form', options: [{ label: 'Hash cubes' }, { label: 'Butterfly' }, { label: 'Bolt' }, { label: 'Crystal' }, { label: 'Your image' }] },
  render: { type: 'pick', label: 'Points', value: MOTION.render, group: 'Form', options: [{ label: 'Binary 0 1 : .' }, { label: 'Micro dots' }] },
  size: { type: 'num', label: 'Point size', value: MOTION.size, min: 0, max: 100, unit: '%', group: 'Form' },
  palette: { type: 'pick', label: 'Palette', value: MOTION.palette, group: 'Light', options: [{ label: 'Mono', color: '#3A3D44' }, { label: 'Cyan', color: '#14B8E6' }, { label: 'Amber', color: '#F0A020' }, { label: 'Violet', color: '#8B5CF6' }, { label: 'Emerald', color: '#10B981' }] },
  depthBlur: { type: 'num', label: 'Depth of field', value: MOTION.depthBlur, min: 0, max: 100, unit: '%', group: 'Light' },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

// [light stage point, light node, dark stage point, dark node]
const PAL = [['#2B2F36', '#0F1115', '#DCE1E8', '#FFFFFF'], ['#0A7FAE', '#00A9DC', '#5ADFFF', '#D2F7FF'], ['#AD6200', '#EC8A00', '#FFC157', '#FFEBC0'],
  ['#6438D8', '#8B5CF6', '#B39AFF', '#ECE4FF'], ['#0A7F59', '#10B981', '#58E6B2', '#D4FFEE']]
const N = 2200, M = 40, W = 380, H = 300
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sc = (a, k) => [a[0] * k, a[1] * k, a[2] * k]
const lerp3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
const norm = a => { const l = Math.hypot(...a) || 1; return sc(a, 1 / l) }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

// ── samplers ──
const onEdges = (segs, n) => { const L = segs.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])), T = L.reduce((x, y) => x + y, 0), out = []
  for (let i = 0; i < n; i++) { let r = rnd() * T, j = 0; while (r > L[j] && j < L.length - 1) r -= L[j++]; out.push(lerp3(segs[j][0], segs[j][1], Math.min(1, r / L[j]))) } return out }
const onTris = (tris, n) => { const A = tris.map(([a, b, c]) => Math.hypot(...cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]])) / 2), T = A.reduce((x, y) => x + y, 0), out = []
  for (let i = 0; i < n; i++) { let r = rnd() * T, j = 0; while (r > A[j] && j < A.length - 1) r -= A[j++]; let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v }
    const [a, b, c] = tris[j]; out.push([0, 1, 2].map(k => a[k] + (b[k] - a[k]) * u + (c[k] - a[k]) * v)) } return out }
const pickN = (arr, n) => arr.length <= n ? arr : Array.from({ length: n }, (_, i) => arr[Math.floor(i * arr.length / n)])
const glyphOf = () => { const r = rnd(); return r < 0.36 ? 0 : r < 0.72 ? 1 : r < 0.86 ? 2 : 3 }
// sort top → bottom so a morph sweeps down the form, and points keep their neighbours between forms
const pack = (pts, nodes, extra = {}) => { const idx = pts.map((p, i) => i).sort((a, b) => pts[a][1] - pts[b][1])
  return { P: idx.map(i => pts[i]), C: extra.cols && idx.map(i => extra.cols[i]), wing: extra.wing && idx.map(i => extra.wing[i]), nodes: pickN(nodes, M) } }
const center = (pts, nodes) => { let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const p of pts) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]) }
  const c = lerp3(lo, hi, 0.5); return [pts.map(p => [p[0] - c[0], p[1] - c[1], p[2] - c[2]]), nodes.map(p => [p[0] - c[0], p[1] - c[1], p[2] - c[2]])] }

// 1. Hash cubes — a "#" built from 24 small cubes on a 7 × 7 grid, nudged in depth so it reads as a cluster
function hash() {
  const s = 23, e = 16, segs = [], faces = [], corners = []
  for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) {
    if (!(r === 2 || r === 4 || c === 2 || c === 4)) continue
    const cx = (c - 3) * s + (r - 3) * 3.5, cy = (r - 3) * s, cz = (((c * 5 + r * 3) % 3) - 1) * 7, h = e / 2, C = []
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const d of [-1, 1]) C.push([cx + a * h, cy + b * h, cz + d * h])
    for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) if ([0, 1, 2].filter(k => C[i][k] !== C[j][k]).length === 1) segs.push([C[i], C[j]])
    for (const [a, b, c2, d] of [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]) faces.push([C[a], C[b], C[c2]], [C[a], C[c2], C[d]])
    const end = r === 0 || r === 6 || c === 0 || c === 6, cross2 = (r === 2 || r === 4) && (c === 2 || c === 4)
    if (end || cross2) corners.push(...C.filter((_, i) => i % 2 === 1))
  }
  const [P, nodes] = center([...onEdges(segs, N * 0.88 | 0), ...onTris(faces, N - (N * 0.88 | 0))], corners)
  return pack(P, nodes)
}
// 2. Butterfly — swallowtail: angled upper wings, narrow waist, rounded lower wings tapering to long tail tips
function swallowtail(c) {
  c.beginPath(); c.moveTo(3, -7)
  c.bezierCurveTo(26, -46, 70, -74, 114, -84)
  c.bezierCurveTo(122, -72, 118, -46, 100, -24)
  c.bezierCurveTo(74, -10, 34, -4, 4, -2); c.fill()
  c.beginPath(); c.moveTo(4, 4)
  c.bezierCurveTo(40, 0, 82, 12, 86, 38)
  c.bezierCurveTo(88, 54, 72, 64, 62, 68)
  c.bezierCurveTo(60, 82, 62, 98, 68, 116)
  c.bezierCurveTo(56, 104, 50, 90, 46, 74)
  c.bezierCurveTo(26, 68, 8, 44, 4, 8); c.fill()
}
function butterfly() {
  const OW = 300, OH = 260, ox = 150, oy = 120, oc = document.createElement('canvas'); oc.width = OW; oc.height = OH
  const c = oc.getContext('2d', { willReadFrequently: true }); c.translate(ox, oy); c.fillStyle = '#fff'
  for (const s of [1, -1]) { c.save(); c.scale(s, 1); swallowtail(c); c.restore() }
  const A = c.getImageData(0, 0, OW, OH).data, pts = [], wing = [], nW = N * 0.91 | 0
  while (pts.length < nW) { const x = rnd() * OW, y = rnd() * OH; if (A[((y | 0) * OW + (x | 0)) * 4 + 3] > 128) { const u = x - ox, v = y - oy; pts.push([u, v, -0.0016 * u * u + (rnd() - 0.5) * 2.5]); wing.push(1) } }
  // narrow waist: thorax + slim abdomen as a little 3D body, then the head and two antennae
  while (pts.length < N * 0.95) { const v = -16 + rnd() * 72, r = v < 6 ? 4.6 : 3.2 * (1 - (v - 6) / 70) + 0.8, a = rnd() * 6.283; pts.push([Math.cos(a) * r, v, Math.sin(a) * r]); wing.push(0) }
  while (pts.length < N) { const s = rnd() < 0.5 ? 1 : -1, t = rnd(); pts.push([s * (2 + 24 * t), -20 - 40 * t + 8 * t * t, 0]); wing.push(0) }
  const nodes = [[114, -84, 0], [100, -24, 0], [86, 38, 0], [68, 116, 0], [62, 68, 0], [60, -54, 0]].flatMap(([x, y, z]) => [[x, y, z], [-x, y, z]]).concat([[0, -20, 0], [26, -52, 0], [-26, -52, 0], [0, 56, 0]])
  const [P, Nd] = center(pts, nodes)
  return pack(P, Nd, { wing })
}
// 3. Bolt — knife-edged outline at z 0, a ridge line front and back at ±13: every face is a flat facet
function bolt() {
  const P = [[20, -96], [-44, 8], [-8, 8], [-24, 96], [46, -12], [10, -12]]
  const Rg = [[20, -96], [-4, -40], [-22, 4], [24, -8], [8, 40], [-24, 96]] // ridge: down the middle of the zigzag
  const segs = [], tris = [], nodes = []
  for (let i = 0; i < P.length; i++) segs.push([[...P[i], 0], [...P[(i + 1) % P.length], 0]])
  for (const s of [1, -1]) {
    const R = Rg.map(([x, y], i) => [x, y, i === 0 || i === Rg.length - 1 ? 0 : s * 13])
    for (let i = 0; i < R.length - 1; i++) segs.push([R[i], R[i + 1]])
    for (let i = 0; i < P.length; i++) { // fan each outline edge to its nearest ridge point → triangular facets
      const a = [...P[i], 0], b = [...P[(i + 1) % P.length], 0], mid = lerp3(a, b, 0.5)
      let best = R[0], bd = 1e9; for (const r of R) { const d = Math.hypot(r[0] - mid[0], r[1] - mid[1]); if (d < bd) { bd = d; best = r } }
      tris.push([a, b, best]); segs.push([a, best])
    }
    for (let i = 0; i < R.length - 1; i++) { // close the gaps between ridge and outline corners
      let best = P[0], bd = 1e9; const mid = lerp3(R[i], R[i + 1], 0.5); for (const p of P) { const d = Math.hypot(p[0] - mid[0], p[1] - mid[1]); if (d < bd) { bd = d; best = p } }
      tris.push([R[i], R[i + 1], [...best, 0]])
    }
    nodes.push(...R.slice(1, -1), ...onEdges(R.slice(0, -1).map((r, i) => [r, R[i + 1]]), 6))
  }
  nodes.push(...P.map(p => [...p, 0]))
  const [Pt, Nd] = center([...onEdges(segs, N * 0.55 | 0), ...onTris(tris, N - (N * 0.55 | 0))], nodes)
  return pack(Pt, Nd)
}
// 4. Crystal — a cluster of hexagonal prisms with pointed terminations, fanned out from one base
function crystal() {
  const segs = [], tris = [], nodes = []
  const prism = (base, dir, r, len, tip, main) => {
    dir = norm(dir); const u = norm(cross(dir, Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), w = cross(dir, u), lo = [], hi = []
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.25, o = add(sc(u, Math.cos(a) * r), sc(w, Math.sin(a) * r)); lo.push(add(base, o)); hi.push(add(add(base, sc(dir, len)), o)) }
    const T = add(base, sc(dir, len + tip))
    for (let i = 0; i < 6; i++) { const j = (i + 1) % 6
      segs.push([lo[i], lo[j]], [hi[i], hi[j]], [lo[i], hi[i]], [hi[i], T]); tris.push([lo[i], lo[j], hi[j]], [lo[i], hi[j], hi[i]], [hi[i], hi[j], T]) }
    nodes.push(T, ...(main ? hi : hi.filter((_, i) => i % 2 === 0)))
  }
  prism([0, 70, 0], [0, -1, 0], 26, 104, 34, true)
  prism([-14, 72, 6], [-0.62, -1, 0.18], 15, 70, 22)
  prism([14, 72, -4], [0.66, -1, -0.22], 17, 78, 24)
  prism([4, 74, 16], [0.16, -1, 0.7], 12, 52, 18)
  prism([-6, 74, -16], [-0.22, -1, -0.62], 11, 46, 16)
  const [P, Nd] = center([...onEdges(segs, N * 0.58 | 0), ...onTris(tris, N - (N * 0.58 | 0))], nodes)
  return pack(P, Nd)
}
// 5. Your image — brightness becomes depth and density; every point keeps its pixel colour
function fromImage(img) {
  const S = 120, oc = document.createElement('canvas'); oc.width = S; oc.height = S; const c = oc.getContext('2d', { willReadFrequently: true })
  const k = Math.min(S / img.width, S / img.height); c.drawImage(img, (S - img.width * k) / 2, (S - img.height * k) / 2, img.width * k, img.height * k)
  const D = c.getImageData(0, 0, S, S).data, cand = []
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4; if (D[i + 3] < 40) continue; const L = (D[i] * 0.3 + D[i + 1] * 0.59 + D[i + 2] * 0.11) / 255; cand.push({ x, y, L, c: [D[i], D[i + 1], D[i + 2]], r: rnd() }) }
  // weighted pick: brighter pixels are more likely to get a point, but darker areas keep some so the picture reads
  cand.sort((a, b) => (b.L * 0.75 + b.r * 0.25) - (a.L * 0.75 + a.r * 0.25))
  const pick = cand.slice(0, N), pts = [], cols = [], f = 1.75
  for (let i = 0; i < N; i++) { const q = pick[i % Math.max(1, pick.length)] || { x: S / 2, y: S / 2, L: 0.5, c: [128, 128, 128] }; pts.push([(q.x + rnd() - 0.5 - S / 2) * f, (q.y + rnd() - 0.5 - S / 2) * f, (q.L - 0.5) * 80]); cols.push(q.c) }
  const nodes = pick.slice(0, M * 6).filter((_, i) => i % 6 === 0).map(q => [(q.x - S / 2) * f, (q.y - S / 2) * f, (q.L - 0.5) * 80 + 4])
  return pack(pts, nodes, { cols })
}

// crisp glyph sprites: one tiny canvas per character per colour, drawn at device resolution and scaled with depth
const GLYPHS = ['0', '1', ':', '.']
function sprites(color, px) {
  return GLYPHS.map(ch => { const s = Math.ceil(px * 1.3), o = document.createElement('canvas'); o.width = o.height = s; const g = o.getContext('2d')
    g.fillStyle = color; g.font = `600 ${px}px "DM Mono", ui-monospace, SFMono-Regular, Menlo, monospace`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, s / 2, s / 2 + px * 0.04); return o })
}
function glowSprite(color, px) {
  const s = Math.ceil(px), o = document.createElement('canvas'); o.width = o.height = s; const g = o.getContext('2d'), r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
  r.addColorStop(0, color); r.addColorStop(0.25, color + '88'); r.addColorStop(1, color + '00'); g.fillStyle = r; g.fillRect(0, 0, s, s); return o
}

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

export default function PointCloudMorph({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion(), cv = useRef(null), file = useRef(null)
  const dark = useSiteDark(cv), [img, setImg] = useState(null) // light / dark comes from the Studio's Dark mode (stage fill)
  const live = useRef(m); live.current = { ...m, dark }
  const api = useRef(null)
  // picking "Your image" in the Studio opens the file chooser; dropping an image on the stage works too
  const first = useRef(true)
  useEffect(() => { if (first.current) { first.current = false; return } if (m.shape === 4 && !img) file.current?.click(); else api.current?.morph(m.shape) }, [m.shape])
  useEffect(() => { if (img) api.current?.setImage(img) }, [img])

  useEffect(() => {
    const el = cv.current, c = el.getContext('2d'), dpr = Math.min(3, (window.devicePixelRatio || 1) * Math.max(1, el.getBoundingClientRect().width / (el.offsetWidth || 1)))
    el.width = W * dpr; el.height = H * dpr
    const back = document.createElement('canvas'); back.width = el.width; back.height = el.height; const bc = back.getContext('2d')
    seed = 7
    const forms = [hash(), butterfly(), bolt(), crystal(), null]
    const start = Math.min(live.current.shape, 3)
    const pts = forms[start].P.map((p, i) => ({ x: p[0], y: p[1], z: p[2], vx: 0, vy: 0, vz: 0, ox: 0, oy: 0, ovx: 0, ovy: 0, w: -1, gl: glyphOf(), j: rnd() }))
    const nodes = Array.from({ length: M }, (_, i) => { const p = forms[start].nodes[i] || [0, 0, 0]; return { x: p[0], y: p[1], z: p[2], vx: 0, vy: 0, vz: 0, a: forms[start].nodes[i] ? 1 : 0 } })
    if (!window.__phAuto && !still) for (const p of pts) { p.x *= 2.4; p.y *= 2.4; p.z += (rnd() - 0.5) * 320 } // intro: gathers in from a wide cloud
    let cur = start, at = 0, ptr = null, drag = null, rot = { y: -0.55, x: -0.2 }, vel = { y: 0.25, x: 0 }, waves = [], waveId = 0
    let raf = 0, last = performance.now(), t = 0, vis = true, tapT = 0, tapTimer = 0, look = ''
    let spr = null, glow = null
    const io = new IntersectionObserver(([e]) => (vis = e.isIntersecting)); io.observe(el)
    const morph = k => { if (!forms[k]) return; cur = k; at = performance.now(); cue(el, 'whoosh', { ...live.current, pitch: 0.8 + k * 0.08, volume: (live.current.volume ?? 60) * 0.7 }) }
    api.current = { morph, setImage: im => { forms[4] = fromImage(im); morph(4) } }
    const rel = e => { const r = el.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height } }
    const down = e => { const p = rel(e); drag = { ...p, sx: p.x, sy: p.y, t: performance.now(), lt: performance.now() }; el.setPointerCapture?.(e.pointerId) }
    const move = e => { const p = rel(e); ptr = p; if (!drag) return
      const now = performance.now(), dt = Math.max(0.008, (now - drag.lt) / 1000), dx = p.x - drag.x, dy = p.y - drag.y
      if (!drag.moved && Math.hypot(p.x - drag.sx, p.y - drag.sy) > 5) { drag.moved = true; cue(el, 'swish', live.current) }
      // full 360° on both axes: no clamp on the pitch
      rot.y += dx * 0.009; rot.x += dy * 0.009; vel = { y: dx * 0.009 / dt, x: dy * 0.009 / dt }; drag.x = p.x; drag.y = p.y; drag.lt = now }
    const scatter = () => { waves.push({ t: performance.now(), id: ++waveId }); cue(el, 'thunk', live.current) }
    const up = () => { if (!drag) return; const now = performance.now(), d0 = drag, tap = Math.hypot(d0.x - d0.sx, d0.y - d0.sy) < 5 && now - d0.t < 320; drag = null
      if (now - d0.lt > 90) vel = { y: 0, x: 0 } // held still before letting go: no throw
      if (!tap) return
      if (now - tapT < 340) { clearTimeout(tapTimer); tapT = 0; scatter(); return } // second tap: shockwave instead of morph
      tapT = now; tapTimer = setTimeout(() => { let k = (cur + 1) % 5; if (!forms[k]) k = 0; morph(k) }, 300) }
    const leave = () => { ptr = null }
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); window.addEventListener('pointerup', up); el.addEventListener('pointerleave', leave)

    const frame = now => {
      raf = requestAnimationFrame(frame); if (!vis) { last = now; return }
      const dt = Math.min(0.05, (now - last) / 1000); last = now
      const v = live.current; if (!still) t += dt
      // rotation: momentum decays (vel × 0.04^dt) into the idle drift; the pitch eases home to the nearest upright turn
      if (!drag && !still) {
        const k = Math.pow(0.04, dt), dr = 0.3 * v.drift / 100; vel.y = dr + (vel.y - dr) * k; vel.x *= k; rot.y += vel.y * dt; rot.x += vel.x * dt
        if (Math.abs(vel.x) < 0.05) { const home = -0.2 + Math.round((rot.x + 0.2) / (2 * Math.PI)) * 2 * Math.PI; rot.x += (home - rot.x) * (1 - Math.exp(-1.1 * dt)) }
      }
      const F = forms[cur], w = v.settle, sw = 13, pal = PAL[v.palette] || PAL[1], dk = v.dark
      const base = dk ? pal[2] : pal[0], nodeC = dk ? pal[3] : pal[1], code = v.render === 0, ps = 0.5 + v.size / 100 * 1.4, gpx = 4.5 + v.size / 100 * 3
      const key = `${base}|${nodeC}|${gpx.toFixed(1)}|${dpr}`
      if (key !== look) { look = key; spr = sprites(base, gpx * dpr * 1.5); glow = glowSprite(nodeC, 28 * dpr) }
      const flap = F.wing ? 0.14 + 0.62 * (0.5 - 0.5 * Math.cos(t * 1.5)) : 0
      const cy = Math.cos(rot.y), sy = Math.sin(rot.y), cx = Math.cos(rot.x), sx = Math.sin(rot.x), S = 1
      const proj = (x, y, z) => { const X = x * cy + z * sy, Z1 = -x * sy + z * cy, Y = y * cx - Z1 * sx, Z = y * sx + Z1 * cx, f = 560 / (560 + Z); return [W / 2 + X * f * S, H / 2 + Y * f * S, Z, f] }
      const fold = (x, y, z, on) => { if (!on || Math.abs(x) < 5) return [x, y, z]; const a = Math.abs(x); return [Math.sign(x) * a * Math.cos(flap), y, z + a * Math.sin(flap)] }
      const sweep = v.stagger, F2 = v.force / 100 * 900
      waves = waves.filter(wv => now - wv.t < 2400)
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H); bc.setTransform(dpr, 0, 0, dpr, 0, 0); bc.clearRect(0, 0, W, H)
      const blur = v.depthBlur > 0, img = cur === 4 && F.C
      if (code && img) { c.font = bc.font = `600 ${gpx}px "DM Mono", ui-monospace, Menlo, monospace`; c.textAlign = bc.textAlign = 'center'; c.textBaseline = bc.textBaseline = 'middle' }
      for (let i = 0; i < N; i++) {
        const p = pts[i]
        if (now - at >= (i / N * 0.85 + p.j * 0.15) * sweep) { const [tx, ty, tz] = fold(...F.P[i], F.wing && F.wing[i])
          p.vx += (-2 * w * p.vx - w * w * (p.x - tx)) * dt; p.vy += (-2 * w * p.vy - w * w * (p.y - ty)) * dt; p.vz += (-2 * w * p.vz - w * w * (p.z - tz)) * dt }
        for (const wv of waves) if (p.w < wv.id) { const r = Math.hypot(p.x, p.y, p.z); if ((now - wv.t) / 1000 * 380 > r) { p.w = wv.id; const s = 150 + p.j * 150; p.vx += p.x / (r || 1) * s; p.vy += p.y / (r || 1) * s; p.vz += p.z / (r || 1) * s } }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
        const [X, Y, Z, f] = proj(p.x, p.y, p.z)
        let fx = 0, fy = 0; if (ptr && !drag && F2) { const dx = X - ptr.x, dy = Y - ptr.y, d = Math.hypot(dx, dy); if (d < 56 && d > 0.1) { const q = (1 - d / 56) ** 2 * F2; fx = dx / d * q; fy = dy / d * q } }
        p.ovx += (fx - 2 * sw * p.ovx - sw * sw * p.ox) * dt; p.ovy += (fy - 2 * sw * p.ovy - sw * sw * p.oy) * dt; p.ox += p.ovx * dt; p.oy += p.ovy * dt
        const depth = Math.max(0, Math.min(1, (Z + 110) / 220)), ctx = blur && Z > 50 ? bc : c
        ctx.globalAlpha = (dk ? 0.9 : 0.78) * (1 - depth * 0.62)
        const x = X + p.ox, y = Y + p.oy
        if (code && p.j > 0.5) { const s = 0.8 * f; ctx.fillStyle = img ? `rgb(${F.C[i].join(',')})` : base; ctx.fillRect(x - s / 2, y - s / 2, s, s) } // half the points stay fine dust so the glyphs read crisp
        else if (code) {
          if (img) { ctx.fillStyle = `rgb(${F.C[i].join(',')})`; ctx.fillText(GLYPHS[p.gl], x, y) }
          else { const sp = spr[p.gl], s = sp.width / dpr / 1.5 * f; ctx.drawImage(sp, x - s / 2, y - s / 2, s, s) }
        } else { ctx.fillStyle = img ? `rgb(${F.C[i].join(',')})` : base; const s = ps * f; ctx.fillRect(x - s / 2, y - s / 2, s, s) }
      }
      if (blur) { c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.filter = `blur(${(v.depthBlur / 100) * 2 * dpr}px)`; c.drawImage(back, 0, 0); c.filter = 'none'; c.setTransform(dpr, 0, 0, dpr, 0, 0) }
      // nodes: a crisp core and a soft halo; spare nodes fade out on forms that use fewer
      if (dk) c.globalCompositeOperation = 'lighter'
      for (let i = 0; i < M; i++) {
        const n = nodes[i], tgt = F.nodes[i]
        n.a += ((tgt ? 1 : 0) - n.a) * (1 - Math.exp(-6 * dt))
        if (tgt && now - at >= 0.45 * sweep) { const [tx, ty, tz] = fold(...tgt, F.wing); n.vx += (-2 * w * n.vx - w * w * (n.x - tx)) * dt; n.vy += (-2 * w * n.vy - w * w * (n.y - ty)) * dt; n.vz += (-2 * w * n.vz - w * w * (n.z - tz)) * dt }
        for (const wv of waves) if ((n.w || 0) < wv.id) { const r = Math.hypot(n.x, n.y, n.z); if ((now - wv.t) / 1000 * 380 > r) { n.w = wv.id; n.vx += n.x / (r || 1) * 200; n.vy += n.y / (r || 1) * 200; n.vz += n.z / (r || 1) * 200 } }
        n.x += n.vx * dt; n.y += n.vy * dt; n.z += n.vz * dt
        if (n.a < 0.01) continue
        const [X, Y, Z, f] = proj(n.x, n.y, n.z), depth = Math.max(0, Math.min(1, (Z + 110) / 220)), hs = (12 + v.size / 10) * f
        c.globalAlpha = n.a * (1 - depth * 0.6) * (dk ? 0.75 : 0.5); c.drawImage(glow, X - hs / 2, Y - hs / 2, hs, hs)
        c.globalAlpha = n.a * (1 - depth * 0.5); c.fillStyle = nodeC; c.beginPath(); c.arc(X, Y, 1.5 * f, 0, 6.283); c.fill()
      }
      c.globalCompositeOperation = 'source-over'
      // the shockwave front: one hairline ring around the centre, fading as it goes
      c.strokeStyle = nodeC; c.lineWidth = 0.8
      for (const wv of waves) { const age = (now - wv.t) / 1000; c.globalAlpha = 0.3 * Math.max(0, 1 - age / 1.1) ** 2; c.beginPath(); c.arc(W / 2, H / 2, age * 380 * 0.9, 0, 6.283); c.stroke() }
      c.globalAlpha = 1
    }
    raf = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(raf); clearTimeout(tapTimer); io.disconnect(); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); el.removeEventListener('pointerleave', leave) }
  }, [still])

  const take = f => { if (!f || !/^image\//.test(f.type)) return; const url = URL.createObjectURL(f), im = new Image(); im.onload = () => setImg(im); im.src = url }
  return (
    <div onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); take(e.dataTransfer.files?.[0]) }} style={{ position: 'relative', width: W, height: H }}>
      <canvas ref={cv} aria-label="Point cloud — drag to turn, tap to morph, double-click to scatter" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', touchAction: 'none', cursor: 'grab', willChange: 'transform' }} />
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" onChange={e => take(e.target.files?.[0])} hidden />
    </div>
  )
}
