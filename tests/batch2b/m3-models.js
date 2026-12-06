/* math/js/extremum-model.js 的单元测试（任务书第 6.1 节）：由 tests/batch2b-models.test.js 引入。
 *   表里每一格；riverSum、squareSum、rectEF、foldA 在范围内取 1000 个点数值求最小，和准确值相差 < 0.01；
 *   「正方形里的直角」每个 t 都满足 AE ⊥ DF、P 到 (0, 2) 的距离为 2；diameterMin、lineCircleMin。
 */
"use strict";
var describe = require("node:test").describe;
var it = require("node:test").it;
var assert = require("node:assert/strict");

var M = require("../../math/js/extremum-model.js");

function near(a, b, tol, what) { assert.ok(Math.abs(a - b) < (tol || 1e-9), (what || "") + " 期望 " + b + "，实际 " + a); }
function nearP(p, q, tol, what) { near(p[0], q[0], tol, what); near(p[1], q[1], tol, what); }
// 在 [a, b] 上等距取 n 个点，求最小值和取到的位置
function scanMin(f, a, b, n) {
  var best = Infinity, at = a;
  for (var i = 0; i < n; i++) {
    var x = a + (b - a) * i / (n - 1), v = f(x);
    if (v < best) { best = v; at = x; }
  }
  return { v: best, x: at };
}

describe("extremum-model：mirror", function () {
  it("河边取水：A′(0, −3)，最优 x = 4.5，最小值 2√13 ≈ 7.21", function () {
    var r = M.riverMin();
    assert.deepEqual(M.RIVER.A, [0, 3]);
    assert.deepEqual(M.RIVER.B, [6, 1]);
    nearP(r.A1, [0, -3]);
    near(r.x, 4.5);
    near(r.value, 2 * Math.sqrt(13));
    near(M.riverSum(4.5), 2 * Math.sqrt(13), 1e-12);
    assert.equal(r.exact, "2√13");
    assert.equal(r.value.toFixed(2), "7.21");
    var s = scanMin(M.riverSum, -1, 9, 1000);
    near(s.v, r.value, 0.01, "数值求最小");
    near(s.x, 4.5, 0.02);
    assert.ok(M.riverSum(3) > r.value + 0.02, "x = 3 时还能更小");
  });
  it("正方形对角线：最优 P(4/3, 4/3)，最小值 DE = 2√5 ≈ 4.47；中心 2 + 2√2 ≈ 4.83；P 在 A 时 6", function () {
    var r = M.squareMin();
    nearP(r.P, [4 / 3, 4 / 3]);
    nearP(r.D, [0, 4]);
    near(r.value, 2 * Math.sqrt(5));
    near(M.squareSum(r.s), r.value);
    assert.equal(r.exact, "2√5");
    assert.equal(r.value.toFixed(2), "4.47");
    near(M.squareSum(0.5), 2 + 2 * Math.SQRT2);
    assert.equal(M.squareSum(0.5).toFixed(2), "4.83");
    near(M.squareSum(0), 6);
    var s = scanMin(M.squareSum, 0, 1, 1000);
    near(s.v, r.value, 0.01, "数值求最小");
  });
});

describe("extremum-model：perp", function () {
  it("点到直线：垂足 (2, 0)，最小值 3", function () {
    var r = M.perpMin();
    nearP(r.foot, [2, 0]);
    near(r.value, 3);
    near(M.perpDist(2), 3);
    assert.equal(r.exact, "3");
    near(scanMin(M.perpDist, -1, 6, 1000).v, 3, 0.01);
  });
  it("矩形的对角线：EF 恒等于 CP；最小值 4.8，P(2.88, 3.84)；中点 5；P 在 A 时 6", function () {
    for (var i = 0; i <= 100; i++) {
      var q = M.rectEF(i / 100);
      near(q.EF, q.CP, 1e-9, "s = " + i / 100);
      near(q.E[0], 0); near(q.F[1], 0);           // E 在 AC 上，F 在 BC 上
      near(q.E[1], q.P[1]); near(q.F[0], q.P[0]); // PE ⊥ AC，PF ⊥ BC
    }
    var r = M.rectMin();
    near(r.value, 4.8);
    nearP(r.P, [2.88, 3.84]);
    near(r.s, 0.36);
    near(M.rectEF(0.5).EF, 5);
    near(M.rectEF(0).EF, 6);
    assert.equal(r.exact, "4.8");
    near(scanMin(function (s) { return M.rectEF(s).EF; }, 0, 1, 1000).v, 4.8, 0.01);
  });
});

describe("extremum-model：circle", function () {
  it("正方形里的直角：每个 t 都有 AE ⊥ DF、P 到 (0, 2) 的距离为 2；t 从 0 到 4 时 P 从 D 走到 (2, 2)", function () {
    for (var i = 0; i <= 400; i++) {
      var r = M.rightP(i / 100);
      near(r.dot, 0, 1e-9, "AE·DF，t = " + i / 100);
      near(M.dist(r.P, [0, 2]), 2, 1e-9, "OP，t = " + i / 100);
    }
    nearP(M.rightP(0).P, [0, 0]);
    nearP(M.rightP(4).P, [2, 2]);
  });
  it("CP 最小值 2√5 − 2 ≈ 2.47，在 t = 2√5 − 2 ≈ 2.47 时取到（在范围内）", function () {
    var r = M.rightMin(), v = 2 * Math.sqrt(5) - 2;
    near(r.value, v);
    near(r.t, v);
    assert.ok(r.t > 0 && r.t < 4);
    near(M.rightP(r.t).CP, v, 1e-9);
    assert.equal(r.exact, "2√5 − 2");
    assert.equal(v.toFixed(2), "2.47");
    near(scanMin(function (t) { return M.rightP(t).CP; }, 0, 4, 1000).v, v, 0.01);
  });
  it("轨迹 rightTrail：t 从 0 到 4，点都在圆上", function () {
    var tr = M.rightTrail(0.1);
    assert.equal(tr.length, 41);
    tr.forEach(function (p) { near(M.dist(p, [0, 2]), 2, 1e-3); });
    nearP(tr[0], [0, 0]); nearP(tr[40], [2, 2]);
  });
  it("折叠：EA′ 恒等于 5；EC = 13；A′C 最小值 8，在 f = 7.5 时取到，A′(60/13, 90/13)", function () {
    for (var i = 1; i <= 120; i++) near(M.foldA(i / 10).EA1, 5, 1e-9, "f = " + i / 10);
    var r = M.foldMin();
    near(r.EC, 13);
    near(r.value, 8);
    near(r.f, 7.5);
    nearP(r.A1, [60 / 13, 90 / 13]);
    nearP(M.foldA(7.5).A1, [60 / 13, 90 / 13]);
    near(M.foldA(7.5).A1C, 8, 1e-9);
    assert.equal(M.foldA(7.5).A1C.toFixed(2), "8.00");
    var s = scanMin(function (f) { return M.foldA(f).A1C; }, 0.001, 12, 1000);
    near(s.v, 8, 0.01, "数值求最小");
  });
});

describe("extremum-model：只用于题目的计算", function () {
  it("diameterMin(4, 5) = 3；lineCircleMin(2, 5) = 3", function () {
    assert.equal(M.diameterMin(4, 5), 3);
    assert.equal(M.lineCircleMin(2, 5), 3);
  });
  it("rightMark：直角符号的三个点", function () {
    var m = M.rightMark([0, 0], [0, 4], [4, 0], 0.5);
    assert.deepEqual(m, [[0, 0.5], [0.5, 0.5], [0.5, 0]]);
  });
});
