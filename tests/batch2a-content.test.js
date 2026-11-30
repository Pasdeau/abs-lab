/* 第 2 批 A 两个题库的内容核对（任务书 3.3 节）：node --test tests/
 *   shared/quiz/items/biology-bg.json（B-G 遗传概率）、biology-bd.json（B-D 实验设计）
 *
 *   1. 结构：照任务书 5.3、6.3 节的题目表核对每道题的 id、题型、kp、情境、选项和理由的显示顺序（id 依次 a、b、c、d / r1、r2）、
 *      每个选项上的错误概念标签（含没有标签的）、正确项；预测关卡有部件、retest: false、explain；其余 retest: true、widget: null。
 *   2. 数值：用模型函数（biology/js/genetics-model.js、inquiry-model.js）重新算出题里的概率、比例和「哪两瓶 / 哪个方案」，
 *      断言 correct 指向算出来的那一项。
 *   3. 位置：正确选项、正确理由的位置序列与任务书一致，并且至少有一处相邻两道同位（不是严格交替）；同一位置不超过一半、
 *      不连续 3 道（与 tools/build-index.py 的 check_positions 同一条规则）。
 *   4. 理由只写方法、不写结果：理由里不出现这道题正确答案的数值或结论原文。界面用词：题目里不出现高中名词。
 */
"use strict";
var describe = require("node:test").describe;
var it = require("node:test").it;
var assert = require("node:assert/strict");
var fs = require("node:fs");
var path = require("node:path");

var core = require("../shared/quiz/core.js");
var G = require("../biology/js/genetics-model.js");
var M = require("../biology/js/inquiry-model.js");

var ITEMS_DIR = path.join(__dirname, "..", "shared", "quiz", "items");
function loadBank(f) { return JSON.parse(fs.readFileSync(path.join(ITEMS_DIR, f), "utf8")).items; }
var BG = loadBank("biology-bg.json");
var BD = loadBank("biology-bd.json");
var EVERY = [];
fs.readdirSync(ITEMS_DIR).filter(function (f) { return /\.json$/.test(f); }).sort().forEach(function (f) { EVERY = EVERY.concat(loadBank(f)); });
var TAGS = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "shared", "quiz", "misconceptions.json"), "utf8")).tags;
var SEARCH = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "shared", "search-index.json"), "utf8")).items;
var KEYS = {};
SEARCH.forEach(function (x) { KEYS[x.s + ":" + x.k] = true; });

// 高中名词（任务书第 2 节第 3 条）：生物新页面和题目里都不出现
var HS_WORDS = ["基因型", "表现型", "纯合子", "杂合子", "配子", "测交", "分离定律", "自由组合", "伴性遗传", "基因频率"];

