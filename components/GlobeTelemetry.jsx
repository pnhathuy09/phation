import { useEffect, useMemo, useRef, useState } from 'react'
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

// Dotted globe telemetry: a Fibonacci-lattice sphere (land kept, sparse ocean graticule) drawn on canvas at 60 fps.
// Drag to turn it on both axes; it coasts on release and drifts on its own. Six data overlays are projected from
// lat/lon into screen space every frame: node pills, great-circle arcs with packets, radar beacons, edge towers,
// weather badges on the rim and a low-orbit triangulation mesh. Overlay and focus region are picked in the Studio.

export const MOTION = {
  focus: { type: 'spring', stiffness: 60, damping: 14, mass: 1 }, // camera swing to a focus region
  coast: 420,  // ms of drag momentum (vel × 0.04^dt, scaled)
  spin: 35, density: 3200, bloom: 60, drift: 1, mode: 0, region: 0, dark: 0,
}
export const params = {
  focus: { type: 'spring', label: 'Focus swing', ...MOTION.focus },
  coast: { type: 'ms', label: 'Drag momentum', value: MOTION.coast, min: 120, max: 1200, step: 20 },
  mode: { type: 'pick', label: 'Overlay', value: MOTION.mode, group: 'Overlay', options: [{ label: 'Nodes' }, { label: 'Arcs' }, { label: 'Radar' }, { label: 'Towers' }, { label: 'Flux' }, { label: 'Mesh' }] },
  region: { type: 'pick', label: 'Focus region', value: MOTION.region, group: 'Overlay', options: [{ label: 'Free' }, { label: 'HAN' }, { label: 'NYC' }, { label: 'LON' }, { label: 'TYO' }] },
  spin: { type: 'num', label: 'Spin velocity', value: MOTION.spin, min: 0, max: 100, unit: '%', group: 'Globe' },
  density: { type: 'num', label: 'Lattice density', value: MOTION.density, min: 1200, max: 5200, step: 200, unit: '', group: 'Globe' },
  bloom: { type: 'num', label: 'Signal bloom', value: MOTION.bloom, min: 0, max: 100, unit: '%', group: 'Globe' },
  drift: { type: 'pick', label: 'Orbital drift', value: MOTION.drift, toggle: true, group: 'Globe', options: [{ label: 'Off' }, { label: 'On' }] },
  dark: { type: 'pick', label: 'Dark mode', value: MOTION.dark, toggle: true, group: 'Globe', options: [{ label: 'Off' }, { label: 'On' }] },
  sound: { type: 'pick', label: 'Sound', value: 1, toggle: true, group: 'Sound', options: [{ label: 'Off' }, { label: 'On' }] },
  volume: { type: 'num', label: 'Volume', value: 60, min: 0, max: 100, unit: '%', group: 'Sound' },
}

const S = 400, C = S / 2, R = 132           // stage px, centre, globe radius
const D2R = Math.PI / 180
const MODES = ['Quantum nodes', 'Neural arcs', 'Radar pulse', 'Edge towers', 'Atmospheric flux', 'Orbital mesh']
const CITY = {
  HAN: [21.03, 105.85], NYC: [40.71, -74.0], LON: [51.5, -0.12], TYO: [35.68, 139.69], SIN: [1.35, 103.82],
  SFO: [37.77, -122.42], SYD: [-33.87, 151.21], SAO: [-23.55, -46.63], DXB: [25.2, 55.27], JNB: [-26.2, 28.05],
}
const REGIONS = [null, 'HAN', 'NYC', 'LON', 'TYO']
const vec = (lat, lon) => [Math.cos(lat * D2R) * Math.sin(lon * D2R), Math.sin(lat * D2R), Math.cos(lat * D2R) * Math.cos(lon * D2R)]
const U = Object.fromEntries(Object.entries(CITY).map(([k, [la, lo]]) => [k, vec(la, lo)]))

