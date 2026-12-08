export const VERT = `#version 300 es
void main(){
  vec2 v = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(v * 2.0 - 1.0, 0.0, 1.0);
}`;

export const FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

uniform sampler2D uSrc;
uniform vec2 uDev;        // drawing-buffer size, device px
uniform float uDpr;
uniform vec2 uSrcOff, uSrcSize;
uniform vec4 uPanel;      // x,y (top-left), w,h; css px
uniform float uPanelA;
uniform vec4 uCard[8];    // cx,cy (centre), w,h (full size)
uniform float uCardAng[8];
uniform float uCardA[8];
uniform float uHover[8];
uniform vec2 uMouse;
uniform float uLightAng;
uniform vec4 uPanelM, uCardM; // bevel, refract, ca, frost
uniform vec2 uTint;       // panel, card
uniform vec2 uRadius;     // panel, card
uniform float uFresnel, uSpec, uTextCap, uQuality, uSquircle;

out vec4 outColor;

const float K = 1.0;

float sdShape(vec2 p, vec2 b, float r){
  r = min(r, min(b.x, b.y));
  vec2 q = abs(p) - b + r;
  vec2 m = max(q, 0.0);
  float c;
  if (uSquircle > 0.5) { vec2 m2 = m * m; c = sqrt(sqrt(m2.x * m2.x + m2.y * m2.y)); }
  else c = length(m);
  return c + min(max(q.x, q.y), 0.0) - r;
}

mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

vec3 capLum(vec3 c, float cap){
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return c * min(1.0, cap / max(l, 1e-4));
}

vec3 src(vec2 q, float frost){
  vec4 s = textureLod(uSrc, (q + uSrcOff) / uSrcSize, frost);
  return s.rgb + (1.0 - s.a) * vec3(0.027, 0.027, 0.039); // stage #07070a behind transparent pixels (source is premultiplied)
}

// Returns premultiplied RGBA for one lens (panel or card).
vec4 shade(vec2 p, vec2 c, vec2 b, float ang, float r, vec4 M, float tint, float hover, bool card){
  mat2 R = rot(ang);
  vec2 lp = rot(-ang) * (p - c);
  float d = -sdShape(lp, b, r);
  float cov = clamp(d + 0.5, 0.0, 1.0);
  if (cov <= 0.0) return vec4(0.0);

  vec2 g = vec2(
    sdShape(lp + vec2(1.0, 0.0), b, r) - sdShape(lp - vec2(1.0, 0.0), b, r),
    sdShape(lp + vec2(0.0, 1.0), b, r) - sdShape(lp - vec2(0.0, 1.0), b, r));
  vec2 n = length(g) > 1e-4 ? R * normalize(g) : vec2(0.0);

  float bevel = max(M.x, 1.0);
  float t = clamp(d / bevel, 0.0, 1.0);
  float u = 1.0 - t;
  float h = sqrt(max(1.0 - u * u, 0.0));
  float slope = u / max(h, 0.05);
  vec3 N = normalize(vec3(n * slope * K, 1.0));

  vec3 Rr = refract(vec3(0.0, 0.0, -1.0), N, 1.0 / 1.45);
  vec2 off = Rr.xy * M.y * (1.0 + 0.6 * hover);
  vec2 dm = p - uMouse;
  off += -dm * 0.04 * hover * exp(-dot(dm, dm) / 9000.0);

  float ca = uQuality * M.z * u;
  vec3 col = vec3(
    src(p + off * (1.0 + ca), M.w).r,
    src(p + off, M.w).g,
    src(p + off * (1.0 - ca), M.w).b);

  float F = 0.04 + 0.96 * pow(max(1.0 - N.z, 0.0), 5.0);
  vec3 L = normalize(vec3(cos(uLightAng), sin(uLightAng), 0.7));
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(dot(N, H), 0.0), 48.0) * uSpec * (1.0 + 0.8 * hover);
  vec3 env = mix(vec3(0.84, 0.85, 0.86), vec3(1.0, 0.76, 0.10), 0.12 * hover);
  col = mix(col, env, F * uFresnel) + spec * env;

  float shadow = 0.25 * smoothstep(0.0, 1.0, n.y) * u;
  col *= 1.0 - shadow;
  col = mix(col, vec3(0.02), tint);
  if (card) col = mix(col, capLum(col, uTextCap), smoothstep(0.55, 1.0, t));
  col = clamp(col, 0.0, 1.0);

  // Panel tint must stay 0: tint in hl would make the flat face visible and leave a seam.
  // Panel: transparent where nothing changes so the real canvas shows through untouched.
  float hl = max(max(F * uFresnel, spec), max(shadow, tint));
  float a = card ? 1.0 : max(smoothstep(0.0, 1.5, length(off)), clamp(hl * 2.0, 0.0, 1.0));
  a *= cov;
  return vec4(col * a, a);
}

void main(){
  vec2 p = vec2(gl_FragCoord.x, uDev.y - gl_FragCoord.y) / uDpr;

  int idx = -1; // later cards sit on top
  for (int i = 0; i < 8; i++) {
    if (uCardA[i] > 0.001) {
      vec2 lp = rot(-uCardAng[i]) * (p - uCard[i].xy);
      if (sdShape(lp, uCard[i].zw * 0.5, uRadius.y) < 0.5) idx = i;
    }
  }

  vec4 res = vec4(0.0);
  if (idx >= 0) {
    res = shade(p, uCard[idx].xy, uCard[idx].zw * 0.5, uCardAng[idx], uRadius.y, uCardM, uTint.y, uHover[idx], true) * uCardA[idx];
  } else if (uPanelA > 0.001) {
    vec2 pb = uPanel.zw * 0.5;
    res = shade(p, uPanel.xy + pb, pb, 0.0, uRadius.x, uPanelM, uTint.x, 0.0, false) * uPanelA;
  }
  outColor = res;
}`;