/* ---------- 题目表（照抄任务书 5.3、6.3 节）：[选项 id, 标签]，标签 null 表示没有 ---------- */
var SPEC = {
  "b-bg-poe": { type: "predict", ctx: "前 3 粒都是高茎", kp: ["u6-c2-k10", "u6-c2-k9"], widget: "bg-sim",
    ans: [["a", "exactratio"], ["b", null], ["c", "gamblerheredity"], ["d", null]], correct: "b", rs: null },
  "b-bg-tt-earlobe": { type: "twotier", ctx: "父母有耳垂，孩子无耳垂", kp: ["u6-c2-k11", "u6-c2-k10"],
    ans: [["a", null], ["b", "recessivelost"], ["c", null]], correct: "c", rs: [["r1", "recessivelost"], ["r2", null]], rc: "r2" },
  "b-bg-tt-cross": { type: "twotier", ctx: "Aa 与矮茎杂交", kp: ["u6-c2-k10"],
    ans: [["a", null], ["b", "threeoneeverywhere"], ["c", null]], correct: "a", rs: [["r1", null], ["r2", "threeoneeverywhere"]], rc: "r1" },
  "b-bg-tt-hidden": { type: "twotier", ctx: "子一代都是高茎", kp: ["u6-c2-k8", "u6-c2-k9"],
    ans: [["a", "recessivelost"], ["b", null]], correct: "b", rs: [["r1", null], ["r2", "recessivelost"]], rc: "r1" },
  "b-bg-tt-girls": { type: "twotier", ctx: "已经生了两个女孩", kp: ["u6-c2-k15", "u6-c2-k14"],
    ans: [["a", null], ["b", "gamblerheredity"], ["c", "sexmother"]], correct: "a", rs: [["r1", "gamblerheredity"], ["r2", null]], rc: "r2" },
  "b-bg-tt-sex": { type: "twotier", ctx: "谁决定生男生女", kp: ["u6-c2-k14", "u6-c2-k15"],
    ans: [["a", "sexmother"], ["b", null], ["c", null]], correct: "b", rs: [["r1", "sexmother"], ["r2", null]], rc: "r2" },
  "b-bg-tt-gamete": { type: "twotier", ctx: "Aa 产生的生殖细胞", kp: ["u6-c2-k10", "u6-c2-k9"],
    ans: [["a", "recessivelost"], ["b", null], ["c", null]], correct: "b", rs: [["r1", null], ["r2", "recessivelost"]], rc: "r1" },
  "b-bg-tr-boy": { type: "transfer", ctx: "再生一个无耳垂男孩", kp: ["u6-c2-k10", "u6-c2-k11", "u6-c2-k15", "u6-c2-k14", "u6-c2-k9"],
    ans: [["a", null], ["b", null], ["c", null], ["d", null]], correct: "c", rs: [["r1", null], ["r2", null]], rc: "r2" },
  "b-bg-tr-mendel": { type: "transfer", ctx: "787∶277", kp: ["u6-c2-k8", "u6-c2-k10"],
    ans: [["a", "exactratio"], ["b", null], ["c", null]], correct: "b", rs: [["r1", null], ["r2", "exactratio"]], rc: "r1" },
  "b-bg-inv": { type: "inverse", ctx: "由子代反推亲本", kp: ["u6-c2-k10", "u6-c2-k11"],
    ans: [["a", null], ["b", "threeoneeverywhere"], ["c", null]], correct: "c", rs: [["r1", "threeoneeverywhere"], ["r2", null]], rc: "r2" },

  "b-bd-poe": { type: "predict", ctx: "四个瓶子选对照", kp: ["u1-c1-k4", "u3-c1-k1"], widget: "bd-seed",
    ans: [["a", "multivariable"], ["b", null], ["c", null], ["d", "multivariable"]], correct: "c", rs: null },
  "b-bd-tt-pillbug": { type: "twotier", ctx: "两侧放什么土", kp: ["u5-c1-k5", "u1-c1-k4"],
    ans: [["a", null], ["b", "multivariable"], ["c", "nocontrol"]], correct: "a", rs: [["r1", null], ["r2", "multivariable"]], rc: "r1" },
  "b-bd-tt-sample": { type: "twotier", ctx: "用几只鼠妇", kp: ["u5-c1-k5", "u1-c1-k4"],
    ans: [["a", "smallsample"], ["b", null]], correct: "b", rs: [["r1", "smallsample"], ["r2", null]], rc: "r2" },
  "b-bd-tt-saliva": { type: "twotier", ctx: "对照组为什么加清水", kp: ["u1-c1-k4"],
    ans: [["a", null], ["b", null], ["c", "multivariable"]], correct: "a", rs: [["r1", "multivariable"], ["r2", null]], rc: "r2" },
  "b-bd-tt-control": { type: "twotier", ctx: "没有对照的结论", kp: ["u1-c1-k4", "u3-c1-k1"],
    ans: [["a", "nocontrol"], ["b", null], ["c", "overgeneralize"]], correct: "b", rs: [["r1", null], ["r2", "nocontrol"]], rc: "r1" },
  "b-bd-tt-repeat": { type: "twotier", ctx: "测定发芽率", kp: ["u1-c1-k4"],
    ans: [["a", "smallsample"], ["b", "smallsample"], ["c", null]], correct: "c", rs: [["r1", null], ["r2", "smallsample"]], rc: "r1" },
  "b-bd-tt-conclude": { type: "twotier", ctx: "鼠妇实验的结论", kp: ["u5-c1-k5", "u1-c1-k4"],
    ans: [["a", null], ["b", "overgeneralize"], ["c", "overgeneralize"]], correct: "a", rs: [["r1", "overgeneralize"], ["r2", null]], rc: "r2" },
  "b-bd-tr-temp": { type: "transfer", ctx: "换成温度", kp: ["u1-c1-k4", "u3-c1-k1"],
    ans: [["a", "multivariable"], ["b", "multivariable"], ["c", null]], correct: "c", rs: [["r1", null], ["r2", "multivariable"]], rc: "r1" },
  "b-bd-tr-warm": { type: "transfer", ctx: "温度对鼠妇分布的影响", kp: ["u5-c1-k5", "u1-c1-k4"],
    ans: [["a", "multivariable"], ["b", null], ["c", "nocontrol"]], correct: "b", rs: [["r1", "multivariable"], ["r2", null]], rc: "r2" },
  "b-bd-inv": { type: "inverse", ctx: "由方案反推问题", kp: ["u1-c1-k4"],
    ans: [["a", null], ["b", null], ["c", null]], correct: "b", rs: [["r1", null], ["r2", null]], rc: "r2" }
};
var ORDER = {
  bg: ["b-bg-poe", "b-bg-tt-earlobe", "b-bg-tt-cross", "b-bg-tt-hidden", "b-bg-tt-girls", "b-bg-tt-sex", "b-bg-tt-gamete", "b-bg-tr-boy", "b-bg-tr-mendel", "b-bg-inv"],
  bd: ["b-bd-poe", "b-bd-tt-pillbug", "b-bd-tt-sample", "b-bd-tt-saliva", "b-bd-tt-control", "b-bd-tt-repeat", "b-bd-tt-conclude", "b-bd-tr-temp", "b-bd-tr-warm", "b-bd-inv"]
};
// 任务书 5.3、6.3 节开头写的位置序列（从 1 数）
var POS = {
  bg: { ans: [2, 3, 1, 2, 1, 2, 2, 3, 2, 3], rs: [2, 1, 1, 2, 2, 1, 2, 1, 2] },
  bd: { ans: [3, 1, 2, 1, 2, 3, 1, 3, 2, 2], rs: [1, 2, 2, 1, 1, 2, 1, 2, 2] }
};
var BANKS = { bg: BG, bd: BD };

