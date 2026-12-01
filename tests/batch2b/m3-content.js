/* M3 题库 shared/quiz/items/math-m3.json 的内容核对（任务书 3.3、6.3 节）：由 tests/batch2b-content.test.js 引入。
 *   1. 结构：逐题核对 id、题型、kp、情境、选项和理由的显示顺序（id 依次 a、b、c、d / r1、r2）、标签、正确项、部件、retest、explain。
 *   2. 数值：用 math/js/extremum-model.js 和 ABSLabSVG.geo 重新算出每个最值和干扰项，断言 correct 指向算出来的选项，
 *      干扰项的值和括号里写的情况对得上。
 *   3. 位置：正确选项、正确理由的位置序列与任务书一致，至少一处相邻同位（不是严格交替），同一位置不超过一半、不连续 3 道。
 *   4. 理由里不出现正确选项中的数值；「隐圆」只以「隐藏的圆（解题时常叫『隐圆』）」的写法出现（题目里不出现）。
 *   5. 题图：由 ABSMathExtr.figures() 生成，逐项比对；再按 6.3 节的坐标核对（点在线上、对称点、垂足、圆上……）。
 */
"use strict";
var describe = require("node:test").describe;
var it = require("node:test").it;
var assert = require("node:assert/strict");
var fs = require("node:fs");
var path = require("node:path");

var core = require("../../shared/quiz/core.js");
var M = require("../../math/js/extremum-model.js");
var geo = require("../../shared/svgkit.js").geo;

var ITEMS = path.join(__dirname, "..", "..", "shared", "quiz", "items");
var BANK = JSON.parse(fs.readFileSync(path.join(ITEMS, "math-m3.json"), "utf8")).items;
var EVERY = [];
fs.readdirSync(ITEMS).filter(function (f) { return /\.json$/.test(f); }).sort().forEach(function (f) {
  EVERY = EVERY.concat(JSON.parse(fs.readFileSync(path.join(ITEMS, f), "utf8")).items);
});
var TAGS = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "shared", "quiz", "misconceptions.json"), "utf8")).tags;
var SEARCH = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "shared", "search-index.json"), "utf8")).items;
var KEYS = {};
SEARCH.forEach(function (x) { KEYS[x.s + ":" + x.k] = true; });

