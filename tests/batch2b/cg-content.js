/* C-G 题库 shared/quiz/items/chemistry-cg.json 的内容核对（任务书 3.3、5.3 节；由 tests/batch2b-content.test.js 引入）
 *   1. 结构：照题目表核对 id、题型、kp、情境、选项和理由的显示顺序（a、b、c、d / r1、r2）、每个选项的标签、正确项；
 *      预测关卡有部件 cg-bottle、retest: false、explain；其余 retest: true、widget: null、explain: null。
 *   2. 用模型（chemistry/js/gas-model.js）重新算：发生装置、收集方法、多功能瓶的进气管，断言 correct 指向算出来的那一项，
 *      干扰项也和括号里写的情况对得上（错在哪一步）。
 *   3. 位置：正确选项、正确理由的位置序列与任务书一致，并且至少一处相邻两道同位（不是严格交替）。
 *   4. 理由只写方法：理由里不出现正确选项里的数值；正确理由不复述正确选项。
 *   5. 题图：由 bottleFigure 生成，重新生成后逐项比对。
 *   6. 用词：不出现高中化学的说法。
 */
"use strict";
var describe = require("node:test").describe;
var it = require("node:test").it;
var assert = require("node:assert/strict");
var fs = require("node:fs");
var path = require("node:path");

var core = require("../../shared/quiz/core.js");
var G = require("../../chemistry/js/gas-model.js");

var ROOT = path.join(__dirname, "..", "..");
var ITEMS_DIR = path.join(ROOT, "shared", "quiz", "items");
function loadBank(f) { return JSON.parse(fs.readFileSync(path.join(ITEMS_DIR, f), "utf8")).items; }
var CG = loadBank("chemistry-cg.json");
var EVERY = [];
fs.readdirSync(ITEMS_DIR).filter(function (f) { return /\.json$/.test(f); }).sort().forEach(function (f) { EVERY = EVERY.concat(loadBank(f)); });
var TAGS = JSON.parse(fs.readFileSync(path.join(ROOT, "shared", "quiz", "misconceptions.json"), "utf8")).tags;
var SEARCH = JSON.parse(fs.readFileSync(path.join(ROOT, "shared", "search-index.json"), "utf8")).items;
var KEYS = {};
SEARCH.forEach(function (x) { KEYS[x.s + ":" + x.k] = true; });
var FORBIDDEN = ["物质的量", "mol", "摩尔", "离子方程式", "电离", "氧化剂", "还原剂", "化合价升降"];

/* ---------- 题目表（照抄任务书 5.3 节）：[选项 id, 标签] ---------- */
var SPEC = {
  "c-cg-poe": { type: "predict", ctx: "装满水的瓶子收集氧气", kp: ["u2-k7", "u6-k5"], widget: "cg-bottle", fig: ["water"],
    ans: [["a", "alwayslongin"], ["b", null], ["c", null]], correct: "b", rs: null },
  "c-cg-tt-gen": { type: "twotier", ctx: "过氧化氢制氧气选装置", kp: ["u2-k7", "u6-k5"],
    ans: [["a", "gasdecidesgen"], ["b", null]], correct: "b", rs: [["r1", "gasdecidesgen"], ["r2", null]], rc: "r2" },
  "c-cg-tt-updown": { type: "twotier", ctx: "收集二氧化碳的方法", kp: ["u6-k5"],
    ans: [["a", "airmethodflip"], ["b", null], ["c", null]], correct: "c", rs: [["r1", null], ["r2", "airmethodflip"]], rc: "r1" },
  "c-cg-tt-funnel": { type: "twotier", ctx: "长颈漏斗换成分液漏斗", kp: ["u6-k5", "u2-k7"],
    ans: [["a", null], ["b", "funnelcontrol"], ["c", null]], correct: "a", rs: [["r1", "funnelcontrol"], ["r2", null]], rc: "r2" },
  "c-cg-tt-h2bottle": { type: "twotier", ctx: "用空瓶收集氢气", kp: ["u4-k5", "u6-k5"], fig: ["air"],
    ans: [["a", null], ["b", "alwayslongin"]], correct: "a", rs: [["r1", null], ["r2", "alwayslongin"]], rc: "r1" },
  "c-cg-tt-dry": { type: "twotier", ctx: "用浓硫酸干燥氧气", kp: ["u10-k3", "u2-k7"], fig: ["dry"],
    ans: [["a", null], ["b", null]], correct: "b", rs: [["r1", "alwayslongin"], ["r2", null]], rc: "r2" },
  "c-cg-tt-co2reuse": { type: "twotier", ctx: "制二氧化碳的装置能不能制氧气", kp: ["u6-k5", "u2-k7"],
    ans: [["a", "gasdecidesgen"], ["b", null], ["c", null]], correct: "c", rs: [["r1", "gasdecidesgen"], ["r2", null]], rc: "r2" },
  "c-cg-tr-nh3": { type: "transfer", ctx: "加热两种固体制氨气", kp: ["u6-k5", "u2-k7"],
    ans: [["a", null], ["b", null], ["c", null], ["d", "airmethodflip"]], correct: "b", rs: [["r1", null], ["r2", "airmethodflip"]], rc: "r1" },
  "c-cg-tr-h2": { type: "transfer", ctx: "制取并收集干燥的氢气", kp: ["u4-k5", "u6-k5", "u10-k3"],
    ans: [["a", "funnelcontrol"], ["b", null], ["c", "alwayslongin"], ["d", null]], correct: "d", rs: [["r1", "alwayslongin"], ["r2", null]], rc: "r2" },
  "c-cg-inv": { type: "inverse", ctx: "由收集方法反推气体的性质", kp: ["u6-k5"],
    ans: [["a", null], ["b", null], ["c", "airmethodflip"]], correct: "a", rs: [["r1", null], ["r2", "airmethodflip"]], rc: "r1" }
};
var ORDER = ["c-cg-poe", "c-cg-tt-gen", "c-cg-tt-updown", "c-cg-tt-funnel", "c-cg-tt-h2bottle", "c-cg-tt-dry",
  "c-cg-tt-co2reuse", "c-cg-tr-nh3", "c-cg-tr-h2", "c-cg-inv"];
