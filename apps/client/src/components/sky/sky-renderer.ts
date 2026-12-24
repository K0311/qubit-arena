/**
 * The night sky behind every screen (ui-spec §2.4): two star layers, a faint nebula band and a
 * very slow turn. Plain WebGL instead of three.js, so the menus do not download the 3D library.
 *
 * The nebula needs a lot of noise per pixel but has no fine detail, so it is drawn at a quarter of
 * the size and stretched; only the stars are drawn at full size.
 */

const MAX_DPR = 1.5;
const NEBULA_SCALE = 4;
/** The sky turns 0.004 rad/s; 30 frames a second is plenty and leaves the GPU to the board. */
const FRAME_MS = 1000 / 30;
/** Slower than this on average and the sky becomes a still picture. */
const SLOW_FRAME_MS = 45;
const SLOW_SAMPLE = 60;
/** The moment shown when motion is off. */
const STILL_TIME = 4;

const VERTEX = `
attribute vec2 p; varying vec2 uv;
void main(){ uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;

/** Looks towards (.4, .15, -1) with a 60° vertical field of view, then turns with time. */
const COMMON = `
precision highp float;
varying vec2 uv; uniform float time; uniform float aspect;
float h(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
vec3 dir(){
  vec3 f = normalize(vec3(.4,.15,-1.)), r = normalize(cross(f, vec3(0.,1.,0.))), u = cross(r, f);
  vec2 s = (uv*2.-1.) * .57735 * vec2(aspect, 1.);
  vec3 d = normalize(f + s.x*r + s.y*u);
  float c = cos(time*.004), k = sin(time*.004);
  return vec3(c*d.x - k*d.z, d.y, k*d.x + c*d.z);
}`;

const NEBULA = `${COMMON}
float n(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*n(p); p*=2.03; a*=.5; } return s; }
void main(){
  vec3 d = dir();
  float band = exp(-pow(dot(d, normalize(vec3(.55,.62,.56)))*3.2, 2.));
  vec3 col = vec3(.004,.005,.016);
  col += band * (.03 + .10*fbm(d*3. + vec3(time*.002))) * vec3(.30,.34,.62);
  col += band * smoothstep(.45,.85,fbm(d*6.+7.)) * .07 * vec3(.62,.46,.36);
  col *= 1. - band * smoothstep(.55,.8,fbm(d*9.+3.)) * .5;
  // Stored four times brighter: these colours are so dark that 8 bits would show as steps.
  gl_FragColor = vec4((col + vec3(0.,.01,.095)) * 4., 1.);
}`;

const STARS = `${COMMON}
uniform sampler2D nebula;
void main(){
  vec3 d = dir();
  vec3 col = texture2D(nebula, uv).rgb * .25;
  vec3 g = d*420.; float r = h(floor(g));
  float twinkle = .6 + .4*sin(time*1.5 + r*60.);
  col += step(.9965, r) * smoothstep(.5, 0., length(fract(g)-.5)) * twinkle
       * mix(vec3(.75,.82,1.), vec3(1.,.9,.8), fract(r*13.)) * 1.4;
  vec3 g2 = d*150.;
  col += step(.9985, h(floor(g2))) * smoothstep(.45, 0., length(fract(g2)-.5)) * 2.2;
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453) - .5) / 255.;
  gl_FragColor = vec4(col, 1.);
}`;

function program(gl: WebGLRenderingContext, fragment: string): WebGLProgram | null {
  const prog = gl.createProgram();
  if (!prog) return null;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(prog, shader);
  }
  gl.bindAttribLocation(prog, 0, 'p');
  gl.linkProgram(prog);
  return gl.getProgramParameter(prog, gl.LINK_STATUS) ? prog : null;
}

/** failIfMajorPerformanceCaveat should refuse these, but Chromium lets SwiftShader through. */
function drawnByCpu(gl: WebGLRenderingContext): boolean {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  return /swiftshader|llvmpipe|basic render/i.test(name);
}

/** Everything that lives on the GPU; built again after the browser drops the context. */
function createPainter(gl: WebGLRenderingContext) {
  const nebula = program(gl, NEBULA);
  const stars = program(gl, STARS);
  if (!nebula || !stars) return null;
  // One triangle that covers the whole screen.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const buffer = gl.createFramebuffer();
  let small = [0, 0] as [number, number];

  const pass = (prog: WebGLProgram, target: WebGLFramebuffer | null, w: number, h: number) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog);
    return (time: number, aspect: number) => {
      gl.uniform1f(gl.getUniformLocation(prog, 'time'), time);
      gl.uniform1f(gl.getUniformLocation(prog, 'aspect'), aspect);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  };

  return (time: number, width: number, height: number) => {
    const w = Math.ceil(width / NEBULA_SCALE);
    const h = Math.ceil(height / NEBULA_SCALE);
    if (small[0] !== w || small[1] !== h) {
      small = [w, h];
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    }
    pass(nebula, buffer, w, h)(time, width / height);
    pass(stars, null, width, height)(time, width / height);
  };
}

export type Sky = { setMotion: (on: boolean) => void; stop: () => void };

/**
 * Starts the sky on a canvas that fills the window. Returns null when the browser has no graphics
 * card to use (drawing this on the CPU would slow the game), so the caller keeps the CSS sky.
 */
export function startSky(canvas: HTMLCanvasElement, motion: boolean): Sky | null {
  const gl = canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: 'low-power',
    failIfMajorPerformanceCaveat: true,
  });
  let paint = gl && !drawnByCpu(gl) ? createPainter(gl) : null;
  if (!gl || !paint) return null;

  let raf = 0;
  let moving = motion;
  let time = STILL_TIME;
  let last = 0;
  let sample = { ms: 0, frames: 0 };

  const draw = () => paint?.(time, canvas.width, canvas.height);
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    canvas.width = Math.max(1, Math.round(window.innerWidth * dpr));
    canvas.height = Math.max(1, Math.round(window.innerHeight * dpr));
    draw();
  };
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = now - last;
    // A few ms of slack, or a 60 Hz screen would miss every second slot and drop to 20.
    if (dt < FRAME_MS - 4) return;
    last = now;
    // A long gap is a hidden tab, not a slow machine.
    if (dt < 500) {
      time += dt / 1000;
      sample.ms += dt;
      if (++sample.frames === SLOW_SAMPLE) {
        if (sample.ms / SLOW_SAMPLE > SLOW_FRAME_MS) cancelAnimationFrame(raf);
        sample = { ms: 0, frames: 0 };
      }
    }
    draw();
  };
  const run = () => {
    cancelAnimationFrame(raf);
    if (moving) raf = requestAnimationFrame(frame);
  };
  const lost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(raf);
    paint = null;
  };
  const restored = () => {
    paint = createPainter(gl);
    draw();
    run();
  };

  window.addEventListener('resize', resize);
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);
  resize();
  run();
  return {
    setMotion: (on) => {
      if (on === moving) return;
      moving = on;
      run();
    },
    stop: () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
    },
  };
}