/* ---------- 题目表（照抄任务书 6.3 节）：[选项 id, 文字, 标签] ---------- */
var SPEC = {
  "m-m3-poe": { type: "predict", ctx: "正方形里交点 P 的路线", kp: ["c21-3-6"], widget: "m3-circle",
    ans: [["a", "一条线段", null], ["b", "一段圆弧", null], ["c", "一条折线", null], ["d", "没有规律", null]], correct: "b", rs: null },
  "m-m3-tt-river": { type: "twotier", ctx: "河边取水点", kp: ["p5-1-1", "c15-1-2", "c6-2-3"],
    ans: [["a", "A 到 l 的垂足", "footalways"], ["b", "A、B 到 l 的两个垂足连线的中点", "middleguess"], ["c", "作 A 关于 l 的对称点 A′，A′B 与 l 的交点", null]], correct: "c",
    rs: [["r1", "PA = PA′，把 PA + PB 变成 A′ 到 B 的折线，两点之间线段最短", null], ["r2", "求最短就作垂线，垂线段最短", "footalways"]], rc: "r1" },
  "m-m3-tt-square": { type: "twotier", ctx: "正方形对角线上的点", kp: ["c21-3-6", "c15-1-2"],
    ans: [["a", "2√5", null], ["b", "2 + 2√2（P 在正方形中心时）", "middleguess"], ["c", "6（P 与 A 重合时）", null]], correct: "a",
    rs: [["r1", "P 在对角线中点时最对称，和最小", "middleguess"], ["r2", "正方形关于 AC 对称，PB = PD，把 PE + PB 变成 PE + PD", null]], rc: "r2" },
  "m-m3-tt-perp": { type: "twotier", ctx: "斜边上的点到直角顶点", kp: ["c7-1-3"],
    ans: [["a", "5/2（P 是 AB 中点时）", "middleguess"], ["b", "3（P 与 A 重合时）", null], ["c", "12/5", null]], correct: "c",
    rs: [["r1", "斜边上的中线最特殊，所以最短", "middleguess"], ["r2", "连接直线外一点与直线上各点的所有线段中，垂线段最短", null]], rc: "r2" },
  "m-m3-tt-rect": { type: "twotier", ctx: "矩形对角线 EF 的最小值", kp: ["c21-3-6", "c7-1-3"],
    ans: [["a", "4.8", null], ["b", "5（P 是 AB 中点时）", "middleguess"], ["c", "6（P 与 A 重合时）", null]], correct: "a",
    rs: [["r1", "PECF 是矩形，EF = CP，转化成求 CP 的最小值", null], ["r2", "P 在 AB 中点时最对称，EF 最小", "middleguess"]], rc: "r1" },
  "m-m3-tt-radius": { type: "twotier", ctx: "折叠后点到顶点的最短距离", kp: ["c29-1-3", "c15-1-2"],
    ans: [["a", "13", "forgetradius"], ["b", "8", null], ["c", "18", null]], correct: "b",
    rs: [["r1", "A′C 最短时就是 C 到 E 的距离", "forgetradius"], ["r2", "EA′ = EA 不变，A′ 在以 E 为圆心的圆上；C 到这个圆的最短距离是 EC 减去半径", null]], rc: "r2" },
  "m-m3-tt-diameter": { type: "twotier", ctx: "直角顶点在圆上", kp: ["c21-3-6", "c29-1-3"],
    ans: [["a", "5", "forgetradius"], ["b", "3", null], ["c", "√29 − 2", null]], correct: "b",
    rs: [["r1", "先找 P 的路线：∠APB = 90°，P 在以 AB 为直径的圆上", null], ["r2", "P 离 C 最近时，就是 C 到圆心的距离", "forgetradius"]], rc: "r1" },
  "m-m3-tr-rhombus": { type: "transfer", ctx: "菱形里的将军饮马", kp: ["c21-3-6", "p5-1-1", "c15-1-2", "c6-2-3"],
    ans: [["a", "4（P 在菱形中心时）", "middleguess"], ["b", "1 + √7（P 在 E 到 BD 的垂足处时）", "footalways"], ["c", "2√3", null]], correct: "c",
    rs: [["r1", "菱形关于 BD 对称，PC = PA，把 PE + PC 变成 PE + PA", null], ["r2", "过 E 作 BD 的垂线，垂线段最短", "footalways"]], rc: "r1" },
  "m-m3-tr-linecircle": { type: "transfer", ctx: "圆上一点到直线上一点", kp: ["c7-1-3", "c29-1-3"],
    ans: [["a", "5", "forgetradius"], ["b", "3", null], ["c", "7", null]], correct: "b",
    rs: [["r1", "P、Q 最近时，就是圆心到直线的距离", "forgetradius"], ["r2", "先固定 Q，P 取在 OQ 与圆的交点；再让 OQ 最短：OQ ⊥ l", null]], rc: "r2" },
  "m-m3-inv": { type: "inverse", ctx: "最短时 P 处的角", kp: ["p5-1-1", "c15-1-2"],
    ans: [["a", "PA = PB", "middleguess"], ["b", "PA ⊥ l", "footalways"], ["c", "PA、PB 与 l 所成的锐角相等", null]], correct: "c",
    rs: [["r1", "最短时 P 在 A、B 的正中间", "middleguess"], ["r2", "P 在 A′B 上：用轴对称得到一对相等的角，再用对顶角相等", null]], rc: "r2" }
};
var ORDER = ["m-m3-poe", "m-m3-tt-river", "m-m3-tt-square", "m-m3-tt-perp", "m-m3-tt-rect", "m-m3-tt-radius", "m-m3-tt-diameter", "m-m3-tr-rhombus", "m-m3-tr-linecircle", "m-m3-inv"];
var POS = { ans: [2, 3, 1, 3, 1, 2, 2, 3, 2, 3], rs: [1, 2, 2, 1, 2, 1, 1, 2, 2] };