var POS = { ans: [2, 2, 3, 1, 1, 2, 3, 2, 4, 1], rs: [2, 1, 2, 1, 2, 2, 1, 2, 1] };

var ALL = {};
CG.forEach(function (q) { ALL[q.id] = q; });
function opt(q, id) { return q.answer.options.filter(function (o) { return o.id === id; })[0]; }
function text(q, id) { return opt(q, id).text; }
function has(str, sub) { assert.ok(String(str).indexOf(sub) >= 0, "「" + str + "」里应该有「" + sub + "」"); }

describe("C-G 题库：结构（任务书 5.3 节的题目表）", function () {
  it("题目顺序、id、模块、学科、页面", function () {
    assert.deepEqual(CG.map(function (q) { return q.id; }), ORDER);
    CG.forEach(function (q) {
      assert.equal(q.module, "cg");
      assert.equal(q.subject, "chemistry");
      assert.equal(q.level, "junior");
      assert.equal(q.page, "chemistry/gas-lab.html");
      assert.equal(q.confidence, true);
      assert.ok(q.feedback && q.feedback.ref, q.id + "：参考解释");
    });
  });
  Object.keys(SPEC).forEach(function (id) {
    it(id, function () {
      var s = SPEC[id], q = ALL[id];
      assert.ok(q, "题库里有 " + id);
      assert.equal(q.type, s.type);
      assert.equal(q.context, s.ctx);
      assert.deepEqual(q.kp, s.kp.map(function (k) { return "chemistry:" + k; }));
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
        assert.deepEqual(q.explain, { prompt: "用一句话说一说：这次为什么从短管进？", min: 6 });
      } else {
        assert.equal(q.widget, null);
        assert.equal(q.retest, true);
        assert.equal(q.explain, null);
      }
      var sel = { ch: s.correct, rs: s.rs ? s.rc : null, cf: "sure" };
      assert.equal(core.classify(q, sel).cls, "pass");
      s.ans.forEach(function (a) {
        if (!a[1]) return;
        var r = core.classify(q, { ch: a[0], rs: s.rs ? s.rc : null, cf: "sure" });
        assert.equal(r.cls, "mc");
        assert.ok(r.tags.indexOf(a[1]) >= 0);
      });
      if (s.rs) s.rs.forEach(function (r) {
        if (!r[1]) return;
        var c = core.classify(q, { ch: s.correct, rs: r[0], cf: "sure" });
        assert.equal(c.cls, "mc");
        assert.deepEqual(c.tags, [r[1]]);
      });
    });
  });
});

