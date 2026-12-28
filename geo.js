/* Geometría de los módulos. Unidades: mm. X derecha, Y hacia atrás, Z arriba.
   Cada pieza es una suma de sólidos cerrados; el laminador los une. */
(function (root) {
  const T = root.THREE, PI = Math.PI;
  const STD = { t: 8, chan: 3.2, peg: 7, pegHole: 7.6, pegH: 2.6, pegIn: 8, wall: 3, gap: 0.5 };

  function rngOf(seed) {
    let a = (Math.imul(seed + 1, 2654435761) >>> 0) || 1;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  /* ---------- constructor de mallas ---------- */
  class Build {
    constructor() { this.g = {}; this.solids = []; }
    add(k, geo, m) {
      if (m) geo.applyMatrix4(m);
      const p = (geo.index ? geo.toNonIndexed() : geo).attributes.position.array;
      let vol = 0, area = 0;
      for (let i = 0; i < p.length; i += 9) {
        const [ax, ay, az, bx, by, bz, cx, cy, cz] = p.subarray ? p.subarray(i, i + 9) : p.slice(i, i + 9);
        const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        vol += (ax * nx + ay * ny + az * nz) / 6; area += Math.hypot(nx, ny, nz) / 2;
      }
      const out = this.g[k] || (this.g[k] = []), flip = vol < 0;
      for (let i = 0; i < p.length; i += 9) {
        const o = flip ? [0, 6, 3] : [0, 3, 6];
        for (const j of o) out.push(p[i + j], p[i + j + 1], p[i + j + 2]);
      }
      this.solids.push({ k, vol: Math.abs(vol), area });
      return this;
    }
    box(k, x, y, z, w, d, h, rz) { const g = new T.BoxGeometry(w, d, h); g.translate(0, 0, h / 2); if (rz) g.rotateZ(rz); g.translate(x, y, z); return this.add(k, g); }
    cyl(k, x, y, z, r, h, seg = 20, r2 = r, rz = 0) { const g = new T.CylinderGeometry(r2, r, h, seg); g.rotateX(PI / 2); g.rotateZ(rz); g.translate(x, y, z + h / 2); return this.add(k, g); }
    /* cilindro acostado, eje según el ángulo a en planta */
    log(k, x, y, z, r, len, a = 0, seg = 10) { const g = new T.CylinderGeometry(r, r, len, seg); g.rotateZ(PI / 2); g.rotateZ(a); g.translate(x, y, z); return this.add(k, g); }
    lathe(k, x, y, z, prof, seg = 16, jit) {
      const g = new T.LatheGeometry(prof.map(p => new T.Vector2(p[0], p[1])), seg); g.rotateX(PI / 2);
      if (jit) { const q = g.attributes.position, n = prof.length, js = Array.from({ length: seg }, (_, i) => jit(i)); for (let i = 0; i <= seg; i++) { const s = 1 + (js[i % seg] - .5) * .28; for (let j = 0; j < n; j++) { const v = i * n + j; q.setX(v, q.getX(v) * s); q.setY(v, q.getY(v) * s); } } }
      g.translate(x, y, z); return this.add(k, g);
    }
    /* contorno en planta, extruido hacia arriba */
    plan(k, pts, holes, z, h) { return this.add(k, new T.ExtrudeGeometry(shape(pts, holes), { depth: h, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, z)); }
    /* contorno de frente (x,z), con el lomo en yBack */
    wall(k, pts, holes, yBack, th, dx = 0) { const g = new T.ExtrudeGeometry(shape(pts, holes), { depth: th, bevelEnabled: false, curveSegments: 10 }); g.rotateX(PI / 2); g.translate(dx, yBack, 0); return this.add(k, g); }
    /* contorno de perfil (y,z), extruido en x y centrado */
    prof(k, pts, x, len) { const g = new T.ExtrudeGeometry(shape(pts), { depth: len, bevelEnabled: false }); g.applyMatrix4(new T.Matrix4().set(0, 0, 1, x - len / 2, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1)); return this.add(k, g); }
    rock(k, x, y, z, r, rng, flat = .8) {
      const g = new T.IcosahedronGeometry(r, r > 9 ? 1 : 0), q = g.attributes.position, seen = {};
      for (let i = 0; i < q.count; i++) { const key = [q.getX(i), q.getY(i), q.getZ(i)].map(v => v.toFixed(2)).join(); const s = seen[key] || (seen[key] = .8 + rng() * .4); q.setXYZ(i, q.getX(i) * s, q.getY(i) * s, Math.max(q.getZ(i) * s * flat, -.9)); }
      g.translate(x, y, z); return this.add(k, g);
    }
    /* capa de celdas: rectángulo menos rectángulos, sin booleanas */
    layer(k, X, Y, cuts, z0, z1) {
      const uniq = a => [...new Set(a.map(v => +v.toFixed(3)))].sort((p, q) => p - q), cl = (v, m) => Math.max(-m, Math.min(m, v));
      const xs = uniq([-X, X, ...cuts.flatMap(c => [cl(c[0], X), cl(c[2], X)])]), ys = uniq([-Y, Y, ...cuts.flatMap(c => [cl(c[1], Y), cl(c[3], Y)])]);
      const nx = xs.length - 1, ny = ys.length - 1, on = (i, j) => { if (i < 0 || j < 0 || i >= nx || j >= ny) return false; const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2; return !cuts.some(c => x > c[0] && x < c[2] && y > c[1] && y < c[3]); };
      const v = [], q = (a, b, c, d) => v.push(...a, ...b, ...c, ...a, ...c, ...d);
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if (on(i, j)) {
        const a = xs[i], b = xs[i + 1], c = ys[j], d = ys[j + 1];
        q([a, c, z1], [b, c, z1], [b, d, z1], [a, d, z1]); q([a, c, z0], [a, d, z0], [b, d, z0], [b, c, z0]);
        if (!on(i, j - 1)) q([a, c, z0], [b, c, z0], [b, c, z1], [a, c, z1]);
        if (!on(i, j + 1)) q([b, d, z0], [a, d, z0], [a, d, z1], [b, d, z1]);
        if (!on(i - 1, j)) q([a, d, z0], [a, c, z0], [a, c, z1], [a, d, z1]);
        if (!on(i + 1, j)) q([b, c, z0], [b, d, z0], [b, d, z1], [b, c, z1]);
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); return this.add(k, g);
    }
    text(k, str, size, depth, maxW, m) {
      if (!Build.font || !str.trim()) return this;
      const known = [...str].map(ch => Build.font.data.glyphs[ch] ? ch : ch.normalize('NFD')[0]).join('');
      const g = new T.ExtrudeGeometry(Build.font.generateShapes(known, size), { depth, bevelEnabled: false, curveSegments: 3 });
      if (!g.attributes.position.count) return this;
      g.computeBoundingBox(); const b = g.boundingBox, w = b.max.x - b.min.x, s = Math.min(1, maxW / w);
      g.translate(-(b.min.x + b.max.x) / 2, -size * .36, 0); g.scale(s, s, 1); return this.add(k, g, m);
    }
    merge(o, mat) { for (const k in o.g) { const q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute(o.g[k], 3)); this.add(k, q, mat); } return this; }
    grams(dens = 1.24, fill = .15) { return this.solids.reduce((a, s) => { const sh = Math.min(s.vol, s.area * .8); return a + sh + (s.vol - sh) * fill; }, 0) * dens / 1000; }
    bounds() { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const k in this.g) { const p = this.g[k]; for (let i = 0; i < p.length; i += 3) for (let j = 0; j < 3; j++) { b[j] = Math.min(b[j], p[i + j]); b[j + 3] = Math.max(b[j + 3], p[i + j]); } } return b; }
  }
  function shape(pts, holes) {
    const V = a => a.map(p => new T.Vector2(p[0], p[1])), s = new T.Shape(V(pts));
    (holes || []).forEach((h, k) => s.holes.push(new T.Path(V(h.map((p, i) => [p[0] + .004 * Math.sin(i * 2.3 + k), p[1] + .004 * Math.cos(i * 1.7 + k * 2)]))))); return s;
  }
  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const circ = (x, y, r, n = 20, a0 = 0) => Array.from({ length: n }, (_, i) => [x + r * Math.cos(a0 + i / n * 2 * PI), y + r * Math.sin(a0 + i / n * 2 * PI)]);
  const arch = (x, z0, w, h, n = 14) => { const r = w / 2, o = [[x - r, z0], [x + r, z0]]; for (let i = 0; i <= n; i++) o.push([x + r * Math.cos(i / n * PI), z0 + h - r + r * Math.sin(i / n * PI)]); return o; };

  /* ---------- piezas repetidas, todas sin soportes (45° o más) ---------- */
  function pine(c, x, y, h) { const r = h * .24, s = c.rng() * 6; c.m.lathe('veg', x, y, c.z, [[0, 0], [2.2, 0], [2.2, h * .1], [r, h * .1 + r - 2.2], [r * .52, h * .52], [r * .74, h * .52 + r * .22], [r * .3, h * .76], [r * .46, h * .76 + r * .16], [0, h]], 8, i => ((i * 7 + s) % 3) / 3); }
  function tree(c, x, y, h) { const r = h * .27; c.m.lathe('veg', x, y, c.z, [[0, 0], [2.4, 0], [2.4, h * .3], [r, h * .3 + r - 2.4], [r * 1.02, h * .72], [r * .62, h * .92], [0, h]], 9, () => c.rng()); }
  function cypress(c, x, y, h) { c.m.lathe('veg', x, y, c.z, [[0, 0], [2, 0], [2, 3], [h * .12, 3 + h * .11], [h * .11, h * .5], [0, h]], 9); }
  function bush(c, x, y, r) { c.m.rock('veg', x, y, c.z, r, c.rng, 1); }
  function palm(c, x, y, h) {
    c.m.cyl('acc', x, y, c.z, 3, h * .72, 9, 2);
    const top = c.z + h * .7, L = Math.min(h * .3, c.hw - 1.2 - Math.abs(x), c.hd - 1.2 - y), a0 = c.rng() * PI;
    for (let i = 0; i < 7; i++) { const g = new T.ExtrudeGeometry(shape([[-1, -2], [1.5, -2], [L * .8, L * .72], [L, L * .92], [L * .74, L * .98], [L * .3, L * .62], [-1, 4]]), { depth: 1.8, bevelEnabled: false }); g.translate(0, 0, -.9); g.rotateX(PI / 2); g.rotateZ(a0 + i / 7 * 2 * PI); g.translate(x, y, top); c.m.add('veg', g); }
  }
  /* farol: con luz es hueco (Ø3,2) y el LED de 3 mm queda arriba, como globo */
  function lamp(c, x, y, h, col = '#ffd9a0') {
    const q = s => circ(x, y, s, 8, PI / 8), hole = c.light ? [circ(x, y, 1.6, 12)] : [], tube = (k, s, z, H) => c.m.plan(k, q(s), hole, c.z + z, H);
    if (c.light) c.led(x, y, 3.2, c.z + h + 3, col);
    tube('base', 5, -.2, 1.8); tube('base', 4.2, 1.4, 1.2); tube('base', 3.5, 2.4, 3.4); tube('base', 4, 5.6, .8); tube('base', 2.7, 6.2, h - 6.2); tube('base', 3.3, h * .62, 1);
    for (let i = 0; i < 4; i++) tube(i === 3 ? 'acc' : 'base', 3.1 + i * .45, h - 1.9 + i * .45, .5 + (i === 3 ? .5 : 0));
    if (!c.light) c.m.lathe('det', x, y, c.z + h - .2, [[0, 0], [3, 0], [3.6, 1.6], [3.2, 3.8], [1.4, 5.4], [0, 6]], 10);
  }
  /* luz de piso: agujero Ø5,2 para un LED de 5 mm metido desde abajo */
  function up(c, x, y, col = '#ffc36b') { if (c.light) c.led(x, y, 5.2, c.z + 3, col); }
  function tyres(c, x, y, n) { const p = [[0, 0]]; for (let i = 0; i < n; i++) p.push([4.6, i * 4], [5.6, i * 4 + 1], [5.6, i * 4 + 3], [4.6, i * 4 + 4]); p.push([2.6, n * 4], [2.6, n * 4 - 1.4], [0, n * 4 - 1.4]); c.m.lathe('base', x, y, c.z, p, 14); }
  function cone(c, x, y) { c.m.box('acc', x, y, c.z, 6, 6, 1.4); c.m.cyl('acc', x, y, c.z, 2.3, 8, 10, .6); }
  function fire(c, x, y) { for (let i = 0; i < 7; i++) { const a = i / 7 * 2 * PI; c.m.rock('det', x + 7.4 * Math.cos(a), y + 7.4 * Math.sin(a), c.z, 2.5, c.rng, 1); } if (c.light) up(c, x, y, '#ff8a3c'); else c.m.cyl('acc', x, y, c.z, 3.4, 7, 5, .5); }
  function scatter(c, n, r0, r1, fn) { for (let i = 0; i < n; i++) for (let k = 0; k < 24; k++) { const r = r0 + c.rng() * (r1 - r0), x = (c.rng() * 2 - 1) * (c.hw - r - 1.5), y = c.f + r + 1 + c.rng() * (c.b - c.f - 2 * r - 3); if (c.free(x, y, r)) { fn(x, y, r); c.used.push([x, y, r]); break; } } }
  /* rectángulo rodeando el auto, girado con él */
  function around(c, k, off, end, w, h) { const { L, W, ang } = c.car, cs = Math.cos(ang), sn = Math.sin(ang), lx = L / 2 + end, ly = W / 2 + off; const put = (u, v, a, b) => { for (let s = 1; s > .5; s -= .04) { const X = c.cx + u * cs * s - v * sn * s, Y = c.cy + u * sn * s + v * cs * s; const ex = (Math.abs(cs) * a + Math.abs(sn) * b) / 2, ey = (Math.abs(sn) * a + Math.abs(cs) * b) / 2; if (Math.abs(X) + ex < c.hw && Y - ey > c.f - 1 && Y + ey < c.hd) { c.m.box(k, X, Y, c.z, a, b, h, ang); return; } } }; put(0, ly, 2 * lx, w); put(0, -ly, 2 * lx, w); return { lx, ly, put }; }

  /* las escenas y las piezas detalladas están en scenes.js */
  const S = {};

  /* ---------- pose de acción, sin tornillos ----------
     Columna -> articulación con dos pernos en cruz -> pieza que lleva el auto. Unión estriada, como un engranaje: el aro
     tiene 18 muescas (una cada 20 grados) y el perno tres dientes por lado. Para cambiar el ángulo se saca, se gira y se
     vuelve a calzar; puesto, no puede girar. El perno es apenas cónico y tiene un corte fino: eso lo deja ajustado.
     Origen en el eje de la columna; off es lo que se corre el auto a lo ancho para quedar centrado. */
  const PZ = { ri: 3, ro: 4.5, n: 18, tooth: .42, slit: .4, flat: 2.1, t: 4.5, arm: 2.25, off: 7.1, side: 16.4, plate: 2.4, under: 8.8, stack: 11.2 };
  const both = h => [...h, ...h.slice(0, -1).reverse().map(p => [-p[0], p[1]])];
  const slabU = (m, k, pts, v0, v1, holes) => m.add(k, new T.ExtrudeGeometry(shape(pts, holes), { depth: v1 - v0, bevelEnabled: false }).rotateX(PI / 2).translate(0, v1, 0));
  const slabV = (m, k, pts, u0, u1, holes) => m.add(k, new T.ExtrudeGeometry(shape(pts, holes), { depth: u1 - u0, bevelEnabled: false }).applyMatrix4(new T.Matrix4().set(0, 0, 1, u0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1)));
  /* mitad derecha del contorno del aro cerrado, desde el cuello hasta arriba */
  const ringHalf = (z, arm) => { const o = [], a0 = -Math.acos(arm / PZ.ro); for (let i = 0; i <= 18; i++) { const a = a0 + (PI / 2 - a0) * i / 18; o.push([i === 18 ? 0 : PZ.ro * Math.cos(a), z + PZ.ro * Math.sin(a)]); } return o; };
  /* el agujero se abre en las dos caras: guía el perno, deja pasar los dientes y perdona la primera capa aplastada */
  const notched = z => { const o = [], R = PZ.ri, D = PZ.tooth + .08, at = (a, q) => o.push([q * Math.cos(a), z + q * Math.sin(a)]); for (let i = 0; i < PZ.n; i++) { const a = i / PZ.n * 2 * PI; at(a - .3 / R, R); at(a - .17 / (R + D), R + D); at(a + .17 / (R + D), R + D); at(a + .3 / R, R); at(a + PI / PZ.n, R); } return o; };
  const holed = (slab, m, k, pts, z, a, b) => { const e = .5; for (const [r, p, q] of [[PZ.ri + .6, a, a + e], [PZ.ri, a + e - .03, b - e + .03], [PZ.ri + .6, b - e, b]]) slab(m, k, pts, p, q, [r === PZ.ri ? notched(z) : circ(0, z, r, 48)]); };
  /* columna plana de 4,5 mm: se afina a 4,5 arriba y se ensancha apenas abajo en las más altas. La espiga partida aprieta en el zócalo */
  function post(k, h, stack = PZ.stack) {
    const m = new Build(), A = h - stack, g = .8, top = PZ.arm, low = Math.min(3.2, top + Math.max(0, A - 25) * .0125), neck = A - PZ.ro - 1.2;
    const foot = [[2.8, .1], [3.2, .7], [3.2, 1.4], [3.45, 2.5], [3.45, 3.8], [3.2, 5], [3.2, 9], [low, Math.min(10.4, neck - .3)], [top, neck]], slit = [];
    for (let i = 0; i <= 8; i++) slit.push([-g * Math.cos(i / 8 * PI), 7.4 + g * Math.sin(i / 8 * PI)]);
    holed(slabU, m, k, [[g, .1], ...both([...foot, ...ringHalf(A, top)]), [-g, .1], ...slit], A, -PZ.t / 2, PZ.t / 2); return m;
  }
  /* zócalo que va impreso en el módulo; 0,15 mm de juego por lado y chaflán de entrada */
  function socket(k) { const m = new Build(), i = [3.35, 2.4], w = 1.6, o = rect(-i[0] - w, -i[1] - w, i[0] + w, i[1] + w); m.plan(k, o, [rect(-i[0], -i[1], i[0], i[1])], -.3, 5.5); m.plan(k, o, [rect(-i[0] - .4, -i[1] - .4, i[0] + .4, i[1] + .4)], 5.15, .85); return m; }
  /* sólido que pasa por varias secciones iguales a lo largo de un eje */
  function loft(m, k, secs) {
    const v = [], n = secs[0].length, tri = (...p) => p.forEach(q => v.push(...q)), cap = (s, f) => { for (let i = 1; i < n - 1; i++) f ? tri(s[0], s[i + 1], s[i]) : tri(s[0], s[i], s[i + 1]); };
    for (let s = 0; s < secs.length - 1; s++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = secs[s], b = secs[s + 1]; tri(a[i], a[j], b[j]); tri(a[i], b[j], b[i]); } cap(secs[0], true); cap(secs[secs.length - 1], false);
    const q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute(v, 3)); m.add(k, q);
  }
  /* articulación: un taco con un perno a lo ancho (cabeceo) y otro a lo largo (rolido), todo plano para imprimirlo acostado */
  function knuckle(k, fit = 0) {
    const m = new Build(), F = PZ.flat, G0 = PZ.slit, O = PZ.off, a = PZ.t / 2, x0 = PZ.side / 2 - PZ.t, y0 = a + .15, root = x0 - .15;
    m.plan(k, [[-3.6, y0 + .8], [-2.8, y0], [-G0, y0], [-G0, 5], [G0, 5], [G0, y0], [root, y0], [root, O - G0], [-1, O - G0], [-1, O + G0], [root, O + G0], [root, O + 3.5], [-2.8, O + 3.5], [-3.6, O + 2.7]], [], -F, 2 * F);
    /* s = distancia desde el centro del aro hacia la punta */
    const peg = (map, back) => { for (const q of [1, -1]) { const sec = (s, R, h) => { const t0 = Math.asin(F / R), d = 2 * PI / PZ.n, A = [[-t0, 0]], o = [[G0, -F]];
      for (const c of [-d, 0, d]) A.push([c - .285 / PZ.ri, 0], [c - .145 / (PZ.ri + .4), h], [c + .145 / (PZ.ri + .4), h], [c + .285 / PZ.ri, 0], ...(c < d ? [[c + d / 2, 0]] : [])); A.push([t0, 0]);
      A.forEach(([t, e], i) => o.push([(R + e) * Math.cos(t), i === 0 ? -F : i === A.length - 1 ? F : (R + e) * Math.sin(t)])); o.push([G0, F]); const p = o.map(([u, z]) => map(s, u * q, z)); return q > 0 ? p : p.reverse(); }, r = PZ.ri + fit, h = PZ.tooth;
      loft(m, k, [[-back - 1.2, r + .11, .02], [-back + .02, r + .11, .02], [-back + .06, r + .11, h], [a - .1, r - .01, h], [a + .5, r - .5, h - .1]].map(c => sec(...c))); } };
    peg((s, u, z) => [u, -s, z], y0); peg((s, u, z) => [x0 + a + s, O + u, z], x0 + a - root); return m;
  }
  /* aro que recibe el perno de rolido, con su cuello; queda al ras del borde para imprimir la pieza parada */
  const hanger = (m, k) => { const s = PZ.side / 2, p = [...both(ringHalf(0, 2.4)), [-2.4, -PZ.under - .3], [2.4, -PZ.under - .3]].map(q => [q[0], -q[1]]).reverse(); holed(slabV, m, k, p, 0, s - PZ.t, s); };
  /* plataforma: origen en el eje de rolido */
  function platform(k) { const m = new Build(), s = PZ.side / 2; hanger(m, k); slabV(m, k, rect(-9.5, PZ.under, 9.5, PZ.stack), -s, s - .01); return m; }
  /* ---------- montaje con el tornillo que trae el auto ----------
     Canal largo que entra entre las ruedas, con una ranura para poner el tornillo donde lo tenga cada auto.
     El canal es cola de milano: ahí corre el patín que lleva el aro, así se busca el punto de equilibrio.
     skin es lo que aprieta el tornillo; los suplementos completan el espesor de la base original.
     Cotas en z desde el eje de rolido, como en platform(). */
  const SM = { L: 54, half: 7.3, skin: 1.4, deep: 2.8, root: 5, mouth: 3.7, slotL: 24, slotR: 1.6, lip: 10.3, c: .12, shims: [.6, 1, 2] };
  SM.stack = SM.lip + SM.deep + SM.skin;
  function screwPlate(k) {
    const m = new Build(), z = SM.lip, h = SM.L / 2, r = SM.slotR, e = SM.slotL - r, hole = []; for (let i = 0; i <= 12; i++) hole.push([e + r * Math.cos(-PI / 2 + i / 12 * PI), r * Math.sin(-PI / 2 + i / 12 * PI)]); for (let i = 0; i <= 12; i++) hole.push([-e + r * Math.cos(PI / 2 + i / 12 * PI), r * Math.sin(PI / 2 + i / 12 * PI)]);
    m.plan(k, rect(-h, -SM.half, h, SM.half), [hole], z + SM.deep, SM.skin);
    for (const s of [1, -1]) { const p = [[SM.mouth, z], [SM.half - .01, z], [SM.half - .01, z + SM.deep + .3], [SM.root - .14, z + SM.deep + .3], [SM.root, z + SM.deep]].map(q => [q[0] * s, q[1]]); slabV(m, k, s > 0 ? p : p.reverse(), -h + .01, h - .01); } return m;
  }
  function cradle(k, fit = 0) {
    const m = new Build(), s = PZ.side / 2, b = s - 12, z = SM.lip, c = SM.c, top = z + SM.deep - .25, rd = z + SM.deep + .2 + fit, hw = w => SM.mouth - c + (SM.root - SM.mouth) * (w - z) / SM.deep;
    hanger(m, k);
    slabV(m, k, [[-2.6, PZ.under], [2.6, PZ.under], [4.8, z - .1], [-4.8, z - .1]], b, s - .02);
    const half = r => [[hw(z), z - .4], [hw(z), z], [hw(top), top], ...(r ? [[4.2, top], [3.8, rd], [3.4, rd], [3, top]] : [])], prof = r => { const p = half(r); return [...p, ...p.slice().reverse().map(q => [-q[0], q[1]])]; };
    slabV(m, k, prof(false), b + .01, b + 2.3); slabV(m, k, prof(true), b + 2, s - .01); return m;
  }
  /* suplemento: va bajo la cabeza del tornillo, adentro del canal */
  function shim(k, th, d) { const m = new Build(), a = 3.3, b = 4.4, r = 1; m.plan(k, [[-b + r, -a], [b - r, -a], [b, -a + r], [b, a - r], [b - r, a], [-b + r, a], [-b, a - r], [-b, -a + r]], [circ(0, 0, d / 2 + .2, 24)], 0, th); return m; }
  /* pie independiente: el mismo zócalo del módulo sobre una base que crece con la altura. z = 0 es la cama */
  const FT = { th: 4 }, footSize = h => [64 + Math.max(0, h - 45) * .4, 50 + Math.max(0, h - 45) * .4];
  function foot(k, h) {
    const m = new Build(), [L, W] = footSize(h), oct = (i, c = 9) => { const a = L / 2 - i, b = W / 2 - i, r = c - i * .6; return [[-a + r, -b], [a - r, -b], [a, -b + r], [a, b - r], [a - r, b], [-a + r, b], [-a, b - r], [-a, -b + r]]; };
    const lo = oct(0), up = oct(1.4), q = new T.BufferGeometry(), v = [], n = lo.length, tri = (...p) => p.forEach(x => v.push(...x)), at = (p, z) => [p[0], p[1], z];
    m.plan(k, lo, [], 0, FT.th - 1.4); for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(at(lo[i], FT.th - 1.6), at(lo[j], FT.th - 1.6), at(up[j], FT.th)); tri(at(lo[i], FT.th - 1.6), at(up[j], FT.th), at(up[i], FT.th)); if (i && i < n - 1) { tri(at(up[0], FT.th), at(up[i], FT.th), at(up[i + 1], FT.th)); tri(at(lo[0], FT.th - 1.6), at(lo[i + 1], FT.th - 1.6), at(lo[i], FT.th - 1.6)); } }
    q.setAttribute('position', new T.Float32BufferAttribute(v.flat(), 3)); m.add(k, q); m.merge(socket(k), new T.Matrix4().makeTranslation(0, -PZ.off, FT.th)); return m;
  }
  const stackOf = mount => mount === 'screw' ? SM.stack : PZ.stack;
  /* ejes del auto en el módulo: la columna va corrida para que el auto quede centrado */
  const poseAt = (p, ang, z) => new T.Matrix4().makeRotationZ(ang).setPosition(p[0] + PZ.off * Math.sin(ang), p[1] - PZ.off * Math.cos(ang), z);
  /* piezas sueltas acomodadas en la cama como se imprimen */
  function poseKit(heights, bed = 200, fit = 0, o = {}) {
    const m = new Build(), M = () => new T.Matrix4(), s = PZ.side / 2, sc = o.mount === 'screw', side = M().set(0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, s, 0, 0, 0, 1); let x = 0, y = 0, row = 0;
    const lay = (b, mat = M()) => { const q = new Build().merge(b, mat), B = q.bounds(), w = B[3] - B[0], d = B[4] - B[1]; if (x && x + w > bed) { x = 0; y += row + 4; row = 0; } m.merge(q, M().makeTranslation(x - B[0], y - B[1], -B[2])); x += w + 4; row = Math.max(row, d); };
    const joint = o.only === 'joint'; if (o.foot && !joint) for (const h of heights) lay(foot('base', h));
    for (const h of heights) lay(post('base', h, stackOf(o.mount)), M().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, PZ.t / 2, 0, 0, 0, 1));
    for (const h of heights) { lay(sc ? cradle('base', fit) : platform('base'), side); lay(knuckle('base', fit)); }
    if (sc && !joint) for (const h of heights) { lay(screwPlate('base'), M().makeRotationX(PI)); for (let i = 0; i < 2; i++) for (const t of SM.shims) lay(shim('base', t, o.screw || 2)); }
    return m;
  }

  /* 1 a 4 autos en paralelo; el grupo gira junto */
  function group(cars) { const gap = cars.length > 3 ? 1.4 : cars.length > 2 ? 4 : 8, W = cars.reduce((a, k) => a + k.W, 0) + gap * (cars.length - 1), vs = []; let v = -W / 2; for (const k of cars) { vs.push(v + k.W / 2); v += k.W + gap; } return { W, vs, L: Math.max(...cars.map(k => k.L)), H: Math.max(...cars.map(k => k.H)) }; }

  /* escena descripta en JSON por un modelo de IA: se recorta a la placa,
     cada pieza se apoya en algo y se omite la que pisa a los autos. */
  const num = (v, a, b, d) => { v = v === null || v === '' ? NaN : Number(v); return Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d; };
  const COL = ['base', 'det', 'acc', 'veg'];
  /* medidas que el modelo puede pedir para cada pieza de catálogo: [mín, máx] de alto y de ancho */
  const LIM = { pine: [12, 66], tree: [12, 52], cypress: [12, 60], palm: [18, 66], bush: [3, 12], grass: [2.4, 6], rocks: [2, 12], cactus: [10, 38], agave: [4, 10], stump: [4, 9], logs: [12, 12, 14, 60], crag: [12, 78, 12, 80], hill: [3, 34, 16, 126], peaks: [20, 78, 40, 126], stonearch: [22, 60, 34, 100], hydrant: [11, 11], bin: [10, 10], bench: [9, 9], cone: [8, 8], bollard: [8, 14], barrier: [12, 12, 14, 124], guard: [11, 11, 20, 126], fence: [13, 13, 10, 126], sign: [26, 76, 22, 70], billboard: [30, 76, 34, 124], pump: [25, 25], vending: [27, 27], booth: [33, 33], planter: [11, 11, 10, 60], parasol: [22, 36], barrel: [14, 14], crate: [6, 16], pallet: [12, 12], tyres: [4, 20], toolchest: [19, 19], shelf: [20, 60, 18, 90], workbench: [17, 17, 28, 124], container: [15, 20, 28, 80], fountain: [24, 24], windpump: [34, 78], watertower: [46, 78], barn: [28, 64], cabin: [26, 50], tent: [12, 24], kiosk: [26, 38], facade: [16, 76, 26, 126], techwall: [34, 76, 70, 126], pegboard: [26, 26, 24, 110] };
  const TEXTY = ['sign', 'billboard', 'kiosk', 'facade', 'container', 'watertower'], ONEOF = { style: ['brick', 'stone', 'wood', 'metal', 'concrete', 'plaster', 'picket', 'rail'], roof: ['parapet', 'flat', 'tile', 'gable'] };
  function specScene(sp) {
    return { n: sp.name, d: sp.desc, top: COL.includes(sp.top) ? sp.top : 'acc', go(c) {
      const K = c.hw / 64.75, Kz = c.alto / 70, tops = [], P = root.Geo.P, FL = root.Geo.FL, kit = root.Geo.kit, log = []; let skipped = 0; const skip = (p, why) => { skipped++; log.push(`${p.k} at x ${p.x ?? 0}, y ${p.y ?? 0}: ${why}`); };
      const hitCar = (x0, y0, x1, y1) => { for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) if (!c.clear(x0 + (x1 - x0) * i / 6, y0 + (y1 - y0) * j / 6)) return true; return false; };
      const rest = (x0, y0, x1, y1, z) => { if (z < .6) return 0; let best = 0; for (const q of tops) if (q[0] < x1 - .3 && q[2] > x0 + .3 && q[1] < y1 - .3 && q[3] > y0 + .3 && q[4] <= z + 1.5) best = Math.max(best, q[4]); return Math.min(z, best); };
      const parts = (Array.isArray(sp.parts) ? sp.parts : []).filter(p => p && typeof p === 'object').slice(0, 160), floors = ['road', 'cobble', 'planks', 'slabs', 'checker', 'hex', 'patches', 'tracks', 'dashes'];
      /* las luces primero, para que el piso las esquive */
      for (const p of parts) if (p.k === 'light') { const x = num(p.x, -58, 58, 0) * K, y = num(p.y, -44, 54, 40) * K; if (c.clear(x, y)) up(c, x, y, /^#[0-9a-f]{6}$/i.test(p.col) ? p.col : undefined); }
      for (const p of parts) {
        const k = COL.includes(p.c) ? p.c : 'det', lim = c.hw - .9, back = c.hd - 1;
        if (p.k === 'light') continue;
        if (p.k === 'floor') { const y0 = num(p.y0, -52, 62, -52) * K, y1 = num(p.y1, -52, 62, 62) * K, a = Math.max(c.f + .5, Math.min(y0, y1)), b = Math.min(back, Math.max(y0, y1)), fc = COL.includes(p.c) ? p.c : 'base'; if (!floors.includes(p.type) || b - a < 4) { if (!floors.includes(p.type)) skip(p, 'unknown floor type'); continue; }
          if (p.type === 'road') FL.road(c, fc, Math.max(a + 6, Math.min(b - 6, (a + b) / 2)), Math.min(b - a, 100) - 2, p.mark === false ? null : COL.includes(p.mark) ? p.mark : 'det'); else if (p.type === 'dashes') FL.dashes(c, a, fc, .4); else if (p.type === 'slabs') { if (a > c.cy + c.car.ey - 1) { FL.slabs(c, a, b, fc); } else skip(p, 'a raised sidewalk cannot go under the cars'); } else if (p.type === 'planks') FL.planks(c, a, b, fc); else if (p.type === 'cobble') FL.cobble(c, fc, b); else if (p.type === 'checker') FL.checker(c, fc, b); else if (p.type === 'hex') FL.hex(c, fc, b); else if (p.type === 'tracks') FL.tracks(c, fc); else FL.patches(c, fc, Math.round(num(p.n, 1, 22, 9)), 10); continue; }
        if (p.k === 'wall') {
          if (!Array.isArray(p.pts)) continue;
          const pts = p.pts.slice(0, 40).filter(Array.isArray).map(q => [num(q[0], -63, 63, 0) * K, num(q[1], 0, 80, 0) * Kz]), th = num(p.th, 1.2, 12, 3), y1 = Math.min(num(p.y, -45, 63, 63) * K, back), y0 = y1 - th;
          if (pts.length < 3) continue;
          const xs = pts.map(q => q[0]), zs = pts.map(q => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), lo = Math.min(...zs), hi = Math.max(...zs);
          if (y0 < c.f || hitCar(x0, y0, x1, y1)) { skip(p, 'hits a car'); continue; }
          const dz = lo - rest(x0, y0, x1, y1, lo) + .3, holes = (Array.isArray(p.holes) ? p.holes : []).slice(0, 24).filter(Array.isArray).map(h => { const hx = num(h[0], -63, 63, 0) * K, hz = num(h[1], 1, 78, 5) * Kz, w = num(h[2], 2, 40, 6) * K, H = num(h[3], 2, 60, 8) * Kz; return w > 14 || h[4] === 'arch' ? (H > w * .55 ? arch(hx, hz, w, H) : null) : rect(hx - w / 2, hz, hx + w / 2, hz + H); }).filter(h => h && h.every(q => q[0] > x0 + .8 && q[0] < x1 - .8 && q[1] > lo + .5 && q[1] < hi - .8));
          const okh = holes.filter((h, i) => { const bb = a => [Math.min(...a.map(q => q[0])), Math.min(...a.map(q => q[1])), Math.max(...a.map(q => q[0])), Math.max(...a.map(q => q[1]))], A = bb(h); return holes.slice(0, i).every(o => { const B = bb(o); return A[0] > B[2] + .8 || A[2] < B[0] - .8 || A[1] > B[3] + .8 || A[3] < B[1] - .8; }); }), lift = q => [q[0], c.z + q[1] - dz];
          c.m.wall(k, pts.map(lift), okh.map(h => h.map(lift)), y1, th); tops.push([x0, y0, x1, y1, hi - dz]); continue;
        }
        const cat = P[p.k];
        if (cat) {
          const L = LIM[p.k] || [6, 60], o = { h: Math.max(L[0], num(p.h, L[0], L[1], cat.h) * (L[0] === L[1] ? 1 : Kz)) }; if (L[2] !== undefined) o.w = num(p.w, L[2], L[3], cat.w || (L[2] + L[3]) / 2) * K; if (cat.d || p.k === 'crag') o.d = num(p.d, 8, 46, cat.d || (o.w || 30) * .8) * K;
          if (COL.includes(p.c)) o.c = p.c; if (COL.includes(p.c2)) o.c2 = p.c2; if (TEXTY.includes(p.k) && p.t) o.t = String(p.t).slice(0, 22); for (const f in ONEOF) if (ONEOF[f].includes(p[f])) o[f] = p[f]; if (p.snow) o.snow = true; if (p.k === 'peaks') o.snow = p.snow !== false;
          if (p.k === 'facade') { const G0 = ['shop', 'door', 'garage', 'arch', 'none'], gr = (Array.isArray(p.ground) ? p.ground : [p.ground]).filter(g => G0.includes(g)); if (gr.length) o.ground = gr.slice(0, 5); if (p.bays) o.bays = Math.round(num(p.bays, 1, Math.max(1, Math.floor(o.w / 17)), Math.round(o.w / 25))); if (p.awning === false) o.awn = false; if (p.g) o.g = Math.max(21, num(p.g, 21, 40, 21) * Kz); }
          const [w, d] = cat.s(o), rot = cat.back ? 0 : num(p.rot, -180, 180, 0), R = rot * PI / 180, ex = (Math.abs(Math.cos(R)) * w + Math.abs(Math.sin(R)) * d) / 2, ey = (Math.abs(Math.sin(R)) * w + Math.abs(Math.cos(R)) * d) / 2;
          if (ex > lim + .5) { skip(p, 'too wide for the base'); continue; }
          let x = Math.max(-lim + ex, Math.min(lim - ex, num(p.x, -64, 64, 0) * K)), y = num(p.y, -64, 64, cat.back ? 63 : 40) * K;
          if (cat.back) { y = p.y === undefined || y > back - 6 ? back : y; const D = p.k === 'pegboard' ? 4 : 13; if (hitCar(x - ex, y - D, x + ex, y)) { y = back; if (hitCar(x - ex, y - D, x + ex, y)) { skip(p, 'hits a car'); continue; } } if (p.k !== 'pegboard' && tops.some(q => q[5] && Math.min(q[2], x + ex) - Math.max(q[0], x - ex) > 5 && Math.abs(q[3] - y) < 8)) { skip(p, 'overlaps another backdrop'); continue; } if (p.k === 'pegboard') { o.z = Math.min(num(p.z, 0, 44, 22) * Kz, Math.max(0, c.alto - 27)); for (const q of tops) if (q[5] && q[0] <= x && q[2] >= x) y = Math.min(y, q[1] + .4); } kit.place(c, p.k, x, y, o); tops.push([x - ex, y - (p.k === 'pegboard' ? 3 : 5.4), x + ex, y, o.h, true]); continue; }
          y = Math.max(c.f + ey, Math.min(back - ey, y)); const small = ['grass', 'hill'].includes(p.k);
          /* si pisa al auto o a otra pieza, busca el lugar libre más cercano antes de descartarla */
          const bad = (X, Y) => hitCar(X - ex, Y - ey, X + ex, Y + ey) || (!small && !(num(p.z, 0, 70, 0) > .6 && rest(X - ex, Y - ey, X + ex, Y + ey, num(p.z, 0, 70, 0) * Kz) > .6) && c.rects.some(q => q[0] < X + ex - .8 && q[2] > X - ex + .8 && q[1] < Y + ey - .8 && q[3] > Y - ey + .8)) || tops.some(q => q[5] && Y + ey > q[1] - 1.2 && X + ex > q[0] && X - ex < q[2]) || (p.k !== 'hill' && c.holeNear(X, Y, Math.min(ex, ey)));
          if (bad(x, y)) { let best = null; for (let r = 2; r <= 44 && !best; r += 2.5) for (let i = 0; i < 20; i++) { const X = x + r * Math.cos(i / 20 * 2 * PI), Y = y + r * Math.sin(i / 20 * 2 * PI) * .8; if (Math.abs(X) + ex > lim || Y - ey < c.f || Y + ey > back || bad(X, Y)) continue; if (o.h > 14 && Y < c.cy && Math.abs(X) < c.hw - 16) continue; best = [X, Y]; break; } if (!best) { skip(p, 'no free spot near there'); continue; } [x, y] = best; }
          const base = num(p.z, 0, 70, 0) * Kz, z = rest(x - ex, y - ey, x + ex, y + ey, base); if (p.k === 'palm') o.reach = Math.max(8, Math.min(18, lim - Math.abs(x), back - y)); if (z) { o.z = z; const q = tops.filter(q => Math.abs(q[4] - z) < 1.5 && q[2] - q[0] > 2 * ex - 1.6 && q[3] - q[1] > 2 * ey - 1.6).map(q => [Math.max(0, Math.min(q[2], x + ex) - Math.max(q[0], x - ex)) * Math.max(0, Math.min(q[3], y + ey) - Math.max(q[1], y - ey)), q]).sort((u, v) => v[0] - u[0])[0]; if (q && q[0] > 0) { const r = q[1], fit = (v, lo, hi) => lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)); x = fit(x, r[0] + ex + .37, r[2] - ex - .37) + .013; y = fit(y, r[1] + ey + .37, r[3] - ey - .37) + .11; } } if (small) o.free = true; kit.place(c, p.k, x, y, o); if (p.k === 'peaks') c.rects[c.rects.length - 1][1] += d * .5; if (!small) tops.push([x - ex, y - ey, x + ex, y + ey, z + o.h]); continue;
        }
        if (!['box', 'cyl', 'cone', 'dome', 'rock', 'log', 'lamp', 'text', 'prof'].includes(p.k)) { skip(p, 'unknown kind'); continue; }
        const z0 = num(p.z, 0, 90, 0) * Kz; let w = num(p.w, 1, 126, 10) * K, d = num(p.d, 1, 110, 10) * K, h = num(p.h, .5, 80, 10) * Kz; const r = num(p.r, 1, 40, Math.min(w, d) / 2);
        if (p.k === 'lamp') h = Math.max(18, Math.min(52, h)); if (p.k === 'log') { d = 2 * r; w = num(p.w, 3, 120, 20) * K; } else if (!['box', 'text'].includes(p.k)) w = d = 2 * (p.k === 'lamp' ? 5 : p.k === 'rock' ? r * 1.12 : r); if (p.k === 'text') d = 2.4;
        const rot = p.k === 'box' || p.k === 'log' ? num(p.rot, -180, 180, 0) * PI / 180 : 0, ex = (Math.abs(Math.cos(rot)) * w + Math.abs(Math.sin(rot)) * d) / 2, ey = (Math.abs(Math.sin(rot)) * w + Math.abs(Math.cos(rot)) * d) / 2;
        if (ex > lim || 2 * ey > back - c.f) { skip(p, 'too big for the base'); continue; }
        const x = Math.max(-lim + ex, Math.min(lim - ex, num(p.x, -64, 64, 0) * K)), y = Math.max(c.f + ey, Math.min(back - ey, num(p.y, -64, 64, 0) * K));
        if ((h > .9 || p.k !== 'box') && hitCar(x - ex, y - ey, x + ex, y + ey)) { skip(p, 'hits a car'); continue; } if (p.k !== 'text' && p.k !== 'lamp' && z0 < .6 && c.holeNear(x, y, Math.min(ex, ey))) { skip(p, 'covers a floor light'); continue; }
        const text = p.k === 'text', z = text ? z0 : rest(x - ex, y - ey, x + ex, y + ey, z0), Z = c.z; c.z += z ? z - .3 : -.2;
        if (p.k === 'box') c.m.box(k, x, y, c.z, w, d, h, rot);
        else if (p.k === 'cyl') c.m.cyl(k, x, y, c.z, r, h, 28, Math.min(r + h, num(p.r2, .4, 40, r)));
        else if (p.k === 'cone') c.m.cyl(k, x, y, c.z, r, h, 18, .5);
        else if (p.k === 'dome') c.m.lathe(k, x, y, c.z, [[0, 0], [r, 0], [r * .97, h * .3], [r * .8, h * .62], [r * .45, h * .9], [0, h]], 24);
        else if (p.k === 'rock') c.m.rock(k, x, y, c.z, r, c.rng, .9);
        else if (p.k === 'log') c.m.log(k, x, y, c.z + r * .75, r, w, rot, 14);
        else if (p.k === 'lamp') { if (!z) { c.z = Z; lamp(c, x, y, h); c.rects.push([x - 5, y - 5, x + 5, y + 5]); } }
        else if (text) { let yy = y; for (const q of tops) if (q[0] < x && q[2] > x && q[4] > z + h / 2 && Math.abs(q[1] - (y - 0)) < 9) yy = q[1] + .3; c.m.text(k, String(p.t || '').slice(0, 24), num(p.size, 4, 16, 7), 1.6, w, new T.Matrix4().makeRotationX(PI / 2).setPosition(x, yy, c.z + h / 2)); }
        c.z = Z; if (!text) { tops.push([x - ex, y - ey, x + ex, y + ey, z + h]); if (h > 1 && !z && p.k !== 'lamp') c.rects.push([x - ex, y - ey, x + ex, y + ey]); }
      }
      sp.skipped = skipped; sp.log = log.slice(0, 14);
    } };
  }

  /* ---------- módulo completo ---------- */

  function tile(o) {
    const m = new Build(), t = STD.t, hw = o.w / 2, hd = o.d / 2, plate = !!o.label, f = -hd + (plate ? 12 : 2), b = hd, sc = o.spec ? specScene(o.spec) : S[o.scene] || S.campo;
    const G = group(o.cars), car = { L: G.L, W: G.W, H: G.H, ang: (o.ang || 0) * PI / 180 }, cs = Math.cos(car.ang), sn = Math.sin(car.ang), leds = [], blocks = [];
    const c = { m, hw, hd, f, b, z: t, car, rng: rngOf(o.seed || 1), dens: o.dens, alto: o.alto, txt: o.sign || '', light: !!o.light, used: [], cx: 0, n: o.cars.length, w1: o.cars[0].W, vs: G.vs };
    car.ey = (Math.abs(sn) * G.L + Math.abs(cs) * G.W) / 2; c.cy = sc.cy ? sc.cy(c) : (f + b - 24) / 2;
    const nearCar = (x, y, r) => { const u = (x - c.cx) * cs + (y - c.cy) * sn, v = -(x - c.cx) * sn + (y - c.cy) * cs; return Math.hypot(Math.max(0, Math.abs(u) - car.L / 2), Math.max(0, Math.abs(v) - car.W / 2)) < r + 2.5; };
    c.clear = (x, y) => !nearCar(x, y, -.5);
    c.rects = []; c.freeBox = (x0, y0, x1, y1) => { if (x0 < -hw || x1 > hw || y0 < f - 1 || y1 > hd) return false; for (let i = 0; i <= 5; i++) for (let j = 0; j <= 5; j++) if (nearCar(x0 + (x1 - x0) * i / 5, y0 + (y1 - y0) * j / 5, 0)) return false; const near = (x, y, r) => Math.hypot(x - Math.max(x0, Math.min(x1, x)), y - Math.max(y0, Math.min(y1, y))) < r; return !c.rects.some(q => q[0] < x1 && q[2] > x0 && q[1] < y1 && q[3] > y0) && ![...c.used, ...blocks].some(q => near(q[0], q[1], q[2])) && !leds.some(l => near(l.x, l.y, l.d / 2 + .8)); };
    c.block = (x, y, r) => { blocks.push([x, y, r]); };
    c.free = (x, y, r) => Math.abs(x) + r <= hw && y - r >= f - 1 && y + r <= hd && !nearCar(x, y, r) && ![...c.used, ...blocks].some(q => Math.hypot(q[0] - x, q[1] - y) < q[2] + r) && !leds.some(l => Math.hypot(l.x - x, l.y - y) < l.d / 2 + r + 1) && !c.rects.some(q => Math.hypot(x - Math.max(q[0], Math.min(q[2], x)), y - Math.max(q[1], Math.min(q[3], y))) < r);
    c.holeNear = (x, y, r) => leds.some(l => Math.hypot(l.x - x, l.y - y) < l.d / 2 + r);
    c.led = (x, y, d, z, col) => { leds.push({ x, y, d, z, col }); c.used.push([x, y, d]); };
    /* las luces van antes que lo disperso: se hace una pasada en seco para conocerlas */
    if (c.light) { const real = c.m, r0 = c.rng; c.m = new Build(); sc.go(c); c.m = real; c.rng = rngOf(o.seed || 1); c.used = []; c.rects = []; blocks.length = 0; const keep = leds.slice(); c.led = () => { }; sc.go(c); leds.length = 0; leds.push(...keep); } else sc.go(c);
    /* placa: capa de abajo con encastres y canales, capa de arriba con los agujeros de LED */
    const ph = STD.pegHole / 2, P = STD.pegIn, cuts = [[-10, -hd - 1, 10, -hd + 5]];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) cuts.push([sx * (hw - P) - ph, sy * (hd - P) - ph, sx * (hw - P) + ph, sy * (hd - P) + ph]);
    if (leds.length) { cuts.push([-9, -7, 9, 7]); for (const l of leds) { const s = Math.sign(l.y) || 1; cuts.push([l.x - 3.5, l.y - 3.5, l.x + 3.5, l.y + 3.5], [l.x - 2, Math.min(0, l.y) - 2, l.x + 2, Math.max(0, l.y) + 2], [Math.min(0, l.x), -2, Math.max(0, l.x), 2]); } }
    m.layer(sc.top, hw, hd, cuts, 0, STD.chan); m.plan(sc.top, rect(-hw, -hd, hw, hd), leds.map(l => circ(l.x, l.y, l.d / 2, 16)), STD.chan - .05, t - STD.chan + .05);
    if (plate) { const a = Math.atan2(4.5, 10), k = sc.top === 'det' ? 'base' : 'det'; m.prof(k, [[-hd + .6, t - .5], [-hd + 10.6, t - .5], [-hd + 10.6, t + 6], [-hd + .6, t + 1.5]], 0, 2 * hw - 14); m.text(k === 'det' ? 'base' : 'acc', o.label, 6, 1, 2 * hw - 24, new T.Matrix4().makeRotationX(a).setPosition(0, -hd + 5.6, t + 3.55)); }
    const at = G.vs.map(v => [-v * sn, c.cy + v * cs]), ex = (Math.abs(cs) * G.L + Math.abs(sn) * G.W) / 2, ey = (Math.abs(sn) * G.L + Math.abs(cs) * G.W) / 2;
    o.cars.forEach((k, i) => { if (k.pose) m.merge(socket(sc.top), poseAt(at[i], car.ang, t + (sc.lift || 0))); });
    return { m, leds, at, carZ: t + (sc.lift || 0), fits: ex <= hw - .5 && c.cy - ey >= f - 1 && c.cy + ey <= b - 14 };
  }

  /* base hueca que levanta el módulo y deja pasar el cable */
  function frame(w, d, h, front, back) {
    const m = new Build(), hw = w / 2, hd = d / 2, W = STD.wall, P = STD.pegIn, core = [-hw + W, -hd + W, hw - W, hd - W], hole = 9, corners = [];
    const ring = (z0, z1, cutF, cutB) => { const cuts = [core]; if (cutF) cuts.push([-7, -hd - 1, 7, -hd + W + 1]); if (cutB) cuts.push([-7, hd - W - 1, 7, hd + 1]); m.layer('base', hw, hd, cuts, z0, z1); };
    ring(0, hole + .05, front, back); ring(hole, h, false, false);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const x = sx * (hw - P), y = sy * (hd - P); m.box('base', x, y, 0, 14, 14, h); m.box('base', x, y, h - 1, STD.peg, STD.peg, STD.pegH + 1); }
    return m;
  }

  /* auto genérico, solo de referencia: no se imprime. Carrocería por secciones: cada estación es
     [u, piso, cintura, techo del capó, medio ancho abajo, medio ancho arriba], en fracciones */
  const BODY = {
    deportivo: { s: [[0, .2, .5, .58, .84, .74], [.03, .1, .56, .66, .95, .84], [.2, .06, .58, .66, 1, .86], [.45, .06, .5, .57, .98, .84], [.66, .06, .48, .54, .98, .82], [.86, .07, .43, .5, .98, .82], [.96, .1, .28, .33, .9, .72], [1, .14, .2, .23, .74, .6]], c: [[.17, .6], [.38, .98], [.56, 1], [.74, .48]], top: .6 },
    coupe: { s: [[0, .22, .5, .56, .88, .82], [.02, .14, .54, .6, .96, .88], [.2, .08, .56, .62, 1, .9], [.5, .08, .54, .59, .97, .87], [.8, .08, .54, .6, 1, .88], [.97, .12, .5, .56, .96, .86], [1, .2, .46, .5, .9, .82]], c: [[.1, .58], [.3, .98], [.47, 1], [.62, .56]], top: .66 },
    sedan: { s: [[0, .18, .54, .6, .88, .8], [.03, .08, .56, .63, .97, .88], [.2, .06, .56, .63, 1, .9], [.5, .06, .54, .6, .98, .88], [.78, .06, .5, .57, 1, .88], [.95, .08, .42, .48, .95, .84], [1, .14, .34, .38, .82, .72]], c: [[.11, .6], [.27, .97], [.55, 1], [.72, .54]], top: .7 },
    camioneta: { s: [[0, .2, .52, .56, .94, .9], [.02, .14, .54, .58, .98, .94], [.3, .12, .54, .58, 1, .95], [.6, .12, .54, .58, 1, .95], [.8, .12, .54, .6, 1, .93], [.97, .14, .5, .56, .96, .88], [1, .22, .44, .48, .9, .82]], c: [[.4, .56], [.44, .98], [.62, 1], [.76, .56]], top: .76 },
  };
  function loft(m, k, sec) { const n = sec[0].length, t = [], q = (a, b, c, d) => t.push(...a, ...b, ...c, ...a, ...c, ...d); for (let i = 0; i < sec.length - 1; i++) for (let j = 0; j < n; j++) q(sec[i][j], sec[i][(j + 1) % n], sec[i + 1][(j + 1) % n], sec[i + 1][j]); for (const [s, f] of [[sec[0], 1], [sec[sec.length - 1], 0]]) for (let j = 1; j < n - 1; j++) t.push(...s[0], ...(f ? s[j + 1] : s[j]), ...(f ? s[j] : s[j + 1])); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(t, 3)); return m.add(k, g); }
  function car(type, L, W, H) {
    const m = new Build(), F1 = type === 'formula', wr = F1 ? H * .3 : Math.min(H * (type === 'deportivo' ? .255 : .28), L * .078), gz = H * .1, x = u => (u - .5) * L, z = v => gz + v * (H - gz), hw = W / 2, axle = F1 ? [.17, .8] : [.19, .81], ww = F1 ? W * .2 : W * .15;
    if (F1) {
      const sec = (u, a, b, lo, hi) => [[x(u), -a * hw, z(lo)], [x(u), a * hw, z(lo)], [x(u), a * hw, z((lo + hi) / 2)], [x(u), b * hw, z(hi)], [x(u), -b * hw, z(hi)], [x(u), -a * hw, z((lo + hi) / 2)]];
      loft(m, 'body', [sec(.1, .16, .1, .1, .5), sec(.24, .2, .1, .04, .8), sec(.36, .26, .16, .04, .66), sec(.5, .28, .2, .04, .5), sec(.7, .2, .15, .05, .44), sec(.9, .13, .09, .06, .28), sec(.985, .08, .06, .08, .18)]); for (const s of [-1, 1]) loft(m, 'body', [[.24, .3, .5, .12], [.36, .34, .64, .16], [.56, .34, .7, .14]].map(([u, a, b, h]) => [[x(u), s * a * hw * .6, z(.04)], [x(u), s * b * hw, z(.04)], [x(u), s * b * hw, z(h + .12)], [x(u), s * a * hw * .6, z(h + .28)]]));
      loft(m, 'body', [sec(.27, .08, .05, .6, 1), sec(.4, .1, .07, .5, .98), sec(.42, .06, .04, .5, .8)]); m.box('glass', x(.47), 0, z(.44), L * .1, W * .17, H * .1); for (const s of [-1, 1]) m.box('trim', x(.46), s * W * .1, z(.5), L * .12, 1, H * .06); m.box('trim', x(.52), 0, z(.5), 1, W * .2, H * .12);
      m.box('body', x(.965), 0, z(.02), L * .05, W * .96, H * .05); m.box('body', x(.945), 0, z(.1), L * .03, W * .9, H * .05); m.box('body', x(.05), 0, z(.8), L * .07, W * .62, H * .06); m.box('body', x(.06), 0, z(.66), L * .04, W * .6, H * .05); for (const s of [-1, 1]) { m.box('trim', x(.96), s * W * .47, z(0), L * .08, .8, H * .2); m.box('trim', x(.055), s * W * .3, z(.34), L * .08, .8, H * .56); for (const u of axle) m.box('trim', x(u), s * W * .24, z(.26), L * .05, W * .3, .9); }
    } else {
      const B = BODY[type] || BODY.sedan; loft(m, 'body', B.s.map(([u, a, b, c, w0, w1]) => [[x(u), -w0 * hw * .9, z(a)], [x(u), w0 * hw * .9, z(a)], [x(u), w0 * hw, z(a + (b - a) * .45)], [x(u), (w0 * .55 + w1 * .45) * hw, z(b)], [x(u), w1 * hw * .86, z(c)], [x(u), -w1 * hw * .86, z(c)], [x(u), -(w0 * .55 + w1 * .45) * hw, z(b)], [x(u), -w0 * hw, z(a + (b - a) * .45)]]));
      const [a, b, c, d] = B.c, lo = .82 * hw, hi = B.top * hw, gs = (u, w, v) => [[x(u), -w, z(v)], [x(u), w, z(v)]], P = (q, w, dz = 0) => [x(q[0]), w, z(q[1]) + dz]; const solid = (k, w0, w1, up, sh) => { const A = [P(a, -w0), P(a, w0), P(b, w1, up), P(b, -w1, up)], D = [P(d, -w0), P(d, w0), P(c, w1, up), P(c, -w1, up)]; const lowA = [x(a[0] + sh), 0, z(a[1] - .12)]; loft(m, k, [[A[0], A[1], A[2], A[3]], [D[0], D[1], D[2], D[3]]]); }; solid('glass', lo, hi, 0, 0);
      const th = H * .045, roof = [[P(b, -hi - .15), P(b, hi + .15), P(b, hi - .6, th), P(b, -hi + .6, th)], [P(c, -hi - .15), P(c, hi + .15), P(c, hi - .6, th * .7), P(c, -hi + .6, th * .7)]]; loft(m, 'body', roof); const pil = (p, q, w) => { for (const s of [-1, 1]) loft(m, 'body', [[[x(p[0]) - w, s * (lo + .12), z(p[1]) - .4], [x(p[0]) + w, s * (lo + .12), z(p[1]) - .4], [x(p[0]) + w, s * (lo - 1), z(p[1]) - .4], [x(p[0]) - w, s * (lo - 1), z(p[1]) - .4]], [[x(q[0]) - w * .7, s * (hi + .12), z(q[1]) + .1], [x(q[0]) + w * .7, s * (hi + .12), z(q[1]) + .1], [x(q[0]) + w * .7, s * (hi - 1), z(q[1]) + .1], [x(q[0]) - w * .7, s * (hi - 1), z(q[1]) + .1]]]); }; pil(a, b, L * .02); pil(d, c, L * .01); const mu = (b[0] + c[0]) / 2 + .005; pil([mu, (a[1] + d[1]) / 2], [mu, 1], L * .009);
      const S0 = B.s[0], S1 = B.s[B.s.length - 1], end = (k, u, v, w, hh, dir) => { for (const s of [-1, 1]) m.box(k, x(u) + dir * .1, s * hw * w, z(v), 1.3, hw * .34, H * hh); }; end('lamp', .992, S1[2] - .1, .5, .07, 1); end('tail', .006, S0[2] - .1, .56, .08, -1); m.box('trim', x(.992), 0, z(S1[1] + .02), 1.6, hw * .9, H * .06); m.box('trim', x(.008), 0, z(S0[1] + .02), 1.6, hw * 1.2, H * .06); for (const s of [-1, 1]) { m.box('trim', x(.5), s * hw * .9, z(.03), L * .42, 1.4, H * .06); m.box('body', x(d[0] - .035), s * hw * .93, z(.56), L * .025, hw * .17, H * .08); }
      if (type === 'sedan') { m.box('body', x(.03), 0, z(.92), L * .075, W * .84, H * .04); for (const s of [-1, 1]) m.box('body', x(.04), s * W * .33, z(.58), L * .04, 1.1, H * .34); m.box('trim', x(.47), 0, z(1.02), L * .06, W * .16, H * .05); } if (type === 'camioneta') { for (const s of [-1, 1]) m.box('body', x(.2), s * hw * .88, z(.55), L * .38, hw * .12, H * .15); m.box('body', x(.02), 0, z(.55), L * .02, W * .84, H * .15); m.box('trim', x(.2), 0, z(.54), L * .35, W * .76, .5); } if (type === 'deportivo') m.box('body', x(.02), 0, z(.68), L * .05, W * .8, H * .04);
    }
    const disc = (k, u, y, R, w, seg) => m.add(k, new T.CylinderGeometry(R, R, w, seg).applyMatrix4(new T.Matrix4().makeTranslation(x(u), y, wr))); for (const u of axle) for (const s of [-1, 1]) { const y = s * (hw - ww / 2 + .1); if (!F1) disc('trim', u, s * (hw - ww / 2 - .25), wr * 1.17, ww, 24); disc('tyre', u, y, wr, ww, 24); disc('rim', u, y, wr * .66, ww + .5, 20); for (let i = 0; i < 5; i++) { const g = new T.BoxGeometry(wr * 1.2, ww + .9, wr * .16); g.rotateY(i * PI / 5); g.translate(x(u), y, wr); m.add('spoke', g); } }
    return m;
  }

  /* ---------- archivos ---------- */
  const r4 = v => Math.round(v * 1e4) / 1e4;
  function clean(p) { const o = []; for (let i = 0; i < p.length; i += 9) { const q = p.slice(i, i + 9).map(r4), nx = (q[4] - q[1]) * (q[8] - q[2]) - (q[5] - q[2]) * (q[7] - q[1]), ny = (q[5] - q[2]) * (q[6] - q[0]) - (q[3] - q[0]) * (q[8] - q[2]), nz = (q[3] - q[0]) * (q[7] - q[1]) - (q[4] - q[1]) * (q[6] - q[0]); const same = (a, b) => q[a] === q[b] && q[a + 1] === q[b + 1] && q[a + 2] === q[b + 2]; if (!same(0, 3) && !same(3, 6) && !same(0, 6)) o.push({ q, n: [nx, ny, nz] }); } return o; }
  function stl(m) {
    const tr = Object.values(m.g).flatMap(clean), b = new ArrayBuffer(84 + tr.length * 50), v = new DataView(b); v.setUint32(80, tr.length, true); let o = 84;
    for (const { q, n } of tr) { const l = Math.hypot(...n) || 1; for (const x of n) { v.setFloat32(o, x / l, true); o += 4; } for (const x of q) { v.setFloat32(o, x, true); o += 4; } o += 2; } return b;
  }
  function crc(u) { let c = -1; for (let i = 0; i < u.length; i++) { c ^= u[i]; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return ~c >>> 0; }
  function zip(files) {
    const e = new TextEncoder(), parts = [], cd = []; let off = 0;
    for (const [name, data] of files) { const n = e.encode(name), d = typeof data === 'string' ? e.encode(data) : new Uint8Array(data), c = crc(d), h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(12, 0x5D21, true); h.setUint32(14, c, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true); parts.push(new Uint8Array(h.buffer), n, d);
      const k = new DataView(new ArrayBuffer(46)); k.setUint32(0, 0x02014b50, true); k.setUint16(4, 20, true); k.setUint16(6, 20, true); k.setUint16(8, 0x800, true); k.setUint16(14, 0x5D21, true); k.setUint32(16, c, true); k.setUint32(20, d.length, true); k.setUint32(24, d.length, true); k.setUint16(28, n.length, true); k.setUint32(42, off, true); cd.push(new Uint8Array(k.buffer), n); off += 30 + n.length + d.length; }
    const size = cd.reduce((a, u) => a + u.length, 0), z = new DataView(new ArrayBuffer(22)); z.setUint32(0, 0x06054b50, true); z.setUint16(8, files.length, true); z.setUint16(10, files.length, true); z.setUint32(12, size, true); z.setUint32(16, off, true); return new Blob([...parts, ...cd, new Uint8Array(z.buffer)]);
  }
  function mf3(m, cols, names, title) {
    const x = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), ks = Object.keys(m.g); let obj = '';
    ks.forEach((k, i) => { const ix = new Map(), vs = [], ts = []; for (const { q } of clean(m.g[k])) { const id = [0, 3, 6].map(j => { const key = q[j] + ' ' + q[j + 1] + ' ' + q[j + 2]; if (!ix.has(key)) { ix.set(key, vs.length); vs.push(`<vertex x="${q[j]}" y="${q[j + 1]}" z="${q[j + 2]}"/>`); } return ix.get(key); }); ts.push(`<triangle v1="${id[0]}" v2="${id[1]}" v3="${id[2]}"/>`); } obj += `<object id="${i + 2}" name="${x(names[k])}" type="model" pid="1" pindex="${i}"><mesh><vertices>${vs.join('')}</vertices><triangles>${ts.join('')}</triangles></mesh></object>`; });
    const id = ks.length + 2, model = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="es" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><basematerials id="1">${ks.map(k => `<base name="${x(names[k])}" displaycolor="${cols[k].toUpperCase()}"/>`).join('')}</basematerials>${obj}<object id="${id}" name="${x(title)}" type="model"><components>${ks.map((k, i) => `<component objectid="${i + 2}"/>`).join('')}</components></object></resources><build><item objectid="${id}"/></build></model>`;
    return zip([['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'], ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'], ['3D/3dmodel.model', model]]);
  }
  root.Geo = { _: { T, Build, shape, rect, circ, arch, lamp, up, around }, PZ, poseAt, socket, post, knuckle, platform, SM, FT, footSize, stackOf, screwPlate, cradle, shim, foot, poseKit, STD, S, Build, tile, frame, car, stl, mf3, zip };
})(typeof globalThis !== 'undefined' ? globalThis : this);