var ALL = {};
BANK.forEach(function (q) { ALL[q.id] = q; });
function opt(q, id) { return q.answer.options.filter(function (o) { return o.id === id; })[0]; }
function near(a, b, tol, what) { assert.ok(Math.abs(a - b) < (tol || 1e-9), (what || "") + " 期望 " + b + "，实际 " + a); }
// 选项文字开头的数值式子 → 小数（「2√5」「2 + 2√2（…）」「12/5」「√29 − 2」「1 + √7（…）」）
function valOf(text) {
  var s = text.split("（")[0].trim();
  var expr = s.replace(/−/g, "-").replace(/(\d*)√(\d+)/g, function (m, k, r) { return "(" + (k || "1") + "*Math.sqrt(" + r + "))"; });
  assert.ok(/^[\d\s+\-*/().Mathsqrt]+$/.test(expr), "选项「" + text + "」不是数值式子");
  return Function("return " + expr)();
}
// 按数值找选项：值等于 v 的选项 id（只能有一个）
function pickByVal(q, v) {
  var hit = q.answer.options.filter(function (o) { return Math.abs(valOf(o.text) - v) < 1e-9; });
  assert.equal(hit.length, 1, q.id + "：值为 " + v + " 的选项应正好一个，实际 " + hit.length);
  return hit[0].id;
}

describe("M3 题库：结构（任务书 6.3 节的题目表）", function () {
  it("题目顺序、id、模块、学科、页面", function () {
    assert.deepEqual(BANK.map(function (q) { return q.id; }), ORDER);
    BANK.forEach(function (q) {
      assert.equal(q.module, "m3");
      assert.equal(q.subject, "math");
      assert.equal(q.level, "junior");
      assert.equal(q.page, "math/extremum.html");
      assert.equal(q.confidence, true);
      assert.ok(q.feedback && q.feedback.ref, q.id + "：参考解释");
    });
  });
  ORDER.forEach(function (id) {
    it(id, function () {
      var s = SPEC[id], q = ALL[id];
      assert.ok(q, "题库里有 " + id);
      assert.equal(q.type, s.type);
      assert.equal(q.context, s.ctx);
      assert.deepEqual(q.kp, s.kp.map(function (k) { return "math:" + k; }));
      q.kp.forEach(function (k) { assert.ok(KEYS[k], k + " 在 search-index.json 里"); });
      assert.deepEqual(q.answer.options.map(function (o) { return [o.id, o.text, o.mc || null]; }), s.ans);
      assert.equal(q.answer.correct, s.correct);
      assert.ok(!opt(q, s.correct).mc, "正确选项不带标签");
      if (s.rs) {
        assert.deepEqual(q.reason.options.map(function (o) { return [o.id, o.text, o.mc || null]; }), s.rs);
        assert.equal(q.reason.correct, s.rc);
      } else {
        assert.equal(q.reason, null);
      }
      if (s.type === "predict") {
        assert.equal(q.widget, s.widget);
        assert.equal(q.retest, false);
        assert.deepEqual(q.explain, { prompt: "用一句话说一说：P 的路线为什么是圆弧？圆心在哪里？", min: 6 });
      } else {
        assert.equal(q.widget, null);
        assert.equal(q.retest, true);
        assert.equal(q.explain, null);
      }
      var sel = { ch: s.correct, rs: s.rs ? s.rc : null, cf: "sure" };
      assert.equal(core.classify(q, sel).cls, "pass");
      s.ans.forEach(function (a) {
        if (a[2]) {
          var r = core.classify(q, { ch: a[0], rs: s.rs ? s.rc : null, cf: "sure" });
          assert.equal(r.cls, "mc");
          assert.ok(r.tags.indexOf(a[2]) >= 0);
        }
      });
    });
  });
});