function byId(list) { var o = {}; list.forEach(function (q) { o[q.id] = q; }); return o; }
var ALL = byId(BG.concat(BD));
function opt(q, id) { return q.answer.options.filter(function (o) { return o.id === id; })[0]; }
function correctText(q) { return opt(q, q.answer.correct).text; }

describe("第 2 批 A 题库：结构（任务书 5.3、6.3 节的题目表）", function () {
  ["bg", "bd"].forEach(function (mod) {
    it(mod + "：题目顺序、id、模块、学科、页面", function () {
      assert.deepEqual(BANKS[mod].map(function (q) { return q.id; }), ORDER[mod]);
      BANKS[mod].forEach(function (q) {
        assert.equal(q.module, mod);
        assert.equal(q.subject, "biology");
        assert.equal(q.level, "junior");
        assert.equal(q.page, mod === "bg" ? "biology/genetics.html" : "biology/inquiry.html");
        assert.equal(q.confidence, true);
        assert.ok(q.feedback && q.feedback.ref, q.id + "：参考解释");
      });
    });
  });
  Object.keys(SPEC).forEach(function (id) {
    it(id, function () {
      var s = SPEC[id], q = ALL[id];
      assert.ok(q, "题库里有 " + id);
      assert.equal(q.type, s.type);
      assert.equal(q.context, s.ctx);
      assert.deepEqual(q.kp, s.kp.map(function (k) { return "biology:" + k; }));
      q.kp.forEach(function (k) { assert.ok(KEYS[k], k + " 在 search-index.json 里"); });
      assert.deepEqual(q.answer.options.map(function (o) { return [o.id, o.mc || null]; }), s.ans);
      assert.equal(q.answer.correct, s.correct);
      assert.ok(!opt(q, s.correct).mc, "正确选项不带标签");
      if (s.rs) {
        assert.deepEqual(q.reason.options.map(function (o) { return [o.id, o.mc || null]; }), s.rs);
        assert.equal(q.reason.correct, s.rc);
      } else {
        assert.equal(q.reason, null);
      }
      if (s.type === "predict") {
        assert.equal(q.widget, s.widget);
        assert.equal(q.retest, false);
        assert.ok(q.explain && q.explain.min === 6 && q.explain.prompt, "预测关卡的解释题");
      } else {
        assert.equal(q.widget, null);
        assert.equal(q.retest, true);
        assert.equal(q.explain, null);
      }
      // 判定：正确答案 + 正确理由 + 有把握 → pass；选错误标签 + 有把握 → mc
      var sel = { ch: s.correct, rs: s.rs ? s.rc : null, cf: "sure" };
      assert.equal(core.classify(q, sel).cls, "pass");
      s.ans.forEach(function (a) {
        if (a[1]) {
          var r = core.classify(q, { ch: a[0], rs: s.rs ? s.rc : null, cf: "sure" });
          assert.equal(r.cls, "mc");
          assert.ok(r.tags.indexOf(a[1]) >= 0);
        }
      });
    });
  });
});

