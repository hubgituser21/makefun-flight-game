import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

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

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

/**
 * Start a headless Edge with its own throw-away profile and make sure it dies with this script:
 * on a normal exit, an error, Ctrl+C or SIGTERM. Edge can hand helper processes to other parents,
 * so besides killing the process tree we also kill anything still running from our profile folder.
 */
export function launchEdge({ prefix, port, size = '1280,800', webgl = true }) {
  const profile = mkdtempSync(join(tmpdir(), prefix));
  const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, ...(webgl ? renderFlags() : []), `--window-size=${size}`, '--force-device-scale-factor=1', '--hide-scrollbars', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    spawnSync('taskkill', ['/PID', String(edge.pid), '/T', '/F'], { stdio: 'ignore' });
    const tag = basename(profile).replace(/'/g, '');
    spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*${tag}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`], { stdio: 'ignore' });
  };
  process.on('exit', stop);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(sig, () => process.exit(1));
  return { edge, profile, stop };
}
