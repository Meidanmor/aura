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
  CanvasTexture, Scene, ShaderChunk, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import TextureUtils from '@google/model-viewer/lib/three-components/TextureUtils.js'
import { sameOrigin, LIGHTS } from 'src/utils/model-viewer.js'

const EXPOSURE = 1.3 // model-viewer's own with its built-in light

/**
 * The sun's shadow edge: 16 even steps, the same for every pixel. three.js's own filter scatters them by chance, which shows as grain.
 */
const SOFT_EDGE = () => ShaderChunk.shadowmap_pars_fragment.replace(/float phi = interleavedGradientNoise\( gl_FragCoord\.xy \) \* PI2;\s*shadow = \([\s\S]*?\) \* 0\.2;/, `
	shadow = 0.0;
	for ( int y = 0; y < 4; y ++ ) for ( int x = 0; x < 4; x ++ ) {
		vec2 o = ( vec2( float( x ), float( y ) ) - 1.5 ) * radius;
		float w = ( x == 0 || x == 3 ? 1.0 : 2.0 ) * ( y == 0 || y == 3 ? 1.0 : 2.0 );
		shadow += w * texture( shadowMap, vec3( shadowCoord.xy + o, shadowCoord.z ) );
	}
	shadow /= 36.0;`)

/**
 * The same with a longer reach where the thing that throws the shadow is far away: a canopy's edge is soft, a chair leg's foot is sharp.
 * `step` = how much 35 cm is in the shadow picture's own depth.
 */
const SOFT_FAR = (step) => ShaderChunk.shadowmap_pars_fragment.replace(/float phi = interleavedGradientNoise\( gl_FragCoord\.xy \) \* PI2;\s*shadow = \([\s\S]*?\) \* 0\.2;/, `
	float far = 0.0;
	for ( int k = 0; k < 4; k ++ ) far += texture( shadowMap, vec3( shadowCoord.xy + ( vec2( float( k & 1 ), float( k >> 1 ) ) - 0.5 ) * 6.0 * texelSize, shadowCoord.z - ${step.toFixed(5)} ) );
	radius = texelSize.x * mix( 2.5, 0.95, far * 0.25 );
	shadow = 0.0;
	for ( int y = 0; y < 4; y ++ ) for ( int x = 0; x < 4; x ++ ) {
		vec2 o = ( vec2( float( x ), float( y ) ) - 1.5 ) * radius;
		float w = ( x == 0 || x == 3 ? 1.0 : 2.0 ) * ( y == 0 || y == 3 ? 1.0 : 2.0 );
		shadow += w * texture( shadowMap, vec3( shadowCoord.xy + o, shadowCoord.z ) );
	}
	shadow /= 36.0;`)

/**
 * A place whose light from all around (sky, and what floor and walls throw back) was worked out beforehand: a node "baked" next to a sun.
 * It comes with the points (_light by day, _lamp in the evening) or, on big flat things, as pictures in the occlusion (day) and
 * emissive (evening) places. Both are the root of half the light. The sun itself stays live. No other lamps are needed.
 */
