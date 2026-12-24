/** failIfMajorPerformanceCaveat should refuse these, but Chromium lets SwiftShader through. */
export function drawnByCpu(gl: WebGLRenderingContext): boolean {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  return /swiftshader|llvmpipe|basic render/i.test(name);
}

let answer: boolean | undefined;

/** True when 3D decoration is cheap: a real graphics card draws it, not the processor. */
export function hasGraphicsCard(): boolean {
  if (answer === undefined) {
    const gl = document
      .createElement('canvas')
      .getContext('webgl', { failIfMajorPerformanceCaveat: true });
    answer = !!gl && !drawnByCpu(gl);
    // Browsers allow only a few live contexts, so give this one back.
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return answer;
}
