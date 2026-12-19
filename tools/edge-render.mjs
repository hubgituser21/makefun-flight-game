// How headless Edge renders WebGL for the test tools. ASH_RENDER=gpu asks for the high-performance GPU
// through Direct3D 11 (on a laptop with two GPUs that is the discrete one); ASH_RENDER=cpu uses
// SwiftShader, a software renderer that always works but loads every CPU core.
export const RENDER_MODE = process.env.ASH_RENDER === 'cpu' ? 'cpu' : 'gpu';

export function renderFlags(mode = RENDER_MODE) {
  if (mode === 'cpu') return ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  return ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--force-high-performance-gpu'];
}

/** The GPU WebGL actually runs on, as the page sees it (evaluated in the page). */
export const RENDERER_PROBE = `(() => {
  const gl = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
  if (!gl) return 'no WebGL';
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
})()`;
