// WebGL only where it's hardware-accelerated. Software renderers (SwiftShader, llvmpipe, Microsoft's Basic
// Render Driver) run the shaders on the CPU and would saturate the main thread, so the page keeps its
// non-WebGL fallback instead: the stage 1 contours for the fell, the captions and cards for the film.
// Not every browser reports software rendering as a "major performance caveat", so the renderer's name is
// checked too.
import * as THREE from "three";

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

export function createRenderer(params: THREE.WebGLRendererParameters, allowSoftware = false): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ ...params, failIfMajorPerformanceCaveat: !allowSoftware });
  if (allowSoftware) return renderer;
  const gl = renderer.getContext();
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  if (SOFTWARE.test(name)) {
    renderer.dispose();
    throw new Error("software WebGL");
  }
  return renderer;
}