describe("M3 题库：数值用模型重新算", function () {
  it("m-m3-poe：P 到 AD 中点 (0, 2) 的距离恒为 2（圆弧），不在一条直线上", function () {
    var a = M.rightP(0).P, b = M.rightP(2).P, c = M.rightP(4).P;
    [0, 1, 2, 3, 4].forEach(function (t) { near(M.dist(M.rightP(t).P, [0, 2]), 2); });
    assert.ok(Math.abs(geo.signedArea([a, b, c])) > 0.1, "三点不共线：不是一条线段");
    assert.equal(ALL["m-m3-poe"].answer.correct, "b");
  });
  it("m-m3-tt-river、m-m3-inv：最优 P 在 A′B 上；垂足、中点都更长；最优处 PA ≠ PB、PA 不垂直 l、两个锐角相等", function () {
    var r = M.riverMin(), A = M.RIVER.A, B = M.RIVER.B, P = r.P;
    near(geo.dist(r.A1, P) + geo.dist(P, B), geo.dist(r.A1, B));
    assert.ok(M.riverSum(A[0]) > r.value + 0.1, "A 到 l 的垂足不是最优");
    assert.ok(M.riverSum((A[0] + B[0]) / 2) > r.value + 0.01, "两个垂足的中点不是最优");
    assert.equal(ALL["m-m3-tt-river"].answer.correct, "c");
    assert.ok(Math.abs(geo.dist(P, A) - geo.dist(P, B)) > 0.5, "PA ≠ PB");
    assert.ok(Math.abs(P[0] - A[0]) > 0.5, "PA 不垂直于 l");
    near(geo.angle(A, P, [-10, 0]), geo.angle(B, P, [10, 0]), 1e-9, "两个锐角");
    assert.ok(geo.angle(A, P, [-10, 0]) < 90);
    assert.equal(ALL["m-m3-inv"].answer.correct, "c");
  });
  it("m-m3-tt-square：2√5（正确）、P 在中心 2 + 2√2、P 在 A 时 6", function () {
    var q = ALL["m-m3-tt-square"], r = M.squareMin();
    assert.equal(q.answer.correct, pickByVal(q, r.value));
    assert.equal(pickByVal(q, M.squareSum(0.5)), "b");
    assert.equal(pickByVal(q, M.squareSum(0)), "c");
  });
  it("m-m3-tt-perp：斜边上的高 12/5（正确）、中点 5/2、P 在 A 时 3", function () {
    var q = ALL["m-m3-tt-perp"], C = [0, 0], A = [0, 3], B = [4, 0];
    var H = geo.foot(C, A, B);
    assert.equal(q.answer.correct, pickByVal(q, geo.dist(C, H)));
    near(geo.dist(C, H), 12 / 5);
    assert.equal(pickByVal(q, geo.dist(C, geo.lerp(A, B, 0.5))), "a");
    assert.equal(pickByVal(q, geo.dist(C, A)), "b");
  });
  it("m-m3-tt-rect：EF = CP 最小 4.8（正确）、中点 5、P 在 A 时 6", function () {
    var q = ALL["m-m3-tt-rect"];
    assert.equal(q.answer.correct, pickByVal(q, M.rectMin().value));
    assert.equal(pickByVal(q, M.rectEF(0.5).EF), "b");
    assert.equal(pickByVal(q, M.rectEF(0).EF), "c");
  });
  it("m-m3-tt-radius：A′C 最小 8（正确）；13 是 EC（忘了减半径）；18 = EC + 半径", function () {
    var q = ALL["m-m3-tt-radius"], r = M.foldMin();
    assert.equal(q.answer.correct, pickByVal(q, r.value));
    assert.equal(pickByVal(q, r.EC), "a");
    assert.equal(pickByVal(q, r.EC + r.r), "c");
    assert.ok(r.f > 0 && r.f <= 12, "取到最小值时 F 在 AD 上");
  });
  it("m-m3-tt-diameter：diameterMin(4, 5) = 3（正确）；5 是 CO；√29 − 2 是把 A 当圆心", function () {
    var q = ALL["m-m3-tt-diameter"];
    assert.equal(q.answer.correct, pickByVal(q, M.diameterMin(4, 5)));
    assert.equal(pickByVal(q, geo.dist([0, 5], [0, 0])), "a");
    assert.equal(pickByVal(q, geo.dist([0, 5], [-2, 0]) - 2), "c");
    // 最近的点 (0, 2) 在 AB 上方的半圆上，∠APB = 90°
    near(geo.angle([-2, 0], [0, 2], [2, 0]), 90);
  });
  it("m-m3-tr-rhombus：AE = 2√3（正确）；中心 4；E 到 BD 的垂足处 1 + √7", function () {
    var q = ALL["m-m3-tr-rhombus"], s3 = Math.sqrt(3);
    var A = [2, 2 * s3], B = [0, 0], C = [4, 0], D = [6, 2 * s3], E = [2, 0];
    near(geo.angle(A, B, C), 60);
    near(geo.dist(A, B), 4);
    near(geo.dist(geo.reflect(C, B, D), A), 0, 1e-9, "C 关于 BD 的对称点是 A");
    function sum(P) { return geo.dist(P, E) + geo.dist(P, C); }
    var best = Infinity;
    for (var i = 0; i <= 1000; i++) best = Math.min(best, sum(geo.lerp(B, D, i / 1000)));
    near(best, geo.dist(A, E), 0.01);
    assert.equal(q.answer.correct, pickByVal(q, geo.dist(A, E)));
    assert.equal(pickByVal(q, sum(geo.lerp(B, D, 0.5))), "a");
    assert.equal(pickByVal(q, sum(geo.foot(E, B, D))), "b");
  });
  it("m-m3-tr-linecircle：lineCircleMin(2, 5) = 3（正确）；5 是 OQ；7 = 5 + 2", function () {
    var q = ALL["m-m3-tr-linecircle"];
    assert.equal(q.answer.correct, pickByVal(q, M.lineCircleMin(2, 5)));
    assert.equal(pickByVal(q, 5), "a");
    assert.equal(pickByVal(q, 5 + 2), "c");
  });
});

