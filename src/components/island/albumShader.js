import { startFramePacedLoop } from '../../performance/frameBudget.mjs';
import { lightColors } from '../../media/albumLight.mjs';

const vertex = `#version 300 es
out vec2 uv;
void main(){
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(uv * 2. - 1., 0., 1.);
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 pixel;
uniform vec3 oldTint[3], tint[3], bands;
uniform float clockTime, phase, direction;
void main(){
  float x = uv.x, y = uv.y;
  float sweep = smoothstep(0., 1., phase * 1.42 - .42 * (.5 + direction * (.5 - x)));
  vec3 a = mix(oldTint[0], tint[0], sweep);
  vec3 b = mix(oldTint[1], tint[1], sweep);
  vec3 c = mix(oldTint[2], tint[2], sweep);
  float t = clockTime * .32;
  float lens = exp(-y * 15.) * sin(8. * x + t);
  float u = x + .052 * lens + .075 * sin(t + y * 4.) -
            direction * .14 * sin(3.14159 * phase);
  float wave = .065 * sin(u * 6. + t) + .034 * sin(u * 11. - t * 1.6);
  float v = max(0., y - wave - .085 * bands.x);
  float glow = exp(-v * v * 4.9) * (1. - smoothstep(.54, 1., y));
  float pool = smoothstep(.14, .86, u + wave * 1.3);
  float focus = .5 + .25 * sin(t * .91) + .06 * bands.y;
  float streak = exp(-18. * (u - focus) * (u - focus) - 7. * v);
  vec3 color = mix(mix(a, b, pool), c, min(.87, streak * (.76 + bands.y)));
  float edge = exp(-y * 53.) * (.48 + .4 * lens + .45 * bands.z);
  color += edge * (.24 + c * .42);
  float alpha = clamp(glow * (.83 + .22 * bands.x + .12 * bands.y) + edge, 0., 1.);
  pixel = vec4(min(color, vec3(1.)) * alpha, alpha);
}`;

// Fixed-size surface, no textures or readbacks. CSS scales it to the shell.
export function createAlbumShader(canvas) {
  const gl = canvas.getContext('webgl2', {
    antialias: false, depth: false, stencil: false, powerPreference: 'low-power',
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const location = name => gl.getUniformLocation(program, name);
  const input = new Float32Array(3);
  const bands = new Float32Array(3);
  let ready = false, failed = false, old, target, start = 0, sign = 1, lastInput = 0;
  let stop, lastFrame = 0, slow = 0, minInterval = 0;
  function draw({ now }) {
    if (now - lastFrame < minInterval - .1) return;
    if (gl.isContextLost()) {
      canvas.removeAttribute('data-ready');
      stop?.();
      return;
    }
    if (!ready) {
      if (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) return;
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        failed = true;
        stop?.();
        return;
      }
      gl.useProgram(program);
      ready = {
        old: location('oldTint[0]'), tint: location('tint[0]'), time: location('clockTime'),
        phase: location('phase'), sign: location('direction'), bands: location('bands'),
      };
    }
    // Back off under sustained frame pressure, never try to catch up.
    slow = now - lastFrame > 70 ? slow + 1 : 0;
    if (slow >= 6) minInterval = 1000 / 15;
    lastFrame = now;
    if (now - lastInput > 180) input.fill(0);
    for (let i = 0; i < 3; i++) bands[i] += (input[i] - bands[i]) * (input[i] > bands[i] ? .6 : .21);
    gl.uniform3fv(ready.old, old);
    gl.uniform3fv(ready.tint, target);
    gl.uniform3fv(ready.bands, bands);
    gl.uniform1f(ready.time, now / 1000);
    gl.uniform1f(ready.phase, Math.min(1, (now - start) / 1000));
    gl.uniform1f(ready.sign, sign);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!canvas.hasAttribute('data-ready')) canvas.setAttribute('data-ready', '');
  }
  return {
    isReady: () => canvas.hasAttribute('data-ready'),
    change(palette, direction, at) {
      const next = lightColors(palette);
      const mix = Math.min(1, Math.max(0, (performance.now() - start) / 1000));
      old = target ? target.map((v, i) => old[i] + (v - old[i]) * mix) : next;
      start = target ? Math.max(at, performance.now() - 180) : -1000;
      target = next;
      sign = direction === 'prev' ? -1 : 1;
    },
    receive(values) {
      lastInput = performance.now();
      for (let i = 0; i < 3; i++) input[i] = values[i] / 255;
    },
    run(fps) {
      stop?.();
      minInterval = 1000 / fps;
      if (!failed) stop = startFramePacedLoop({ fps, onFrame: draw });
    },
    dispose() {
      stop?.();
      gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
