/**
 * One 3D viewport of the Digital Twin (scenario A or B). Architecture is
 * static per configuration; pedestrians and the density layer are updated
 * every frame straight from the live CrowdSim (no React state per frame).
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { buildGrid } from '@/sim/grid'
import { VENUE } from '@/sim/venue'
import type { TwinConfig } from '@/sim/types'
import { camSync, runtime } from '../runtime'
import type { CameraMode } from '../store'
import { drawFloor } from './floor'
import { rampColor, type ScenePalette } from './palette'

const W = VENUE.widthM
const H = VENUE.heightM
const X = (x: number) => x - W / 2
const Z = (y: number) => y - H / 2
const MAX = 5000

// --- architecture ---------------------------------------------------------------
function Box({ rect, h, y0 = 0, color, radius = 0.12, emissive, emissiveIntensity = 0, cast = true }: { rect: [number, number, number, number]; h: number; y0?: number; color: string; radius?: number; emissive?: string; emissiveIntensity?: number; cast?: boolean }) {
  const [x0, z0, x1, z1] = rect
  const w = x1 - x0
  const d = z1 - z0
  const r = Math.max(0.005, Math.min(radius, w / 2 - 0.01, d / 2 - 0.01, h / 2 - 0.01))
  const geo = useMemo(() => new RoundedBoxGeometry(w, h, d, 2, r), [w, h, d, r])
  return (
    <mesh geometry={geo} position={[X((x0 + x1) / 2), y0 + h / 2, Z((z0 + z1) / 2)]} castShadow={cast} receiveShadow>
      <meshStandardMaterial color={color} roughness={0.82} metalness={0} emissive={emissive ?? '#000000'} emissiveIntensity={emissiveIntensity} />
    </mesh>
  )
}

function Architecture({ config, palette, locale, label }: { config: TwinConfig; palette: ScenePalette; locale: string; label: (k: string) => string }) {
  const grid = useMemo(() => buildGrid(VENUE, config), [config])
  const floorTex = useMemo(() => drawFloor(VENUE, grid, config, palette, label), [grid, config, palette, label, locale])
  useEffect(() => () => floorTex.dispose(), [floorTex])
  const colGeo = useMemo(() => new THREE.CylinderGeometry(0.46, 0.5, 3.1, 28), [])
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[W + 60, H + 60]} />
        <meshStandardMaterial color={palette.ground} roughness={1} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[W, H]} />
        <meshStandardMaterial map={floorTex} roughness={0.92} metalness={0} />
      </mesh>
      {VENUE.walls.map((w, i) => {
        const color = w.kind === 'block' ? palette.block : w.kind === 'desk' ? palette.desk : w.kind === 'podium' ? palette.podium : palette.wall
        return <Box key={i} rect={w.rect} h={w.height} color={color} radius={w.kind === 'outer' ? 0.1 : 0.14} />
      })}
      {VENUE.columns.map((c, i) => (
        <mesh key={i} geometry={colGeo} position={[X(c.x), 1.55, Z(c.y)]} castShadow receiveShadow>
          <meshStandardMaterial color={palette.column} roughness={0.7} />
        </mesh>
      ))}
      {VENUE.exits.map((e) => {
        const open = config.exits[e.id]
        const [x0, y0, x1, y1] = e.portal
        const north = e.outward[1] !== 0
        const post = (a: number) =>
          north ? ([a - 0.12, y0 - 0.05, a + 0.12, y1 + 0.05] as [number, number, number, number]) : ([x0 - 0.05, a - 0.12, x1 + 0.05, a + 0.12] as [number, number, number, number])
        const col = open ? palette.accent : palette.critical
        return (
          <group key={e.id}>
            <Box rect={post(north ? x0 : y0)} h={3.15} color={col} radius={0.08} emissive={col} emissiveIntensity={open ? 0.35 : 0.15} />
            <Box rect={post(north ? x1 : y1)} h={3.15} color={col} radius={0.08} emissive={col} emissiveIntensity={open ? 0.35 : 0.15} />
            <Box
              rect={north ? [x0 - 0.12, y0 - 0.05, x1 + 0.12, y1 + 0.05] : [x0 - 0.05, y0 - 0.12, x1 + 0.05, y1 + 0.12]}
              y0={2.95}
              h={0.22}
              color={col}
              radius={0.06}
              emissive={col}
              emissiveIntensity={open ? 0.35 : 0.15}
            />
            {!open && (
              <Box
                rect={north ? [x0 + 0.02, y0 + 0.1, x1 - 0.02, y1 - 0.1] : [x0 + 0.1, y0 + 0.02, x1 - 0.1, y1 - 0.02]}
                h={2.6}
                color={palette.critical}
                radius={0.05}
                emissive={palette.critical}
                emissiveIntensity={0.12}
              />
            )}
          </group>
        )
      })}
      {VENUE.gates.map((g) =>
        config.corridors[g.corridor] ? null : (
          <Box key={g.id} rect={[g.rect[0] + 0.05, g.rect[1] + 0.12, g.rect[2] - 0.05, g.rect[3] - 0.12]} h={1.1} color={palette.warning} radius={0.08} emissive={palette.warning} emissiveIntensity={0.25} />
        ),
      )}
    </group>
  )
}

// --- pedestrians -------------------------------------------------------------------
function Agents({ which, palette }: { which: 'A' | 'B'; palette: ScenePalette }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const geo = useMemo(() => {
    const g = new THREE.CapsuleGeometry(0.21, 0.95, 4, 10)
    g.translate(0, 0.21 + 0.475, 0)
    return g
  }, [])
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.05 }), [])
  const tmp = useMemo(() => new THREE.Color(), [])
  useLayoutEffect(() => {
    const m = ref.current
    if (!m) return
    for (let i = 0; i < MAX; i++) m.setColorAt(i, tmp.set(palette.accent))
    m.count = 0
  }, [palette, tmp])
  useFrame(() => {
    const m = ref.current
    const sim = which === 'A' ? runtime.simA : runtime.simB
    if (!m || !sim) return
    const a = runtime.alpha
    const arr = m.instanceMatrix.array as Float32Array
    const col = m.instanceColor!.array as Float32Array
    const n = sim.n
    for (let i = 0; i < n; i++) {
      const x = sim.px[i] + (sim.x[i] - sim.px[i]) * a
      const y = sim.py[i] + (sim.y[i] - sim.py[i]) * a
      const s = 0.93 + ((sim.ids[i] * 2654435761) % 1000) / 1000 * 0.14
      const o = i * 16
      arr[o] = 1
      arr[o + 1] = 0
      arr[o + 2] = 0
      arr[o + 3] = 0
      arr[o + 4] = 0
      arr[o + 5] = s
      arr[o + 6] = 0
      arr[o + 7] = 0
      arr[o + 8] = 0
      arr[o + 9] = 0
      arr[o + 10] = 1
      arr[o + 11] = 0
      arr[o + 12] = X(x)
      arr[o + 13] = 0
      arr[o + 14] = Z(y)
      arr[o + 15] = 1
      const t = Math.min(1, Math.max(0, (sim.rho[i] - 0.9) / 2.4))
      rampColor(palette, t, tmp)
      col[i * 3] = tmp.r
      col[i * 3 + 1] = tmp.g
      col[i * 3 + 2] = tmp.b
    }
    m.count = n
    m.instanceMatrix.needsUpdate = true
    m.instanceColor!.needsUpdate = true
  })
  return <instancedMesh ref={ref} args={[geo, mat, MAX]} castShadow frustumCulled={false} />
}

// --- density heat layer --------------------------------------------------------------
function DensityLayer({ which, palette, visible }: { which: 'A' | 'B'; palette: ScenePalette; visible: boolean }) {
  const sim0 = which === 'A' ? runtime.simA : runtime.simB
  const cols = sim0?.densityCols ?? Math.ceil(W / 2)
  const rows = sim0?.densityRows ?? Math.ceil(H / 2)
  const tex = useMemo(() => {
    const t = new THREE.DataTexture(new Uint8Array(cols * rows * 4), cols, rows, THREE.RGBAFormat)
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearFilter
    t.colorSpace = THREE.SRGBColorSpace
    t.needsUpdate = true
    return t
  }, [cols, rows])
  const seen = useRef({ sim: null as unknown, len: -1 })
  const tmp = useMemo(() => new THREE.Color(), [])
  useFrame(() => {
    const sim = which === 'A' ? runtime.simA : runtime.simB
    if (!sim) return
    const len = sim.series.t.length
    if (seen.current.sim === sim && seen.current.len === len) return
    seen.current = { sim, len }
    const data = tex.image.data as Uint8Array
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const d = sim.densityGrid[j * cols + i]
        const o = ((rows - 1 - j) * cols + i) * 4
        const t = Math.min(1, Math.max(0, (d - 0.5) / 2.6))
        rampColor(palette, t, tmp)
        data[o] = Math.round(tmp.r * 255)
        data[o + 1] = Math.round(tmp.g * 255)
        data[o + 2] = Math.round(tmp.b * 255)
        data[o + 3] = d < 0.3 ? 0 : Math.round(Math.min(0.62, 0.12 + t * 0.6) * 255)
      }
    }
    tex.needsUpdate = true
  })
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, 0.03, 0]} visible={visible} renderOrder={1}>
      <planeGeometry args={[W, H]} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

// --- camera rig ----------------------------------------------------------------------
interface Pose {
  pos: THREE.Vector3
  target: THREE.Vector3
  fov: number
}

function fitPose(mode: CameraMode, aspect: number): Pose {
  if (mode === 'plan') {
    const fov = 14
    const halfH = H / 2 + 3
    const halfW = W / 2 + 3
    const tan = Math.tan(THREE.MathUtils.degToRad(fov / 2))
    const d = Math.max(halfH / tan, halfW / (tan * aspect))
    return { pos: new THREE.Vector3(0, d, d * 0.0008), target: new THREE.Vector3(0, 0, 0), fov }
  }
  const fov = 34
  const tan = Math.tan(THREE.MathUtils.degToRad(fov / 2))
  const d = Math.max((H * 0.5) / tan, (W * 0.54) / (tan * aspect))
  const el = THREE.MathUtils.degToRad(52)
  return { pos: new THREE.Vector3(0, Math.sin(el) * d, Math.cos(el) * d + 2), target: new THREE.Vector3(0, 0, 3), fov }
}

function CameraRig({ mode, id, sync }: { mode: CameraMode; id: string; sync: boolean }) {
  const { camera, gl, size } = useThree()
  const cam = camera as THREE.PerspectiveCamera
  const controls = useMemo(() => {
    const c = new OrbitControls(cam, gl.domElement)
    c.enableDamping = true
    c.dampingFactor = 0.08
    c.maxPolarAngle = THREE.MathUtils.degToRad(80)
    c.minDistance = 18
    c.maxDistance = 320
    c.screenSpacePanning = true
    return c
  }, [cam, gl])
  const anim = useRef<{ from: Pose; to: Pose; t: number } | null>(null)
  const interacting = useRef(0)
  const applied = useRef(0)
  const first = useRef(true)

  useEffect(() => {
    const start = () => (interacting.current = performance.now() + 1e9)
    const end = () => (interacting.current = performance.now() + 700)
    const change = () => {
      if (!sync || performance.now() > interacting.current) return
      camSync.version++
      camSync.source = id
      camSync.pos = [cam.position.x, cam.position.y, cam.position.z]
      camSync.target = [controls.target.x, controls.target.y, controls.target.z]
      applied.current = camSync.version
    }
    controls.addEventListener('start', start)
    controls.addEventListener('end', end)
    controls.addEventListener('change', change)
    return () => {
      controls.removeEventListener('start', start)
      controls.removeEventListener('end', end)
      controls.removeEventListener('change', change)
      controls.dispose()
    }
  }, [controls, cam, id, sync])

  // animate to the mode pose (and on first mount / resize jump straight there)
  useEffect(() => {
    const to = fitPose(mode, size.width / Math.max(1, size.height))
    controls.enableRotate = mode === 'persp'
    if (first.current) {
      first.current = false
      cam.position.copy(to.pos)
      cam.fov = to.fov
      controls.target.copy(to.target)
      cam.updateProjectionMatrix()
      controls.update()
      return
    }
    anim.current = { from: { pos: cam.position.clone(), target: controls.target.clone(), fov: cam.fov }, to, t: 0 }
  }, [mode, size.width, size.height, cam, controls])

  useFrame((_, dt) => {
    const a = anim.current
    if (a) {
      a.t = Math.min(1, a.t + dt / 0.95)
      const e = a.t < 0.5 ? 4 * a.t ** 3 : 1 - Math.pow(-2 * a.t + 2, 3) / 2
      cam.position.lerpVectors(a.from.pos, a.to.pos, e)
      controls.target.lerpVectors(a.from.target, a.to.target, e)
      cam.fov = a.from.fov + (a.to.fov - a.from.fov) * e
      cam.updateProjectionMatrix()
      cam.lookAt(controls.target)
      if (a.t >= 1) anim.current = null
      controls.update()
      return
    }
    if (sync && camSync.version !== applied.current && camSync.source !== id && performance.now() > interacting.current) {
      applied.current = camSync.version
      cam.position.set(...camSync.pos)
      controls.target.set(...camSync.target)
    }
    controls.update()
  })
  return null
}

// --- canvas ----------------------------------------------------------------------------
export function TwinCanvas({
  which,
  config,
  palette,
  mode,
  density,
  sync,
  locale,
  label,
}: {
  which: 'A' | 'B'
  config: TwinConfig
  palette: ScenePalette
  mode: CameraMode
  density: boolean
  sync: boolean
  locale: string
  label: (k: string) => string
}) {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ fov: 34, near: 0.5, far: 1200, position: [0, 70, 60] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      style={{ touchAction: 'none' }}
    >
      <color attach="background" args={[palette.ground]} />
      <fog attach="fog" args={[palette.ground, 140, 420]} />
      <hemisphereLight args={[palette.dark ? '#c9d8ea' : '#ffffff', palette.dark ? '#0b0f14' : '#cfc8bb', palette.dark ? 1.05 : 1.1]} />
      <ambientLight intensity={palette.dark ? 0.3 : 0.35} />
      <directionalLight
        castShadow
        position={[-34, 62, 30]}
        intensity={palette.dark ? 2.4 : 2.3}
        color={palette.dark ? '#f1f4fa' : '#fffaf0'}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-52}
        shadow-camera-right={52}
        shadow-camera-top={40}
        shadow-camera-bottom={-40}
        shadow-camera-near={1}
        shadow-camera-far={200}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
      />
      <directionalLight position={[40, 30, -40]} intensity={palette.dark ? 0.35 : 0.5} />
      <Architecture config={config} palette={palette} locale={locale} label={label} />
      <DensityLayer which={which} palette={palette} visible={density} />
      <Agents which={which} palette={palette} />
      <CameraRig mode={mode} id={which} sync={sync} />
    </Canvas>
  )
}