function withStoredLight(shader, kind) {
  if (kind === 'v') {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 _light;\nattribute vec3 _lamp;\nvarying vec3 vM3Day;\nvarying vec3 vM3Night;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvM3Day = _light;\nvM3Night = _lamp;')
  }
  const read = kind === 'v'
    ? 'vec3 m3D = vM3Day; vec3 m3N = vM3Night;'
    : 'vec3 m3D = texture2D( aoMap, vAoMapUv ).rgb; vec3 m3N = texture2D( emissiveMap, vEmissiveMapUv ).rgb;'
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\nuniform float m3Day;\nuniform float m3Power;${kind === 'v' ? '\nvarying vec3 vM3Day;\nvarying vec3 vM3Night;' : ''}`)
    .replace('#include <emissivemap_fragment>', kind === 'p' ? 'totalEmissiveRadiance = vec3( 0.0 );' : '#include <emissivemap_fragment>')
    .replace('#include <lights_fragment_maps>', `
	${read}
	// Folds and grain still show in the shade: more light where the cloth turns up.
	float m3Up = max( 0.3, 1.0 + 0.9 * dot( geometryNormal - normalize( nonPerturbedNormal ), ( viewMatrix * vec4( 0.25, 0.9, 0.35, 0.0 ) ).xyz ) );
	vec3 m3All = 2.0 * ( m3D * m3D * m3Day + m3N * m3N * m3Power );
	irradiance += m3All * m3Up * PI;
	// Cloth, plaster and leaves have no mirror image worth its price.
	if ( material.roughness < 0.85 ) radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) * min( 1.0, dot( m3D * m3D, vec3( 1.6 ) ) );`)
    .replace('#include <aomap_fragment>', '')
}

/** On every material: the mirrored drawing fades out under the floor (premultiplied, so it works on any background). */
function withMirror(material, mirror, sunny = false, stored = null) {
  if (material.__m3) return material
  material.__m3 = true
  // Clear glass (a see-through material): what it reflects stays at full strength, only its own color is thin.
  const glass = material.transparent && material.opacity < 1
  if (glass) material.premultipliedAlpha = true
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, mirror)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vM3y;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvM3y = ( modelMatrix * vec4( transformed, 1.0 ) ).y;')
    if (glass) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <opaque_fragment>', 'vec3 m3Shine = max( outgoingLight - totalDiffuse, vec3( 0.0 ) );\nfloat m3Lum = min( 1.0, max( m3Shine.r, max( m3Shine.g, m3Shine.b ) ) );\ngl_FragColor = vec4( totalDiffuse * diffuseColor.a + m3Shine, max( diffuseColor.a, m3Lum ) );')
        .replace('#include <premultiplied_alpha_fragment>', '')
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vM3y;\nuniform float m3On;\nuniform float m3Floor;\nuniform float m3Len;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif ( m3On > 0.5 ) { float m3f = clamp( 1.0 - ( m3Floor - vM3y ) / m3Len, 0.0, 1.0 ); gl_FragColor *= 0.3 * m3f * m3f; }')
  }
  if (sunny) {
    const before = material.onBeforeCompile
    material.onBeforeCompile = (shader) => { before(shader); shader.fragmentShader = shader.fragmentShader.replace('#include <shadowmap_pars_fragment>', stored ? SOFT_FAR(stored.step) : SOFT_EDGE) }
  }
  if (stored?.kind) {
    const before = material.onBeforeCompile
    material.onBeforeCompile = (shader) => { before(shader); Object.assign(shader.uniforms, stored.uniforms); withStoredLight(shader, stored.kind) }
  }
  material.customProgramCacheKey = () => (glass ? 'm3g' : 'm3') + (sunny ? 's' : '') + (stored ? 'b' + stored.kind : '')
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

  // A place with a sun: a directional light named "sun…" throws a real shadow (scenes without one are drawn as before).
  let sun = null
  gltf.scene.traverse((o) => { if (o.isDirectionalLight && /^sun/.test(o.name || o.parent?.name || '')) sun = sun || o })
  if (sun) {
    const reach = radius * 1.04
    renderer.shadowMap.enabled = true
    renderer.shadowMap.autoUpdate = false // drawn again only when something moved
    renderer.shadowMap.needsUpdate = true
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.radius = 1.15
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.012 * (radius / 4)
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: sun.getWorldPosition(new Vector3()).distanceTo(center) + reach })
    sun.shadow.camera.updateProjectionMatrix()
  }
  const stored = sun && gltf.scene.getObjectByName('baked') ? { m3Day: { value: 1 }, m3Power: { value: 0 } } : null
  const storedFor = (o) => {
    if (!stored) return null
    const m = o.material
    for (const t of [m.map, m.normalMap]) if (t) t.anisotropy = 8 // tiles seen at a low angle keep their joints
    return { kind: o.geometry.attributes._light ? 'v' : m.aoMap && m.emissiveMap ? 'p' : '', step: 0.35 / (sun.shadow.camera.far - 0.1), uniforms: stored }
  }

  // Color versions (KHR_materials_variants): GLTFLoader leaves them to us.
  const names = (gltf.parser.json.extensions?.KHR_materials_variants?.variants || []).map((v) => String(v.name))
  const meshes = []
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return
    o.frustumCulled = false
    const light = storedFor(o)
    withMirror(o.material, mirror, !!sun, light)
    // In a whole place much stands in front of something else: big flat things and leaves come last, so hidden dots are not worked out.
    if (light) o.renderOrder = o.material.alphaTest > 0 ? 2 : light.kind === 'p' ? 1 : 0
    if (sun) {
      o.receiveShadow = true
      o.castShadow = !o.material.transparent && !/^lit-/.test(o.material.name)
    }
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
      m.made[name] = withMirror(m.o.material, mirror, !!sun)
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

  // A model that lights up: a node "power" whose x (0 to 1) says how much, "lit-…" materials and "lamp-…" lights follow it,
  // and each "glow…" node is where a light sits (the block draws its shine there).
  const powerNode = gltf.scene.getObjectByName('power') || null
  const glowNodes = []
  gltf.scene.traverse((o) => { if (/^glow/.test(o.name)) glowNodes.push(o) })
  const spot = new Vector3()
  const pinned = {}
  const lit = []
  if (powerNode) {
    const seenMats = new Set()
    gltf.scene.traverse((o) => {
      if (o.isMesh && /^lit-/.test(o.material.name) && !seenMats.has(o.material)) { seenMats.add(o.material); lit.push([o.material, 'emissiveIntensity', o.material.emissiveIntensity]) }
      if (o.isLight && /^lamp-/.test(o.name || o.parent?.name || '')) lit.push([o, 'intensity', o.intensity])
    })
  }
  function applyPower() {
    if (!powerNode) return
    const k = Math.max(0, Math.min(1, powerNode.position.x))
    for (const [o, key, full] of lit) o[key] = full * k
    if (stored) stored.m3Power.value = k
  }
  applyPower()

  // The day: a node "day" whose x is the sun's strength, y the light from all around, z how warm the sun is (each 0 to 1). Only next to a sun: the headlight has a part of that name.
  const dayNode = (sun && gltf.scene.getObjectByName('day')) || null
  const noon = dayNode ? { strength: sun.intensity, color: sun.color.clone(), low: new Color('#ff9a4d') } : null
  function applyDay() {
    if (sun) renderer.shadowMap.needsUpdate = true
    if (!dayNode) return
    const { x, y, z } = dayNode.position
    scene.environmentIntensity = Math.max(0, y)
    if (!noon) return
    if (stored) stored.m3Day.value = (noon.strength / Math.PI) * Math.max(0, y)
    sun.intensity = noon.strength * Math.max(0, x)
    sun.color.copy(noon.color).lerp(noon.low, Math.max(0, Math.min(1, z)))
  }
  applyDay()
  let timeAt = -1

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
    /** Width / height a still picture of it needs to stand where the model does on every screen. */
    aspect: idealAspect,
    names,
    setView, setVariant, setLight, resize, draw,
    /** The scroll sets the movement's time. */
    setTime(t) { if (sun && t === timeAt) return; timeAt = t; if (action) { action.paused = false; action.setLoop(LoopOnce); action.clampWhenFinished = true; action.time = 0; mixer.setTime(Math.max(0, Math.min(clip.duration - 0.001, t))); applyPower(); applyDay() } },
    /** It plays by itself: seconds since the last frame. */
    play(dt) { mixer?.update(dt); applyPower(); applyDay() },
    /** A model that lights up: { k: 0-1, at: [[x, y]…] } (where its lights are, in shares of the canvas), or null. After setView. */
    glow() {
      if (!powerNode) return null
      const k = Math.max(0, Math.min(1, powerNode.position.x))
      return { k, at: k ? glowNodes.map((o) => { o.getWorldPosition(spot).project(camera); return [(spot.x + 1) / 2, (1 - spot.y) / 2] }) : [] }
    },
    /** Where a place in the model's own space, or a node of it (it moves with its part), is on the canvas: [x, y] in shares, depth. After setView. */
    project(x, y, z) { spot.set(x, y, z).project(camera); return [(spot.x + 1) / 2, (1 - spot.y) / 2, spot.z] },
    pin(name) { const o = pinned[name] === undefined ? (pinned[name] = gltf.scene.getObjectByName(name) || null) : pinned[name]; if (!o) return null; o.updateWorldMatrix(true, false); o.getWorldPosition(spot).project(camera); return [(spot.x + 1) / 2, (1 - spot.y) / 2, spot.z] },
    floor,
    reach: Math.max(size.x, size.z) / 2,
    middle: [center.x, center.y, center.z],
    /** Everything the page will show, made ready before it is shown (a color made mid-scroll is a visible stop). */
    async prepare(variants, lights) {
      await Promise.all([...new Set(lights)].map(loadLight))
      setLight(lights[0])
      for (const v of new Set(variants)) await loadVariant(v)
      const was = variant
      for (const v of new Set(['', ...variants])) { setVariant(v); await renderer.compileAsync(scene, camera); draw() }
      setVariant(was)
    },
    /** What the last frame cost (for checks). */
    info: () => ({ draws: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
    dispose() {
      scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose() } })
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}
