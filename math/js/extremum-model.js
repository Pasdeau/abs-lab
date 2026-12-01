/* ABS-LAB「最短路径与最值」的数学模型（math/extremum.html 六个小场景 + 题库 math-m3.json 里的数值和题图）
 *
 * 浏览器里是 window.ABSMathExtr，node 里 require 得到同一个对象：
 *   - math/extremum.html 用它算读数、最值、对称点、交点和轨迹；
 *   - tests/batch2b/m3-models.js 核对任务书 6.1 节表里的每一格；tests/batch2b/m3-content.js 用它重新算题目里的数值、核对题图。
 * 坐标都是世界坐标（y 轴向上），页面和题图共用。每个场景给出最值的准确值字符串（页面显示用）和小数（测试核对用）。
 * 几何函数用 shared/svgkit.js 的 geo（浏览器里先加载 svgkit.js；node 里 require）。
 * 全部是初中内容；式子里的减号写「−」，根号写「√」。语法不超过 ES2019，与 shared/*.js 一样用 var + function。
 */
(function (root, factory) {
  var G = null;
  if (typeof module === "object" && module.exports) {
    G = require("../../shared/svgkit.js").geo;
  } else if (root && root.ABSLabSVG) {
    G = root.ABSLabSVG.geo;
  }
  var api = factory(G);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.ABSMathExtr = api;
})(typeof window !== "undefined" ? window : null, function (geo) {
  "use strict";

  /* ---------- 小工具（geo 没加载时也能用的几个） ---------- */
  function dist(A, B) { var dx = B[0] - A[0], dy = B[1] - A[1]; return Math.sqrt(dx * dx + dy * dy); }
  function lerp(A, B, t) { return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]; }
  function foot(P, A, B) {
    if (geo) return geo.foot(P, A, B);
    var dx = B[0] - A[0], dy = B[1] - A[1], L = dx * dx + dy * dy;
    var t = L > 0 ? ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / L : 0;
    return lerp(A, B, t);
  }
  function reflect(P, A, B) {
    if (geo) return geo.reflect(P, A, B);
    var F = foot(P, A, B);
    return [2 * F[0] - P[0], 2 * F[1] - P[1]];
  }
  function intersect(A, B, C, D) {
    if (geo) return geo.intersect(A, B, C, D);
    var rx = B[0] - A[0], ry = B[1] - A[1], sx = D[0] - C[0], sy = D[1] - C[1];
    var den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-12) return null;
    var t = ((C[0] - A[0]) * sy - (C[1] - A[1]) * sx) / den;
    return [A[0] + t * rx, A[1] + t * ry];
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  // 四位小数（题图坐标、测试比较用）；−0 写成 0
  function r4(v) { var r = Math.round(v * 10000) / 10000; return r === 0 ? 0 : r; }
  function r4p(p) { return [r4(p[0]), r4(p[1])]; }
  var SQ3 = Math.sqrt(3), SQ5 = Math.sqrt(5), SQ13 = Math.sqrt(13);

  /* ==================== 情境 mirror ==================== */
  // 河边取水：l 是 y = 0；A(0, 3)、B(6, 1)；P(x, 0)
  var RIVER = { A: [0, 3], B: [6, 1], l: [[-1, 0], [9, 0]], x0: -1, x1: 9 };
  function riverSum(x) {
    var P = [x, 0];
    return dist(P, RIVER.A) + dist(P, RIVER.B);
  }
  function riverMin() {
    var A1 = [RIVER.A[0], -RIVER.A[1]];                    // A 关于 l 的对称点
    var P = intersect(A1, RIVER.B, [0, 0], [1, 0]);        // A′B 与 l 的交点
    return { A1: A1, x: P[0], P: [P[0], 0], value: dist(A1, RIVER.B), exact: "2√13", approx: "7.21" };
  }

  // 正方形对角线：A(0,0)、B(4,0)、C(4,4)、D(0,4)，E(2,0)；P = A + s·(C − A)
  var SQUARE = { A: [0, 0], B: [4, 0], C: [4, 4], D: [0, 4], E: [2, 0] };
  function squareP(s) { return lerp(SQUARE.A, SQUARE.C, s); }
  function squareSum(s) {
    var P = squareP(s);
    return dist(P, SQUARE.E) + dist(P, SQUARE.B);
  }
  function squareMin() {
    // B 关于 AC 的对称点是 D；DE 与 AC 的交点
    var D = reflect(SQUARE.B, SQUARE.A, SQUARE.C);
    var P = intersect(D, SQUARE.E, SQUARE.A, SQUARE.C);
    return { D: D, s: P[0] / 4, P: P, value: dist(D, SQUARE.E), exact: "2√5", approx: "4.47",
      center: { s: 0.5, value: squareSum(0.5), exact: "2 + 2√2" }, atA: { s: 0, value: squareSum(0) } };
  }

  /* ==================== 情境 perp ==================== */
  // 点到直线：l 是 y = 0；A(2, 3)；P(x, 0)
  var PERP = { A: [2, 3], l: [[-1, 0], [6, 0]], x0: -1, x1: 6 };
  function perpDist(x) { return dist([x, 0], PERP.A); }
  function perpMin() {
    var H = foot(PERP.A, [0, 0], [1, 0]);
    return { foot: H, x: H[0], value: dist(PERP.A, H), exact: "3", approx: "3.00" };
  }

  // 矩形的对角线：C(0,0)、A(0,6)、B(8,0)；P = A + s·(B − A)，PE ⊥ AC 于 E，PF ⊥ BC 于 F
  var RECT = { C: [0, 0], A: [0, 6], B: [8, 0] };
  function rectEF(s) {
    var P = lerp(RECT.A, RECT.B, s);
    var E = foot(P, RECT.C, RECT.A), F = foot(P, RECT.C, RECT.B);
    return { s: s, P: P, E: E, F: F, EF: dist(E, F), CP: dist(RECT.C, P) };
  }
  function rectMin() {
    var H = foot(RECT.C, RECT.A, RECT.B);
    var s = dist(RECT.A, H) / dist(RECT.A, RECT.B);
    return { s: s, P: H, value: dist(RECT.C, H), exact: "4.8", approx: "4.80",
      mid: { s: 0.5, value: rectEF(0.5).EF }, atA: { s: 0, value: rectEF(0).EF } };
  }

  /* ==================== 情境 circle ==================== */
  // 正方形里的直角：A(0,4)、B(4,4)、C(4,0)、D(0,0)；E(t, 0) 在 DC 上，F(4, t) 在 CB 上；P = AE 与 DF 的交点
  var RIGHT = { A: [0, 4], B: [4, 4], C: [4, 0], D: [0, 0], O: [0, 2], r: 2, t0: 0, t1: 4 };
  function rightP(t) {
    t = clamp(t, 0, 4);
    var E = [t, 0], F = [4, t];
    var P = intersect(RIGHT.A, E, RIGHT.D, F) || RIGHT.D.slice();
    var ae = [E[0] - RIGHT.A[0], E[1] - RIGHT.A[1]], df = [F[0] - RIGHT.D[0], F[1] - RIGHT.D[1]];
    return { t: t, E: E, F: F, P: P, dot: ae[0] * df[0] + ae[1] * df[1], OP: dist(P, RIGHT.O), CP: dist(RIGHT.C, P) };
  }
  function rightMin() {
    var CO = dist(RIGHT.C, RIGHT.O);
    var P = lerp(RIGHT.O, RIGHT.C, RIGHT.r / CO);          // CO 与圆的交点
    var t = 4 * P[1] / P[0];                                // DF 过 D(0,0) 和 P：F(4, t)
    return { t: t, P: P, CO: CO, value: CO - RIGHT.r, exact: "2√5 − 2", approx: "2.47" };
  }
  // P 的轨迹：t 从 0 到 4 每隔 step 取一点（实际结果图、页面上的轨迹小点）
  function rightTrail(step) {
    step = step > 0 ? step : 0.1;
    var out = [], n = Math.round(4 / step);
    for (var i = 0; i <= n; i++) out.push(r4p(rightP(i * 4 / n).P));
    return out;
  }

  // 折叠：A(0,0)、B(0,10)、C(12,10)、D(12,0)；E(0,5)；F(f, 0)（0 < f ≤ 12）；A′ = A 关于 EF 的对称点
  var FOLD = { A: [0, 0], B: [0, 10], C: [12, 10], D: [12, 0], E: [0, 5], f0: 0.5, f1: 12 };
  function foldA(f) {
    var F = [f, 0], A1 = reflect(FOLD.A, FOLD.E, F);
    return { f: f, F: F, A1: A1, EA1: dist(FOLD.E, A1), A1C: dist(A1, FOLD.C) };
  }
  function foldMin() {
    var EC = dist(FOLD.E, FOLD.C), r = dist(FOLD.E, FOLD.A);
    var A1 = lerp(FOLD.E, FOLD.C, r / EC);                  // A′ 落在线段 EC 上
    // F 在 AD 上且 FA = FA′（EF 是 AA′ 的垂直平分线）：f² = (f − x)² + y²
    var f = (A1[0] * A1[0] + A1[1] * A1[1]) / (2 * A1[0]);
    return { f: f, A1: A1, EC: EC, r: r, value: EC - r, exact: "8", approx: "8.00" };
  }

  /* ==================== 只用于题目和测试的计算 ==================== */
  function diameterMin(ab, h) { return h - ab / 2; }      // 直角顶点在以 AB 为直径的圆上；C 到圆心的距离是 h
  function lineCircleMin(r, d) { return d - r; }

  /* ==================== 题图（第 6.3 节的坐标） ==================== */
  function T(at, s, pos) { return { t: "text", at: r4p(at), s: s, pos: pos }; }
  function Pt(at, label, pos) { var o = { t: "point", at: r4p(at) }; if (label) { o.label = label; o.pos = pos; } return o; }
  function Sg(a, b, extra) {
    var o = { t: "segment", a: r4p(a), b: r4p(b) };
    if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) o[k] = extra[k];
    return o;
  }
  function riverFig(withP) {
    var A = [1, 3], B = [6, 1], items = [Sg([-1, 0], [9, 0]), T([9, 0], "l", "ne"), Pt(A, "A", "n"), Pt(B, "B", "n")];
    if (withP) {
      var P = [4.75, 0];
      items.push(Sg(A, P, { accent: true }), Sg(P, B, { accent: true }), Pt(P, "P", "s"));
    }
    return { view: [-1.5, 9.5, -0.9, 3.8], aspect: "equal", axes: null, maxHeight: 170, alt: withP ? "河岸 l 和村庄 A、B，P 是使 PA + PB 最小的点" : "河岸 l 和同侧的村庄 A、B", items: items };
  }
  function figures() {
    var sqP = [2.5, 2.5];
    var rt34 = { C: [0, 0], A: [0, 3], B: [4, 0], P: [2, 1.5] };
    var rt68 = { C: [0, 0], A: [0, 6], B: [8, 0], P: [4, 3], E: [0, 3], F: [4, 0] };
    var fd = foldA(6);
    var dmP = [-1, SQ3];
    var rh = { A: [2, 2 * SQ3], B: [0, 0], C: [4, 0], D: [6, 2 * SQ3], E: [2, 0], P: [4.5, 1.5 * SQ3] };
    var lc = { O: [0, 5], r: 2, P: [-1.2, 3.4], Q: [2, 0] };
    return {
      "m-m3-tt-river": [riverFig(false)],
      "m-m3-tt-square": [{
        view: [-0.7, 4.7, -0.7, 4.7], aspect: "equal", axes: null, maxHeight: 180, alt: "正方形 ABCD，E 是 AB 的中点，P 在对角线 AC 上",
        items: [
          { t: "polygon", pts: [SQUARE.A, SQUARE.B, SQUARE.C, SQUARE.D].map(r4p), fill: false },
          Sg(SQUARE.A, SQUARE.C, { dash: true }),
          Sg(sqP, SQUARE.E, { accent: true }), Sg(sqP, SQUARE.B, { accent: true }),
          T(SQUARE.A, "A", "sw"), T(SQUARE.B, "B", "se"), T(SQUARE.C, "C", "ne"), T(SQUARE.D, "D", "nw"),
          Pt(SQUARE.E, "E", "s"), Pt(sqP, "P", "nw")
        ]
      }],
      "m-m3-tt-perp": [{
        view: [-0.8, 4.8, -0.7, 3.7], aspect: "equal", axes: null, maxHeight: 170, alt: "直角三角形 ABC，P 在斜边 AB 上",
        items: [
          { t: "polygon", pts: [rt34.C, rt34.A, rt34.B].map(r4p), fill: false },
          Sg(rt34.C, rt34.P, { accent: true }),
          T(rt34.C, "C", "sw"), T(rt34.A, "A", "nw"), T(rt34.B, "B", "se"), Pt(rt34.P, "P", "ne"),
          T([0, 1.5], "3", "w"), T([2, 0], "4", "s")
        ]
      }],
      "m-m3-tt-rect": [{
        view: [-1, 9, -0.9, 6.8], aspect: "equal", axes: null, maxHeight: 180, alt: "直角三角形 ABC，P 在斜边 AB 上，PE ⊥ AC，PF ⊥ BC",
        items: [
          { t: "polygon", pts: [rt68.C, rt68.A, rt68.B].map(r4p), fill: false },
          Sg(rt68.P, rt68.E), Sg(rt68.P, rt68.F), Sg(rt68.E, rt68.F, { accent: true }),
          T(rt68.C, "C", "sw"), T(rt68.A, "A", "nw"), T(rt68.B, "B", "se"), Pt(rt68.P, "P", "ne"),
          T(rt68.E, "E", "w"), T(rt68.F, "F", "s")
        ]
      }],
      "m-m3-tt-radius": [{
        view: [-1, 13, -1, 11], aspect: "equal", axes: null, maxHeight: 200, alt: "矩形 ABCD，E 是 AB 的中点，沿 EF 折叠，A 落在 A′",
        items: [
          { t: "polygon", pts: [FOLD.A, FOLD.B, FOLD.C, FOLD.D].map(r4p), fill: false },
          Sg(FOLD.E, fd.F, { dash: true }),
          Sg(FOLD.E, fd.A1, { accent: true }), Sg(fd.F, fd.A1, { accent: true }),
          T(FOLD.A, "A", "sw"), T(FOLD.B, "B", "nw"), T(FOLD.C, "C", "ne"), T(FOLD.D, "D", "se"),
          Pt(FOLD.E, "E", "w"), Pt(fd.F, "F", "s"), Pt(fd.A1, "A′", "ne")
        ]
      }],
      "m-m3-tt-diameter": [{
        view: [-3, 3, -0.8, 5.8], aspect: "equal", axes: null, maxHeight: 190, alt: "线段 AB，∠APB = 90°，C 在 AB 的垂直平分线上",
        items: [
          Sg([-2, 0], [2, 0]), Sg([-2, 0], dmP), Sg(dmP, [2, 0]), Sg(dmP, [0, 5], { dash: true }),
          T([-2, 0], "A", "sw"), T([2, 0], "B", "se"), Pt(dmP, "P", "nw"), Pt([0, 5], "C", "n")
        ]
      }],
      "m-m3-tr-rhombus": [{
        view: [-0.8, 6.8, -0.8, 4.2], aspect: "equal", axes: null, maxHeight: 170, alt: "菱形 ABCD，E 是 BC 的中点，P 在对角线 BD 上",
        items: [
          { t: "polygon", pts: [rh.A, rh.B, rh.C, rh.D].map(r4p), fill: false },
          Sg(rh.B, rh.D, { dash: true }),
          Sg(rh.P, rh.E, { accent: true }), Sg(rh.P, rh.C, { accent: true }),
          T(rh.A, "A", "nw"), T(rh.B, "B", "sw"), T(rh.C, "C", "se"), T(rh.D, "D", "ne"),
          Pt(rh.E, "E", "s"), Pt(rh.P, "P", "nw")
        ]
      }],
      "m-m3-tr-linecircle": [{
        view: [-4.5, 4.5, -0.8, 7.5], aspect: "equal", axes: null, maxHeight: 190, alt: "⊙O 和直线 l，P 在圆上，Q 在 l 上",
        items: [
          { t: "circle", c: r4p(lc.O), r: lc.r, fill: false },
          Sg([-4, 0], [4, 0]), T([4, 0], "l", "ne"),
          Sg(lc.P, lc.Q, { accent: true }),
          Pt(lc.O, "O", "e"), Pt(lc.P, "P", "w"), Pt(lc.Q, "Q", "s")
        ]
      }],
      "m-m3-inv": [riverFig(true)]
    };
  }

  // 直角符号：顶点 V，两条边分别指向 U、W，边长 k（世界单位）。返回折线的三个点
  function rightMark(V, U, W, k) {
    var a = [U[0] - V[0], U[1] - V[1]], b = [W[0] - V[0], W[1] - V[1]];
    var la = Math.sqrt(a[0] * a[0] + a[1] * a[1]) || 1, lb = Math.sqrt(b[0] * b[0] + b[1] * b[1]) || 1;
    a = [a[0] / la * k, a[1] / la * k]; b = [b[0] / lb * k, b[1] / lb * k];
    return [[V[0] + a[0], V[1] + a[1]], [V[0] + a[0] + b[0], V[1] + a[1] + b[1]], [V[0] + b[0], V[1] + b[1]]];
  }

  return {
    RIVER: RIVER, SQUARE: SQUARE, PERP: PERP, RECT: RECT, RIGHT: RIGHT, FOLD: FOLD,
    riverSum: riverSum, riverMin: riverMin,
    squareP: squareP, squareSum: squareSum, squareMin: squareMin,
    perpDist: perpDist, perpMin: perpMin,
    rectEF: rectEF, rectMin: rectMin,
    rightP: rightP, rightMin: rightMin, rightTrail: rightTrail,
    foldA: foldA, foldMin: foldMin,
    diameterMin: diameterMin, lineCircleMin: lineCircleMin,
    figures: figures, rightMark: rightMark, r4: r4, dist: dist,
    SQ3: SQ3, SQ5: SQ5, SQ13: SQ13
  };
});