describe("C-G 题库：题图由 bottleFigure 生成", function () {
  Object.keys(SPEC).forEach(function (id) {
    it(id, function () {
      var want = (SPEC[id].fig || []).map(function (m) { return G.bottleFigure(m); });
      var got = ALL[id].figures;
      assert.equal(got.length, want.length);
      got.forEach(function (f, i) {
        assert.deepEqual(Object.keys(f).sort(), Object.keys(want[i]).sort());
        ["view", "aspect", "axes", "pad", "maxHeight", "alt"].forEach(function (k) { assert.deepEqual(f[k], want[i][k], k); });
        assert.equal(f.items.length, want[i].items.length);
        f.items.forEach(function (x, j) { assert.deepEqual(x, want[i].items[j], id + " 第 " + (j + 1) + " 项"); });
      });
      ALL[id].answer.options.forEach(function (o) { assert.ok(!o.figure, "选项没有缩略图"); });
    });
  });
});

describe("C-G 题库：用模型重新算正确项和干扰项", function () {
  var GN = G.GEN_NAME, MN = G.METHOD_NAME;
  function inletText(t) { return G.TUBE_NAME[t] + "进"; }

  it("c-cg-poe：装满水收集 O₂ 短管进；长管进时 escape（水排不出去）", function () {
    var q = ALL["c-cg-poe"];
    assert.equal(G.rightInlet("water", "O2"), "short");
    assert.equal(text(q, q.answer.correct), inletText("short"));
    var a = G.bottle("water", "O2", "long");
    assert.deepEqual([text(q, "a"), a.ok, a.code], [inletText("long"), false, "escape"]);
    // 「哪根都行」：两根管结果不同
    assert.notEqual(G.bottle("water", "O2", "long").ok, G.bottle("water", "O2", "short").ok);
  });
  it("c-cg-tt-gen：过氧化氢 + 二氧化锰 → 固液常温型；固体加热型是高锰酸钾的装置", function () {
    var q = ALL["c-cg-tt-gen"];
    assert.equal(G.generator("h2o2"), "liquid");
    assert.equal(text(q, q.answer.correct).indexOf(GN.liquid), 0);
    assert.equal(text(q, "a").indexOf(GN[G.generator("kmno4")]), 0);
    assert.equal(G.REAGENTS.kmno4.gas, G.REAGENTS.h2o2.gas, "同样制氧气，装置不同");
  });
  it("c-cg-tt-updown：CO₂ 只能向上排空气法；排水法、向下排空气法都不行", function () {
    var q = ALL["c-cg-tt-updown"];
    assert.deepEqual(G.methodsFor("CO2"), ["up"]);
    assert.equal(text(q, q.answer.correct), MN.up);
    assert.deepEqual([text(q, "a"), G.collect("CO2", "down").ok], [MN.down, false]);
    assert.deepEqual([text(q, "b"), G.collect("CO2", "water").ok, G.collect("CO2", "water").code], [MN.water, false, "dissolve"]);
  });
  it("c-cg-tt-funnel：分液漏斗能控制速率（对）；长颈漏斗不能；过氧化氢 + 二氧化锰不能用多孔隔板", function () {
    var q = ALL["c-cg-tt-funnel"];
    assert.equal(G.variant("h2o2", "sep").control, "rate");
    assert.equal(text(q, q.answer.correct), "对");
    assert.equal(G.variant("h2o2", "long").control, "none");
    has(text(q, "b"), "长颈漏斗也能控制反应速率");
    assert.equal(G.canPlate("h2o2"), false);
    assert.equal(G.variant("h2o2", "plate").ok, false);
    has(text(q, "c"), "多孔隔板");
  });
  it("c-cg-tt-h2bottle：空气瓶收集 H₂ 短管进；长管进 escape", function () {
    var q = ALL["c-cg-tt-h2bottle"];
    assert.equal(G.rightInlet("air", "H2"), "short");
    assert.equal(text(q, q.answer.correct), inletText("short"));
    assert.deepEqual([text(q, "b"), G.bottle("air", "H2", "long").code], [inletText("long"), "escape"]);
    assert.equal(G.rightInlet("air", "CO2"), "long", "参考解释：收集二氧化碳才是长管进");
  });
  it("c-cg-tt-dry：浓硫酸干燥 O₂ 长管进、短管出；短管进 pushout", function () {
    var q = ALL["c-cg-tt-dry"];
    assert.equal(G.rightInlet("dry", "O2"), "long");
    assert.equal(text(q, q.answer.correct), "长管进、短管出");
    assert.deepEqual([text(q, "a"), G.bottle("dry", "O2", "short").code], ["短管进、长管出", "pushout"]);
  });
  it("c-cg-tt-co2reuse：固液常温型能装过氧化氢 + 二氧化锰，不能装高锰酸钾", function () {
    var q = ALL["c-cg-tt-co2reuse"];
    assert.equal(G.generator("caco3"), "liquid");
    assert.equal(G.generator("h2o2"), G.generator("caco3"));
    has(text(q, q.answer.correct), G.REAGENTS.h2o2.name.replace(" + ", "和"));
    assert.equal(G.generator("kmno4"), "heat");
    has(text(q, "b"), "高锰酸钾");
    has(text(q, "a"), "要加热");
  });
  it("c-cg-tr-nh3：氯化铵 + 熟石灰 → 固体加热型；NH₃ 只能向下排空气法", function () {
    var q = ALL["c-cg-tr-nh3"];
    var gen = GN[G.generator("nh4cl")], methods = G.methodsFor("NH3");
    assert.deepEqual(methods, ["down"]);
    var combos = q.answer.options.map(function (o) {
      var p = o.text.split("，");
      var g = p[0] === GN.heat ? "heat" : "liquid";
      var m = Object.keys(MN).filter(function (k) { return MN[k] === p[1]; })[0];
      return { id: o.id, genOk: g === G.generator("nh4cl"), colOk: G.collect("NH3", m).ok };
    });
    assert.deepEqual(combos.filter(function (c) { return c.genOk && c.colOk; }).map(function (c) { return c.id; }), [q.answer.correct]);
    assert.equal(text(q, q.answer.correct), gen + "，" + MN.down);
    // 干扰项：a 装置错、c 收集错（极易溶于水）、d 收集错（向上）
    assert.deepEqual(combos.map(function (c) { return [c.genOk, c.colOk]; }), [[false, true], [true, true], [true, false], [true, false]]);
    assert.equal(G.collect("NH3", "water").code, "dissolve");
    assert.equal(G.collect("NH3", "up").code, "escape");
  });
  it("c-cg-tr-h2：浓硫酸长管进 + 收集瓶短管进；其余各错一处", function () {
    var q = ALL["c-cg-tr-h2"];
    function parse(t) {
      var m = /浓硫酸的瓶（(长|短)管进），再从收集瓶的(长|短)管进/.exec(t);
      return m ? [m[1] === "长" ? "long" : "short", m[2] === "长" ? "long" : "short"] : null;
    }
    var res = q.answer.options.map(function (o) {
      var p = parse(o.text);
      if (!p) return { id: o.id, ok: false };
      return { id: o.id, ok: G.bottle("dry", "H2", p[0]).ok && G.bottle("air", "H2", p[1]).ok, dry: G.bottle("dry", "H2", p[0]).code, col: G.bottle("air", "H2", p[1]).code };
    });
    assert.deepEqual(res.filter(function (r) { return r.ok; }).map(function (r) { return r.id; }), [q.answer.correct]);
    assert.equal(res[1].dry, "pushout");
    assert.deepEqual([res[2].dry, res[2].col], ["ok", "escape"]);
    assert.equal(G.generator("zn"), "liquid");
    assert.equal(G.variant("zn", "long").control, "none", "a：长颈漏斗不能控制快慢");
  });
  it("c-cg-inv：既能排水法又能向下排空气法 → 只有 H₂；难溶于水、比空气小", function () {
    var q = ALL["c-cg-inv"];
    var fit = G.GAS_IDS.filter(function (g) { return G.collect(g, "water").ok && G.collect(g, "down").ok; });
    assert.deepEqual(fit, ["H2"]);
    assert.ok(G.lighter("H2"));
    assert.equal(G.GASES.H2.water, "insoluble");
    has(text(q, q.answer.correct), "密度比空气小");
    has(text(q, "c"), "密度比空气大");
    has(q.feedback.ref, "氢气");
    // 干扰项 b（易溶、比空气重）、c（难溶、比空气重）都收集不了：重的气体用向下排空气法会沉出去
    assert.equal(G.collect("O2", "down").ok, false);
  });
});

