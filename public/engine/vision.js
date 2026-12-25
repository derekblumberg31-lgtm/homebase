/* vision.js — extracts a key's silhouette, head shape and cut signature with OpenCV.js.
 *
 * Canonical frame after processing: head on the LEFT, blade pointing RIGHT, principal axis
 * horizontal. A key placed the other way round is rotated 180° (never mirrored), so a key that
 * was flipped face-down shows up as a vertical mirror, which the matcher tests separately.
 */
const SIG_N = 256;          // samples in a cut signature
const LOW_CONTRAST = 28;    // warn below this
const MIN_CONTRAST = 14;    // minimum colour difference at the key's outline (Lab units, 0–255 scale)
const NO_KEY_CONTRAST = 6;  // below this the outline is only the surface's own texture: there is no key
const NO_KEY = 'No key found. Lay one key flat on a plain surface, with the whole key in the photo.';
const MIN_BLADE_PX = 28;    // reject: blade too few pixels tall to measure cuts
const GOOD_BLADE_PX = 60;   // warn below this: move closer for better precision
const MIN_EDGE_CUT = 0.06;  // deepest edge cut (fraction of blade height) needed to call it edge-cut
const MAX_EDGE_ROUGH = 0.035; // warn above this: wobble of the blade's straight back edge (fraction of blade height)
const MAX_EDGE_WIDTH = 4.5; // warn above this: edge transition width in px (blur / focus)
const MAX_GLARE = 0.04;     // warn above this: fraction of key pixels blown out
const MAX_EDGE_GLARE = 0.01; // reject above this: blown-out area that has eaten into the outline

