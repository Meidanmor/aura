/**
 * A video with a transparent background, drawn to a canvas (2026-12-15).
 *
 * No single video format is transparent in every browser, so the file is an ordinary MP4 twice as tall
 * as the picture: the colours on top (laid over black, "premultiplied": clean edges after compression),
 * and right below them the mask (white = visible, black = see-through). Each frame is put together here.
 */
const VERT = `attribute vec2 p; varying vec2 uv; void main(){ uv = vec2(p.x, 1.0 - p.y) ; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`
// uv.y 0 = top of the picture. `px` is half a texel: no sample crosses the line between the two halves.
// The mask's ends are tightened a little (compression noise), and no colour is brighter than its mask.
const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 uv; uniform sampler2D t; uniform float px;
void main(){
  float y = clamp(uv.y * 0.5, px, 0.5 - px);
  float a = clamp((texture2D(t, vec2(uv.x, y + 0.5)).g - 0.03) / 0.94, 0.0, 1.0);
  vec3 c = texture2D(t, vec2(uv.x, y)).rgb;
  gl_FragColor = vec4(min(c, vec3(a)), a);
}`

/** { draw(video) → true when a frame was drawn, destroy() }, or null when the browser has no WebGL. */
export function alphaCanvas(canvas) {
  const gl = canvas?.getContext?.('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true })
  if (!gl) return null
  let px = null
  const setup = () => {
    const prog = gl.createProgram()
    for (const [type, code] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type)
      gl.shaderSource(s, code)
      gl.compileShader(s)
      gl.attachShader(prog, s)
    }
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false
    gl.useProgram(prog)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW)
    const at = gl.getAttribLocation(prog, 'p')
    gl.enableVertexAttribArray(at)
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
    px = gl.getUniformLocation(prog, 'px')
    return true
  }
  if (!setup()) return null
  let last = null
  // A phone may drop the canvas's memory while the tab is in the background.
  const lost = (e) => e.preventDefault()
  const back = () => { if (setup() && last) draw(last) }
  canvas.addEventListener('webglcontextlost', lost)
  canvas.addEventListener('webglcontextrestored', back)

  function draw(video) {
    const w = video.videoWidth
    const h = Math.floor(video.videoHeight / 2)
    if (!w || !h || video.readyState < 2 || gl.isContextLost()) return false
    last = video
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video)
    } catch { return false } // a file from another address: the browser doesn't let a canvas read it
    gl.viewport(0, 0, w, h)
    gl.uniform1f(px, 0.5 / video.videoHeight)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    return true
  }
  return {
    draw,
    destroy() {
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', back)
      last = null
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
