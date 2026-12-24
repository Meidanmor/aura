/**
 * The 3D model that the scroll moves, drawn by us with three.js (2026-12-24, notes/model-3d.md "Our own drawing").
 *
 * <model-viewer> is made for a model a hand turns. Moved by the scroll it drew about one frame in three, and when it
 * thought the phone was slow it made its own picture up to four times coarser: it lagged and looked blurred. Here every
 * frame of the page draws the model once, always at the same sharpness, in the same frame that reads the scroll.
 * It loads only with a model that travels (Model3dBlock.vue); the look (light, tone, lens) is model-viewer's own.
 *
 * The reflection is drawn too (the model mirrored under its floor, fading), so the browser copies nothing.
 */
import {
  AnimationMixer, Box3, Color, Group, LoopOnce, Mesh, MeshBasicMaterial, NeutralToneMapping, PerspectiveCamera, PlaneGeometry,
  CanvasTexture, Scene, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import TextureUtils from '@google/model-viewer/lib/three-components/TextureUtils.js'
import { sameOrigin, LIGHTS } from 'src/utils/model-viewer.js'

const EXPOSURE = 1.3 // model-viewer's own with its built-in light

/** On every material: the mirrored drawing fades out under the floor (premultiplied, so it works on any background). */
function withMirror(material, mirror) {
  if (material.__m3) return material
  material.__m3 = true
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, mirror)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vM3y;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvM3y = ( modelMatrix * vec4( transformed, 1.0 ) ).y;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vM3y;\nuniform float m3On;\nuniform float m3Floor;\nuniform float m3Len;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif ( m3On > 0.5 ) { float m3f = clamp( 1.0 - ( m3Floor - vM3y ) / m3Len, 0.0, 1.0 ); gl_FragColor *= 0.3 * m3f * m3f; }')
  }
  material.customProgramCacheKey = () => 'm3'
  return material
}

function softShadow(size) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  const r = g.createRadialGradient(64, 64, 8, 64, 64, 64)
  r.addColorStop(0, 'rgba(0,0,0,.5)')
  r.addColorStop(0.55, 'rgba(0,0,0,.22)')
  r.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 128, 128)
  const m = new Mesh(new PlaneGeometry(size, size), new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false }))
  m.rotation.x = -Math.PI / 2
  return m
}

/**
 * Loads `src` into a canvas in `host`. opts: { reflection, shadow, alt }. Rejects when the phone can't draw 3D (the still
 * picture stays). Nothing is drawn until draw().
 */