describe("M3 题库：正确选项、正确理由的位置", function () {
  function posOf(sec) { return sec.options.map(function (o) { return o.id; }).indexOf(sec.correct) + 1; }
  function rule(seq, what) {
    var n = seq.length, max = Math.ceil(n / 2), cnt = {};
    seq.forEach(function (p) { cnt[p] = (cnt[p] || 0) + 1; });
    Object.keys(cnt).forEach(function (p) { assert.ok(cnt[p] <= max, what + "：位置 " + p + " 有 " + cnt[p] + " 道"); });
    for (var i = 2; i < n; i++) assert.ok(!(seq[i] === seq[i - 1] && seq[i] === seq[i - 2]), what + "：连续 3 道在位置 " + seq[i]);
    assert.ok(seq.some(function (p, i) { return i > 0 && p === seq[i - 1]; }), what + "：至少一处相邻两道同位（不是严格交替）");
  }
  it("与任务书的序列一致", function () {
    var ans = BANK.map(function (q) { return posOf(q.answer); });
    var rs = BANK.filter(function (q) { return q.reason; }).map(function (q) { return posOf(q.reason); });
    assert.deepEqual(ans, POS.ans);
    assert.deepEqual(rs, POS.rs);
    rule(ans, "m3 答案");
    rule(rs, "m3 理由");
  });
});

describe("M3 题库：理由只写方法、标签、用词", function () {
  it("理由里不出现正确选项中的数值", function () {
    BANK.forEach(function (q) {
      if (!q.reason) return;
      var ct = opt(q, q.answer.correct).text;
      var toks = ct.match(/√?\d+(?:[./]\d+)?(?:√\d+)?/g) || [];
      q.reason.options.forEach(function (r) {
        assert.ok(r.text.indexOf(ct) < 0, q.id + " 的理由 " + r.id + " 写出了正确答案");
        var nums = r.text.match(/√?\d+(?:[./]\d+)?(?:√\d+)?/g) || [];
        toks.forEach(function (t) { assert.ok(nums.indexOf(t) < 0, q.id + " 的理由 " + r.id + " 里写出了 " + t); });
      });
    });
  });
  it("引用的标签都在标签库里，并且至少 2 道题、2 种情境（全部题库一起算）", function () {
    ["footalways", "middleguess", "forgetradius"].forEach(function (t) {
      var x = TAGS[t];
      assert.ok(x && x.name && x.desc && x.refute, t);
      assert.equal(x.subject, "math");
      var qs = EVERY.filter(function (q) {
        return q.answer.options.concat(q.reason ? q.reason.options : []).some(function (o) { return o.mc === t; });
      });
      var ctx = {};
      qs.forEach(function (q) { ctx[q.context] = true; });
      assert.ok(qs.length >= 2 && Object.keys(ctx).length >= 2, t + "：" + qs.length + " 道题");
    });
  });
  it("「隐圆」不出现在题目里；数学减号用「−」", function () {
    var text = JSON.stringify(BANK);
    assert.ok(text.indexOf("隐圆") < 0);
    BANK.forEach(function (q) {
      [q.stem, q.feedback.ref].concat(q.answer.options.map(function (o) { return o.text; })).forEach(function (s) {
        assert.ok(!/\d\s*-\s*\d|√\d+\s*-/.test(s), q.id + "：减号应写「−」：" + s);
      });
    });
  });
  it("页面上「隐圆」只以「隐藏的圆（解题时常叫『隐圆』）」出现", function () {
    var html = fs.readFileSync(path.join(__dirname, "..", "..", "math", "extremum.html"), "utf8")
      + fs.readFileSync(path.join(__dirname, "..", "..", "math", "js", "extremum.js"), "utf8");
    var n = html.split("隐圆").length - 1, ok = html.split("隐藏的圆（解题时常叫『隐圆』）").length - 1;
    assert.ok(n >= 1 && n === ok, "「隐圆」出现 " + n + " 次，其中规范写法 " + ok + " 次");
  });
  it("模块完整性：1 道预测关卡、6 道二段式（每道带标签）、2 道迁移、1 道逆向", function () {
    var n = {};
    BANK.forEach(function (q) { n[q.type] = (n[q.type] || 0) + 1; });
    assert.deepEqual(n, { predict: 1, twotier: 6, transfer: 2, inverse: 1 });
  });
});

