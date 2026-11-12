/* ================= 台灣自然步道地圖：3D 場景 =================
 * Three.js（importmap 指到 jsdelivr）。台灣本島與離島輪廓、山脈地形、離岸距離場沿用台灣賞鳥地圖的做法。
 * 陸地 shader：水彩風（紙紋顆粒＋依海拔分層的水彩暈邊）；打開「體感圖層」時，依當月各地月均溫（反距離加權）
 * 與海拔遞減估算白天氣溫並上色。每條步道是一座小山丘：示意的步道石板路繞上山頂、登山客沿路走，
 * 依步道型態放景物（火山噴氣、古道石碑、草原、巨木、高山岩頂、海岸、瀑布、高山湖），
 * 再依當月亮點加上季節景物（楓紅、櫻花、芒花、杜鵑、雪、猛禽、蝴蝶、雲海、螢火蟲）。
 * 座標：x = 東西、z = 南北（北為 -z）、y = 高度；1 單位約 10 公里，山高、步道與景物大小都有誇大，路線只是示意。
 * 本檔由 tools/build_scene.py 把賞花地圖 scene.js 的共用段落（地形、標籤、排列、雲、鏡頭、點選）組進來。
 */
(function(){
'use strict';
var S = window.TrailScene = {ready:false};
var T, Orbit;
var EXT = {x0:-36, z0:-36, x1:18, z1:28}, RES = .25, FW = 0, FH = 0, FIELD = null;
var U = {time:{value:0}, layer:{value:1}, st:null};
var renderer, scene, camera, controls, raycaster, ndc, toonGrad, clock, seaMat, landMat;
var ISL = [], SPOT3 = {}, labels = [], clouds = [], pickables = [];
var selId = null, fly = null, showLabels = true, curMonth = 1, curLv = 0, reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
var host, labelRoot, tmpV;
var TF = {ISLANDS:TM.ISLANDS, SPOTS:TM.SPOTS, PEAKS:TM.PEAKS};   // 共用段落沿用的名稱

function P(lon, lat){ return [(lon - 120.9) * 10.17, -(lat - 23.7) * 11.1]; }
S.proj = P;
function hash(n){ var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
function smooth(a, b, x){ var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
function col(h){ return new T.Color(h); }
function ease(t){ return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
function noise(x, z){ return .5 * Math.sin(x * 1.9 + z * .7) * Math.sin(z * 1.4 - x * .5) + .3 * Math.sin(x * 4.1 + 1.3) * Math.sin(z * 3.7 + .4) + .2 * Math.sin(x * 8.3 + z * 6.1); }

/* ---------- 幾何：多邊形與距離場 ---------- */
function segD2(x, z, a, b){
  var dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l ? ((x - a[0]) * dx + (z - a[1]) * dz) / l : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  var px = a[0] + t * dx - x, pz = a[1] + t * dz - z; return px * px + pz * pz;
}
function inPoly(x, z, poly){
  var c = false;
  for (var i = 0, n = poly.length, j = n - 1; i < n; j = i++){
    var a = poly[i], b = poly[j];
    if (((a[1] > z) !== (b[1] > z)) && (x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0])) c = !c;
  }
  return c;
}
function edgeDist(x, z, poly){
  var m = 1e9;
  for (var i = 0, n = poly.length, j = n - 1; i < n; j = i++){ var d = segD2(x, z, poly[j], poly[i]); if (d < m) m = d; }
  return Math.sqrt(m);
}
function sdIsland(x, z, I){ var d = edgeDist(x, z, I.poly); return inPoly(x, z, I.poly) ? -d : d; }
function sdAll(x, z){
  var best = 1e9;
  for (var k = 0; k < ISL.length; k++){
    var bb = ISL[k].bb, bx = Math.max(bb[0] - x, 0, x - bb[2]), bz = Math.max(bb[1] - z, 0, z - bb[3]);
    if (bx * bx + bz * bz > best * best) continue;
    var d = sdIsland(x, z, ISL[k]);
    if (d < best) best = d;
    if (best < 0) return best;
  }
  return best;
}
function field(x, z){
  var fx = (x - EXT.x0) / RES, fz = (z - EXT.z0) / RES;
  if (fx < 0 || fz < 0 || fx >= FW - 1 || fz >= FH - 1) return 12;
  var i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * FW + i;
  return (FIELD[k] * (1 - u) + FIELD[k + 1] * u) * (1 - v) + (FIELD[k + FW] * (1 - u) + FIELD[k + FW + 1] * u) * v;
}
S.field = field;

var HGT = {penghu:.12, baisha:.1, xiyu:.12, kinmen:.26, lieyu:.2, nangan:.38, beigan:.4, dongyin:.3, juguang:.25,
  qimei:.14, wangan:.12, ludao:.34, lanyu:.62, liuqiu:.16, guishan:.55, keelungi:.22};
function buildPolys(){
  TF.ISLANDS.forEach(function(I, k){
    var poly;
    if (I.poly) poly = I.poly.map(function(p){ return P(p[0], p[1]); });
    else {
      var c = P(I.c[0], I.c[1]), r = I.km / 10 * 1.5, sx = I.sx || 1, sy = I.sy || 1;
      poly = [];
      for (var i = 0; i < 24; i++){
        var a = i / 24 * Math.PI * 2, rr = r * (1 + .1 * Math.sin(3 * a + k) + .06 * Math.sin(5 * a + k * 2));
        poly.push([c[0] + Math.cos(a) * rr * sx, c[1] + Math.sin(a) * rr * sy]);
      }
    }
    var bb = [1e9, 1e9, -1e9, -1e9], cx = 0, cz = 0;
    poly.forEach(function(p){ bb[0] = Math.min(bb[0], p[0]); bb[1] = Math.min(bb[1], p[1]); bb[2] = Math.max(bb[2], p[0]); bb[3] = Math.max(bb[3], p[1]); cx += p[0]; cz += p[1]; });
    ISL.push({id:I.id, name:I.name, main:!!I.main, poly:poly, bb:bb, hgt:HGT[I.id] || .2, c:[cx / poly.length, cz / poly.length]});
  });
}
function buildField(){
  FW = Math.ceil((EXT.x1 - EXT.x0) / RES) + 1; FH = Math.ceil((EXT.z1 - EXT.z0) / RES) + 1;
  FIELD = new Float32Array(FW * FH);
  for (var j = 0; j < FH; j++) for (var i = 0; i < FW; i++) FIELD[j * FW + i] = sdAll(EXT.x0 + i * RES, EXT.z0 + j * RES);
  var data = new Uint8Array(FW * FH * 4);
  for (var k = 0; k < FW * FH; k++){ var d = Math.max(0, Math.min(12, FIELD[k])); data[k * 4] = Math.round(d / 12 * 255); data[k * 4 + 3] = 255; }
  var tex = new T.DataTexture(data, FW, FH, T.RGBAFormat);
  tex.magFilter = tex.minFilter = T.LinearFilter; tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping; tex.needsUpdate = true;
  return tex;
}

/* ---------- 地形 ---------- */
var RIDGES = [
  [[121.70,24.80,.6,1.2],[121.45,24.55,2.4,1.8],[121.30,24.30,3.5,2.0],[121.28,24.12,3.4,2.0],[121.22,23.85,3.3,2.1],[121.08,23.50,3.4,2.2],[121.00,23.20,3.0,2.0],[120.88,22.85,2.8,1.8],[120.78,22.55,2.7,1.6],[120.80,22.25,1.4,1.3],[120.83,22.00,.4,.8]],
  [[120.82,23.80,2.0,1.3],[120.957,23.47,3.95,1.3],[120.86,23.15,2.4,1.2]],
  [[121.55,24.72,1.6,1.3],[121.231,24.383,3.9,1.4],[121.02,24.20,2.6,1.3],[120.86,24.00,1.4,1.1]],
  [[121.53,23.78,.9,.6],[121.45,23.45,1.6,.6],[121.35,23.15,1.4,.6],[121.22,22.93,.9,.5]],
  [[121.50,25.20,.6,.6],[121.548,25.171,1.12,.7],[121.62,25.14,.7,.6]],
  [[120.62,23.30,.7,1.0],[120.72,23.65,.9,1.0],[120.80,24.35,.8,1.2]]
];
var KM = .42, RID = [];
function prepRidges(){ RID = RIDGES.map(function(r){ return r.map(function(p){ var q = P(p[0], p[1]); return [q[0], q[1], p[2] * KM, p[3]]; }); }); }
function ridgeH(x, z){
  var best = 0;
  RID.forEach(function(r){
    for (var i = 0; i < r.length - 1; i++){
      var a = r[i], b = r[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz;
      var t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l));
      var px = a[0] + t * dx - x, pz = a[1] + t * dz - z, d = Math.sqrt(px * px + pz * pz);
      var h = a[2] + (b[2] - a[2]) * t, w = a[3] + (b[3] - a[3]) * t;
      var v = h * Math.exp(-(d / w) * (d / w));
      if (v > best) best = v;
    }
  });
  return best;
}
var LANDC;
function landColor(h, d){
  if (h < -.01) return LANDC.under;
  if (d < .09 || h < .058) return LANDC.sand;
  if (h < .3) return LANDC.plain;
  if (h < .65) return LANDC.grass;
  if (h < 1.05) return LANDC.forest;
  if (h < 1.45) return LANDC.deep;
  if (h < 1.72) return LANDC.rock;
  return LANDC.peak;
}
function hAt(I, x, z, d){
  if (d <= 0) return Math.max(-.62, d * .9);
  var n = noise(x, z);
  if (I.main) return .05 + ridgeH(x, z) * smooth(0, 1.1, d) * (1 + .28 * n) + .03 * smooth(0, .5, d) * (n + 1);
  return .04 + I.hgt * smooth(0, Math.min(I.bb[2] - I.bb[0], I.bb[3] - I.bb[1]) * .4, d) * (1 + .2 * n);
}
function buildLand(I){
  var m = I.main ? 1.1 : .8, w = I.bb[2] - I.bb[0], res = I.main ? .12 : (w < 1 ? .05 : .08);
  var x0 = I.bb[0] - m, z0 = I.bb[1] - m, nx = Math.ceil((w + 2 * m) / res) + 1, nz = Math.ceil((I.bb[3] - I.bb[1] + 2 * m) / res) + 1;
  var pos = new Float32Array(nx * nz * 3), cols = new Float32Array(nx * nz * 3), hs = new Float32Array(nx * nz);
  for (var j = 0; j < nz; j++) for (var i = 0; i < nx; i++){
    var x = x0 + i * res, z = z0 + j * res, d = -sdIsland(x, z, I), k = j * nx + i, h = hAt(I, x, z, d);
    hs[k] = h; pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
    var c = landColor(h, d); cols[k * 3] = c.r; cols[k * 3 + 1] = c.g; cols[k * 3 + 2] = c.b;
  }
  var idx = [];
  for (j = 0; j < nz - 1; j++) for (i = 0; i < nx - 1; i++){
    var a = j * nx + i, b = a + 1, c2 = a + nx, d2 = c2 + 1;
    if (hs[a] > -.6 || hs[b] > -.6 || hs[c2] > -.6 || hs[d2] > -.6) idx.push(a, c2, b, b, c2, d2);
  }
  var g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('color', new T.BufferAttribute(cols, 3));
  g.setIndex(idx); g.computeVertexNormals();
  scene.add(new T.Mesh(g, landMat));
}
function landY(x, z){
  var best = null, bd = 1e9;
  ISL.forEach(function(I){ var d = sdIsland(x, z, I); if (d < bd){ bd = d; best = I; } });
  if (!best || bd > 0) return .05;
  return Math.max(.04, hAt(best, x, z, -bd));
}
S.landY = landY;

/* ---------- 水彩紙＋體感圖層 ---------- */
var NST = TM.STATIONS.length;
function paperPatch(mat){
  mat.onBeforeCompile = function(sh){
    sh.uniforms.uSt = {value:U.st}; sh.uniforms.uLayer = U.layer;
    sh.vertexShader = 'varying vec3 vP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    sh.fragmentShader = '#define NST ' + NST + '\nuniform vec3 uSt[NST]; uniform float uLayer; varying vec3 vP;\n' +
      'float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\n' +
      'float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + vec2(1., 1.)), f.x), f.y); }\n' +
      sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + [
      'float hk = max(0., vP.y) / ' + KM.toFixed(3) + ';',
      'float land = smoothstep(.03, .07, vP.y);',
      'float far = smoothstep(10., 70., length(cameraPosition - vP));',
      'float s = 0., w = 0.;',
      'for (int i = 0; i < NST; i++){ vec2 d = (vP.xz - uSt[i].xy) * 10.; float d2 = dot(d, d) + 25.; float k = 1. / (d2 * d2); s += uSt[i].z * k; w += k; }',
      'float th = s / w - ' + TM.LAPSE.toFixed(2) + ' * hk * 10. + 4. + step(.8, hk) * .5;',
      'vec3 tc = vec3(.5, .4, .68);',
      'tc = mix(tc, vec3(.42, .6, .86), smoothstep(2., 4., th));',
      'tc = mix(tc, vec3(.48, .8, .84), smoothstep(7., 9., th));',
      'tc = mix(tc, vec3(.5, .8, .45), smoothstep(11., 13., th));',
      'tc = mix(tc, vec3(.93, .84, .38), smoothstep(24.5, 26.5, th));',
      'tc = mix(tc, vec3(.93, .55, .3), smoothstep(28., 29.5, th));',
      'tc = mix(tc, vec3(.85, .32, .3), smoothstep(30.8, 32., th));',
      'vec3 c = diffuseColor.rgb;',
      'c = mix(c, tc, uLayer * land * .66);',
      // 水彩：顏色往紙色淡一點、依海拔分層的暈邊（邊緣顏料堆積）、紙紋顆粒
      'vec3 paper = vec3(.97, .95, .89);',
      'c = mix(c, paper, .16 * land);',
      'float wob = vn(vP.xz * 2.2) * .35 + vn(vP.xz * 7.) * .12;',
      'float band = hk * 2.5 + wob; float fw = fwidth(band) + 1e-4;',
      'float bd = .5 - abs(fract(band) - .5);',
      'float edge = 1. - smoothstep(0., .07 + fw * 2., bd);',
      'c *= 1. - edge * .2 * land * (1. - far);',
      'float gr = vn(vP.xz * 38.) * .6 + vn(vP.xz * 90.) * .4;',
      'c *= .93 + gr * .12 * (1. - far * .7);',
      'c = mix(c, c * vec3(.94, .97, .9), vn(vP.xz * .9) * .35);',
      'diffuseColor.rgb = c;'].join('\n'));
  };
  mat.customProgramCacheKey = function(){ return 'trailpaper' + NST; };
  return mat;
}

/* ---------- 海（淡彩） ---------- */
var SEA_VS = 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
var SEA_FS = [
  'uniform sampler2D uDist; uniform vec4 uExt; uniform float uTime, uCalm; uniform vec3 uHorizon; varying vec3 vW;',
  'float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
  'float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + vec2(1., 1.)), f.x), f.y); }',
  'void main(){',
  '  vec2 uv = (vW.xz - uExt.xy) / uExt.zw;',
  '  float d = texture2D(uDist, uv).r * 12.;',
  '  if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) d = 12.;',
  '  float wob = vn(vW.xz * 1.3) * .5;',
  '  vec3 col = mix(vec3(.74,.88,.86), vec3(.52,.76,.82), smoothstep(.1, 1.4, d + wob * .4));',
  '  col = mix(col, vec3(.36,.6,.74), smoothstep(1.2, 4., d + wob));',
  '  col = mix(col, vec3(.3,.5,.68), smoothstep(4., 10., d + wob * 2.));',
  '  float t = uTime * uCalm;',
  '  float f = 1. - smoothstep(.04, .14 + .04 * sin(t*2. + vW.x*5. + vW.z*3.), d);',
  '  col = mix(col, vec3(.98,.97,.93), f * .8);',
  '  col *= .95 + vn(vW.xz * 20.) * .08;',
  '  float alpha = mix(.6, .9, smoothstep(0., 4., d));',
  '  float hz = smoothstep(60., 200., length(vW.xz - cameraPosition.xz));',
  '  col = mix(col, uHorizon, hz); alpha = mix(alpha, 1., hz);',
  '  gl_FragColor = vec4(col, alpha);',
  '}'].join('\n');
var BED_FS = [
  'uniform sampler2D uDist; uniform vec4 uExt; uniform vec3 uHorizon; varying vec3 vW;',
  'void main(){',
  '  vec2 uv = (vW.xz - uExt.xy) / uExt.zw; float d = texture2D(uDist, uv).r * 12.;',
  '  if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) d = 12.;',
  '  vec3 col = mix(vec3(.72,.84,.74), vec3(.32,.56,.62), smoothstep(.2, 1.6, d));',
  '  col = mix(col, vec3(.18,.32,.46), smoothstep(2., 6., d));',
  '  float hz = smoothstep(60., 200., length(vW.xz - cameraPosition.xz)); col = mix(col, uHorizon, hz);',
  '  gl_FragColor = vec4(col, 1.);',
  '}'].join('\n');
function buildSea(tex){
  var uni = {uDist:{value:tex}, uExt:{value:new T.Vector4(EXT.x0, EXT.z0, (FW - 1) * RES, (FH - 1) * RES)},
    uTime:U.time, uCalm:{value:reduce ? .15 : 1}, uHorizon:{value:new T.Vector3(.95, .93, .87)}};
  seaMat = new T.ShaderMaterial({uniforms:uni, vertexShader:SEA_VS, fragmentShader:SEA_FS, transparent:true});
  var sea = new T.Mesh(new T.PlaneGeometry(520, 520), seaMat);
  sea.rotation.x = -Math.PI / 2; sea.position.set(-8, 0, -4); sea.renderOrder = 2; scene.add(sea);
  var bed = new T.Mesh(new T.PlaneGeometry(520, 520), new T.ShaderMaterial({uniforms:{uDist:uni.uDist, uExt:uni.uExt, uHorizon:uni.uHorizon}, vertexShader:SEA_VS, fragmentShader:BED_FS}));
  bed.rotation.x = -Math.PI / 2; bed.position.set(-8, -.62, -4); scene.add(bed);
}

/* ---------- 步道小山丘 ---------- */
var MC = {}, GC = {};
function M(c, o){ var k = c + (o ? '_' + o : ''); return MC[k] || (MC[k] = new T.MeshToonMaterial(Object.assign({color:c, gradientMap:toonGrad}, o ? {transparent:true, opacity:o, depthWrite:false} : {}))); }
function box(w, h, d){ var k = 'b' + w + '_' + h + '_' + d; return GC[k] || (GC[k] = new T.BoxGeometry(w, h, d)); }
function cyl(r0, r1, h, n){ var k = 'c' + r0 + '_' + r1 + '_' + h + '_' + (n || 8); return GC[k] || (GC[k] = new T.CylinderGeometry(r0, r1, h, n || 8)); }
function cone(r, h, n){ var k = 'k' + r + '_' + h + '_' + (n || 7); return GC[k] || (GC[k] = new T.ConeGeometry(r, h, n || 7)); }
function ball(r, d){ var k = 's' + r + '_' + (d || 1); return GC[k] || (GC[k] = new T.IcosahedronGeometry(r, d || 1)); }
function mesh(g, c, x, y, z, ry){ var m = new T.Mesh(g, typeof c === 'string' ? M(c) : c); m.position.set(x || 0, y || 0, z || 0); if (ry) m.rotation.y = ry; return m; }
function flat(w, d, c, x, z, y){ var k = 'p' + w + '_' + d, g = GC[k] || (GC[k] = new T.PlaneGeometry(w, d)); var m = new T.Mesh(g, M(c)); m.rotation.x = -Math.PI / 2; m.position.set(x || 0, y || .006, z || 0); return m; }
function disc(r, c, x, z, y){ var g = GC['d' + r] || (GC['d' + r] = new T.CircleGeometry(r, 28)); var m = new T.Mesh(g, M(c)); m.rotation.x = -Math.PI / 2; m.position.set(x || 0, y || .006, z || 0); return m; }
var WOOD = '#7a5236', PINE = '#3b6e4c', WATER = '#7cc3d1', STONE = '#d9cdb4', RUST = '#c0582f';
var HILL_C = {volcano:'#a9ad86', oldroad:'#8fb27a', grass:'#9cc96a', forest:'#6f9f62', giant:'#5f8f5a', high:'#b3b4a3', coast:'#b7c98a', water:'#78a867', lake:'#8aa880'};
var HR = .34;   // 山丘半徑
function hillH(p){ return p.type === 'high' ? .3 : p.type === 'coast' ? .1 : .12 + p.lv * .04 + Math.min(.08, p.hi / 30000); }
function onHill(r, h){ return h * Math.sqrt(Math.max(0, 1 - (r / HR) * (r / HR))); }
/* 步道曲線：從山腳繞到山頂（穿越型翻到另一側下山） */
function trailCurve(p, h, i){
  var a0 = hash(i * 4.1) * 6.28, pts = [], n = 40, turns = p.shape === 'loop' ? 1.15 : .9;
  for (var k = 0; k <= n; k++){
    var t = k / n, r, a;
    if (p.shape === 'thru'){ var u = Math.abs(t * 2 - 1); r = HR * (.12 + .82 * u); a = a0 + t * Math.PI * 1.3; }
    else { r = HR * (.94 - .86 * t); a = a0 + t * Math.PI * 2 * turns; }
    pts.push(new T.Vector3(Math.cos(a) * r, onHill(r, h) + .006, Math.sin(a) * r));
  }
  return pts;
}
function pine(s, c){ var g = new T.Group(); s = s || 1; g.add(mesh(cyl(.004 * s, .006 * s, .03 * s, 5), WOOD, 0, .015 * s)); g.add(mesh(cone(.032 * s, .075 * s), c || PINE, 0, .06 * s)); g.add(mesh(cone(.023 * s, .055 * s), c || '#4a8059', 0, .088 * s)); return g; }
function leafy(s, c){ var g = new T.Group(); s = s || 1; g.add(mesh(cyl(.005 * s, .007 * s, .05 * s, 5), WOOD, 0, .025 * s)); g.add(mesh(ball(.034 * s), c || '#5e9a52', 0, .07 * s)); return g; }
function giantTree(s){ var g = new T.Group(); s = s || 1; g.add(mesh(cyl(.012 * s, .018 * s, .12 * s, 7), '#8a4a2e', 0, .06 * s)); g.add(mesh(ball(.05 * s), '#3f7a4c', 0, .14 * s)); g.add(mesh(ball(.035 * s), '#4f8a56', .03 * s, .17 * s, .01)); return g; }
function tuft(c, s){ var g = new T.Group(); s = s || 1; for (var k = 0; k < 3; k++){ var b = mesh(cone(.006 * s, .04 * s, 4), c, (k - 1) * .006, .02 * s); b.rotation.z = (k - 1) * .35; g.add(b); } return g; }
function sign(){
  var g = new T.Group();
  g.add(mesh(box(.005, .05, .005), WOOD, -.012, .025)); g.add(mesh(box(.005, .05, .005), WOOD, .012, .025));
  g.add(mesh(box(.04, .022, .004), '#6b4423', 0, .045)); g.add(mesh(box(.032, .004, .0045), '#f3e7c9', 0, .048));
  return g;
}
var HIKER_C = ['#d64545', '#3f7fbf', '#f2b134', '#6aa84f', '#8e6cc0', '#e07b39'];
function hiker(i){
  var g = new T.Group(), c = HIKER_C[i % HIKER_C.length];
  g.add(mesh(cyl(.006, .008, .022, 6), c, 0, .016)); g.add(mesh(ball(.0065, 1), '#f1c9a0', 0, .033));
  g.add(mesh(box(.009, .012, .006), '#4a3b2a', 0, .019, -.007));
  g.add(mesh(cyl(.0028, .0028, .012, 4), '#3a3a3a', -.003, .005)); g.add(mesh(cyl(.0028, .0028, .012, 4), '#3a3a3a', .003, .005));
  return g;
}
function steam(){ var g = new T.Group(), puffs = []; for (var k = 0; k < 4; k++){ var b = new T.Mesh(ball(.018, 1), new T.MeshBasicMaterial({color:'#ffffff', transparent:true, opacity:.6, depthWrite:false})); g.add(b); puffs.push(b); } g.userData.puffs = puffs; return g; }
function hawk(c){
  var g = new T.Group(), m = M(c || '#4a3a2c');
  [-1, 1].forEach(function(sd){ var w = mesh(box(.034, .003, .013), m, sd * .016, 0, 0); w.rotation.z = sd * .18; g.add(w); });
  g.add(mesh(box(.008, .006, .022), m)); g.add(mesh(box(.012, .002, .008), m, 0, 0, .014));
  return g;
}
function butterfly(c){ var g = new T.Group(); var m = new T.MeshBasicMaterial({color:c, side:T.DoubleSide}); var pg = GC.bf || (GC.bf = new T.PlaneGeometry(.014, .012)); var a = new T.Mesh(pg, m), b = new T.Mesh(pg, m); a.position.x = -.007; b.position.x = .007; g.add(a); g.add(b); g.userData.w = [a, b]; return g; }

/* 依步道型態加固定景物 */
function scenery(p, g, h, i){
  var t = p.type, k, a, r, o;
  if (t === 'volcano'){ g.add(disc(.07, '#d8cf8a', .16, .08, onHill(.18, h) - .004)); var st = steam(); st.position.set(.16, onHill(.18, h), .08); g.add(st); g.userData.steam = st; }
  if (t === 'oldroad'){ var stele = mesh(box(.02, .045, .008), '#b8b2a5', -.05, onHill(.08, h) + .022, .06); g.add(stele); }
  if (t === 'grass' || t === 'volcano' || t === 'high'){
    for (k = 0; k < 26; k++){ a = hash(k * 1.7 + i) * 6.28; r = HR * (.15 + hash(k * 2.9 + i) * .8); o = tuft(t === 'high' ? '#8c9a63' : '#86b84f', .8); o.position.set(Math.cos(a) * r, onHill(r, h), Math.sin(a) * r); g.add(o); }
  }
  if (t === 'forest' || t === 'giant' || t === 'water' || t === 'lake' || t === 'oldroad' || t === 'coast'){
    var n = t === 'forest' ? 16 : t === 'giant' ? 7 : 10;
    for (k = 0; k < n; k++){
      a = k / n * Math.PI * 2 + hash(k + i) * .4; r = HR * (.55 + hash(k * 3.1 + i) * .35);
      if (Math.sin(a) > .6) r += .06;
      o = t === 'giant' ? giantTree(.8 + hash(k) * .4) : t === 'forest' && k % 2 ? leafy(.85 + hash(k) * .3) : t === 'coast' ? leafy(.7, '#6f9a4a') : pine(.75 + hash(k) * .35);
      o.position.set(Math.cos(a) * r, onHill(r, h), Math.sin(a) * r); g.add(o);
    }
  }
  if (t === 'high'){ g.add(mesh(cone(.07, .07, 6), '#8f8c80', 0, h + .02)); }
  if (t === 'coast'){ for (k = 0; k < 9; k++){ a = k / 9 * 6.28 + .2; r = HR * (.98 + hash(k) * .08); var rk = mesh(ball(.02 + hash(k * 3) * .012, 0), '#e4dcc4', Math.cos(a) * r, .008, Math.sin(a) * r); rk.scale.y = .7; g.add(rk); } }
  if (t === 'water'){ var wf = new T.Mesh(GC.wf || (GC.wf = new T.PlaneGeometry(.05, h * .8)), M('#d6eef2')); wf.position.set(.05, h * .4, HR * .92); g.add(wf); g.add(disc(.07, WATER, .05, HR * .98 + .03, .006)); g.userData.fall = wf; }
  if (t === 'lake'){ g.add(disc(.08, WATER, 0, 0, h + .003)); }
}
/* 季節景物：每個亮點一組，換月份時切換顯示 */
function seasonal(p, g, h, i){
  var out = [];
  p.hl.forEach(function(hl, j){
    if (!hl.season) return;
    var d = new T.Group(), ic = hl[1], k, a, r, o;
    var ring = function(n, f, r0, r1){ for (k = 0; k < n; k++){ a = hash(k * 2.3 + j + i) * 6.28; r = HR * (r0 + hash(k * 5.7 + j) * (r1 - r0)); o = f(k); o.position.set(Math.cos(a) * r, onHill(r, h), Math.sin(a) * r); d.add(o); } };
    if (ic === '🍁') ring(9, function(k){ return leafy(.85, ['#d9472b', '#e8862e', '#c9302c'][k % 3]); }, .3, .9);
    else if (ic === '🌸') ring(7, function(){ return leafy(.85, '#f3a9c1'); }, .3, .9);
    else if (ic === '🌾') ring(22, function(){ return tuft('#e6d6b0', 1.05); }, .1, .95);
    else if (ic === '🌺') ring(12, function(k){ var b = mesh(ball(.02, 1), k % 2 ? '#e0559a' : '#f08cb8'); b.scale.y = .7; b.position.y = .012; var w = new T.Group(); w.add(b); return w; }, .2, .9);
    else if (ic === '🍵'){ var cap = mesh(ball(HR * 1.002, 2), '#7ccf5a'); cap.scale.set(1, h / HR, 1); cap.position.y = .001; d.add(cap); }
    else if (ic === '❄'){ var sn = new T.Mesh(GC.cap || (GC.cap = new T.SphereGeometry(HR * 1.01, 28, 8, 0, Math.PI * 2, 0, .62)), M('#f7f9fb')); sn.scale.y = h / HR * 1.01; d.add(sn); ring(8, function(){ return mesh(ball(.012, 0), '#ffffff'); }, .1, .7); }
    else if (ic === '🦅'){ for (k = 0; k < 3; k++){ o = hawk(); o.userData.orbit = {r:.16 + k * .06, y:h + .18 + k * .04, s:.5 + k * .15, ph:k * 2.1}; d.add(o); } d.userData.fliers = d.children.slice(); }
    else if (ic === '🦋'){ for (k = 0; k < 7; k++){ o = butterfly(k % 2 ? '#7d5ab8' : '#5a7fd0'); o.userData.orbit = {r:.1 + hash(k) * .2, y:h * .6 + .05 + hash(k * 3) * .08, s:.8 + hash(k * 5), ph:k}; d.add(o); } d.userData.fliers = d.children.slice(); d.userData.flap = true; }
    else if (ic === '☁'){ for (k = 0; k < 8; k++){ a = k / 8 * 6.28; o = new T.Mesh(ball(.07, 1), M('#ffffff', .82)); o.scale.set(1.4, .45, 1); o.position.set(Math.cos(a) * .42, h * .45, Math.sin(a) * .42); d.add(o); } d.userData.spin = .05; }
    else if (ic === '🌌'){ d.add(disc(.075, '#3f8fd0', 0, -HR * .5, onHill(HR * .5, h) + .004)); }
    else if (ic === '✨'){ for (k = 0; k < 14; k++){ o = new T.Mesh(ball(.005, 0), new T.MeshBasicMaterial({color:'#e6ff7a'})); o.userData.orbit = {r:.12 + hash(k) * .25, y:.04 + hash(k * 7) * .08, s:.3 + hash(k * 2) * .4, ph:k}; d.add(o); } d.userData.fliers = d.children.slice(); }
    else if (ic === '💦' && g.userData.fall){ var f2 = mesh(box(.08, .004, .03), '#ffffff', .05, .01, HR * .98 + .03); d.add(f2); }
    else if (ic === '🍑'){ ring(5, function(){ var w = leafy(.75, '#6aa04a'); w.add(mesh(ball(.008, 0), '#f39a8a', .02, .06, .01)); return w; }, .5, .95); }
    else if (ic === '🍂'){ ring(5, function(){ return leafy(.8, '#d4a03c'); }, .4, .9); }
    else if (ic === '☀'){ /* 好天氣：不另外放景物 */ }
    if (d.children.length){ d.visible = false; g.add(d); out.push({months:hl.months, g:d}); }
  });
  return out;
}
function buildTrail(p, i){
  var g = new T.Group(), h = hillH(p);
  var hill = new T.Mesh(GC.hill || (GC.hill = new T.SphereGeometry(HR, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2)), M(HILL_C[p.type] || '#8fb27a'));
  hill.scale.y = h / HR; g.add(hill);
  var pts = trailCurve(p, h, i), curve = new T.CatmullRomCurve3(pts);
  /* 石板路：沿曲線鋪小石板，紅色點線標出路線 */
  var N = 34;
  for (var k = 0; k <= N; k++){
    var q = curve.getPointAt(k / N), tg = curve.getTangentAt(k / N);
    var st = mesh(box(.026, .004, .016), k % 2 ? STONE : RUST, q.x, q.y, q.z); st.rotation.y = Math.atan2(tg.x, tg.z); g.add(st);
  }
  var sg = sign(), s0 = curve.getPointAt(0); sg.position.set(s0.x * 1.08, onHill(Math.hypot(s0.x, s0.z) * 1.08, h), s0.z * 1.08); sg.rotation.y = Math.atan2(s0.x, s0.z); g.add(sg);
  var top = curve.getPointAt(p.shape === 'thru' ? .5 : 1);
  if (p.type !== 'lake'){ g.add(mesh(cyl(.002, .002, .06, 4), '#5a4a38', top.x, top.y + .03, top.z)); var fl = mesh(box(.028, .016, .002), RUST, top.x + .014, top.y + .052, top.z); g.add(fl); g.userData.flag = fl; }
  var hikers = [];
  for (k = 0; k < 2 + (p.lv > 1 ? 1 : 0); k++){ var hk = hiker(i + k); g.add(hk); hikers.push({o:hk, off:k / 3 + hash(i) * .2, sp:.035 + hash(i * 3 + k) * .02}); }
  scenery(p, g, h, i);
  g.userData = Object.assign(g.userData, {curve:curve, hikers:hikers, season:seasonal(p, g, h, i), h:h, shape:p.shape});
  return g;
}

/* ---------- 標籤 ---------- */
function addLabel(el, pos, pri, kind, extra){
  el.classList.add('lab3d', 'off');
  labelRoot.appendChild(el);
  var L = Object.assign({el:el, pos:pos, pri:pri, kind:kind, w:0, h:0, active:true, off:true}, extra || {});
  labels.push(L);
  return L;
}
function layoutLabels(){
  var W = host.clientWidth, H = host.clientHeight, placed = [];
  var sorted = labels.slice().sort(function(a, b){ return (b.pri + (b.boost || 0)) - (a.pri + (a.boost || 0)); });
  for (var i = 0; i < sorted.length; i++){
    var L = sorted[i];
    if (!L.active || (L.kind === 'spot' && !showLabels && !L.boost)){ hide(L); continue; }
    tmpV.copy(L.pos).project(camera);
    if (tmpV.z > 1 || tmpV.z < -1){ hide(L); continue; }
    var x = (tmpV.x * .5 + .5) * W, y = (-tmpV.y * .5 + .5) * H;
    if (!L.w){ L.w = L.el.offsetWidth; L.h = L.el.offsetHeight; }
    var r = [x - L.w / 2, y - L.h, x + L.w / 2, y];
    if (r[2] < 0 || r[0] > W || r[3] < 0 || r[1] > H){ hide(L); continue; }
    var hit = false;
    if (L.kind !== 'sea') for (var k = 0; k < placed.length; k++){ var q = placed[k]; if (r[0] < q[2] + 2 && r[2] > q[0] - 2 && r[1] < q[3] + 1 && r[3] > q[1] - 1){ hit = true; break; } }
    if (hit){ hide(L); continue; }
    if (L.kind !== 'sea') placed.push(r);
    L.el.style.transform = 'translate(' + Math.round(r[0]) + 'px,' + Math.round(r[1]) + 'px)';
    if (L.off){ L.el.classList.remove('off'); L.off = false; }
  }
  function hide(L){ if (!L.off){ L.el.classList.add('off'); L.off = true; } }
}

/* ---------- 步道排列 ---------- */
function onLand(x, z){
  if (field(x, z) < -.15) return [x, z];
  for (var r = .05; r < 2; r += .05) for (var a = 0; a < 16; a++){
    var px = x + Math.cos(a / 16 * Math.PI * 2) * r, pz = z + Math.sin(a / 16 * Math.PI * 2) * r;
    if (field(px, pz) < -.18) return [px, pz];
  }
  return [x, z];
}
function layoutSpots(){
  var pos = TF.SPOTS.map(function(p){ return P(p.at[0], p.at[1]); }), used = [], groups = [];
  TF.SPOTS.forEach(function(p, i){
    if (used[i]) return;
    var g = [i]; used[i] = 1;
    for (var k = i + 1; k < pos.length; k++) if (!used[k] && g.some(function(m){ return Math.hypot(pos[m][0] - pos[k][0], pos[m][1] - pos[k][1]) < .7; })){ g.push(k); used[k] = 1; }
    groups.push(g);
  });
  var out = [];
  groups.forEach(function(g){
    if (g.length === 1){ out[g[0]] = onLand(pos[g[0]][0], pos[g[0]][1]); return; }
    var cx = 0, cz = 0; g.forEach(function(m){ cx += pos[m][0]; cz += pos[m][1]; }); cx /= g.length; cz /= g.length;
    var R = .42 + g.length * .07;
    var ang = g.map(function(m){ return {m:m, a:Math.atan2(pos[m][1] - cz, pos[m][0] - cx)}; }).sort(function(p, q){ return p.a - q.a; });
    ang.forEach(function(o, i){
      var a = ang[0].a + i / ang.length * Math.PI * 2;
      out[o.m] = onLand(cx + Math.cos(a) * R, cz + Math.sin(a) * R);
    });
  });
  return out;
}

function buildSpots(){
  var places = layoutSpots();
  TM.SPOTS.forEach(function(p, i){
    var x = places[i][0], z = places[i][1], grp = buildTrail(p, i), K = 1.5, y0 = 1e9, y1 = -1e9;
    for (var a = 0; a < 12; a++) for (var rr = 0; rr <= 1; rr += .5){ var yy = landY(x + Math.cos(a / 12 * 6.28) * HR * K * rr, z + Math.sin(a / 12 * 6.28) * HR * K * rr); y0 = Math.min(y0, yy); y1 = Math.max(y1, yy); }
    var y = Math.max(y0, y1 - .05);
    grp.position.set(x, y, z); grp.scale.setScalar(K);
    if (y - y0 > .01){ var sk = mesh(cyl(HR, HR * 1.04, (y - y0) / K + .02, 28), HILL_C[p.type] || '#8fb27a', 0, -((y - y0) / K + .02) / 2); grp.add(sk); }
    grp.traverse(function(o){ if (o.isMesh){ o.userData.spotId = p.id; pickables.push(o); } });
    scene.add(grp);
    var el = document.createElement('button'); el.type = 'button'; el.className = 'plab'; el.dataset.spot = p.id;
    el.innerHTML = '<i></i><span>' + p.name.replace(/（.*）/, '') + '</span><em class="lv' + p.lv + '">' + TM.LEVELS[p.lv].name + '</em>';
    el.addEventListener('click', function(e){ e.stopPropagation(); if (S.onPickSpot) S.onPickSpot(p.id); });
    SPOT3[p.id] = {id:p.id, idx:i, x:x, y:y, z:z, grp:grp, label:addLabel(el, new T.Vector3(x, y + grp.userData.h * K + .3, z), 3, 'spot')};
  });
}
S.spot3 = function(id){ return SPOT3[id]; };
function applyMonth(){
  TM.STATIONS.forEach(function(st, i){ var q = P(st.at[0], st.at[1]); U.st[i].set(q[0], q[1], st.t[curMonth - 1]); });
  TM.SPOTS.forEach(function(p){
    var S3 = SPOT3[p.id], c = TM.climate(p, curMonth), sc = TM.SCORES[c.score], dim = curLv && p.lv !== curLv;
    S3.label.el.querySelector('i').style.background = sc.c;
    S3.label.el.dataset.score = c.score;
    S3.label.el.classList.toggle('dim', !!dim);
    S3.label.pri = (dim ? 0 : 2) + c.score * .4;
    S3.grp.userData.season.forEach(function(s){ s.g.visible = !!s.months[curMonth]; });
    S3.grp.visible = !dim || p.id === selId;
  });
}

/* ---------- 雲 ---------- */
function cloud(seed){
  var g = new T.Group(), m = new T.MeshToonMaterial({color:'#ffffff', gradientMap:toonGrad, transparent:true, opacity:.95});
  var n = 4 + (seed % 3);
  for (var i = 0; i < n; i++){
    var r = .9 + hash(seed * 7 + i) * .9, s = new T.Mesh(new T.SphereGeometry(r, 12, 9), m);
    s.position.set((i - n / 2) * 1.1 + hash(seed + i) * .6, hash(seed * 3 + i) * .5, (hash(seed * 5 + i) - .5) * 1.4);
    s.scale.y = .62; g.add(s);
  }
  return g;
}

/* ---------- 鏡頭 ---------- */
S.flyTo = function(x, z, dist, polar, dur, y){
  var off = camera.position.clone().sub(controls.target), sph = new T.Spherical().setFromVector3(off);
  var to = new T.Spherical(dist, polar === undefined ? .9 : polar, sph.theta);
  var endT = new T.Vector3(x, y || 0, z), endP = new T.Vector3().setFromSpherical(to).add(endT);
  fly = {t0:clock.elapsedTime, dur:reduce ? .01 : (dur || 1.3), fromT:controls.target.clone(), toT:endT, fromP:camera.position.clone(), toP:endP};
};
function aspectK(){ var a = host.clientWidth / Math.max(1, host.clientHeight); return a < .8 ? 1.45 : 1; }
S.overview = function(){
  var a = host.clientWidth / Math.max(1, host.clientHeight);
  S.flyTo(-6, 0, a < .8 ? 100 : a < 1.2 ? 80 : 66, .6);
};
S.focusSpot = function(id){
  var S3 = SPOT3[id]; if (!S3) return;
  S.flyTo(S3.x, S3.z, (S3.y > .4 ? 5.6 : 5) * aspectK(), .9, 1.3, S3.y * .8);
};
S.focusRegion = function(ids){
  var xs = [], zs = [];
  ids.forEach(function(id){ var S3 = SPOT3[id]; if (S3){ xs.push(S3.x); zs.push(S3.z); } });
  if (!xs.length) return;
  var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), z0 = Math.min.apply(null, zs), z1 = Math.max.apply(null, zs);
  S.flyTo((x0 + x1) / 2, (z0 + z1) / 2, Math.max(9, Math.max(x1 - x0, z1 - z0) * 1.5 + 6) * aspectK(), .8);
};

S.focusSpot = function(id){
  var S3 = SPOT3[id]; if (!S3) return;
  S.flyTo(S3.x, S3.z, 3 * aspectK(), .95, 1.3, S3.y + S3.grp.userData.h * .7);
};
/* ---------- 對外 ---------- */
S.setMonth = function(m){ curMonth = m; if (S.ready) applyMonth(); };
S.setLevel = function(lv){ curLv = lv || 0; if (S.ready) applyMonth(); };
S.selectSpot = function(id){
  if (selId && SPOT3[selId]){ SPOT3[selId].label.el.classList.remove('on'); SPOT3[selId].label.boost = 0; SPOT3[selId].label.w = 0; }
  selId = id || null;
  if (selId && SPOT3[selId]){ SPOT3[selId].label.el.classList.add('on'); SPOT3[selId].label.boost = 10; SPOT3[selId].label.w = 0; }
  if (S.ready) applyMonth();
};
S.setLabels = function(on){ showLabels = !!on; };
S.setReduce = function(on){ reduce = !!on; if (seaMat) seaMat.uniforms.uCalm.value = reduce ? .15 : 1; };
S.setLayer = function(on){ U.layer.value = on ? 1 : 0; };
S.resize = function(){ if (S.ready) resize(); };
S.setHorizon = function(c){ if (seaMat) seaMat.uniforms.uHorizon.value.set(c[0], c[1], c[2]); };

/* ---------- 互動 ---------- */
function pick(ev){
  var r = renderer.domElement.getBoundingClientRect();
  ndc.set((ev.clientX - r.left) / r.width * 2 - 1, -(ev.clientY - r.top) / r.height * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  var hit = raycaster.intersectObjects(pickables, false)[0];
  return hit ? hit.object.userData : null;
}
function bindPointer(){
  var el = renderer.domElement, down = null, q = null, pending = false;
  el.addEventListener('pointerdown', function(e){ down = {x:e.clientX, y:e.clientY}; });
  el.addEventListener('pointerup', function(e){
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
    down = null;
    var u = pick(e); if (u && u.spotId && S.onPickSpot) S.onPickSpot(u.spotId);
  });
  el.addEventListener('pointermove', function(e){
    if (e.pointerType !== 'mouse') return;
    q = e; if (pending) return; pending = true;
    requestAnimationFrame(function(){ pending = false; el.style.cursor = pick(q) ? 'pointer' : ''; });
  });
}

/* ---------- 迴圈 ---------- */
function resize(){
  var w = host.clientWidth, h = host.clientHeight;
  renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h);
  if (w > 760) camera.setViewOffset(w, h, Math.min(190, w * .13), 0, w, h);
  else camera.setViewOffset(w, h, 0, document.body.classList.contains('sheet-min') ? -h * .09 : h * .1, w, h);
  camera.updateProjectionMatrix();
  labels.forEach(function(L){ L.w = 0; });
}
var tq = null;
function animTrail(S3, t){
  var u = S3.grp.userData, c = u.curve, k = reduce ? .25 : 1;
  u.hikers.forEach(function(H){
    var s = (t * H.sp * k + H.off) % 1;
    if (u.shape !== 'loop') s = s < .5 ? s * 2 : 2 - s * 2;     // 原路來回：上山再下山
    var q = c.getPointAt(Math.min(.999, s)); H.o.position.copy(q);
    tq = c.getTangentAt(Math.min(.999, s), tq || new T.Vector3());
    H.o.rotation.y = Math.atan2(tq.x, tq.z) + (u.shape !== 'loop' && (t * H.sp * k + H.off) % 1 >= .5 ? Math.PI : 0);
    H.o.position.y += Math.abs(Math.sin(t * 9 * k + H.off * 10)) * .003;
  });
  if (u.flag) u.flag.rotation.y = Math.sin(t * 3 + S3.idx) * .3;
  if (u.steam) u.steam.userData.puffs.forEach(function(b, j){ var f = (t * .25 * k + j / 4) % 1; b.position.set(Math.sin(f * 5 + j) * .01, f * .16, 0); b.scale.setScalar(.5 + f * 1.4); b.material.opacity = .6 * (1 - f); });
  u.season.forEach(function(sz){
    if (!sz.g.visible) return;
    var d = sz.g.userData;
    if (d.spin) sz.g.rotation.y = t * d.spin * k;
    if (d.fliers) d.fliers.forEach(function(o){ var b = o.userData.orbit, a = t * b.s * k + b.ph; o.position.set(Math.cos(a) * b.r, b.y + Math.sin(a * 2.3) * .015, Math.sin(a) * b.r); o.rotation.y = -a; if (d.flap) o.userData.w.forEach(function(w, wi){ w.rotation.y = (wi ? -1 : 1) * (.3 + Math.abs(Math.sin(t * 14 + b.ph)) * 1.1); }); });
  });
}
function loop(){
  requestAnimationFrame(loop);
  var dt = Math.min(.05, clock.getDelta()), t = clock.elapsedTime;
  U.time.value = t;
  if (fly){
    var k = Math.min(1, (t - fly.t0) / fly.dur), e = ease(k);
    controls.target.lerpVectors(fly.fromT, fly.toT, e); camera.position.lerpVectors(fly.fromP, fly.toP, e);
    if (k >= 1) fly = null;
  }
  controls.update();
  TM.SPOTS.forEach(function(p){ var S3 = SPOT3[p.id]; if (S3.grp.visible) animTrail(S3, t); });
  clouds.forEach(function(C){ C.g.position.x += dt * C.v * (reduce ? .3 : 1); if (C.g.position.x > EXT.x1 + 20) C.g.position.x = EXT.x0 - 20; });
  renderer.render(scene, camera);
  layoutLabels();
}

/* ---------- 啟動 ---------- */
S.init = function(opts){
  host = opts.host; labelRoot = opts.labels;
  if (opts.reduce !== undefined) reduce = opts.reduce;
  if (opts.month) curMonth = opts.month;
  if (opts.level) curLv = opts.level;
  if (opts.layer !== undefined) U.layer.value = opts.layer ? 1 : 0;
  return Promise.all([import('three'), import('three/addons/controls/OrbitControls.js')]).then(function(mods){
    T = mods[0]; Orbit = mods[1].OrbitControls; tmpV = new T.Vector3();
    clock = new T.Clock();
    U.st = TM.STATIONS.map(function(){ return new T.Vector3(); });
    LANDC = {under:col('#b5dccb'), sand:col('#f1e6c4'), plain:col('#c3dd9a'), grass:col('#a2cc7c'), forest:col('#7fb174'), deep:col('#679b6c'), rock:col('#aeb09c'), peak:col('#dcdccd')};
    renderer = new T.WebGLRenderer({antialias:true, alpha:true});
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    host.appendChild(renderer.domElement);
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(42, 1, .03, 900);
    camera.position.set(-6, 44, 34);
    controls = new Orbit(camera, renderer.domElement);
    controls.target.set(-6, 0, -3);
    controls.enableDamping = true; controls.dampingFactor = .08;
    controls.maxPolarAngle = 1.3; controls.minDistance = 1; controls.maxDistance = 140;
    controls.screenSpacePanning = false; controls.zoomSpeed = .9;
    controls.addEventListener('start', function(){ fly = null; });
    raycaster = new T.Raycaster(); ndc = new T.Vector2();
    toonGrad = new T.DataTexture(new Uint8Array([140, 205, 255]), 3, 1, T.RedFormat);
    toonGrad.minFilter = toonGrad.magFilter = T.NearestFilter; toonGrad.needsUpdate = true;
    landMat = paperPatch(new T.MeshToonMaterial({vertexColors:true, gradientMap:toonGrad}));
    scene.add(new T.HemisphereLight('#fffaf0', '#b9d9a0', 1.6));
    var sun = new T.DirectionalLight('#fff4e0', 2.2); sun.position.set(-20, 40, 18); scene.add(sun);
    scene.add(new T.AmbientLight('#ffffff', .4));

    buildPolys(); prepRidges();
    var tex = buildField();
    buildSea(tex);
    ISL.forEach(buildLand);
    buildSpots();

    ISL.forEach(function(I){
      if (!I.name) return;
      var el = document.createElement('div'); el.className = I.main ? 'ilab main' : 'ilab'; el.textContent = I.name;
      var at = I.main ? new T.Vector3(1.5, 2.6, -2) : new T.Vector3(I.c[0], .5, I.c[1] - .2);
      addLabel(el, at, I.main ? 5 : 2, 'isle');
    });
    TM.PEAKS.forEach(function(pk){
      var q = P(pk.at[0], pk.at[1]), el = document.createElement('div'); el.className = 'pk';
      el.textContent = '▲ ' + pk.name + ' ' + pk.m.toLocaleString() + 'm';
      addLabel(el, new T.Vector3(q[0], landY(q[0], q[1]) + .25, q[1]), 1, 'peak');
    });
    [['台灣海峽', 119.6, 24.25], ['太平洋', 122.6, 23.3], ['巴士海峽', 120.6, 21.3]].forEach(function(s){
      var q = P(s[1], s[2]), el = document.createElement('div'); el.className = 'sealab'; el.textContent = s[0];
      addLabel(el, new T.Vector3(q[0], .1, q[1]), 0, 'sea');
    });
    for (var i = 0; i < 6; i++){
      var c = cloud(i + 1); c.position.set(EXT.x0 + hash(i * 3.3) * (EXT.x1 - EXT.x0 + 20), 13 + hash(i * 1.9) * 3, EXT.z0 + hash(i * 4.7) * (EXT.z1 - EXT.z0));
      c.scale.setScalar(.6 + hash(i * 2.2) * .5); scene.add(c); clouds.push({g:c, v:.25 + hash(i) * .3});
    }

    bindPointer();
    window.addEventListener('resize', resize); resize();
    if (window.ResizeObserver) new ResizeObserver(resize).observe(host);
    S.ready = true;
    applyMonth();
    S.overview(); fly.dur = .01;
    loop();
  });
};
S.stats = function(){
  var vis = 0; TM.SPOTS.forEach(function(p){ SPOT3[p.id].grp.userData.season.forEach(function(s){ if (s.g.visible) vis++; }); });
  return {spots:Object.keys(SPOT3).length, islands:ISL.length, labels:labels.length, visibleLabels:labels.filter(function(L){ return !L.off; }).length,
    month:curMonth, level:curLv, seasonal:vis, layer:U.layer.value};
};
})();