// Coarse continent outlines [lon, lat] — enough to read as Earth at dot scale
const LAND = [
  [[-168, 66], [-162, 70], [-140, 70], [-120, 72], [-95, 72], [-80, 73], [-62, 66], [-55, 52], [-66, 45], [-70, 42], [-76, 35], [-81, 30], [-80, 25], [-82, 27], [-90, 30], [-97, 26], [-97, 20], [-90, 21], [-87, 16], [-83, 10], [-79, 8], [-85, 11], [-92, 15], [-105, 20], [-110, 24], [-115, 30], [-118, 34], [-124, 40], [-124, 48], [-133, 56], [-148, 60], [-160, 58], [-166, 62]],
  [[-120, 74], [-80, 74], [-72, 80], [-100, 80]],
  [[-55, 60], [-44, 60], [-22, 70], [-20, 80], [-40, 83], [-65, 80], [-72, 77], [-58, 70]],
  [[-80, 9], [-72, 12], [-62, 10], [-50, 0], [-35, -6], [-39, -14], [-41, -22], [-48, -26], [-53, -34], [-58, -38], [-65, -42], [-68, -50], [-70, -55], [-74, -50], [-74, -40], [-72, -30], [-70, -18], [-76, -14], [-81, -5], [-80, 0], [-78, 3]],
  [[-9, 37], [-9, 43], [-1, 46], [-4, 48], [2, 51], [8, 54], [8, 57], [5, 59], [5, 62], [14, 67], [20, 70], [28, 71], [40, 67], [44, 68], [60, 69], [70, 73], [80, 73], [100, 77], [112, 74], [130, 72], [150, 71], [170, 70], [180, 66], [178, 62], [163, 60], [156, 57], [156, 51], [150, 59], [140, 54], [141, 48], [135, 43], [130, 42], [128, 38], [126, 35], [122, 40], [118, 38], [122, 31], [121, 28], [117, 23], [110, 21], [108, 18], [109, 12], [105, 9], [103, 11], [100, 13], [100, 8], [103, 1], [100, 3], [98, 8], [98, 15], [94, 17], [92, 22], [88, 22], [86, 20], [80, 15], [80, 10], [77, 8], [73, 16], [72, 21], [67, 24], [62, 25], [57, 26], [56, 24], [59, 22], [55, 17], [52, 16], [45, 13], [43, 15], [39, 22], [35, 28], [34, 31], [36, 36], [30, 36], [27, 37], [26, 40], [23, 40], [19, 42], [13, 45], [18, 40], [16, 38], [11, 42], [9, 44], [4, 43], [0, 40], [-2, 37], [-6, 36]],
  [[-17, 21], [-16, 28], [-9, 32], [-6, 36], [10, 37], [11, 33], [20, 31], [25, 32], [32, 31], [34, 28], [38, 18], [43, 12], [51, 12], [48, 5], [40, -3], [40, -15], [35, -24], [32, -29], [27, -34], [20, -35], [18, -32], [12, -18], [13, -10], [9, -1], [9, 4], [5, 6], [-5, 5], [-10, 6], [-14, 10], [-17, 15]],
  [[44, -25], [47, -25], [50, -15], [49, -12], [44, -16]],
  [[114, -22], [114, -34], [118, -35], [124, -33], [131, -31], [138, -35], [141, -38], [147, -38], [150, -37], [153, -29], [153, -25], [146, -19], [142, -11], [136, -12], [136, -15], [130, -12], [125, -14], [122, -18]],
  [[130, 31], [132, 34], [136, 34], [140, 35], [141, 41], [142, 45], [145, 43], [141, 38], [137, 37], [132, 35]],
  [[-5, 50], [1, 51], [0, 53], [-2, 56], [-2, 58], [-5, 58], [-6, 56], [-3, 54], [-4, 52]],
  [[-24, 64], [-14, 64], [-14, 66], [-22, 66]],
  [[109, 1], [117, 7], [119, 1], [116, -4], [110, -3]], [[95, 5], [98, 4], [106, -6], [102, -5]], [[131, -1], [141, -3], [150, -10], [141, -9], [138, -8]],
  [[172, -34], [178, -38], [174, -41], [171, -46], [167, -46], [172, -40]],
]
const inPoly = (x, y, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c } return c }
const isLandMass = (lat, lon) => lat < -68 || LAND.some(p => inPoly(lon, lat, p))