describe("C-G 题库：正确选项、正确理由的位置", function () {
  function posOf(sec) { return sec.options.map(function (o) { return o.id; }).indexOf(sec.correct) + 1; }
  function rule(seq, what) {
    var n = seq.length, max = Math.ceil(n / 2), cnt = {};
    seq.forEach(function (p) { cnt[p] = (cnt[p] || 0) + 1; });
    Object.keys(cnt).forEach(function (p) { assert.ok(cnt[p] <= max, what + "：位置 " + p + " 有 " + cnt[p] + " 道"); });
    for (var i = 2; i < n; i++) assert.ok(!(seq[i] === seq[i - 1] && seq[i] === seq[i - 2]), what + "：连续 3 道在位置 " + seq[i]);
    assert.ok(seq.some(function (p, i) { return i > 0 && p === seq[i - 1]; }), what + "：至少一处相邻两道同位（不是严格交替）");
  }
  it("与任务书 5.3 节的序列一致", function () {
    var ans = CG.map(function (q) { return posOf(q.answer); });
    var rs = CG.filter(function (q) { return q.reason; }).map(function (q) { return posOf(q.reason); });
    assert.deepEqual(ans, POS.ans);
    assert.deepEqual(rs, POS.rs);
    rule(ans, "cg 答案");
    rule(rs, "cg 理由");
  });
});