export async function createScrollModel(host, src, opts = {}) {
  const canvas = document.createElement('canvas')
  canvas.className = 'm3d-canvas'
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', opts.alt || '')
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.toneMapping = NeutralToneMapping
  renderer.outputColorSpace = SRGBColorSpace
  renderer.autoClear = false
  renderer.setClearColor(new Color(0), 0)

  let gltf
  try {
    gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(sameOrigin(src))
  } catch (e) {
    renderer.dispose()
    throw e
  }
  const mirror = { m3On: { value: 0 }, m3Floor: { value: 0 }, m3Len: { value: 1 } }
  const scene = new Scene()
  const root = new Group()
  root.add(gltf.scene)
  scene.add(root)

  // Size and floor.
  root.updateMatrixWorld(true)
  const box = new Box3().setFromObject(gltf.scene, true)
  const center = box.getCenter(new Vector3())
  const size = box.getSize(new Vector3())
  const floor = box.min.y
  mirror.m3Floor.value = floor
  mirror.m3Len.value = Math.max(0.001, size.y * 0.62)
  const each = (fn) => {
    const v = new Vector3()
    gltf.scene.traverse((o) => {
      const p = o.isMesh && o.geometry.attributes.position
      if (p) for (let i = 0; i < p.count; i++) fn(v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).sub(center))
    })
  }
  let far = 0
  each((v) => { far = Math.max(far, v.lengthSq()) })
  const radius = Math.sqrt(far)
  // The Store builder's viewer never stands farther than where it frames the whole model: a saved angle means the same here.
  // (Its numbers, read from it: a 30 degree lens, 5% air, and a wider lens on a screen narrower than the model.)
  const ideal = radius / Math.sin(Math.PI / 12)
  const farthest = ideal * 1.05
  let wide = 0
  each((v) => { wide = Math.max(wide, Math.hypot(v.x, v.z) / (ideal - Math.abs(v.y))) })
  const idealAspect = wide / Math.tan(Math.PI / 12)

  // Color versions (KHR_materials_variants): GLTFLoader leaves them to us.
  const names = (gltf.parser.json.extensions?.KHR_materials_variants?.variants || []).map((v) => String(v.name))
  const meshes = []
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return
    o.frustumCulled = false
    withMirror(o.material, mirror)
    const at = gltf.parser.associations.get(o)
    const prim = at && gltf.parser.json.meshes?.[at.meshes]?.primitives?.[at.primitives || 0]
    const map = {}
    for (const m of prim?.extensions?.KHR_materials_variants?.mappings || []) for (const i of m.variants) map[names[i]] = m.material
    meshes.push({ o, own: o.material, map, made: {} })
  })
  async function loadVariant(name) {
    if (!names.includes(name)) return
    await Promise.all(meshes.map(async (m) => {
      if (m.map[name] === undefined || m.made[name]) return
      // The parser fits a material to its mesh (vertex colors, tangents) and keeps one copy per kind.
      const old = m.o.material
      m.o.material = await gltf.parser.getDependency('material', m.map[name])
      gltf.parser.assignFinalMaterial(m.o)
      m.made[name] = withMirror(m.o.material, mirror)
      m.o.material = old
    }))
  }
  let variant = ''
  function setVariant(name) {
    const next = names.includes(name) ? name : ''
    if (next === variant) return
    variant = next
    for (const m of meshes) m.o.material = (next && m.made[next]) || m.own
  }

  // Its own movement: set by the scroll, or played.
  const clip = gltf.animations[0] || null
  const mixer = clip ? new AnimationMixer(gltf.scene) : null
  const action = mixer ? mixer.clipAction(clip) : null
  if (action) action.play()

  let shadow = null
  if (opts.shadow) {
    shadow = softShadow(Math.max(size.x, size.z) * 1.7)
    shadow.position.set(center.x, floor + size.y * 0.002, center.z)
    scene.add(shadow)
  }

  const light = new TextureUtils(renderer)
  const envs = {}
  async function loadLight(name) {
    const l = LIGHTS[name] || LIGHTS.day
    envs[l.env] = envs[l.env] || (await light.generateEnvironmentMapAndSkybox(null, l.env)).environmentMap
  }
  function setLight(name) {
    const l = LIGHTS[name] || LIGHTS.day
    if (envs[l.env]) scene.environment = envs[l.env]
    renderer.toneMappingExposure = EXPOSURE * l.exposure
  }

  const camera = new PerspectiveCamera(30, 1, 0.01, 10)
  const look = new Vector3()
  let w = 0
  let h = 0
  // Phones 2.5, computers 2 (their pixels are bigger). A device that can't keep up goes a step down, never under 1.75.
  let sharp = Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 2.5 : 2)
  function resize() {
    const W = host.clientWidth
    const H = host.clientHeight
    if (!W || !H || (W === w && H === h && renderer.getPixelRatio() === sharp)) return
    w = W
    h = H
    renderer.setPixelRatio(sharp)
    renderer.setSize(w, h, false)
    camera.aspect = w / h
  }
  /** A saved angle: { theta, phi, radius, tx, ty, tz, fov }. */
  function setView(v) {
    const R = Math.min(v.radius, farthest)
    const sin = Math.sin(v.phi) * R
    look.set(v.tx, v.ty, v.tz)
    camera.position.set(v.tx + sin * Math.sin(v.theta), v.ty + Math.cos(v.phi) * R, v.tz + sin * Math.cos(v.theta))
    camera.lookAt(look)
    const half = (Math.max(6, Math.min(100, v.fov)) * Math.PI) / 360
    camera.fov = (Math.atan(Math.tan(half) * Math.max(1, idealAspect / camera.aspect)) * 360) / Math.PI
    camera.far = 2 * Math.max(radius, v.radius) + radius * 2
    camera.near = camera.far / 1000
    camera.updateProjectionMatrix()
  }

  let slow = 0
  let seen = 0
  let last = 0
  /** Too slow for a while (half of 45 frames were long): a quarter step down each time. */
  function pace(now) {
    const d = now - last
    last = now
    if (d > 100 || d < 4) return
    seen++
    if (d > 24) slow++
    if (seen < 45) return
    if (slow > 22 && sharp > 1.75) { sharp = Math.max(1.75, sharp - 0.25); resize() }
    seen = 0
    slow = 0
  }

  function draw(now = 0) {
    if (now) pace(now)
    renderer.clear()
    if (opts.reflection) {
      mirror.m3On.value = 1
      root.scale.y = -1
      root.position.y = 2 * floor
      if (shadow) shadow.visible = false
      renderer.render(scene, camera)
      mirror.m3On.value = 0
      root.scale.y = 1
      root.position.y = 0
      if (shadow) shadow.visible = true
      renderer.clearDepth()
    }
    renderer.render(scene, camera)
  }

  host.appendChild(canvas)
  resize()
  return {
    canvas,
    duration: clip ? clip.duration : 0,
    moving: !!clip,
    names,
    setView, setVariant, setLight, resize, draw,
    /** The scroll sets the movement's time. */
    setTime(t) { if (action) { action.paused = false; action.setLoop(LoopOnce); action.clampWhenFinished = true; action.time = 0; mixer.setTime(Math.max(0, Math.min(clip.duration - 0.001, t))) } },
    /** It plays by itself: seconds since the last frame. */
    play(dt) { mixer?.update(dt) },
    /** Everything the page will show, made ready before it is shown (a color made mid-scroll is a visible stop). */
    async prepare(variants, lights) {
      await Promise.all([...new Set(lights)].map(loadLight))
      setLight(lights[0])
      for (const v of new Set(variants)) await loadVariant(v)
      const was = variant
      for (const v of new Set(['', ...variants])) { setVariant(v); await renderer.compileAsync(scene, camera); draw() }
      setVariant(was)
    },
    dispose() {
      scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose() } })
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}