describe("M3 题库：题图", function () {
  var FIG = M.figures();
  function items(id) { return ALL[id].figures[0].items; }
  function pt(id, label) {
    var x = items(id).filter(function (i) { return (i.t === "point" && i.label === label) || (i.t === "text" && i.s === label); })[0];
    assert.ok(x, id + " 里有 " + label);
    return x.at;
  }
  function has(id, a, b) {
    var ok = items(id).some(function (i) {
      return i.t === "segment" && ((dd(i.a, a) && dd(i.b, b)) || (dd(i.a, b) && dd(i.b, a)));
    });
    assert.ok(ok, id + "：有线段 " + JSON.stringify(a) + "–" + JSON.stringify(b));
  }
  function dd(p, q) { return Math.abs(p[0] - q[0]) < 1e-3 && Math.abs(p[1] - q[1]) < 1e-3; }
  function onSeg(P, A, B) { var r = geo.projectSegment(P, A, B); return geo.dist(r.p, P) < 1e-3; }
  it("题图由 ABSMathExtr.figures() 生成（逐项相同）；预测关卡没有题图；都是 aspect: equal", function () {
    ORDER.forEach(function (id) {
      assert.deepEqual(ALL[id].figures, FIG[id] || [], id);
      (ALL[id].figures || []).forEach(function (f) { assert.equal(f.aspect, "equal"); });
    });
    assert.deepEqual(ALL["m-m3-poe"].figures, []);
    ORDER.slice(1).forEach(function (id) { assert.equal(ALL[id].figures.length, 1, id + " 有题图"); });
  });
  it("河边：l 从 (−1,0) 到 (9,0)，A(1,3)、B(6,1)；题图里不画 P；逆向题 P 在最优位置 (4.75, 0)", function () {
    ["m-m3-tt-river", "m-m3-inv"].forEach(function (id) {
      has(id, [-1, 0], [9, 0]);
      assert.deepEqual(pt(id, "A"), [1, 3]);
      assert.deepEqual(pt(id, "B"), [6, 1]);
    });
    assert.ok(!items("m-m3-tt-river").some(function (i) { return i.label === "P" || i.s === "P"; }));
    var P = pt("m-m3-inv", "P");
    assert.deepEqual(P, [4.75, 0]);
    var A1 = geo.reflect([1, 3], [-1, 0], [9, 0]);
    assert.ok(onSeg(P, A1, [6, 1]), "P 在 A′B 上");
    has("m-m3-inv", [1, 3], P); has("m-m3-inv", P, [6, 1]);
  });
  it("正方形：同 6.1 节，E(2,0)，P 画在 (2.5, 2.5)，P 在 AC 上", function () {
    var id = "m-m3-tt-square";
    assert.deepEqual(items(id)[0].pts, [[0, 0], [4, 0], [4, 4], [0, 4]]);
    [["A", [0, 0]], ["B", [4, 0]], ["C", [4, 4]], ["D", [0, 4]], ["E", [2, 0]], ["P", [2.5, 2.5]]].forEach(function (x) { assert.deepEqual(pt(id, x[0]), x[1]); });
    assert.ok(onSeg([2.5, 2.5], [0, 0], [4, 4]));
    has(id, [2.5, 2.5], [2, 0]); has(id, [2.5, 2.5], [4, 0]);
  });
  it("Rt△ 3、4：C(0,0)、A(0,3)、B(4,0)，P(2,1.5) 在 AB 上", function () {
    var id = "m-m3-tt-perp";
    [["C", [0, 0]], ["A", [0, 3]], ["B", [4, 0]], ["P", [2, 1.5]]].forEach(function (x) { assert.deepEqual(pt(id, x[0]), x[1]); });
    assert.ok(onSeg([2, 1.5], [0, 3], [4, 0]));
    has(id, [0, 0], [2, 1.5]);
  });
  it("Rt△ 6、8：C(0,0)、A(0,6)、B(8,0)，P(4,3) 在 AB 上，E(0,3)、F(4,0) 是垂足", function () {
    var id = "m-m3-tt-rect", P = [4, 3];
    [["C", [0, 0]], ["A", [0, 6]], ["B", [8, 0]], ["P", P], ["E", [0, 3]], ["F", [4, 0]]].forEach(function (x) { assert.deepEqual(pt(id, x[0]), x[1]); });
    assert.ok(onSeg(P, [0, 6], [8, 0]));
    assert.ok(dd(geo.foot(P, [0, 0], [0, 6]), [0, 3]) && dd(geo.foot(P, [0, 0], [8, 0]), [4, 0]));
    has(id, P, [0, 3]); has(id, P, [4, 0]); has(id, [0, 3], [4, 0]);
  });
  it("折叠：矩形同 6.1 节，F(6,0)，A′ = A 关于 EF 的对称点，EA′ = 5", function () {
    var id = "m-m3-tt-radius", E = [0, 5], F = [6, 0];
    assert.deepEqual(items(id)[0].pts, [[0, 0], [0, 10], [12, 10], [12, 0]]);
    assert.deepEqual(pt(id, "E"), E); assert.deepEqual(pt(id, "F"), F);
    var A1 = pt(id, "A′");
    assert.ok(dd(A1, geo.reflect([0, 0], E, F)));
    near(geo.dist(E, A1), 5, 1e-3);
    has(id, E, F); has(id, E, A1); has(id, F, A1);
  });
  it("直径题：A(−2,0)、B(2,0)、C(0,5)，P(−1, √3) 在以 AB 为直径的圆上", function () {
    var id = "m-m3-tt-diameter", P = pt(id, "P");
    assert.deepEqual(pt(id, "A"), [-2, 0]); assert.deepEqual(pt(id, "B"), [2, 0]); assert.deepEqual(pt(id, "C"), [0, 5]);
    near(P[0], -1); near(P[1], Math.sqrt(3), 1e-4);
    near(geo.dist(P, [0, 0]), 2, 1e-4);
    near(geo.angle([-2, 0], P, [2, 0]), 90, 0.01);
  });
  it("菱形：B(0,0)、C(4,0)、A(2, 2√3)、D(6, 2√3)、E(2,0)，P(4.5, 1.5√3) 在 BD 上", function () {
    var id = "m-m3-tr-rhombus", s3 = Math.sqrt(3);
    [["B", [0, 0]], ["C", [4, 0]], ["A", [2, 2 * s3]], ["D", [6, 2 * s3]], ["E", [2, 0]], ["P", [4.5, 1.5 * s3]]].forEach(function (x) {
      assert.ok(dd(pt(id, x[0]), x[1]), x[0]);
    });
    assert.ok(onSeg(pt(id, "P"), [0, 0], [6, 2 * s3]));
    [[2, 2 * s3], [0, 0], [4, 0], [6, 2 * s3]].forEach(function (v, i) { assert.ok(dd(items(id)[0].pts[i], v)); });
  });
  it("圆与直线：O(0,5)、半径 2、l 从 (−4,0) 到 (4,0)，P 在圆上，Q 在 l 上", function () {
    var id = "m-m3-tr-linecircle", c = items(id)[0];
    assert.equal(c.t, "circle"); assert.deepEqual(c.c, [0, 5]); assert.equal(c.r, 2);
    has(id, [-4, 0], [4, 0]);
    assert.deepEqual(pt(id, "O"), [0, 5]);
    near(geo.dist(pt(id, "P"), [0, 5]), 2, 1e-9);
    assert.ok(onSeg(pt(id, "Q"), [-4, 0], [4, 0]));
  });
});