// Fibonacci sphere: N even points, land kept, every 11th ocean point kept as a sparse graticule
function lattice(N) {
  const g = (1 + Math.sqrt(5)) / 2, out = []
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = (2 * Math.PI * i) / g, x = Math.cos(th) * r, z = Math.sin(th) * r
    const land = isLandMass(Math.asin(y) / D2R, Math.atan2(x, z) / D2R)
    if (land || i % 11 === 0) out.push(x, y, z, land ? 1 : 0)
  }
  return new Float32Array(out)
}

// Great circle a → b, lifted: altitude = 1 + sin(fπ) · lift
function arc(a, b, n, lift) {
  const A = U[a], B = U[b], d = Math.acos(Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])), s = Math.sin(d), pts = []
  for (let k = 0; k <= n; k++) {
    const f = k / n, wa = Math.sin((1 - f) * d) / s, wb = Math.sin(f * d) / s, h = 1 + Math.sin(f * Math.PI) * lift
    pts.push([(A[0] * wa + B[0] * wb) * h, (A[1] * wa + B[1] * wb) * h, (A[2] * wa + B[2] * wb) * h])
  }
  return pts
}
const ARCS = [['HAN', 'TYO'], ['HAN', 'SIN'], ['HAN', 'LON'], ['LON', 'NYC'], ['NYC', 'SFO'], ['SFO', 'TYO'], ['LON', 'DXB'], ['DXB', 'SIN'], ['SIN', 'SYD'], ['NYC', 'SAO'], ['LON', 'JNB']].map(([a, b]) => arc(a, b, 48, 0.22))
const MESH = [['HAN', 'SIN'], ['HAN', 'TYO'], ['TYO', 'SYD'], ['SIN', 'SYD'], ['HAN', 'DXB'], ['DXB', 'LON'], ['DXB', 'JNB'], ['LON', 'NYC'], ['NYC', 'SFO'], ['NYC', 'SAO'], ['SAO', 'JNB'], ['LON', 'JNB'], ['SIN', 'DXB'], ['SFO', 'TYO']].map(([a, b]) => arc(a, b, 28, 0.04))

// What each overlay pins to the globe: city, lift (1 = surface) and live data
const TAGS = [
  ['HAN', 'NYC', 'LON', 'TYO', 'SIN', 'SFO'].map((c, i) => ({ c, lift: 1.3, base: [3110, 8420, 6930, 7280, 4150, 5610][i] })),
  ['HAN', 'LON', 'NYC', 'TYO', 'SYD', 'SAO'].map(c => ({ c, lift: 1.03 })),
  ['HAN', 'LON', 'NYC', 'SYD', 'SAO', 'DXB'].map(c => ({ c, lift: 1.02 })),
  ['HAN', 'TYO', 'LON', 'NYC', 'SFO', 'SIN'].map((c, i) => ({ c, lift: 1.24, base: [72, 64, 81, 58, 69, 77][i] })),
  ['LON', 'NYC', 'HAN', 'TYO', 'SYD', 'SAO', 'DXB', 'JNB'].map((c, i) => ({ c, lift: 1.13, base: [12, 9, 27, 18, 22, 25, 34, 19][i], sky: ['Rain', 'Clear', 'Humid', 'Cloud', 'Clear', 'Storm', 'Haze', 'Wind'][i] })),
  ['HAN', 'NYC', 'LON', 'TYO', 'SIN', 'SFO', 'SYD', 'DXB'].map((c, i) => ({ c, lift: 1.04, base: [994, 412, 268, 655, 731, 389, 902, 540][i] })),
]