describe("第 2 批 A 题库：数值用模型重新算", function () {
  function pick(q, text) {
    var o = q.answer.options.filter(function (x) { return x.text === text || x.text.indexOf(text) === 0; })[0];
    assert.ok(o, q.id + "：找不到选项「" + text + "」");
    return o.id;
  }
  it("b-bg-poe：Aa × Aa 每一粒是矮茎的可能性 1/4（和前面长出了什么无关）", function () {
    var p = G.prob("Aa", "Aa", "recessive");
    assert.equal(p.frac, "1/4");
    assert.equal(ALL["b-bg-poe"].answer.correct, pick(ALL["b-bg-poe"], p.frac));
    has(ALL["b-bg-poe"].feedback.ref, "1/2 × 1/2 = 1/4");
  });
  it("b-bg-tt-earlobe：父母都是 Aa 才能生出 aa；AA × AA 生不出", function () {
    assert.equal(G.cross("Aa", "Aa").count.aa > 0, true);
    assert.equal(G.cross("AA", "AA").count.aa, 0);
    assert.equal(G.cross("AA", "Aa").count.aa, 0);
    assert.equal(correctText(ALL["b-bg-tt-earlobe"]), "有耳垂是显性；父母都是 Aa");
  });
  it("b-bg-tt-cross：Aa × aa 高茎 1/2（不是 3/4）", function () {
    var p = G.prob("Aa", "aa", "dominant");
    assert.equal(p.frac, "1/2");
    assert.equal(ALL["b-bg-tt-cross"].answer.correct, pick(ALL["b-bg-tt-cross"], p.frac));
    assert.equal(G.prob("Aa", "Aa", "dominant").frac, "3/4");
  });
  it("b-bg-tt-hidden：纯种 × 纯种 → 子一代全是 Aa；子一代自交又出现 aa", function () {
    var f1 = G.cross("AA", "aa");
    assert.deepEqual(f1.count, { AA: 0, Aa: 4, aa: 0 });
    assert.ok(f1.allDominant);
    assert.equal(G.cross("Aa", "Aa").recessive.text, "1/4");
  });
  it("b-bg-tt-girls、b-bg-tt-sex：每一胎是男孩 1/2；精子含 X、含 Y 各 1/2，卵细胞全含 X", function () {
    var s = G.sexCross();
    assert.equal(s.boy.text, "1/2");
    assert.equal(ALL["b-bg-tt-girls"].answer.correct, pick(ALL["b-bg-tt-girls"], s.boy.text));
    assert.deepEqual(s.sperm.map(function (x) { return x.type + x.frac.text; }), ["X1/2", "Y1/2"]);
    assert.deepEqual(s.egg.map(function (x) { return x.type + x.frac.text; }), ["X1"]);
  });
  it("b-bg-tt-gamete：Aa 的生殖细胞含 a 的占 1/2", function () {
    var g = G.gametes("Aa");
    var share = G.frac(g.filter(function (x) { return x === "a"; }).length, g.length).text;
    assert.equal(share, "1/2");
    assert.equal(ALL["b-bg-tt-gamete"].answer.correct, pick(ALL["b-bg-tt-gamete"], share));
  });
  it("b-bg-tr-boy：无耳垂 1/4 × 男孩 1/2 = 1/8", function () {
    var a = G.cross("Aa", "Aa").recessive, b = G.sexCross().boy;
    var f = G.frac(a.n * b.n, a.d * b.d).text;
    assert.equal(f, "1/8");
    assert.equal(ALL["b-bg-tr-boy"].answer.correct, pick(ALL["b-bg-tr-boy"], f));
    has(ALL["b-bg-tr-boy"].feedback.ref, "1/4 × 1/2 = 1/8");
  });
  it("b-bg-tr-mendel：787 ÷ 277 ≈ 2.84，接近 3∶1", function () {
    var r = Math.round(787 / 277 * 100) / 100;
    assert.equal(r.toFixed(2), "2.84");
    has(ALL["b-bg-tr-mendel"].stem, "2.84∶1");
    has(ALL["b-bg-tr-mendel"].feedback.ref, "787 ÷ 277 ≈ 2.84");
    var c = G.cross("Aa", "Aa").traitRatio;
    assert.deepEqual([c.dominant, c.recessive], [3, 1]);
  });
  it("b-bg-inv：后代高∶矮约 1∶1 的只有 Aa × aa", function () {
    var fits = [["AA", "aa"], ["Aa", "Aa"], ["Aa", "aa"]].filter(function (p) {
      var r = G.cross(p[0], p[1]).traitRatio;
      return r.dominant === 1 && r.recessive === 1;
    }).map(function (p) { return p[0] + " × " + p[1]; });
    assert.deepEqual(fits, ["Aa × aa"]);
    assert.equal(ALL["b-bg-inv"].answer.correct, pick(ALL["b-bg-inv"], fits[0]));
  });

  it("b-bd-poe：「水分」只有 ① 和 ② 能比较；① 和 ③、① 和 ④ 不只一个条件不同", function () {
    var pairs = M.seedPairs();
    assert.deepEqual(pairs["水分"], [[1, 2]]);
    assert.equal(ALL["b-bd-poe"].answer.correct, pick(ALL["b-bd-poe"], "① 和 ②"));
    assert.deepEqual(M.diffs(M.BOTTLES[1], M.BOTTLES[3]).sort(), ["水分", "空气"].sort());
    assert.deepEqual(M.diffs(M.BOTTLES[1], M.BOTTLES[4]).sort(), ["水分", "温度"].sort());
    assert.ok(M.checkDesign(M.seedDesign("水分", 1, 3)).some(function (x) { return x.code === "multivariable"; }));
  });
  it("b-bd-tr-temp：「温度」只有 ② 和 ④ 能比较", function () {
    assert.deepEqual(M.seedPairs()["温度"], [[2, 4]]);
    assert.equal(ALL["b-bd-tr-temp"].answer.correct, pick(ALL["b-bd-tr-temp"], "② 和 ④"));
    ["① 和 ④", "③ 和 ④"].forEach(function (t) {
      var ab = t.match(/[①②③④]/g).map(function (c) { return "①②③④".indexOf(c) + 1; });
      assert.ok(M.checkDesign(M.seedDesign("温度", ab[0], ab[1])).length > 0, t + " 不能比较");
    });
  });
  it("b-bd-tt-pillbug：两侧同样湿土、只有光不同 → 方案通过；一侧干土 → multivariable；只用一侧 → nocontrol", function () {
    var dark = { "光照": "阴暗", "土": "湿土", "温度": "常温" }, bright = { "光照": "明亮", "土": "湿土", "温度": "常温" };
    assert.deepEqual(M.checkDesign(M.pillbugDesign(dark, bright, 10, 10)), []);
    var dry = { "光照": "明亮", "土": "干土", "温度": "常温" };
    assert.deepEqual(M.checkDesign(M.pillbugDesign(dark, dry, 10, 10)).map(function (x) { return x.code; }), ["multivariable"]);
    assert.deepEqual(M.checkDesign({ question: "光", organism: "pillbug", groups: [{ conditions: dark, n: 10, repeats: 10 }] }).map(function (x) { return x.code; }), ["nocontrol"]);
  });
  it("b-bd-tt-sample：1 只 → smallsample；10 只、10 次 → 通过", function () {
    var dark = { "光照": "阴暗", "土": "湿土", "温度": "常温" }, bright = { "光照": "明亮", "土": "湿土", "温度": "常温" };
    assert.ok(M.checkDesign(M.pillbugDesign(dark, bright, 1, 10)).some(function (x) { return x.code === "smallsample"; }));
    assert.deepEqual(M.checkDesign(M.pillbugDesign(dark, bright, 10, 10)), []);
  });
  it("b-bd-tt-saliva：唾液 vs 清水 → 通过；唾液 vs 不加 → 液体的量也不同", function () {
    assert.deepEqual(M.checkDesign(M.salivaDesign("唾液", { add: "唾液", temp: "37℃" }, { add: "清水", temp: "37℃" })), []);
    var bad = M.checkDesign(M.salivaDesign("唾液", { add: "唾液", temp: "37℃" }, { add: "不加", temp: "37℃" }));
    assert.deepEqual(bad.map(function (x) { return x.code; }), ["multivariable"]);
    has(bad[0].text, "液体的量");
  });
  it("b-bd-tt-control：只有一组 → nocontrol", function () {
    var one = { question: "水分", organism: "seed", groups: [{ conditions: M.BOTTLES[2].conditions, n: 10 }] };
    assert.deepEqual(M.checkDesign(one).map(function (x) { return x.code; }), ["nocontrol"]);
  });
  it("b-bd-tt-conclude：阴暗 8 只、明亮 2 只 → 阴暗处多（模型里阴暗侧的可能性 0.8）", function () {
    var dark = { "光照": "阴暗", "土": "湿土", "温度": "常温" }, bright = { "光照": "明亮", "土": "湿土", "温度": "常温" };
    var r = M.pillbugRun(dark, bright, 10, 10, 7);
    near(r.pLeft, 0.8);
    assert.ok(r.avgLeft > r.avgRight);
  });
  it("b-bd-inv：两支试管唯一不同的条件是温度；结果 37℃ 不变蓝、0℃ 变蓝", function () {
    var t1 = { add: "唾液", temp: "37℃" }, t2 = { add: "唾液", temp: "0℃" };
    assert.deepEqual(M.diffs(M.tubeConditions(t1.add, t1.temp), M.tubeConditions(t2.add, t2.temp)), ["温度"]);
    assert.equal(M.salivaResult(t1.add, t1.temp), false);
    assert.equal(M.salivaResult(t2.add, t2.temp), true);
    assert.deepEqual(M.checkDesign(M.salivaDesign("温度", t1, t2)), []);
    assert.equal(correctText(ALL["b-bd-inv"]), "温度对唾液消化淀粉有没有影响");
  });
});