describe("C-G 题库：理由只写方法、标签、用词", function () {
  it("理由里不出现正确选项中的数值；正确理由不复述正确选项", function () {
    CG.forEach(function (q) {
      if (!q.reason) return;
      var ct = text(q, q.answer.correct);
      q.reason.options.forEach(function (r) {
        (ct.match(/\d+(?:\.\d+)?/g) || []).forEach(function (n) { assert.ok(r.text.indexOf(n) < 0, q.id + " 理由 " + r.id + " 写出了 " + n); });
      });
      var good = q.reason.options.filter(function (r) { return r.id === q.reason.correct; })[0];
      assert.ok(good.text.indexOf(ct) < 0, q.id + " 的正确理由复述了正确选项「" + ct + "」");
    });
  });
  it("引用的标签都在标签库里，并且至少 2 道题、2 种情境", function () {
    var used = {};
    CG.forEach(function (q) {
      q.answer.options.concat(q.reason ? q.reason.options : []).forEach(function (o) { if (o.mc) used[o.mc] = true; });
    });
    assert.deepEqual(Object.keys(used).sort(), ["airmethodflip", "alwayslongin", "funnelcontrol", "gasdecidesgen"]);
    Object.keys(used).forEach(function (t) {
      var x = TAGS[t];
      assert.ok(x && x.name && x.desc && x.refute, t + "：名称、desc、refute");
      assert.equal(x.subject, "chemistry");
      var qs = EVERY.filter(function (q) {
        return q.answer.options.concat(q.reason ? q.reason.options : []).some(function (o) { return o.mc === t; });
      });
      var ctx = {};
      qs.forEach(function (q) { ctx[q.context] = true; });
      assert.ok(qs.length >= 2 && Object.keys(ctx).length >= 2, t + "：" + qs.length + " 道题、" + Object.keys(ctx).length + " 种情境");
    });
  });
  it("每个被引用的知识点都有二段式题和迁移题覆盖", function () {
    var kps = {};
    CG.forEach(function (q) { q.kp.forEach(function (k) { kps[k] = true; }); });
    Object.keys(kps).forEach(function (k) {
      assert.ok(CG.some(function (q) { return q.type === "twotier" && q.kp.indexOf(k) >= 0; }), k + " 有二段式题");
      assert.ok(CG.some(function (q) { return q.type === "transfer" && q.kp.indexOf(k) >= 0; }), k + " 有迁移题");
    });
  });
  it("题目里不出现高中化学的说法；化学式用 Unicode 下标", function () {
    var s = JSON.stringify(CG);
    FORBIDDEN.forEach(function (w) { assert.ok(s.indexOf(w) < 0, "出现了「" + w + "」"); });
    assert.ok(!/[A-Z][a-z]?[0-9]/.test(CG.map(function (q) { return q.stem + q.feedback.ref; }).join("")), "化学式里没有普通数字下标");
    has(ALL["c-cg-tr-nh3"].stem, "NH₃");
  });
  it("模块完整性：1 道预测关卡、6 道二段式（每道带标签）、2 道迁移、1 道逆向", function () {
    var n = {};
    CG.forEach(function (q) { n[q.type] = (n[q.type] || 0) + 1; });
    assert.deepEqual(n, { predict: 1, twotier: 6, transfer: 2, inverse: 1 });
    CG.filter(function (q) { return q.type === "twotier"; }).forEach(function (q) {
      assert.ok(q.answer.options.concat(q.reason.options).some(function (o) { return o.mc; }), q.id + " 带标签");
    });
  });
});