const Vision = (() => {
  const api = { ready: false };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  // Every read of mat.data builds a new view of OpenCV's memory, so the pixel loops below take it once, before they start.

  api.init = async () => {
    const t0 = Date.now();
    let hooked = false;
    while (!(window.cv && window.cv.Mat)) {
      // Some opencv.js builds expose a thenable Module until the WASM runtime is ready.
      if (window.cv && typeof window.cv.then === 'function' && !hooked) {
        hooked = true;
        window.cv.then(m => { if (m && m.Mat) { try { delete m.then; } catch (_) {} window.cv = m; } });
      }
      if (Date.now() - t0 > 30000) throw new Error('The key scanner didn’t start. Close other tabs or apps, then try again.');
      await sleep(150);
    }
    api.ready = true;
  };

  // ---------- small numeric helpers ----------
  function percentile(arr, p) {
    const a = Array.from(arr).filter(Number.isFinite).sort((x, y) => x - y);
    if (!a.length) return 0;
    return a[clamp(Math.round(p * (a.length - 1)), 0, a.length - 1)];
  }
  function mean(a, i0, i1) {
    let s = 0, n = 0;
    for (let i = Math.max(0, i0); i < Math.min(a.length, i1); i++) { s += a[i]; n++; }
    return n ? s / n : 0;
  }
  function smooth(a) {
    const k = [1, 2, 1], out = new Array(a.length);
    for (let i = 0; i < a.length; i++) {
      let s = 0, w = 0;
      for (let j = -1; j <= 1; j++) {
        const x = i + j;
        if (x >= 0 && x < a.length) { s += a[x] * k[j + 1]; w += k[j + 1]; }
      }
      out[i] = s / w;
    }
    return out;
  }
  function lerp(a, x) {
    const i = Math.floor(x), f = x - i;
    return i + 1 < a.length ? a[i] * (1 - f) + a[i + 1] * f : a[a.length - 1];
  }
  function linfit(a, i0, i1) {
    let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = i0; i < i1; i++) { n++; sx += i; sy += a[i]; sxx += i * i; sxy += i * a[i]; }
    const d = n * sxx - sx * sx;
    const slope = d ? (n * sxy - sx * sy) / d : 0;
    const icpt = n ? (sy - slope * sx) / n : 0;
    let r = 0;
    for (let i = i0; i < i1; i++) r += (a[i] - (icpt + slope * i)) ** 2;
    return { slope, resid: Math.sqrt(r / Math.max(1, n)) };
  }
  function borderMean(m) {
    const d = m.data, w = m.cols, h = m.rows;
    let s = 0, n = 0;
    for (let x = 0; x < w; x++) { s += d[x] + d[(h - 1) * w + x]; n += 2; }
    for (let y = 0; y < h; y++) { s += d[y * w] + d[y * w + w - 1]; n += 2; }
    return s / n;
  }
  function toCanvas(mat) {
    const c = document.createElement('canvas');
    cv.imshow(c, mat);
    return c;
  }

  // Rotate the filled silhouette + grey image by `ang` degrees about the centroid and measure
  // per-column top/bottom edges of the silhouette.
  function scanAt(fill, gray, cx, cy, D, ang) {
    const M = cv.getRotationMatrix2D(new cv.Point(cx, cy), ang, 1);
    M.data64F[2] += D / 2 - cx;
    M.data64F[5] += D / 2 - cy;
    const rmask = new cv.Mat(), rgray = new cv.Mat(), size = new cv.Size(D, D);
    cv.warpAffine(fill, rmask, M, size, cv.INTER_NEAREST, cv.BORDER_CONSTANT, new cv.Scalar(0));
    cv.warpAffine(gray, rgray, M, size, cv.INTER_LINEAR, cv.BORDER_REPLICATE, new cv.Scalar());
    const Mv = Array.from(M.data64F); // original → rotated: [a b tx; c d ty]
    M.delete();

    const d = rmask.data;
    const topA = new Int32Array(D).fill(-1), botA = new Int32Array(D).fill(-1);
    for (let y = 0; y < D; y++) {
      const row = y * D;
      for (let x = 0; x < D; x++) if (d[row + x] > 127) { if (topA[x] < 0) topA[x] = y; botA[x] = y; }
    }
    let xs = D, xe = -1, ys = D, ye = -1;
    for (let x = 0; x < D; x++) if (topA[x] >= 0) {
      if (x < xs) xs = x; if (x > xe) xe = x;
      if (topA[x] < ys) ys = topA[x]; if (botA[x] > ye) ye = botA[x];
    }
    const L = Math.max(0, xe - xs + 1), H = Math.max(0, ye - ys + 1);
    const top = new Float32Array(L), bot = new Float32Array(L), h = new Float32Array(L);
    let lastT = 0, lastB = 0;
    for (let i = 0; i < L; i++) {
      const x = xs + i;
      if (topA[x] >= 0) { lastT = top[i] = topA[x] - ys; lastB = bot[i] = botA[x] - ys; h[i] = botA[x] - topA[x] + 1; }
      else { top[i] = lastT; bot[i] = lastB; h[i] = 0; }
    }
    return { ang, rmask, rgray, xs, ys, L, H, top, bot, h, Mv };
  }
  const freeScan = s => { s.rmask.delete(); s.rgray.delete(); };

  // Decide head vs blade, find the shoulder and the straight back edge.
  function analyze(s) {
    const { L, H } = s;
    let { top, bot, h } = s;
    // Head is the taller end. If it is on the right, rotate 180° (keeps handedness). When the ends
    // are similar in height (steep angle with the head far away), the end with the jagged cut
    // edge is the blade.
    const wl = mean(h, 0, Math.ceil(L * 0.25)), wr = mean(h, Math.floor(L * 0.75), L);
    let flip = wr > wl;
    if (Math.max(wl, wr) / Math.max(1, Math.min(wl, wr)) < 1.3) {
      const rough = (i0, i1) => { let r = 0; for (let i = Math.max(1, i0); i < Math.min(L - 1, i1); i++) r += Math.abs(top[i + 1] - 2 * top[i] + top[i - 1]) + Math.abs(bot[i + 1] - 2 * bot[i] + bot[i - 1]); return r; };
      flip = rough(0, Math.floor(L * 0.45)) > rough(Math.ceil(L * 0.55), L);
    }
    if (flip) {
      const t2 = new Float32Array(L), b2 = new Float32Array(L), h2 = new Float32Array(L);
      for (let i = 0; i < L; i++) {
        const j = L - 1 - i;
        t2[i] = H - 1 - bot[j]; b2[i] = H - 1 - top[j]; h2[i] = h[j];
      }
      top = t2; bot = b2; h = h2;
    }
    // Full (uncut) blade height. Real keys are cut so heavily that most columns are shorter, so take
    // the high end; a low percentile mistakes the uncut stretch by the shoulder for the shoulder.
    // Shoulder: walk from mid-blade toward the head until the outline gets clearly taller than the
    // blade (the shoulder stop is ~1.26× blade height on house keys). The first height estimate
    // comes from mid-blade, which on real keys is mostly cuts, so it reads low; the walk passes the
    // uncut stretch by the shoulder and stops at the stop/head. Blade height is then re-measured over
    // the whole blade, which includes those uncut stretches.
    const hb0 = Math.max(1, percentile(h.slice(Math.floor(L * 0.56), Math.floor(L * 0.9)), 0.97));
    let i = Math.round(L * 0.56);
    while (i > 0 && h[i - 1] <= hb0 * 1.22) i--;
    let shoulder = i > 0 ? i - 1 : Math.round(L * 0.3);
    const bladeMax = Math.max(1, percentile(h.slice(shoulder + 1, Math.floor(L * 0.93)), 0.98));
    const bladeStart = Math.min(L - 10, shoulder + Math.max(2, Math.round(L * 0.012)));
    const bladeLen = L - bladeStart;
    const fitEnd = bladeStart + Math.floor(bladeLen * 0.85);
    const ft = linfit(top, bladeStart, fitEnd), fb = linfit(bot, bladeStart, fitEnd);
    const back = ft.resid < fb.resid ? 'top' : 'bottom';
    const slope = back === 'top' ? ft.slope : fb.slope;
    return { flip, top, bot, h, L, H, bladeMax, shoulder, bladeStart, bladeLen, back, slope };
  }

  function headFeatures(a) {
    const { top, bot, h, shoulder, L, bladeMax } = a;
    let ht = Infinity, hb = -Infinity, area = 0;
    for (let i = 0; i <= shoulder; i++) if (h[i] > 0) { ht = Math.min(ht, top[i]); hb = Math.max(hb, bot[i]); area += h[i]; }
    if (!Number.isFinite(ht)) { ht = 0; hb = a.H - 1; }
    const hw = shoulder + 1, hh = Math.max(1, hb - ht + 1);
    const f = {
      aspect: +(hw / hh).toFixed(3),          // head width / height
      extent: +(area / (hw * hh)).toFixed(3), // fill of bounding box: 1 = rectangle, .785 = ellipse
      headRel: +(hw / L).toFixed(3),          // head length / whole key length
      headHRel: +(hh / bladeMax).toFixed(3),  // head height / blade height
    };
    let shape;
    if (f.headHRel > 3.2 && f.extent > 0.75 && f.aspect < 1.4) shape = 'plastic';
    else if (f.extent > 0.86) shape = 'square';
    else if (f.extent > 0.7) shape = (f.aspect > 0.8 && f.aspect < 1.25) ? 'round' : 'oval';
    else shape = 'bow';
    return { shape, f, headTop: ht, headBot: hb };
  }

  // Straight line y = m·x + c through the "uncut" extremes of an edge (the ridge the cuts are
  // measured from), fitted per window with one pass of outlier rejection.
  function ridgeLine(edge, i0, i1, wantMin) {
    const win = Math.max(6, Math.ceil((i1 - i0) / 10)), pts = [];
    for (let s0 = i0; s0 + win <= i1; s0 += win) {
      const seg = Array.from(edge.slice(s0, s0 + win));
      pts.push([s0 + win / 2, percentile(seg, wantMin ? 0.08 : 0.92)]);
    }
    const fit = P => {
      const n = P.length; let sx = 0, sy = 0, sxx = 0, sxy = 0;
      for (const [x, y] of P) { sx += x; sy += y; sxx += x * x; sxy += x * y; }
      const d = n * sxx - sx * sx, m = d ? (n * sxy - sx * sy) / d : 0;
      return { m, c: (sy - m * sx) / n };
    };
    let f = fit(pts);
    const res = pts.map(([x, y]) => Math.abs(y - (f.m * x + f.c))), rms = Math.sqrt(res.reduce((p, q) => p + q * q, 0) / res.length);
    const keep = pts.filter((_, i) => res[i] <= Math.max(1.5, 2 * rms));
    if (keep.length >= 4 && keep.length < pts.length) f = fit(keep);
    return f;
  }

  // Supporting line of an edge: the straight line touching its outermost points (the uncut ridge),
  // with every other point on the inside. Real keys have overlapping cuts, so only short bits of
  // ridge survive between them; a fitted average would sink into the cuts. Uses the convex hull of
  // (x, edge[x]) and picks the hull segment spanning the most of the blade. Falls back to ridgeLine
  // for a straight (uncut) edge, where hull segments are all short.
  function supportLine(edge, i0, i1, wantMin) {
    const P = [];
    for (let x = i0; x < i1; x++) P.push([x, wantMin ? edge[x] : -edge[x]]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const hull = [];
    // lower hull in image coordinates = the boundary on the small-y (outer) side
    for (const p of P) { while (hull.length >= 2 && cross(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop(); hull.push(p); }
    let best = null, span = 0;
    for (let k = 1; k < hull.length; k++) { const sp = hull[k][0] - hull[k - 1][0]; if (sp > span) { span = sp; best = [hull[k - 1], hull[k]]; } }
    if (!best || span < (i1 - i0) * 0.4) return ridgeLine(edge, i0, i1, wantMin);
    const m = (best[1][1] - best[0][1]) / (best[1][0] - best[0][0]), c = best[0][1] - m * best[0][0];
    return wantMin ? { m, c } : { m: -m, c: -c };
  }

  // Cut-depth signature of the blade. Depths are measured down from the uncut ridge and divided by
  // the blade height. The ridge is taken parallel to the straight back edge at the blade's full
  // height. That is steadier than fitting the ridge itself, since real keys have overlapping cuts
  // and little ridge survives. Small stretch is absorbed when cut patterns are aligned.
  function signature(a) {
    const { top, bot, h, bladeStart, L } = a;
    const iEnd = bladeStart + Math.floor((L - bladeStart) * 0.85);
    const iFit = bladeStart + Math.floor((L - bladeStart) * 0.05); // clear of the shoulder stop's corner
    const rb = supportLine(bot, iFit, iEnd, false), rt = supportLine(top, iFit, iEnd, true);
    // From the straight edge, whichever side it is on: face down, that is the top one.
    const up = a.back === 'top', line = up ? rt : rb, span = [], back = x => line.m * x + line.c;
    for (let x = iFit; x < iEnd; x++) span.push(up ? bot[x] - back(x) : back(x) - top[x]);
    const H = Math.max(4, percentile(span, 0.97));
    const yT = x => (up ? back(x) : back(x) - H), yB = x => (up ? back(x) + H : back(x));
    const sig = [], tp = [], bt = [];
    for (let k = 0; k < SIG_N; k++) {
      const x = bladeStart + k * (L - bladeStart - 1) / (SIG_N - 1);
      sig.push(clamp(1 - lerp(h, x) / H, 0, 1.5));          // material removed, both edges
      tp.push(clamp((lerp(top, x) - yT(x)) / H, 0, 1.5));   // top edge depth
      bt.push(clamp((yB(x) - lerp(bot, x)) / H, 0, 1.5));   // bottom edge depth
    }
    return { sig: smooth(sig), top: smooth(tp), bot: smooth(bt), yT, yB, x0: bladeStart, x1: L - 1 };
  }

  // ---------- finding the key in a photo (any background) ----------
  const AUTO_MIN_SCORE = 0.55;     // best candidate must be at least this key-like to be used without asking
  const AUTO_MARGIN = 0.12;        // ...and beat the runner-up by this much,
  const AUTO_AREA_DOMINANCE = 2.2; // ...or be this many times larger than it (the "main" key)
  const SHOW_MIN_SCORE = 0.3;      // candidates below this aren't offered to the user
  const CAND_MIN_AREA = 0.006, CAND_MAX_AREA = 0.6; // fraction of the photo
  const PLAIN_GRAIN = 12;          // a surface rougher than this (wood is 13 or so, paper 6) hides soft shadows

  // Distance of every pixel from the colour of the surface under the key, as an 8-bit "separation"
  // image. Works on any plain-ish surface, not just white paper. The surface's colour is a gentle
  // slope fitted to the photo's border, because no table is lit evenly: measured against one colour,
  // the tip of a brass key on the darker side of a wooden table counted as wood and was cut off.
  function separation(src, T) {
    const rgb = T(new cv.Mat()); cv.cvtColor(src, rgb, cv.COLOR_RGBA2RGB);
    const lab = T(new cv.Mat()); cv.cvtColor(rgb, lab, cv.COLOR_RGB2Lab);
    const W = lab.cols, H = lab.rows, d = lab.data;
    const band = Math.max(3, Math.round(Math.min(W, H) * 0.04));
    const at = [];
    for (let y = 0; y < H; y += 3) {
      if (y < band || y >= H - band) for (let x = 0; x < W; x += 3) at.push(x, y);
      else { for (let x = 0; x < band; x += 3) at.push(x, y); for (let x = W - band; x < W; x += 3) at.push(x, y); }
    }
    const bg = [0, 1, 2].map(c => fitSurface(at, d, c, W, H));
    const sep = T(new cv.Mat(H, W, cv.CV_8UC1)), sd = sep.data;
    for (let y = 0, i = 0, j = 0; y < H; y++) {
      const v = y / H - 0.5, row = bg.map(k => [k[0] + k[2] * v + k[5] * v * v, k[1] + k[4] * v, k[3]]);
      for (let x = 0; x < W; x++, i++, j += 3) {
        const u = x / W - 0.5;
        const dl = d[j] - (row[0][0] + (row[0][1] + row[0][2] * u) * u);
        const da = d[j + 1] - (row[1][0] + (row[1][1] + row[1][2] * u) * u);
        const db = d[j + 2] - (row[2][0] + (row[2][1] + row[2][2] * u) * u);
        sd[i] = Math.min(255, Math.sqrt(dl * dl + da * da + db * db));
      }
    }
    // How far the bare surface itself strays from that colour: its grain, weave or speckle.
    const own = []; for (let i = 0; i < at.length; i += 8) own.push(sd[at[i + 1] * W + at[i]]);
    const grain = percentile(own, 0.98);
    const surfaceAt = (x, y) => { const u = x / W - 0.5, v = y / H - 0.5; return bg.map(k => k[0] + k[1] * u + k[2] * v + k[3] * u * u + k[4] * u * v + k[5] * v * v); };
    return { rgb, lab, sep, grain, surfaceAt };
  }

  // Least-squares fit of one colour channel over the border: c0 + c1·u + c2·v + c3·u² + c4·uv + c5·v².
  // Fitted twice; the second time without the samples that stood out, like a coin or a sleeve.
  function fitSurface(at, d, ch, W, H) {
    const terms = (x, y) => { const u = x / W - 0.5, v = y / H - 0.5; return [1, u, v, u * u, u * v, v * v]; };
    let k = [0, 0, 0, 0, 0, 0], limit = Infinity;
    for (let pass = 0; pass < 2; pass++) {
      const M = Array.from({ length: 6 }, () => new Float64Array(7)), off = [];
      for (let i = 0; i < at.length; i += 2) {
        const t = terms(at[i], at[i + 1]), val = d[(at[i + 1] * W + at[i]) * 3 + ch];
        if (Math.abs(val - t.reduce((a, q, n) => a + q * k[n], 0)) > limit) continue;
        for (let r = 0; r < 6; r++) { for (let c = 0; c < 6; c++) M[r][c] += t[r] * t[c]; M[r][6] += t[r] * val; }
      }
      for (let c = 0; c < 6; c++) { // Gauss–Jordan with pivoting
        let p = c; for (let r = c + 1; r < 6; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
        [M[c], M[p]] = [M[p], M[c]];
        if (Math.abs(M[c][c]) < 1e-9) continue;
        for (let r = 0; r < 6; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let q = c; q < 7; q++) M[r][q] -= f * M[c][q]; }
      }
      k = M.map((row, c) => (Math.abs(row[c]) < 1e-9 ? 0 : row[6] / row[c]));
      for (let i = 0; i < at.length; i += 14) { const t = terms(at[i], at[i + 1]); off.push(Math.abs(d[(at[i + 1] * W + at[i]) * 3 + ch] - t.reduce((a, q, n) => a + q * k[n], 0))); }
      limit = Math.max(4, 3 * percentile(off, 0.5));
    }
    return k;
  }

  // Shape statistics and a 0–1 "looks like a key" score for one outline (points in photo coords).
  function describe(pts, W, H, source, precise) {
    const n = pts.length / 2;
    let sx = 0, sy = 0;
    for (let i = 0; i < pts.length; i += 2) { sx += pts[i]; sy += pts[i + 1]; }
    const cx = sx / n, cy = sy / n;
    let sxx = 0, syy = 0, sxy = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, onEdge = 0, area = 0;
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i], y = pts[i + 1], dx = x - cx, dy = y - cy;
      sxx += dx * dx; syy += dy * dy; sxy += dx * dy;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x <= 2 || y <= 2 || x >= W - 3 || y >= H - 3) onEdge++;
      const j = (i + 2) % pts.length;
      area += x * pts[j + 1] - pts[j] * y;
    }
    area = Math.abs(area) / 2;
    const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), ca = Math.cos(th), sa = Math.sin(th);
    const NB = 48;
    let umin = 1e9, umax = -1e9, vmin = 1e9, vmax = -1e9;
    const U = new Float32Array(n), V = new Float32Array(n);
    for (let i = 0, k = 0; i < pts.length; i += 2, k++) {
      const dx = pts[i] - cx, dy = pts[i + 1] - cy;
      const u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
      U[k] = u; V[k] = v;
      if (u < umin) umin = u; if (u > umax) umax = u; if (v < vmin) vmin = v; if (v > vmax) vmax = v;
    }
    const L = umax - umin, S = Math.max(1, vmax - vmin);
    const lo = new Float32Array(NB).fill(1e9), hi = new Float32Array(NB).fill(-1e9);
    for (let k = 0; k < n; k++) {
      const b = Math.min(NB - 1, Math.floor((U[k] - umin) / Math.max(1e-6, L) * NB));
      if (V[k] < lo[b]) lo[b] = V[k]; if (V[k] > hi[b]) hi[b] = V[k];
    }
    let w = Array.from({ length: NB }, (_, b) => (hi[b] > lo[b] ? hi[b] - lo[b] : 0));
    for (let b = 1; b < NB; b++) if (!w[b]) w[b] = w[b - 1];
    for (let b = NB - 2; b >= 0; b--) if (!w[b]) w[b] = w[b + 1];
    const avg = (a, i, j) => a.slice(i, j).reduce((p, q) => p + q, 0) / Math.max(1, j - i);
    if (avg(w, 0, 12) < avg(w, NB - 12, NB)) w = w.reverse(); // head (wider end) first
    const bladeRef = Math.max(1, percentile(w.slice(22, 41), 0.5));
    const headMax = Math.max(...w.slice(0, 21));
    const headRatio = headMax / bladeRef;
    const bladeFrac = w.filter(v => v <= bladeRef * 1.3).length / NB;
    // Convex hull (monotone chain on a subsample) for solidity.
    const step = Math.max(1, Math.floor(n / 500)), P = [];
    for (let i = 0; i < n; i += step) P.push([pts[2 * i], pts[2 * i + 1]]);
    P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [], upper = [];
    for (const p of P) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
    for (const p of P.slice().reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
    const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
    let ha = 0;
    for (let i = 0; i < hull.length; i++) { const a = hull[i], b = hull[(i + 1) % hull.length]; ha += a[0] * b[1] - b[0] * a[1]; }
    const solidity = Math.min(1, area / Math.max(1, Math.abs(ha) / 2));
    const areaFrac = area / (W * H), elong = L / S, touches = onEdge / n > 0.012;

    const sElong = clamp((elong - 1.3) / 0.7, 0, 1); // real keys are ~2.2–2.6 long; less when tilted
    const sStruct = clamp((headRatio - 1.15) / 0.5, 0, 1) * clamp((bladeFrac - 0.28) / 0.14, 0, 1);
    const sSolid = clamp((solidity - 0.6) / 0.2, 0, 1);
    const sSize = areaFrac < 0.02 ? clamp((areaFrac - 0.006) / 0.014, 0, 1) : areaFrac > 0.35 ? clamp(1 - (areaFrac - 0.35) / 0.25, 0, 1) : 1;
    const centre = 1 - Math.min(1, Math.hypot(cx / W - 0.5, cy / H - 0.5) / 0.7) * 0.3;
    const tooLong = elong > 6 ? clamp(1 - (elong - 6) / 3.5, 0.1, 1) : 1; // wood-grain strips, pens, cables
    const score = tooLong * (0.3 * sElong + 0.35 * sStruct + 0.15 * sSolid + 0.2 * sSize) * (touches ? 0.35 : 1) * (0.85 + 0.15 * centre);
    return {
      pts, source, precise, score, area, areaFrac, elong, headRatio, bladeFrac, solidity, touches,
      bbox: [x0, y0, x1 - x0 + 1, y1 - y0 + 1], cx, cy,
    };
  }

  function candidatesFromMask(mask, back, W, H, source, precise, out) {
    const cs = new cv.MatVector(), hi = new cv.Mat();
    cv.findContours(mask, cs, hi, cv.RETR_EXTERNAL, precise ? cv.CHAIN_APPROX_NONE : cv.CHAIN_APPROX_SIMPLE);
    for (let i = 0; i < cs.size(); i++) {
      const c = cs.get(i);
      const frac = cv.contourArea(c) * back * back / (W * H);
      if (frac >= CAND_MIN_AREA && frac <= CAND_MAX_AREA && c.data32S.length >= 24) {
        const pts = new Int32Array(c.data32S.length);
        { const c_data32S = c.data32S; for (let k = 0; k < pts.length; k++) pts[k] = Math.round(c_data32S[k] * back); }
        out.push(describe(pts, W, H, source, precise));
      }
      c.delete();
    }
    cs.delete(); hi.delete();
  }

  const bboxIoU = (a, b) => {
    const x0 = Math.max(a[0], b[0]), y0 = Math.max(a[1], b[1]);
    const x1 = Math.min(a[0] + a[2], b[0] + b[2]), y1 = Math.min(a[1] + a[3], b[1] + b[3]);
    const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
    return inter / (a[2] * a[3] + b[2] * b[3] - inter);
  };

  // The colour step across an outline at points along it: just inside against just outside.
  function stepsAcross(p, d, ch, W, H, reach) {
    const n = p.length / 2, out = [];
    for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 600))) {
      const a = (i + 8) % n, b = (i - 8 + n) % n;
      let dx = p[2 * a + 1] - p[2 * b + 1], dy = p[2 * b] - p[2 * a];
      const len = Math.hypot(dx, dy); if (len < 6) continue;
      dx = (dx / len) * reach; dy = (dy / len) * reach;
      const x0 = Math.round(p[2 * i] + dx), y0 = Math.round(p[2 * i + 1] + dy), x1 = Math.round(p[2 * i] - dx), y1 = Math.round(p[2 * i + 1] - dy);
      if (Math.min(x0, x1, y0, y1) < 0 || Math.max(x0, x1) >= W || Math.max(y0, y1) >= H) continue;
      const j = (y0 * W + x0) * ch, k = (y1 * W + x1) * ch;
      let q = 0; for (let c = 0; c < ch; c++) q += (d[j + c] - d[k + c]) ** 2;
      out.push(Math.sqrt(q));
    }
    return out;
  }
  function onEdge(pts, lab, W, H) {
    const steps = stepsAcross(pts, lab, 3, W, H, 5), typical = percentile(steps, 0.5);
    return steps.length ? steps.filter(v => v > typical * 0.3).length / steps.length : 0;
  }

  // Several independent ways to cut objects out of the photo; every outline is scored for how
  // key-like it is. Strategies: (A) brightness (with lighting flattened on light surfaces),
  // (B) colour distance from the surroundings, at two cut-offs, (C) colour clusters at low resolution.
  function findCandidates(src, gray, sepInfo, T) {
    const W = src.cols, H = src.rows, cands = [];
    const k3 = T(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(3, 3)));
    const k5 = T(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(5, 5)));
    const clean = m => { cv.morphologyEx(m, m, cv.MORPH_OPEN, k3); cv.morphologyEx(m, m, cv.MORPH_CLOSE, k5); };

    // A: brightness
    const flat = T(new cv.Mat());
    if (borderMean(gray) > 110) {
      const small = T(new cv.Mat());
      cv.resize(gray, small, new cv.Size(0, 0), 0.25, 0.25, cv.INTER_AREA);
      const ks = Math.max(15, Math.round(Math.min(small.cols, small.rows) * 0.45) | 1);
      const kBig = T(cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(ks, ks)));
      cv.morphologyEx(small, small, cv.MORPH_CLOSE, kBig);
      cv.GaussianBlur(small, small, new cv.Size(9, 9), 0);
      const bg = T(new cv.Mat());
      cv.resize(small, bg, new cv.Size(W, H), 0, 0, cv.INTER_LINEAR);
      cv.divide(gray, bg, flat, 235);
    } else gray.copyTo(flat);
    const blurA = T(new cv.Mat()); cv.GaussianBlur(flat, blurA, new cv.Size(5, 5), 0);
    const mA = T(new cv.Mat());
    cv.threshold(blurA, mA, 0, 255, cv.THRESH_BINARY_INV + cv.THRESH_OTSU);
    if (borderMean(mA) > 127) cv.bitwise_not(mA, mA);
    clean(mA);
    candidatesFromMask(mA, 1, W, H, 'brightness', true, cands);

    // B: colour distance
    const blurB = T(new cv.Mat()); cv.GaussianBlur(sepInfo.sep, blurB, new cv.Size(5, 5), 0);
    const mB = T(new cv.Mat());
    cv.threshold(blurB, mB, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
    clean(mB);
    candidatesFromMask(mB, 1, W, H, 'colour', true, cands);
    // B2: anything that stands out from the surface's own grain. One cut-off for the whole photo
    // loses the darker end of an unevenly lit key; this keeps it (and the shadow, dealt with later).
    const mG = T(new cv.Mat());
    cv.threshold(blurB, mG, clamp(sepInfo.grain * 1.15, 10, 60), 255, cv.THRESH_BINARY);
    clean(mG);
    candidatesFromMask(mG, 1, W, H, 'grain', true, cands);

    // C: colour clusters (coarse; refined later with GrabCut)
    try {
      const sc = Math.min(1, 320 / Math.max(W, H)), sw = Math.round(W * sc), sh = Math.round(H * sc);
      const labS = T(new cv.Mat()); cv.resize(sepInfo.lab, labS, new cv.Size(sw, sh), 0, 0, cv.INTER_AREA);
      const N = sw * sh, samples = T(new cv.Mat(N, 3, cv.CV_32F));
      { const labS_data = labS.data, samples_data32F = samples.data32F; for (let i = 0; i < N * 3; i++) samples_data32F[i] = labS_data[i]; }
      const labels = T(new cv.Mat()), centers = T(new cv.Mat());
      cv.kmeans(samples, 3, labels, new cv.TermCriteria(cv.TermCriteria_EPS + cv.TermCriteria_MAX_ITER, 12, 1.0), 4, cv.KMEANS_PP_CENTERS, centers);
      const border = [0, 0, 0], bandPx = Math.max(2, Math.round(Math.min(sw, sh) * 0.04));
      let nb = 0;
      for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++)
        if (x < bandPx || y < bandPx || x >= sw - bandPx || y >= sh - bandPx) { border[labels.data32S[y * sw + x]]++; nb++; }
      for (let k = 0; k < 3; k++) {
        if (border[k] / nb > 0.35) continue; // that cluster is the surroundings
        const mk = T(new cv.Mat(sh, sw, cv.CV_8UC1));
        { const labels_data32S = labels.data32S, mk_data = mk.data; for (let i = 0; i < N; i++) mk_data[i] = labels_data32S[i] === k ? 255 : 0; }
        clean(mk);
        candidatesFromMask(mk, 1 / sc, W, H, 'clusters', false, cands);
      }
    } catch (e) { console.warn('cluster strategy failed', e); }

    // An outline that cuts straight across the key has nothing to follow there. Count how much of
    // each outline sits on a real change of colour, and trust it less for the rest.
    const soft = T(new cv.Mat()); cv.GaussianBlur(sepInfo.lab, soft, new cv.Size(5, 5), 0);
    for (const c of cands) if (c.precise) c.score *= 0.5 + 0.5 * onEdge(c.pts, soft.data, W, H);
    // Even a bare table splits into something: a patch of wood grain, a shade of paper. Those have next
    // to no change of colour at their edge; a key has five times more.
    for (const c of cands) if (percentile(stepsAcross(c.pts, soft.data, 3, W, H, 10), 0.5) < NO_KEY_CONTRAST) c.score = 0;

    // Dedupe (same object found by several strategies): keep the highest-scoring outline,
    // preferring precise ones when scores are close.
    cands.sort((a, b) => (b.score + (b.precise ? 0.04 : 0)) - (a.score + (a.precise ? 0.04 : 0)));
    const kept = [];
    const mostlyInside = (a, b) => { // is a's box mostly inside b's box (a fragment of the same object)?
      const x0 = Math.max(a[0], b[0]), y0 = Math.max(a[1], b[1]), x1 = Math.min(a[0] + a[2], b[0] + b[2]), y1 = Math.min(a[1] + a[3], b[1] + b[3]);
      return Math.max(0, x1 - x0) * Math.max(0, y1 - y0) / (a[2] * a[3]) > 0.75;
    };
    for (const c of cands) {
      const i = kept.findIndex(k => bboxIoU(k.bbox, c.bbox) > 0.5 || mostlyInside(c.bbox, k.bbox));
      if (i < 0) kept.push(c);
      // Two outlines of one object that are about as key-like: the larger is the more complete one.
      // (Any shadow it takes in is dealt with later; a missing tip can't be.)
      else if (c.precise && c.area > kept[i].area * 1.02 && c.score > kept[i].score * 0.85) kept[i] = { ...c, score: kept[i].score };
    }
    const ranked = kept.filter(c => c.score >= SHOW_MIN_SCORE).slice(0, 4);

    let best = null, auto = false, reason = '';
    if (!ranked.length) reason = NO_KEY;
    else {
      best = ranked[0];
      const next = ranked[1];
      const dominant = next && best.area >= next.area * AUTO_AREA_DOMINANCE;
      if (best.score < AUTO_MIN_SCORE) reason = 'The key isn’t clear in this photo.';
      else if (next && next.score > AUTO_MIN_SCORE - 0.1 && best.score - next.score < AUTO_MARGIN && !dominant) reason = 'More than one shape looks like a key.';
      else auto = true;
    }
    return { candidates: ranked, best, auto, reason, all: kept.slice(0, 8) };
  }

  // GrabCut cut-out, seeded either from a drawn box or from a rough mask. Runs on a crop at
  // reduced size, then scales the result back to the photo.
  function grabCutRegion(rgb, roi, init, T) {
    const crop = T(rgb.roi(roi).clone());
    const sc = Math.min(1, 560 / Math.max(roi.width, roi.height));
    const w = Math.max(8, Math.round(roi.width * sc)), h = Math.max(8, Math.round(roi.height * sc));
    const img = T(new cv.Mat()); cv.resize(crop, img, new cv.Size(w, h), 0, 0, cv.INTER_AREA);
    const m = T(new cv.Mat()), bgd = T(new cv.Mat()), fgd = T(new cv.Mat());
    if (init.box) {
      const r = new cv.Rect(Math.round(init.box.x * sc), Math.round(init.box.y * sc), Math.max(4, Math.round(init.box.w * sc)), Math.max(4, Math.round(init.box.h * sc)));
      cv.grabCut(img, m, r, bgd, fgd, 5, cv.GC_INIT_WITH_RECT);
    } else {
      const coarse = T(new cv.Mat()); cv.resize(init.mask, coarse, new cv.Size(w, h), 0, 0, cv.INTER_NEAREST);
      const ker = (r) => T(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(2 * r + 1, 2 * r + 1)));
      const r1 = Math.max(2, Math.round(Math.min(w, h) * 0.03));
      const grown = T(new cv.Mat()), shrunk = T(new cv.Mat());
      cv.dilate(coarse, grown, ker(r1)); cv.erode(coarse, shrunk, ker(r1));
      m.create(h, w, cv.CV_8UC1); m.setTo(new cv.Scalar(cv.GC_BGD));
      { const coarse_data = coarse.data, grown_data = grown.data, m_data = m.data, shrunk_data = shrunk.data; for (let i = 0; i < m_data.length; i++) m_data[i] = shrunk_data[i] ? cv.GC_FGD : coarse_data[i] ? cv.GC_PR_FGD : grown_data[i] ? cv.GC_PR_BGD : cv.GC_BGD; }
      cv.grabCut(img, m, new cv.Rect(0, 0, w, h), bgd, fgd, 4, cv.GC_INIT_WITH_MASK);
    }
    const fg = T(new cv.Mat(h, w, cv.CV_8UC1));
    { const fg_data = fg.data, m_data = m.data; for (let i = 0; i < fg_data.length; i++) fg_data[i] = (m_data[i] === cv.GC_FGD || m_data[i] === cv.GC_PR_FGD) ? 255 : 0; }
    const up = T(new cv.Mat()); cv.resize(fg, up, new cv.Size(roi.width, roi.height), 0, 0, cv.INTER_LINEAR);
    cv.threshold(up, up, 127, 255, cv.THRESH_BINARY);
    const full = new cv.Mat.zeros(rgb.rows, rgb.cols, cv.CV_8UC1);
    const dst = full.roi(roi); up.copyTo(dst); dst.delete();
    return full;
  }

  // Second GrabCut pass at full resolution, free to move the outline only within a narrow band
  // (±5 px) around the first result. The first pass finds the key; this one restores the cuts.
  function refineBand(rgb, mask, T) {
    const bb = cv.boundingRect(mask);
    const W = rgb.cols, H = rgb.rows, pad = 16;
    const roi = clampRect(bb.x - pad, bb.y - pad, bb.width + 2 * pad, bb.height + 2 * pad, W, H);
    const sc = Math.min(1, 1500 / Math.max(roi.width, roi.height));
    const w = Math.max(8, Math.round(roi.width * sc)), h = Math.max(8, Math.round(roi.height * sc));
    const img = T(new cv.Mat()), m0 = T(new cv.Mat());
    const cropRgb = T(rgb.roi(roi).clone()), cropMask = T(mask.roi(roi).clone());
    cv.resize(cropRgb, img, new cv.Size(w, h), 0, 0, cv.INTER_AREA);
    cv.resize(cropMask, m0, new cv.Size(w, h), 0, 0, cv.INTER_NEAREST);
    const r = Math.max(3, Math.round(5 * sc)), ker = T(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(2 * r + 1, 2 * r + 1)));
    const core = T(new cv.Mat()), wide = T(new cv.Mat());
    cv.erode(m0, core, ker); cv.dilate(m0, wide, ker);
    const m = T(new cv.Mat(h, w, cv.CV_8UC1)), bgd = T(new cv.Mat()), fgd = T(new cv.Mat());
    { const core_data = core.data, m_data = m.data, m0_data = m0.data, wide_data = wide.data; for (let i = 0; i < m_data.length; i++) m_data[i] = core_data[i] ? cv.GC_FGD : m0_data[i] ? cv.GC_PR_FGD : wide_data[i] ? cv.GC_PR_BGD : cv.GC_BGD; }
    cv.grabCut(img, m, new cv.Rect(0, 0, w, h), bgd, fgd, 3, cv.GC_INIT_WITH_MASK);
    const fg = T(new cv.Mat(h, w, cv.CV_8UC1));
    { const fg_data = fg.data, m_data = m.data; for (let i = 0; i < fg_data.length; i++) fg_data[i] = (m_data[i] === cv.GC_FGD || m_data[i] === cv.GC_PR_FGD) ? 255 : 0; }
    const up = T(new cv.Mat());
    if (sc < 1) { cv.resize(fg, up, new cv.Size(roi.width, roi.height), 0, 0, cv.INTER_LINEAR); cv.threshold(up, up, 127, 255, cv.THRESH_BINARY); } else fg.copyTo(up);
    const full = cv.Mat.zeros(H, W, cv.CV_8UC1);
    const dst = full.roi(roi); up.copyTo(dst); dst.delete();
    return full;
  }

  // Keep only the largest solid blob of a mask (holes filled).
  function largestBlob(mask, T) {
    const cs = new cv.MatVector(), hi = new cv.Mat();
    cv.findContours(mask, cs, hi, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
    let bi = -1, ba = 0;
    for (let i = 0; i < cs.size(); i++) { const c = cs.get(i), a = cv.contourArea(c); c.delete(); if (a > ba) { ba = a; bi = i; } }
    const out = cv.Mat.zeros(mask.rows, mask.cols, cv.CV_8UC1);
    if (bi >= 0) cv.drawContours(out, cs, bi, new cv.Scalar(255), -1);
    cs.delete(); hi.delete();
    return out;
  }

  // Settle the outline on the key's real edge. The first cut-out is made by colour or brightness
  // alone, so it takes in the key's shadow, and that partly fills the cuts. Here everything that is
  // surely key and surely surface is marked first; then both sides spread, smoothest ground first,
  // and meet on the sharpest line between them (a watershed). A shadow fades gently into the
  // surface but stops dead at the key, so it ends up outside.
  function settleOutline(mask, { rgb, lab, surfaceAt, grain }, T) {
    const bb = cv.boundingRect(mask), pad = 12, box = clampRect(bb.x - pad, bb.y - pad, bb.width + 2 * pad, bb.height + 2 * pad, mask.cols, mask.rows);
    const part = (m) => { const v = m.roi(box), c = T(v.clone()); v.delete(); return c; };
    const area = cv.countNonZero(mask), W = box.width, H = box.height, size = Math.sqrt(area);
    if (area < 50) return mask;
    const m0 = part(mask), inside = T(new cv.Mat()), outside = T(new cv.Mat()), gap = T(new cv.Mat()), softLab = part(lab);
    cv.distanceTransform(m0, inside, cv.DIST_L2, 5);
    cv.bitwise_not(m0, outside); cv.distanceTransform(outside, gap, cv.DIST_L2, 5);
    cv.GaussianBlur(softLab, softLab, new cv.Size(5, 5), 0);
    const a = inside.data32F, b = gap.data32F, ld = softLab.data;
    const deep = Math.max(5, 0.075 * size), clear = Math.max(3, 0.008 * size);
    const disc = (share) => { const r = Math.max(1, Math.round(share * size)); return T(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(2 * r + 1, 2 * r + 1))); };

    // Tint tells brass from wood: is a pixel the metal right beside it, rather than the surface? Light
    // changes how bright a surface is, not its tint, so tints are compared in proportion to
    // brightness. Where key and surface share a tint (steel on white paper) this says nothing.
    const like = T(cv.Mat.zeros(H, W, cv.CV_8UC1)), face = localFace(a, ld, W, H, deep); const like_data = like.data;
    if (face) for (let i = 0; i < a.length; i++) {
      if (!a[i]) continue;
      const x = i % W, y = (i / W) | 0, f = face.at(x, y), g = surfaceAt(x + box.x, y + box.y);
      const L = ld[i * 3], p = ld[i * 3 + 1] - 128, q = ld[i * 3 + 2] - 128, kf = L / Math.max(1, f[0]), ks = L / Math.max(1, g[0]);
      const fp = (f[1] - 128) * kf, fq = (f[2] - 128) * kf, gp = (g[1] - 128) * ks, gq = (g[2] - 128) * ks;
      if (Math.hypot(fp - gp, fq - gq) <= 10) continue;
      if (Math.hypot(p - fp, q - fq) < Math.hypot(p - gp, q - gq) * 0.5) like_data[i] = 255;
    }
    cv.morphologyEx(like, like, cv.MORPH_OPEN, T(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(3, 3))));
    const metal = T(largestBlob(like, T));

    const side = new Uint8Array(W * H), sharp = sharpness(part(rgb), T);
    for (let i = 0; i < side.length; i++) side[i] = b[i] > clear ? 2 : 0;
    if (grain < PLAIN_GRAIN) {
      const shade = T(cv.Mat.zeros(H, W, cv.CV_8UC1));
      claimShadow(shade.data, a, ld, sharp, size, T, W, H);
      cv.morphologyEx(shade, shade, cv.MORPH_OPEN, disc(0.008));
      { const shade_data = shade.data; for (let i = 0; i < side.length; i++) if (shade_data[i]) side[i] = 2; }
    }
    // Surely key: deep inside the first outline, and clear of any shadow found there.
    const left = T(new cv.Mat(H, W, cv.CV_8UC1)), depth = T(new cv.Mat());
    { const left_data = left.data, m0_data = m0.data; for (let i = 0; i < side.length; i++) left_data[i] = m0_data[i] && !side[i] ? 255 : 0; }
    cv.distanceTransform(left, depth, cv.DIST_L2, 5);
    const dd = depth.data32F, off = Math.max(4, 0.018 * size);
    { const metal_data = metal.data; for (let i = 0; i < side.length; i++) if (!side[i] && (metal_data[i] ? a[i] > 3 : a[i] > deep && dd[i] > off)) side[i] = 1; }
    spread(side, sharp, W, H);
    const out = T(new cv.Mat(H, W, cv.CV_8UC1));
    { const out_data = out.data; for (let i = 0; i < side.length; i++) out_data[i] = side[i] === 1 ? 255 : 0; }
    cv.morphologyEx(out, out, cv.MORPH_OPEN, disc(0.008)); // scraps too thin to be key
    if (cv.countNonZero(out) < area * 0.6) return mask;
    const full = cv.Mat.zeros(mask.rows, mask.cols, cv.CV_8UC1), blob = T(largestBlob(out, T)), dst = full.roi(box);
    blob.copyTo(dst); dst.delete();
    return T(full);
  }

  // Hand the key's shadow to the surface. Walking straight in from the outline, a shadow gets
  // gently darker and then brighter again where the key starts. Only a walk that shows exactly that
  // counts; one that meets a sharp edge, or level ground, was on the key already.
  function claimShadow(shade, a, ld, sharp, size, T, W, H) {
    const L = T(new cv.Mat(H, W, cv.CV_32F)), l = L.data32F;
    for (let i = 0; i < l.length; i++) l[i] = ld[i * 3];
    cv.GaussianBlur(L, L, new cv.Size(0, 0), 3);
    const reach = Math.round(0.2 * size), stride = Math.max(5, 0.02 * size), gentle = clamp(40 * 600 / size, 36, 75), order = Array.from({ length: reach }, () => []);
    for (let i = 0; i < a.length; i++) if (a[i] > 0 && a[i] < reach) order[a[i] | 0].push(i);
    const from = new Int32Array(a.length).fill(-1), first = new Float32Array(a.length), low = new Float32Array(a.length), markAt = new Float32Array(a.length), mark = new Float32Array(a.length);
    for (const ring of order) for (const i of ring) {
      let p = i;
      for (let dy = -W; dy <= W; dy += W) for (let dx = -1; dx <= 1; dx++) if (a[i + dy + dx] < a[p]) p = i + dy + dx;
      if (p === i) continue;
      if (!(a[p] > 0)) { if (sharp[i] <= gentle) { from[i] = p; first[i] = low[i] = mark[i] = l[i]; markAt[i] = a[i]; } continue; }
      if (from[p] < 0) continue;
      if (l[i] > low[p] + 3) {
        if (first[p] - low[p] >= 8) for (let k = p; a[k] > 0 && !shade[k]; k = from[k]) shade[k] = 255;
        continue;
      }
      if (sharp[i] > gentle) continue;
      first[i] = first[p]; low[i] = Math.min(low[p], l[i]); mark[i] = mark[p]; markAt[i] = markAt[p];
      if (a[i] - markAt[i] > stride) {
        if (mark[i] - low[i] < 4) continue; // it stopped getting darker: this is the key's face
        mark[i] = low[i]; markAt[i] = a[i];
      }
      from[i] = p;
    }
  }

  // How fast the colour changes at every pixel, 0 to 255, over a few pixels so grain doesn't count.
  function sharpness(rgb, T) {
    const n = rgb.rows * rgb.cols, sum = new Float32Array(n), ch = T(new cv.MatVector());
    cv.GaussianBlur(rgb, rgb, new cv.Size(7, 7), 0);
    cv.split(rgb, ch);
    for (let c = 0; c < 3; c++) {
      const one = T(ch.get(c)), gx = T(new cv.Mat()), gy = T(new cv.Mat());
      cv.Sobel(one, gx, cv.CV_16S, 1, 0, 3); cv.Sobel(one, gy, cv.CV_16S, 0, 1, 3);
      const x = gx.data16S, y = gy.data16S;
      for (let i = 0; i < n; i++) sum[i] += x[i] * x[i] + y[i] * y[i];
    }
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) out[i] = Math.min(255, Math.sqrt(sum[i]) * 0.75);
    return out;
  }

  // Both sides (1 and 2) claim the unmarked pixels (0), always over the smoothest ground first.
  function spread(side, sharp, W, H) {
    const queues = Array.from({ length: 256 }, () => []), near = [-1, 1, -W, W];
    const claim = (i, level) => {
      const x = i % W;
      for (const d of near) {
        const j = i + d;
        if (j < 0 || j >= side.length || side[j] || (d === -1 && x === 0) || (d === 1 && x === W - 1)) continue;
        side[j] = side[i];
        queues[Math.max(level, sharp[j])].push(j);
      }
    };
    const start = side.length;
    for (let i = 0; i < start; i++) if (side[i]) queues[0].push(i);
    for (let level = 0; level < 256; level++) for (let k = 0; k < queues[level].length; k++) claim(queues[level][k], level);
  }

  // The colour of the key's face around any pixel: the average of face pixels well inside the
  // outline, on a coarse grid, spread outwards so the cells along the edges have a value too.
  function localFace(dd, ld, W, H, band) {
    const cell = Math.max(4, Math.round(band * 0.75)), gw = Math.ceil(W / cell), gh = Math.ceil(H / cell);
    let sum = new Float64Array(gw * gh * 3), n = new Float64Array(gw * gh), total = 0;
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
      const i = y * W + x;
      if (dd[i] <= band) continue;
      const g = ((y / cell) | 0) * gw + ((x / cell) | 0);
      sum[g * 3] += ld[i * 3]; sum[g * 3 + 1] += ld[i * 3 + 1]; sum[g * 3 + 2] += ld[i * 3 + 2]; n[g]++; total++;
    }
    if (total < 15) return null;
    const have = new Uint8Array(gw * gh);
    // Smooth once, then fill outwards ring by ring from the cells that have face in them.
    for (let pass = 0, more = true; more && pass < gw + gh; pass++) {
      const s2 = new Float64Array(sum), n2 = new Float64Array(n);
      more = false;
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        const g = y * gw + x;
        if (pass > 0 && have[g]) continue;
        let a = 0, b = 0, c = 0, w = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
          const k = yy * gw + xx;
          if (!n[k]) continue;
          a += sum[k * 3]; b += sum[k * 3 + 1]; c += sum[k * 3 + 2]; w += n[k];
        }
        if (!w) { more = true; continue; }
        s2[g * 3] = a / w; s2[g * 3 + 1] = b / w; s2[g * 3 + 2] = c / w; n2[g] = 1;
        have[g] = 1;
      }
      sum = s2; n = n2;
    }
    // Between cell centres, blend: a step at a cell border would leave a notch in the outline.
    const v = [0, 0, 0];
    return {
      at(x, y) {
        const gx = clamp(x / cell - 0.5, 0, gw - 1), gy = clamp(y / cell - 0.5, 0, gh - 1);
        const x0 = gx | 0, y0 = gy | 0, x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1), fx = gx - x0, fy = gy - y0;
        const a = (y0 * gw + x0) * 3, b = (y0 * gw + x1) * 3, c = (y1 * gw + x0) * 3, d = (y1 * gw + x1) * 3;
        for (let k = 0; k < 3; k++) v[k] = (sum[a + k] * (1 - fx) + sum[b + k] * fx) * (1 - fy) + (sum[c + k] * (1 - fx) + sum[d + k] * fx) * fy;
        return v;
      },
    };
  }

  function maskFromPoints(pts, W, H) {
    const m = cv.Mat.zeros(H, W, cv.CV_8UC1);
    const c = cv.matFromArray(pts.length / 2, 1, cv.CV_32SC2, Array.from(pts));
    const v = new cv.MatVector(); v.push_back(c);
    cv.drawContours(m, v, 0, new cv.Scalar(255), -1);
    c.delete(); v.delete();
    return m;
  }

  const clampRect = (x, y, w, h, W, H) => {
    const x0 = clamp(Math.round(x), 0, W - 2), y0 = clamp(Math.round(y), 0, H - 2);
    return new cv.Rect(x0, y0, clamp(Math.round(w), 2, W - x0), clamp(Math.round(h), 2, H - y0));
  };

  api.find = (input) => {
    const trash = []; const T = m => { trash.push(m); return m; };
    try {
      const src = T(cv.imread(input)), gray = T(new cv.Mat()); cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
      return findCandidates(src, gray, separation(src, T), T);
    } finally { for (const m of trash) { try { m.delete(); } catch (_) {} } }
  };

  // Main entry: input is a canvas/img. `sel` optionally says which object is the key:
  //   { candidate }  one of the outlines returned earlier (tapped by the user)
  //   { box: {x,y,w,h} }  a rectangle drawn around the key, in photo pixels
  // With no `sel` the best candidate is used if it is clearly the key; otherwise the result has
  // needsPick: true and a list of candidates for the user to choose from.
  api.process = (input, sel = null) => {
    const out = { ok: false, debug: {}, metrics: {}, canSelect: true };
    const trash = [];
    const T = m => { trash.push(m); return m; };
    const fail = msg => { out.error = msg; return out; };
    try {
      const src = T(cv.imread(input));
      const gray = T(new cv.Mat()); cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
      out.warnings = [];
      const W = gray.cols, Hh = gray.rows, imgArea = W * Hh;
      const sepInfo = separation(src, T);

      // 1. Which object is the key?
      let fill0 = null; // single-channel mask, 255 = key
      if (sel && sel.box) {
        const b = sel.box, padX = b.w * 0.12, padY = b.h * 0.12;
        const roi = clampRect(b.x - padX, b.y - padY, b.w + 2 * padX, b.h + 2 * padY, W, Hh);
        fill0 = T(grabCutRegion(sepInfo.rgb, roi, { box: { x: b.x - roi.x, y: b.y - roi.y, w: b.w, h: b.h } }, T));
        fill0 = T(refineBand(sepInfo.rgb, largestBlob(fill0, T), T));
        out.selection = 'box';
      } else {
        let chosen;
        if (sel && sel.candidate) { chosen = sel.candidate; out.selection = 'picked'; }
        else {
          const f = findCandidates(src, gray, sepInfo, T);
          out.candidates = f.candidates.map(c => ({ pts: c.pts, bbox: c.bbox, score: c.score, source: c.source, precise: c.precise }));
          if (!f.auto) { out.needsPick = f.candidates.length > 0; return fail(f.reason); }
          chosen = f.best; out.selection = 'auto';
        }
        out.source = chosen.source;
        fill0 = T(maskFromPoints(chosen.pts, W, Hh));
        if (!chosen.precise) {
          const bb = chosen.bbox, pad = Math.max(bb[2], bb[3]) * 0.1;
          const roi = clampRect(bb[0] - pad, bb[1] - pad, bb[2] + 2 * pad, bb[3] + 2 * pad, W, Hh);
          const sub = T(fill0.roi(roi).clone());
          fill0 = T(grabCutRegion(sepInfo.rgb, roi, { mask: sub }, T));
          fill0 = T(refineBand(sepInfo.rgb, largestBlob(fill0, T), T));
          out.refined = true;
        }
      }
      // Leave the shadow outside, then keep one solid blob.
      fill0 = settleOutline(fill0, sepInfo, T);
      const contours = T(new cv.MatVector()), hier = T(new cv.Mat());
      cv.findContours(fill0, contours, hier, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE);
      let bi = -1, ba = 0;
      for (let i = 0; i < contours.size(); i++) {
        const c = contours.get(i); const a = cv.contourArea(c); c.delete();
        if (a > ba) { ba = a; bi = i; }
      }
      out.metrics.areaPct = +(100 * ba / imgArea).toFixed(2);
      if (bi < 0 || ba < imgArea * 0.004) return fail(NO_KEY);
      const cnt = T(contours.get(bi));
      const fill = T(cv.Mat.zeros(Hh, W, cv.CV_8UC1));
      cv.drawContours(fill, contours, bi, new cv.Scalar(255), -1);
      out.debug.mask = toCanvas(fill);
      const br = cv.boundingRect(cnt);
      const dbg = T(src.clone());
      cv.drawContours(dbg, contours, bi, new cv.Scalar(0, 255, 0, 255), 3);
      out.debug.contour = toCanvas(dbg);

      // Contrast at the key's boundary: the colour just inside the outline against the colour just
      // outside it, point by point, and the typical value. (Averaged over the whole outline first, a
      // shadow on one side cancelled out the bright paper on the other.)
      const near = T(new cv.Mat()), nearGray = T(new cv.Mat());
      cv.GaussianBlur(sepInfo.lab, near, new cv.Size(5, 5), 0); cv.GaussianBlur(gray, nearGray, new cv.Size(5, 5), 0);
      const contrast = percentile(stepsAcross(cnt.data32S, near.data, 3, W, Hh, 6), 0.5);
      const grayJump = percentile(stepsAcross(cnt.data32S, nearGray.data, 1, W, Hh, 6), 0.5);
      out.metrics.contrast = +contrast.toFixed(1);
      if (contrast < LOW_CONTRAST) { out.needsBetter = true; out.warnings.push('The key is close in color to the surface, so the outline may be off. Something darker or more colorful works best.'); }
      if (contrast < NO_KEY_CONTRAST) return fail(NO_KEY);
      if (contrast < MIN_CONTRAST) return fail('The key is too close in color to the surface. Try something darker or more colorful, or more even light.');

      if (ba > imgArea * 0.6) return fail('The key fills too much of the photo. Move back a little.');
      if (br.x <= 2 || br.y <= 2 || br.x + br.width >= W - 2 || br.y + br.height >= Hh - 2)
        return fail('The key touches the edge of the photo. Move back so the whole key is in view.');
      const rr = cv.minAreaRect(cnt);
      const elong = Math.max(rr.size.width, rr.size.height) / Math.max(1, Math.min(rr.size.width, rr.size.height));
      out.metrics.elongation = +elong.toFixed(2);
      if (elong < 1.35) return fail('That doesn’t look like one key. Take it off the ring and keep other things out of the photo.');

      // 3. Principal axis from moments, then rotate horizontal.
      const m = cv.moments(cnt, false);
      const cx = m.m10 / m.m00, cy = m.m01 / m.m00;
      const theta = 0.5 * Math.atan2(2 * m.mu11, m.mu20 - m.mu02);
      const pts = cnt.data32S;
      let maxR = 0;
      for (let i = 0; i < pts.length; i += 2) maxR = Math.max(maxR, Math.hypot(pts[i] - cx, pts[i + 1] - cy));
      const spread = deg => {
        const r = deg * Math.PI / 180, ca = Math.cos(r), sa = Math.sin(r);
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < pts.length; i += 2) {
          const y = -sa * (pts[i] - cx) + ca * (pts[i + 1] - cy);
          if (y < lo) lo = y; if (y > hi) hi = y;
        }
        return hi - lo;
      };
      const tdeg = theta * 180 / Math.PI;
      let ang = spread(tdeg) <= spread(-tdeg) ? tdeg : -tdeg;

      // Axis line on the contour debug image.
      {
        const ctx = out.debug.contour.getContext('2d');
        const r = -ang * Math.PI / 180;
        ctx.strokeStyle = '#ff3b3b'; ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx - Math.cos(r) * maxR, cy - Math.sin(r) * maxR);
        ctx.lineTo(cx + Math.cos(r) * maxR, cy + Math.sin(r) * maxR);
        ctx.stroke();
      }

      const D = 2 * Math.ceil(maxR) + 16;

      // 4. Rotate, then refine the tilt using the blade's straight back edge.
      let s = scanAt(fill, gray, cx, cy, D, ang);
      let a = analyze(s);
      const delta = Math.atan(a.slope) * 180 / Math.PI;
      if (Math.abs(delta) > 0.25) {
        for (const cand of [ang + delta, ang - delta]) {
          const s2 = scanAt(fill, gray, cx, cy, D, cand);
          const a2 = analyze(s2);
          if (Math.abs(a2.slope) < Math.abs(a.slope)) { freeScan(s); s = s2; a = a2; ang = cand; }
          else freeScan(s2);
        }
      }
      trash.push(s.rmask, s.rgray);
      out.metrics.angle = +ang.toFixed(2);
      out.metrics.rotated180 = a.flip;
      out.metrics.backEdge = a.back;

      if (a.bladeLen < a.L * 0.3) return fail('Homebase couldn’t tell the head of the key from the blade. Lay it flat, with the whole key in view.');
      const ratio = a.bladeLen / a.bladeMax;
      out.metrics.ratio = +ratio.toFixed(3);
      if (ratio < 1.5 || ratio > 12) return fail('That doesn’t look like a key. Make sure only the key is in the photo.');
      out.metrics.bladePx = Math.round(a.bladeMax);
      if (a.bladeMax < MIN_BLADE_PX) return fail('The key is too small in the photo. Move closer so it fills more of the frame.');
      if (a.bladeMax < GOOD_BLADE_PX) out.warnings.push('The key is small in the photo. Move closer so its cuts can be measured.');

      const head = headFeatures(a);
      const sg = signature(a);
      // Always put the cut edge on top. A key lying face-down (or upside down) shows its cuts
      // on the other edge; flipping the edges makes both photos read the same.
      {
        const nb = Math.floor(SIG_N * 0.85);
        const depth = arr => { let s = 0; for (let i = 0; i < nb; i++) s += arr[i]; return s; };
        if (depth(sg.bot) > depth(sg.top) * 1.15) { [sg.top, sg.bot] = [sg.bot, sg.top]; out.flippedOver = true; }
      }

      // Outline quality: the blade's back edge is straight on a real key, so a wobbly one means
      // the cut-out is rough (busy surface, shadows, or low contrast).
      {
        const fitEnd = a.bladeStart + Math.floor(a.bladeLen * 0.85);
        const fr = linfit(a.back === 'top' ? a.top : a.bot, a.bladeStart, fitEnd).resid / a.bladeMax;
        out.metrics.edgeRough = +fr.toFixed(3);
        if (fr > MAX_EDGE_ROUGH) { out.needsBetter = true; out.warnings.push('The outline is rough, so the cut depths may be off. A plainer surface and even light will help.'); }
      }

      // Edge-cut check: dimple and laser-cut (sidewinder) keys have straight edges.
      const body = Math.floor(SIG_N * 0.85); // ignore the tapered tip
      const maxTop = Math.max(...sg.top.slice(0, body)), maxBot = Math.max(...sg.bot.slice(0, body));
      out.metrics.maxEdgeCut = +Math.max(maxTop, maxBot).toFixed(3);
      if (Math.max(maxTop, maxBot) < MIN_EDGE_CUT)
        return fail('No cuts found along the edge. It may be a dimple key, a laser-cut key or a blank, and Homebase can only read keys cut along the edge. A locksmith can identify it.');

      // Photo-quality checks: focus (edge transition width) and glare on the key.
      {
        const edgeBand = T(new cv.Mat()), er = T(new cv.Mat()), di = T(new cv.Mat());
        const k7 = T(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(7, 7)));
        cv.dilate(fill, di, k7); cv.erode(fill, er, k7);
        cv.subtract(di, er, edgeBand);
        const gx = T(new cv.Mat()), gy = T(new cv.Mat()), mag = T(new cv.Mat());
        cv.Sobel(gray, gx, cv.CV_32F, 1, 0, 3); cv.Sobel(gray, gy, cv.CV_32F, 0, 1, 3);
        cv.magnitude(gx, gy, mag);
        const md = mag.data32F, bd = edgeBand.data, vals = [];
        for (let i = 0; i < bd.length; i += 3) if (bd[i]) vals.push(md[i]);
        const g90 = percentile(vals, 0.9) / 8; // Sobel 3x3 gain ≈ 8 → grey levels per pixel
        const edgeWidth = g90 > 0 ? grayJump / g90 : 99;
        out.metrics.edgeWidthPx = +edgeWidth.toFixed(2);
        // Sharpness can only be judged where the outline has some brightness contrast.
        if (grayJump >= 12 && edgeWidth > MAX_EDGE_WIDTH) out.warnings.push('The photo looks blurry or out of focus. Hold the phone steady and tap to focus on the key.');
        // Glare: blown-out pixels brighter than the paper, anywhere within the key's convex hull.
        // (Glare that touches an edge merges with the paper and eats into the outline, so it
        // must be looked for outside the silhouette too.)
        const hull = T(new cv.Mat()), hv = T(new cv.MatVector()), hullMask = T(cv.Mat.zeros(Hh, W, cv.CV_8UC1));
        cv.convexHull(cnt, hull, false, true);
        hv.push_back(hull);
        cv.drawContours(hullMask, hv, 0, new cv.Scalar(255), -1);
        // Median keeps a saturated patch at 255 (sensor noise there is clipped) but removes pixel noise.
        const gb = T(new cv.Mat()); cv.medianBlur(gray, gb, 7);
        const gd = gb.data, hd = hullMask.data;
        const paper = percentile(Array.from({ length: 400 }, (_, i) => gd[Math.floor(i / 400 * W)]), 0.5);
        // On overexposed paper (≥ 245) glare can't be told apart from the paper, so skip the check.
        const blownAt = Math.max(250, paper + 10);
        // Glare outside the silhouette (but inside the hull) has merged with the paper and eaten
        // into the outline, which corrupts the cut measurements. Glare inside only hurts OCR.
        let blownIn = 0, blownOut = 0;
        const fd = fill.data;
        if (blownAt <= 254)
          for (let i = 0; i < hd.length; i += 2) if (hd[i] && gd[i] >= blownAt) { if (fd[i]) blownIn++; else blownOut++; }
        const glareFrac = 2 * (blownIn + blownOut) / Math.max(1, ba); // sampled every 2nd pixel; relative to key area
        const edgeGlare = 2 * blownOut / Math.max(1, ba);
        out.metrics.glarePct = +(100 * glareFrac).toFixed(1);
        out.metrics.edgeGlarePct = +(100 * edgeGlare).toFixed(1);
        if (edgeGlare > MAX_EDGE_GLARE)
          return fail('Glare is hiding part of the key’s edge. Move the light or turn the key a little, then retake.');
        if (glareFrac > MAX_GLARE) out.warnings.push('Glare on the key. Move the light or turn the key a little.');
      }

      // 5. Crops in the canonical frame.
      const rect = new cv.Rect(s.xs, s.ys, a.L, a.H);
      const g1 = s.rgray.roi(rect), m1 = s.rmask.roi(rect);
      const keyGray = T(g1.clone()), keyMask = T(m1.clone());
      g1.delete(); m1.delete();
      if (a.flip) { cv.flip(keyGray, keyGray, -1); cv.flip(keyMask, keyMask, -1); }

      // Tone cue: a plastic (car-key) head is usually much darker than the metal blade.
      const medianIn = (x0, x1) => {
        const hs = new Uint32Array(256), gray = keyGray.data, mask = keyMask.data; let n = 0;
        for (let y = 0; y < keyGray.rows; y++) for (let x = x0; x < x1; x++) {
          const i = y * keyGray.cols + x;
          if (mask[i] > 127) { hs[gray[i]]++; n++; }
        }
        let acc = 0;
        for (let v = 0; v < 256; v++) { acc += hs[v]; if (acc >= n / 2) return v; }
        return 128;
      };
      const headTone = medianIn(0, Math.max(1, a.shoulder)), bladeTone = medianIn(a.bladeStart, Math.floor(a.L * 0.9));
      head.f.toneDiff = bladeTone - headTone;
      if (head.f.toneDiff > 45 && head.f.extent > 0.7) head.shape = 'plastic';

      // Rotated debug view with shoulder / blade / reference lines.
      const rgba = T(new cv.Mat()); cv.cvtColor(keyGray, rgba, cv.COLOR_GRAY2RGBA);
      const line = (x1, y1, x2, y2, col) => cv.line(rgba, new cv.Point(x1, y1), new cv.Point(x2, y2), col, 2);
      line(a.shoulder, 0, a.shoulder, a.H - 1, new cv.Scalar(255, 60, 60, 255));
      line(a.bladeStart, 0, a.bladeStart, a.H - 1, new cv.Scalar(255, 170, 0, 255));
      for (const edge of [sg.yT, sg.yB]) line(sg.x0, Math.round(edge(sg.x0)), sg.x1, Math.round(edge(sg.x1)), new cv.Scalar(60, 160, 255, 255));
      cv.rectangle(rgba, new cv.Point(0, head.headTop), new cv.Point(a.shoulder, head.headBot), new cv.Scalar(255, 230, 0, 255), 2);
      out.debug.rotated = toCanvas(rgba);

      // Head crop for OCR (contrast-enhanced).
      const hy0 = clamp(Math.floor(head.headTop) - 6, 0, a.H - 1), hy1 = clamp(Math.ceil(head.headBot) + 6, 0, a.H - 1);
      const hRect = new cv.Rect(0, hy0, clamp(a.shoulder + 6, 4, a.L), Math.max(4, hy1 - hy0 + 1));
      const hv = keyGray.roi(hRect); const headMat = T(hv.clone()); hv.delete();
      const hmv = keyMask.roi(hRect); const headM = T(hmv.clone()); hmv.delete();
      // Paint everything outside the key with the head's median grey, so the paper/head
      // boundary doesn't dominate binarization; only the stamped strokes remain as contrast.
      const hist = new Uint32Array(256);
      { const headM_data = headM.data, headMat_data = headMat.data; for (let i = 0; i < headMat_data.length; i++) if (headM_data[i] > 127) hist[headMat_data[i]]++; }
      let total = 0; for (const v of hist) total += v;
      let med = 128, acc = 0;
      for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= total / 2) { med = v; break; } }
      const outside = T(new cv.Mat()); cv.bitwise_not(headM, outside);
      headMat.setTo(new cv.Scalar(med), outside);
      const headEq = T(new cv.Mat());
      try { const cl = new cv.CLAHE(2.5, new cv.Size(4, 4)); cl.apply(headMat, headEq); cl.delete(); }
      catch (_) { cv.equalizeHist(headMat, headEq); }
      const headBin = T(new cv.Mat());
      const block = Math.max(15, (Math.round(Math.min(headEq.rows, headEq.cols) / 6) | 1));
      cv.adaptiveThreshold(headEq, headBin, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY, block, 10);
      out.headCanvas = toCanvas(headBin);     // dark strokes on white, for OCR
      out.headGrayCanvas = toCanvas(headEq);  // contrast-enhanced grey, second OCR variant

      // Silhouette thumbnail.
      if (out.flippedOver) cv.flip(keyMask, keyMask, 0); // show it the same way round as a face-up key
      const silC = toCanvas(keyMask);
      const sc = Math.min(1, 360 / silC.width);
      const sil = document.createElement('canvas');
      sil.width = Math.max(1, Math.round(silC.width * sc)); sil.height = Math.max(1, Math.round(silC.height * sc));
      sil.getContext('2d').drawImage(silC, 0, 0, sil.width, sil.height);
      out.silhouette = sil.toDataURL('image/png');

      // Overlay for the result screen: key outline plus the head (stamp) and blade (cuts) areas,
      // mapped from the straightened key back into the photo.
      {
        const [ma, mb, mt, mc, md, mty] = s.Mv, det = ma * md - mb * mc;
        const back = (px, py) => {
          const xr = a.flip ? a.L - 1 - px : px, yr = a.flip ? a.H - 1 - py : py;
          const X = xr + s.xs - mt, Y = yr + s.ys - mty;
          return [Math.round((md * X - mb * Y) / det), Math.round((-mc * X + ma * Y) / det)];
        };
        const rect = (x0, y0, x1, y1) => [back(x0, y0), back(x1, y0), back(x1, y1), back(x0, y1)];
        const stepC = Math.max(1, Math.floor(cnt.data32S.length / 2 / 400)), outline = [];
        { const cnt_data32S = cnt.data32S; for (let i = 0; i < cnt_data32S.length; i += 2 * stepC) outline.push([cnt_data32S[i], cnt_data32S[i + 1]]); }
        out.overlay = {
          outline,
          head: rect(0, head.headTop, a.shoulder, head.headBot),
          blade: rect(a.bladeStart, 0, a.L - 1, a.H - 1),
          width: W, height: Hh,
        };
      }

      Object.assign(out, {
        ok: true, sig: sg.sig, top: sg.top, bot: sg.bot, ratio,
        headShape: head.shape, headFeat: head.f,
      });
      return out;
    } catch (e) {
      console.error(e);
      console.error(e);
      return fail('That photo couldn’t be read. Try another one.');
    } finally {
      for (const m of trash) { try { m.delete(); } catch (_) {} }
    }
  };

  return api;
})();