// rotate a point by yaw (around y) then pitch (around x); returns [x, y, z] with z toward the viewer
const rot = (x, y, z, cy, sy, cx, sx) => { const x1 = x * cy + z * sy, z1 = -x * sy + z * cy; return [x1, y * cx - z1 * sx, y * sx + z1 * cx] }
// lifted points are hidden only when they sit behind the sphere's disc
const seen = p => p[2] >= 0 || p[0] * p[0] + p[1] * p[1] > 1
const fmt = n => Math.round(n).toLocaleString('en-US')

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

export default function GlobeTelemetry({ values }) {
  const m = { ...MOTION, ...values }, still = useReducedMotion()
  const root = useRef(null), cv = useRef(null), tags = useRef([]), nums = useRef([]), bars = useRef([]), stat = useRef(null)
  const siteDark = useSiteDark(root), dk = !!m.dark || siteDark, live = useRef(m)
  live.current = { ...m, dk }
  const pts = useMemo(() => lattice(Math.round(m.density)), [m.density])
  const P = useRef(pts); P.current = pts
  const mode = Math.max(0, Math.min(5, m.mode | 0)), tagList = TAGS[mode]
  tags.current.length = nums.current.length = bars.current.length = tagList.length

  useEffect(() => {
    const el = cv.current, c = el.getContext('2d')
    const dpr = Math.min(3, (window.devicePixelRatio || 1) * Math.max(1, el.getBoundingClientRect().width / (el.offsetWidth || 1)))
    el.width = S * dpr; el.height = S * dpr
    const region = REGIONS[live.current.region]
    const r = { y: -1.2, x: 0.32 }, v = { y: 0, x: 0 }, drag = { on: false, px: 0, py: 0, t: 0 }
    let focusOn = !!region, raf = 0, last = 0, tick = 0, clock = 0
    const down = e => {
      drag.on = true; drag.px = e.clientX; drag.py = e.clientY; drag.t = performance.now(); focusOn = false; v.x = v.y = 0
      el.setPointerCapture?.(e.pointerId); cue(root.current, 'tap', live.current)
    }
    const move = e => {
      if (!drag.on) return
      const now = performance.now(), dtm = Math.max(8, now - drag.t) / 1000, k = 0.0065 / (el.getBoundingClientRect().width / S || 1)
      const dx = (e.clientX - drag.px) * k, dy = (e.clientY - drag.py) * k
      r.y += dx; r.x = Math.max(-1.2, Math.min(1.2, r.x + dy))
      v.y = v.y * 0.5 + (dx / dtm) * 0.5; v.x = v.x * 0.5 + (dy / dtm) * 0.5
      drag.px = e.clientX; drag.py = e.clientY; drag.t = now
    }
    const up = () => {
      if (!drag.on) return; drag.on = false
      if (performance.now() - drag.t > 90) v.x = v.y = 0
      v.y = Math.max(-8, Math.min(8, v.y)); v.x = Math.max(-4, Math.min(4, v.x))
      if (Math.abs(v.y) > 2) cue(root.current, 'swish', live.current)
    }
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)

    const frame = now => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now
      const L = live.current, pts = P.current, ink = L.dk ? '245,245,247' : '29,29,31', acc = L.dk ? '#5B8CFF' : '#2F6BFF', bloom = L.bloom / 100
      if (!still) clock += dt
      // ── physics: focus spring, or inertia + drift
      if (!drag.on) {
        if (focusOn && region) {
          const [la, lo] = CITY[region], ty = -lo * D2R, tx = Math.max(-1.2, Math.min(1.2, la * D2R))
          const ey = Math.atan2(Math.sin(ty - r.y), Math.cos(ty - r.y)), ex = tx - r.x, f = L.focus
          if (still) { r.y += ey; r.x = tx } else {
            v.y += ((ey * f.stiffness - v.y * f.damping) / f.mass) * dt; v.x += ((ex * f.stiffness - v.x * f.damping) / f.mass) * dt
            r.y += v.y * dt; r.x += v.x * dt
          }
        } else if (!still) {
          const damp = Math.pow(0.04, dt * (420 / L.coast)) // vel *= 0.04^dt at the default momentum
          v.y *= damp; v.x *= damp
          r.y += (v.y + (L.drift ? 0.3 * (L.spin / 100) : 0)) * dt; r.x = Math.max(-1.2, Math.min(1.2, r.x + v.x * dt))
        }
      }
      const cy = Math.cos(r.y), sy = Math.sin(r.y), cx = Math.cos(r.x), sx = Math.sin(r.x)
      const pr = (p, h = 1) => rot(p[0] * h, p[1] * h, p[2] * h, cy, sy, cx, sx)
      const X = p => C + p[0] * R, Y = p => C - p[1] * R

      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, S, S)
      // sphere body: radar gets a solid body in the canvas's own tone (obsidian only on a dark canvas — a black ball on
      // the light stage read as a bug, Huy 2026-12-03), a faint volume otherwise
      const radar = mode === 2, dot = ink
      const g = c.createRadialGradient(C - R * 0.35, C - R * 0.4, R * 0.1, C, C, R)
      if (radar && L.dk) { g.addColorStop(0, '#2a2d33'); g.addColorStop(0.7, '#0d0e11'); g.addColorStop(1, '#050506') }
      else if (radar) { g.addColorStop(0, '#ffffff'); g.addColorStop(0.75, '#f4f5f8'); g.addColorStop(1, '#e6e8ee') }
      else { g.addColorStop(0, `rgba(${ink},0)`); g.addColorStop(1, `rgba(${ink},${L.dk ? 0.06 : 0.045})`) }
      c.fillStyle = g; c.beginPath(); c.arc(C, C, R, 0, Math.PI * 2); c.fill()
      if (radar) { c.strokeStyle = L.dk ? 'rgba(91,140,255,.35)' : 'rgba(47,107,255,.22)'; c.lineWidth = 1; c.beginPath(); c.arc(C, C, R + 0.5, 0, Math.PI * 2); c.stroke() }

      // lattice dots, bucketed by depth so the canvas fills ten paths instead of thousands
      const B = 10, paths = Array.from({ length: B * 2 }, () => new Path2D())
      for (let i = 0; i < pts.length; i += 4) {
        const q = rot(pts[i], pts[i + 1], pts[i + 2], cy, sy, cx, sx); if (q[2] < -0.08) continue
        const d = Math.max(0, q[2]), land = pts[i + 3], rad = (1.05 + d * 1.15) * (land ? 1 : 0.7)
        const b = Math.min(B - 1, Math.floor(d * B)), path = paths[b + (land ? 0 : B)]
        path.moveTo(X(q) + rad, Y(q)); path.arc(X(q), Y(q), rad, 0, Math.PI * 2)
      }
      for (let b = 0; b < B * 2; b++) {
        const d = ((b % B) + 0.5) / B, a = (0.14 + d * 0.72) * (b >= B ? 0.4 : 1) * (radar ? 0.85 : 1)
        c.fillStyle = `rgba(${dot},${a})`; c.fill(paths[b])
      }

      // ── overlay geometry on canvas
      c.lineCap = 'round'
      const glow = (blur, col) => { c.shadowBlur = blur * bloom; c.shadowColor = col }
      const t = clock
      if (mode === 0 || mode === 3) tagList.forEach((tg, i) => { // tethers / towers
        const a = pr(U[tg.c]), b = pr(U[tg.c], mode === 3 ? 1.2 : tg.lift - 0.04); if (!seen(b) || a[2] < 0) return
        const o = Math.min(1, (a[2] + 0.05) / 0.35)
        const lg = c.createLinearGradient(X(a), Y(a), X(b), Y(b)); lg.addColorStop(0, acc); lg.addColorStop(1, mode === 3 ? acc + '00' : `rgba(${ink},.25)`)
        c.globalAlpha = o; c.strokeStyle = lg; c.lineWidth = mode === 3 ? 2 : 1; c.beginPath(); c.moveTo(X(a), Y(a)); c.lineTo(X(b), Y(b)); c.stroke()
        glow(10, acc); c.fillStyle = acc; c.beginPath(); c.arc(X(a), Y(a), 2.6, 0, Math.PI * 2); c.fill(); c.shadowBlur = 0
        if (mode === 0) { const p = (t * 0.8 + i * 0.37) % 1; c.globalAlpha = o * (1 - p); c.strokeStyle = acc; c.lineWidth = 1; c.beginPath(); c.arc(X(a), Y(a), 3 + p * 10, 0, Math.PI * 2); c.stroke() }
      })
      if (mode === 1) ARCS.forEach((A, i) => {
        const q = A.map(p => pr(p)); c.globalAlpha = 1; c.strokeStyle = acc + '66'; c.lineWidth = 1.1; c.beginPath()
        let pen = false; q.forEach(p => { if (seen(p)) { pen ? c.lineTo(X(p), Y(p)) : c.moveTo(X(p), Y(p)); pen = true } else pen = false }); c.stroke()
        for (const end of [q[0], q[q.length - 1]]) if (end[2] > 0) { c.fillStyle = acc; c.beginPath(); c.arc(X(end), Y(end), 2.2, 0, Math.PI * 2); c.fill() }
        const head = ((t * 0.32 + i * 0.29) % 1) * (q.length - 1) // packet + short trail
        for (let k = 0; k < 7; k++) {
          const f = head - k * 0.9; if (f < 0) break
          const p = q[Math.floor(f)]; if (!seen(p)) continue
          c.globalAlpha = 1 - k / 7; glow(14, acc); c.fillStyle = k ? acc : '#fff'; c.beginPath(); c.arc(X(p), Y(p), k ? 2.2 - k * 0.22 : 2.6, 0, Math.PI * 2); c.fill()
        }
        c.shadowBlur = 0
      })
      if (mode === 2) tagList.forEach((tg, i) => { // sonar rings foreshortened on the surface
        const a = pr(U[tg.c]); if (a[2] < 0.02) return
        const ang = Math.atan2(Y(a) - C, X(a) - C)
        for (let k = 0; k < 3; k++) {
          const p = (t * 0.42 + k / 3 + i * 0.13) % 1, rr = 4 + p * 30
          c.globalAlpha = (1 - p) * Math.min(1, a[2] * 3); c.strokeStyle = L.dk ? '#7FA6FF' : acc; c.lineWidth = 1.2; glow(12, L.dk ? '#5B8CFF' : 'rgba(47,107,255,.35)')
          c.beginPath(); c.ellipse(X(a), Y(a), rr * Math.max(0.15, a[2]), rr, ang, 0, Math.PI * 2); c.stroke()
        }
        c.globalAlpha = 1; c.fillStyle = L.dk ? '#fff' : acc; glow(16, L.dk ? '#5B8CFF' : 'rgba(47,107,255,.4)'); c.beginPath(); c.arc(X(a), Y(a), 2.6, 0, Math.PI * 2); c.fill(); c.shadowBlur = 0
      })
      if (mode === 4) { // atmosphere orbit at lift 1.13
        c.globalAlpha = 1; c.setLineDash([1.5, 5]); c.strokeStyle = `rgba(${ink},.28)`; c.lineWidth = 1.2
        c.beginPath(); c.arc(C, C, R * 1.13, 0, Math.PI * 2); c.stroke(); c.setLineDash([])
        const sw = t * 0.5; c.strokeStyle = acc; c.lineWidth = 1.6; glow(10, acc); c.beginPath(); c.arc(C, C, R * 1.13, sw, sw + 0.6); c.stroke(); c.shadowBlur = 0
      }
      if (mode === 5) {
        c.setLineDash([2, 4]); c.lineWidth = 1
        MESH.forEach(A => { const q = A.map(p => pr(p)); c.strokeStyle = acc + '88'; c.beginPath(); let pen = false
          q.forEach(p => { if (p[2] > -0.02) { pen ? c.lineTo(X(p), Y(p)) : c.moveTo(X(p), Y(p)); pen = true } else pen = false }); c.stroke() })
        c.setLineDash([])
        tagList.forEach((tg, i) => { // crosshair reticles
          const a = pr(U[tg.c]); if (a[2] < 0.02) return
          const o = Math.min(1, a[2] * 3), s = 6 + Math.sin(t * 2 + i) * 0.8
          c.globalAlpha = o; c.strokeStyle = acc; c.lineWidth = 1.1; glow(8, acc)
          c.beginPath(); c.arc(X(a), Y(a), s, 0, Math.PI * 2); c.moveTo(X(a) - s - 3, Y(a)); c.lineTo(X(a) + s + 3, Y(a)); c.moveTo(X(a), Y(a) - s - 3); c.lineTo(X(a), Y(a) + s + 3); c.stroke(); c.shadowBlur = 0
        })
      }
      c.globalAlpha = 1

      // ── DOM overlays follow their projected anchors; numbers tick a few times a second (tabular, no jitter)
      const txt = now - tick > 420; if (txt) tick = now
      let sum = 0
      tagList.forEach((tg, i) => {
        const el = tags.current[i]; if (!el) return
        const p = pr(U[tg.c], tg.lift), o = seen(p) ? Math.max(0, Math.min(1, (p[2] + 0.25) / 0.45)) : 0
        const s = 0.86 + 0.14 * Math.max(0, p[2])
        el.style.transform = `translate3d(${X(p)}px, ${Y(p)}px, 0) scale(${s})`; el.style.opacity = String(o); el.style.zIndex = String(Math.round(50 + p[2] * 40))
        const w = Math.sin(t * 1.3 + i * 1.7) * 0.6 + Math.sin(t * 3.1 + i) * 0.4 // -1..1
        if (mode === 0) { const n = tg.base * (1 + w * 0.04); sum += n; if (txt && nums.current[i]) nums.current[i].textContent = fmt(n) }
        if (mode === 3) { const n = Math.max(8, Math.min(99, tg.base + w * 14)); sum += n; if (bars.current[i]) bars.current[i].style.transform = `scaleX(${n / 100})`; if (txt && nums.current[i]) nums.current[i].textContent = `${Math.round(n)}%` }
        if (mode === 4) { const n = tg.base + w * 1.4; sum += n; if (txt && nums.current[i]) nums.current[i].textContent = `${Math.round(n)}°` }
        if (mode === 5) { const n = tg.base * (1 + w * 0.05); sum += n; if (txt && nums.current[i]) nums.current[i].textContent = `${Math.round(n)}ms` }
      })
      if (txt && stat.current) stat.current.textContent = [`${fmt(sum)} req/s`, `${ARCS.length} links · live`, `${tagList.length} beacons`, `${Math.round(sum / tagList.length)}% avg load`, `${Math.round(sum / tagList.length)}° avg`, `${Math.round(sum / tagList.length)}ms avg`][mode]
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(raf); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up) }
  }, [still, mode])

  const ink = dk ? '#f5f5f7' : '#1d1d1f', ink2 = dk ? '#8e8e93' : '#6e6e73', acc = dk ? '#5B8CFF' : '#2F6BFF'
  const glass = dk ? 'rgba(28,28,32,.82)' : 'rgba(255,255,255,.88)', rim = dk ? 'inset 0 0 0 1px rgba(255,255,255,.08)' : '0 0 0 1px rgba(0,0,0,.06), 0 6px 16px -8px rgba(0,0,0,.22)'
  const base = { position: 'absolute', left: 0, top: 0, pointerEvents: 'none', willChange: 'transform, opacity', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', opacity: 0 }
  const tag = (i, kids, style) => <div key={mode + '-' + i} ref={el => (tags.current[i] = el)} aria-hidden="true" style={{ ...base, ...style }}>{kids}</div>
  const num = (i, init) => <span ref={el => (nums.current[i] = el)}>{init}</span>
  return (
    <div ref={root} style={{ width: S, fontFamily: 'Inter, system-ui, sans-serif', userSelect: 'none' }}>
      <div style={{ position: 'relative', width: S, height: S }}>
        <canvas ref={cv} aria-label="Dotted globe, drag to rotate" role="img" style={{ width: S, height: S, display: 'block', cursor: 'grab', touchAction: 'none' }} />
        {tagList.map((tg, i) => [
          // 01 nodes: obsidian telemetry pills
          () => tag(i, <><i style={{ width: 6, height: 6, borderRadius: 3, background: '#34C759', boxShadow: '0 0 6px #34C759' }} />{tg.c} · {num(i, fmt(tg.base))} req/s</>,
            { translate: '-50% -50%', display: 'flex', alignItems: 'center', gap: 6, height: 22, padding: '0 9px', borderRadius: 11, fontSize: 10.5, fontWeight: 500, color: '#f5f5f7', background: 'rgba(17,17,19,.86)', boxShadow: '0 6px 14px -6px rgba(0,0,0,.4), inset 0 1px 0 rgba(255,255,255,.08)' }),
          // 02 arcs: endpoint codes
          () => tag(i, tg.c, { translate: '-50% -150%', fontSize: 9.5, fontWeight: 600, letterSpacing: '.06em', color: ink2 }),
          // 03 radar: beacon codes on the sphere (ink follows the canvas)
          () => tag(i, tg.c, { translate: '8px -50%', fontSize: 9.5, fontWeight: 600, letterSpacing: '.06em', color: ink }),
          // 04 towers: load micro-cards sitting on the tower tips
          () => tag(i, <><div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9.5, fontWeight: 600, letterSpacing: '.04em' }}><span style={{ color: ink }}>{tg.c}</span><span style={{ color: ink2 }}>{num(i, tg.base + '%')}</span></div>
            <div style={{ marginTop: 5, height: 3, borderRadius: 2, background: dk ? 'rgba(255,255,255,.1)' : 'rgba(0,0,0,.07)', overflow: 'hidden' }}><i ref={el => (bars.current[i] = el)} style={{ display: 'block', height: '100%', background: acc, transformOrigin: 'left', willChange: 'transform' }} /></div></>,
            { translate: '-50% -100%', width: 66, padding: '6px 8px 7px', borderRadius: 8, background: glass, boxShadow: rim, backdropFilter: 'blur(12px)' }),
          // 05 flux: weather badges on the rim
          () => tag(i, <><b style={{ fontWeight: 600, color: ink }}>{num(i, tg.base + '°')}</b><span style={{ color: ink2 }}>{tg.c} · {tg.sky}</span></>,
            { translate: '-50% -50%', display: 'flex', gap: 5, alignItems: 'baseline', height: 20, lineHeight: '20px', padding: '0 8px', borderRadius: 10, fontSize: 10, fontWeight: 500, background: glass, boxShadow: rim, backdropFilter: 'blur(12px)' }),
          // 06 mesh: reticle readouts
          () => tag(i, <>⊕ {tg.c} {num(i, tg.base + 'ms')}</>, { translate: '14px -50%', height: 18, lineHeight: '18px', padding: '0 7px', borderRadius: 9, fontSize: 9.5, fontWeight: 600, letterSpacing: '.04em', color: acc, background: glass, boxShadow: rim, backdropFilter: 'blur(12px)' }),
        ][mode]())}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '2px 28px 0', fontSize: 11, fontWeight: 500, letterSpacing: '.06em', textTransform: 'uppercase' }}>
        <span style={{ color: ink }}>{String(mode + 1).padStart(2, '0')} · {MODES[mode]}</span>
        <span ref={stat} aria-live="off" style={{ color: ink2, fontVariantNumeric: 'tabular-nums', letterSpacing: '.02em' }} />
      </div>
    </div>
  )
}