function near(a, b) { assert.ok(Math.abs(a - b) < 1e-9, "期望 " + b + "，实际 " + a); }
function has(str, sub) { assert.ok(String(str).indexOf(sub) >= 0, "「" + str + "」里应该有「" + sub + "」"); }

describe("第 2 批 A 题库：正确选项、正确理由的位置", function () {
  function posOf(sec) { return sec.options.map(function (o) { return o.id; }).indexOf(sec.correct) + 1; }
  function rule(seq, what) {
    var n = seq.length, max = Math.ceil(n / 2), cnt = {};
    seq.forEach(function (p) { cnt[p] = (cnt[p] || 0) + 1; });
    Object.keys(cnt).forEach(function (p) { assert.ok(cnt[p] <= max, what + "：位置 " + p + " 有 " + cnt[p] + " 道，超过 " + max); });
    for (var i = 2; i < n; i++) assert.ok(!(seq[i] === seq[i - 1] && seq[i] === seq[i - 2]), what + "：连续 3 道在位置 " + seq[i]);
    assert.ok(seq.some(function (p, i) { return i > 0 && p === seq[i - 1]; }), what + "：至少一处相邻两道同位（不是严格交替）");
  }
  ["bg", "bd"].forEach(function (mod) {
    it(mod + "：与任务书的序列一致", function () {
      var ans = BANKS[mod].map(function (q) { return posOf(q.answer); });
      var rs = BANKS[mod].filter(function (q) { return q.reason; }).map(function (q) { return posOf(q.reason); });
      assert.deepEqual(ans, POS[mod].ans);
      assert.deepEqual(rs, POS[mod].rs);
      rule(ans, mod + " 答案");
      rule(rs, mod + " 理由");
    });
  });
});

