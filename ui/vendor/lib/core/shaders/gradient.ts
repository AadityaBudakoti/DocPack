/**
 * Mesh-gradient shader shared by the vanilla renderer and the R3F component.
 * Written in GLSL ES 1.0 so it runs on WebGL1 and WebGL2.
 *
 * Simplex noise: Ashima Arts / Stefan Gustavson (MIT licence),
 * https://github.com/ashima/webgl-noise
 */

/** Use when the mesh is a 2x2 plane drawn straight to clip space. */
export const gradientVertexFullscreen = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** Use when the mesh lives inside a 3D scene (R3F). */
export const gradientVertexWorld = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const gradientFragment = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uSpeed;
uniform float uGrain;
uniform vec2  uAspect;
uniform vec3  uColors[5];

varying vec2 vUv;

vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }

float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439,
                     -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m; m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x  = a0.x  * x0.x   + h.x  * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  vec2 p = (vUv - 0.5) * uAspect;
  float t = uTime * 0.025 * uSpeed;

  // Gentle domain warp at a low frequency: large, slow folds of light rather than busy blobs.
  vec2 q = vec2(snoise(p * 0.55 + vec2(t, -t)), snoise(p * 0.55 + vec2(-t + 4.2, t + 1.7)));
  vec2 r = p + 0.35 * q;

  float w1 = smoothstep(-0.6, 0.9, snoise(r * 0.50 + vec2(t * 0.8, 0.0)));
  float w2 = smoothstep(-0.5, 1.0, snoise(r * 0.60 + vec2(0.0, t * 0.9) + 7.3));
  float w3 = smoothstep(-0.3, 1.0, snoise(r * 0.70 - vec2(t * 0.7, t * 0.4) + 13.1));
  float w4 = smoothstep( 0.0, 1.1, snoise(r * 0.80 + vec2(t * 0.5, -t * 0.6) + 21.7));

  vec3 col = uColors[0];
  col = mix(col, uColors[1], w1);
  col = mix(col, uColors[2], w2 * 0.8);
  col = mix(col, uColors[3], w3 * 0.65);
  col = mix(col, uColors[4], w4 * 0.45);

  // Dither: smooth gradients on 8-bit displays band visibly without it.
  float n = hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5;
  col += n * (1.5 + uGrain * 10.0) / 255.0;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