describe("第 2 批 A 题库：理由只写方法、标签、用词", function () {
  it("理由里不出现正确答案的原文或数值", function () {
    BG.concat(BD).forEach(function (q) {
      if (!q.reason) return;
      var ct = correctText(q);
      q.reason.options.forEach(function (r) {
        assert.ok(r.text.indexOf(ct) < 0, q.id + " 的理由 " + r.id + " 里写出了正确答案「" + ct + "」");
        (ct.match(/\d+\/\d+/g) || []).forEach(function (f) {
          assert.ok(r.text.indexOf(f) < 0, q.id + " 的理由 " + r.id + " 里写出了结果 " + f);
        });
      });
    });
  });
  it("引用的标签都在标签库里，并且至少 2 道题、2 种情境（全部题库一起算）", function () {
    var used = {};
    BG.concat(BD).forEach(function (q) {
      q.answer.options.concat(q.reason ? q.reason.options : []).forEach(function (o) { if (o.mc) used[o.mc] = true; });
    });
    Object.keys(used).forEach(function (t) {
      assert.ok(TAGS[t], "标签 " + t + " 在 misconceptions.json 里");
      var qs = EVERY.filter(function (q) {
        return q.answer.options.concat(q.reason ? q.reason.options : []).some(function (o) { return o.mc === t; });
      });
      var ctx = {};
      qs.forEach(function (q) { ctx[q.context] = true; });
      assert.ok(qs.length >= 2 && Object.keys(ctx).length >= 2, t + "：" + qs.length + " 道题、" + Object.keys(ctx).length + " 种情境");
    });
    ["exactratio", "threeoneeverywhere", "recessivelost", "sexmother", "multivariable", "nocontrol", "smallsample", "overgeneralize"].forEach(function (t) {
      var x = TAGS[t];
      assert.ok(x && x.name && x.desc && x.refute, t + "：名称、desc、refute");
      assert.equal(x.subject, "biology");
      x.kp.forEach(function (k) { assert.ok(KEYS[k], t + " 的 kp " + k); });
    });
    assert.equal(TAGS.multivariable.source, "Chen & Klahr, 1999, Child Development（控制变量策略）");
  });
  it("题目和新标签里不出现高中名词", function () {
    var text = JSON.stringify(BG.concat(BD)) + JSON.stringify(["exactratio", "threeoneeverywhere", "recessivelost", "sexmother", "multivariable", "nocontrol", "smallsample", "overgeneralize"].map(function (t) { return TAGS[t]; }));
    HS_WORDS.forEach(function (w) { assert.ok(text.indexOf(w) < 0, "出现了「" + w + "」"); });
  });
  it("模块完整性：1 道预测关卡、6 道二段式（每道带标签）、2 道迁移、1 道逆向", function () {
    ["bg", "bd"].forEach(function (mod) {
      var n = {};
      BANKS[mod].forEach(function (q) { n[q.type] = (n[q.type] || 0) + 1; });
      assert.deepEqual(n, { predict: 1, twotier: 6, transfer: 2, inverse: 1 });
      BANKS[mod].filter(function (q) { return q.type === "twotier"; }).forEach(function (q) {
        assert.ok(q.answer.options.concat(q.reason.options).some(function (o) { return o.mc; }), q.id + " 带标签");
      });
    });
  });
});
