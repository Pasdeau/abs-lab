/* 题库 shared/quiz/items/chemistry-cm.json（C-M 微观反应示意图）的内容核对（任务书 3.3、4.3 节）：由 tests/batch2b-content.test.js 引入。
 *   1. 结构：逐题核对 id、题型、kp、情境、选项和理由的显示顺序与文字、标签、正确项；预测关卡有部件、retest: false、explain。
 *   2. 数值：用 chemistry/js/micro-model.js 重新算分子个数、原子个数、质量比、反应类型、剩余分子，断言 correct 指向算出来的选项，
 *      干扰项的值也和任务书括号里写的情况对得上。
 *   3. 位置：正确选项、正确理由的位置序列和任务书一致，至少一处相邻同位（不是严格交替），同位不超过一半、不连续 3 道。
 *   4. 理由里不出现正确选项的数值；题图由模型 figure() 生成，重新生成逐项比对。
 */
"use strict";
var describe = require("node:test").describe;
var it = require("node:test").it;
var assert = require("node:assert/strict");
var fs = require("node:fs");
var path = require("node:path");

var core = require("../../shared/quiz/core.js");
var M = require("../../chemistry/js/micro-model.js");
var R = M.REACTIONS;

var ROOT = path.join(__dirname, "..", "..");
var BANK = JSON.parse(fs.readFileSync(path.join(ROOT, "shared", "quiz", "items", "chemistry-cm.json"), "utf8")).items;
var TAGS = JSON.parse(fs.readFileSync(path.join(ROOT, "shared", "quiz", "misconceptions.json"), "utf8")).tags;
var SEARCH = JSON.parse(fs.readFileSync(path.join(ROOT, "shared", "search-index.json"), "utf8")).items;
var KEYS = {};
SEARCH.forEach(function (x) { KEYS[x.s + ":" + x.k] = true; });
var ALL = {};
BANK.forEach(function (q) { ALL[q.id] = q; });

/* ---------- 题目表（照抄任务书 4.3 节）：[选项 id, 文字, 标签] ---------- */
var SPEC = {
  "c-cm-poe": { type: "predict", ctx: "尾气转化前后的分子个数", kp: ["u5-k1", "u5-k2"], widget: "cm-count",
    fig: { before: [["CO", 2], ["NO", 2]], after: null, cond: "催化剂" },
    ans: [["a", "相等：化学反应遵守质量守恒定律", "moleculecount"], ["b", "变少", null], ["c", "变多", null], ["d", "要看反应条件，无法判断", null]], correct: "b", rs: null },
  "c-cm-tt-water": { type: "twotier", ctx: "电解水前后的分子个数", kp: ["u5-k1", "u3-k2"],
    ans: [["a", "不变", "moleculecount"], ["b", "变多", null], ["c", "变少", null]], correct: "b",
    rs: [["r1", "分别数出反应前、反应后的分子个数（看化学计量数），再比较", null], ["r2", "质量守恒定律说明反应前后粒子的个数都不变", "moleculecount"]], rc: "r1" },
  "c-cm-tt-leftover": { type: "twotier", ctx: "反应后还剩氧分子", kp: ["u5-k2", "u5-k3"],
    fig: { before: [["H2", 2], ["O2", 2]], after: [["H2O", 2], ["O2", 1]], cond: "点燃" },
    ans: [["a", "2∶1", null], ["b", "1∶1", "leftoverreacts"], ["c", "1∶2", null]], correct: "a",
    rs: [["r1", "反应前图里画了几个分子，就有几个参加了反应", "leftoverreacts"], ["r2", "先划掉反应前后都有、没有参加反应的分子，再数", null]], rc: "r2" },
  "c-cm-tt-mass": { type: "twotier", ctx: "尾气产物的质量比", kp: ["u5-k3", "u4-k9"],
    ans: [["a", "2∶1", "massbycount"], ["b", "11∶7", null], ["c", "22∶7", null]], correct: "c",
    rs: [["r1", "两种物质有几个分子，质量比就是几比几", "massbycount"], ["r2", "用相对分子质量乘化学计量数，再相比", null]], rc: "r2" },
  "c-cm-tt-type": { type: "twotier", ctx: "尾气转化属于哪种反应", kp: ["u8-k6", "u5-k2"],
    ans: [["a", "置换反应", "displaceanyelement"], ["b", "不属于化合、分解、置换、复分解中的任何一种", null], ["c", "化合反应", null]], correct: "b",
    rs: [["r1", "对照定义：置换反应要一种单质和一种化合物反应，生成另一种单质和另一种化合物", null], ["r2", "生成物里有单质，就是置换反应", "displaceanyelement"]], rc: "r1" },
  "c-cm-tt-atoms": { type: "twotier", ctx: "合成氨前后不变的是", kp: ["u5-k1", "u3-k2"],
    ans: [["a", "分子的种类", null], ["b", "分子的个数", "moleculecount"], ["c", "原子的种类和个数", null]], correct: "c",
    rs: [["r1", "化学变化中分子分成原子，原子重新组合成新的分子", null], ["r2", "质量守恒，所以分子的个数也守恒", "moleculecount"]], rc: "r1" },
  "c-cm-tt-methtype": { type: "twotier", ctx: "二氧化碳制甲醇的反应类型", kp: ["u8-k6", "u5-k2"],
    ans: [["a", "不属于四种基本反应类型中的任何一种", null], ["b", "置换反应", "displaceanyelement"], ["c", "化合反应", null]], correct: "a",
    rs: [["r1", "反应物里有单质 H₂，就是置换反应", "displaceanyelement"], ["r2", "对照定义，看生成物里有没有单质、生成物有几种", null]], rc: "r2" },
  "c-cm-tr-methanol": { type: "transfer", ctx: "甲醇：划掉剩余分子再算质量比", kp: ["u5-k2", "u5-k3", "u4-k9"],
    fig: { before: [["CO2", 2], ["H2", 7]], after: [["CH3OH", 2], ["H2O", 2], ["H2", 1]], cond: "催化剂" },
    ans: [["a", "1∶3", "massbycount"], ["b", "44∶7", "leftoverreacts"], ["c", "22∶3", null]], correct: "c",
    rs: [["r1", "先划掉没有参加反应的分子，再用相对分子质量乘分子个数", null], ["r2", "图里反应前画了几个分子，就按几个算", "leftoverreacts"]], rc: "r1" },
  "c-cm-tr-nh3": { type: "transfer", ctx: "氨气在氧气中燃烧", kp: ["u5-k1", "u3-k2", "u8-k6"],
    ans: [["a", "反应前后分子总数不变", "moleculecount"], ["b", "该反应属于置换反应", null], ["c", "反应前后原子的个数变了", null], ["d", "反应前后氮元素的化合价没有变", null]], correct: "b",
    rs: [["r1", "生成物里有单质，就是置换反应", "displaceanyelement"], ["r2", "先数分子和原子，再对照四种基本反应类型的定义逐条核对", null]], rc: "r2" },
  "c-cm-inv": { type: "inverse", ctx: "由反应后反推反应前", kp: ["u5-k1", "u5-k2"],
    fig: { before: [["CO", 3]], extraBefore: "+ ? 个 NO", after: [["CO2", 2], ["N2", 1], ["CO", 1]], cond: "催化剂" },
    ans: [["a", "2 个", null], ["b", "3 个", "leftoverreacts"], ["c", "1 个", null]], correct: "a",
    rs: [["r1", "反应后有几个氮原子，反应前就有几个", null], ["r2", "CO 和 NO 按 1∶1 反应，CO 有 3 个，NO 也就有 3 个", "leftoverreacts"]], rc: "r1" }
};
var ORDER = ["c-cm-poe", "c-cm-tt-water", "c-cm-tt-leftover", "c-cm-tt-mass", "c-cm-tt-type", "c-cm-tt-atoms", "c-cm-tt-methtype", "c-cm-tr-methanol", "c-cm-tr-nh3", "c-cm-inv"];
var POS = { ans: [2, 2, 1, 3, 2, 3, 1, 3, 2, 1], rs: [1, 2, 2, 1, 1, 2, 1, 2, 1] };
var FORBIDDEN = ["物质的量", "mol", "摩尔", "离子方程式", "电离", "氧化剂", "还原剂", "化合价升降配平"];

function opt(q, id) { return q.answer.options.filter(function (o) { return o.id === id; })[0]; }
function pick(q, text) {
  var o = q.answer.options.filter(function (x) { return x.text === text; })[0];
  assert.ok(o, q.id + "：找不到选项「" + text + "」");
  return o.id;
}
function ratio(a) { return a[0] + "∶" + a[1]; }
function has(str, sub) { assert.ok(String(str).indexOf(sub) >= 0, "「" + str + "」里应该有「" + sub + "」"); }
function bt(k) { return M.basicType(R[k].left, R[k].right); }

describe("C-M 题库：结构（任务书 4.3 节的题目表）", function () {
  it("题目顺序、模块、学科、页面", function () {
    assert.deepEqual(BANK.map(function (q) { return q.id; }), ORDER);
    BANK.forEach(function (q) {
      assert.equal(q.module, "cm");
      assert.equal(q.subject, "chemistry");
      assert.equal(q.level, "junior");
      assert.equal(q.page, "chemistry/reaction-micro.html");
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
      assert.deepEqual(q.answer.options.map(function (o) { return [o.id, o.text, o.mc || null]; }), s.ans);
      assert.equal(q.answer.correct, s.correct);
      assert.ok(!opt(q, s.correct).mc, "正确选项不带标签");
      if (s.rs) {
        assert.deepEqual(q.reason.options.map(function (o) { return [o.id, o.text, o.mc || null]; }), s.rs);
        assert.equal(q.reason.correct, s.rc);
      } else assert.equal(q.reason, null);
      if (s.type === "predict") {
        assert.equal(q.widget, s.widget);
        assert.equal(q.retest, false);
        assert.ok(q.explain && q.explain.min === 6 && q.explain.prompt === "用一句话说一说：化学反应前后什么一定不变？分子个数为什么可以变？");
      } else {
        assert.equal(q.widget, null);
        assert.equal(q.retest, true);
        assert.equal(q.explain, null);
      }
      // 题图：由模型 figure() 生成，重新生成逐项比对
      if (s.fig) assert.deepEqual(q.figures, [JSON.parse(JSON.stringify(M.figure(s.fig)))]);
      else assert.deepEqual(q.figures, []);
      var sel = { ch: s.correct, rs: s.rs ? s.rc : null, cf: "sure" };
      assert.equal(core.classify(q, sel).cls, "pass");
      s.ans.forEach(function (a) {
        if (!a[2]) return;
        var r = core.classify(q, { ch: a[0], rs: s.rs ? s.rc : null, cf: "sure" });
        assert.equal(r.cls, "mc");
        assert.ok(r.tags.indexOf(a[2]) >= 0);
      });
    });
  });
});

describe("C-M 题库：数值用模型重新算", function () {
  it("c-cm-poe：尾气 4 个分子 → 3 个（变少），C、N、O 原子个数不变", function () {
    var b = M.molecules(R.tail.before), a = M.molecules(R.tail.after);
    assert.deepEqual([b, a], [4, 3]);
    assert.equal(ALL["c-cm-poe"].answer.correct, pick(ALL["c-cm-poe"], a < b ? "变少" : a > b ? "变多" : "x"));
    assert.deepEqual(M.atoms(R.tail.before), M.atoms(R.tail.after));
    has(ALL["c-cm-poe"].stem, "2 个 CO 分子、2 个 NO 分子");
    has(ALL["c-cm-poe"].feedback.ref, M.eqText("tail"));
  });
  it("c-cm-tt-water：2 个 → 3 个（变多）；干扰项「不变」是分子个数守恒", function () {
    var b = M.molecules(R.water.left), a = M.molecules(R.water.right);
    assert.deepEqual([b, a], [2, 3]);
    assert.equal(ALL["c-cm-tt-water"].answer.correct, pick(ALL["c-cm-tt-water"], "变多"));
    assert.equal(opt(ALL["c-cm-tt-water"], "a").mc, "moleculecount");
    has(ALL["c-cm-tt-water"].stem, M.eqText("water"));
    assert.deepEqual(M.atoms(R.water.left), { H: 4, O: 2 });
  });
  it("c-cm-tt-leftover：划掉剩余的 O₂ 后 H₂∶O₂ = 2∶1；不划掉是 1∶1（leftoverreacts）", function () {
    var s = M.strip(R.h2burn.before, R.h2burn.after);
    var r = M.simplest(s.reacted.map(function (x) { return x[1]; }));
    assert.equal(ALL["c-cm-tt-leftover"].answer.correct, pick(ALL["c-cm-tt-leftover"], ratio(r)));
    var raw = M.simplest(R.h2burn.before.map(function (x) { return x[1]; }));
    assert.equal(opt(ALL["c-cm-tt-leftover"], pick(ALL["c-cm-tt-leftover"], ratio(raw))).mc, "leftoverreacts");
    assert.deepEqual(s.leftover, [["O2", 1]]);
  });
  it("c-cm-tt-mass：CO₂∶N₂ = 22∶7；漏乘化学计量数 11∶7；分子个数比 2∶1（massbycount）", function () {
    var q = ALL["c-cm-tt-mass"];
    assert.equal(q.answer.correct, pick(q, ratio(M.massRatio(R.tail.left, R.tail.right, "CO2", "N2"))));
    assert.equal(ratio(M.simplest([M.mr("CO2"), M.mr("N2")])), "11∶7");
    assert.equal(opt(q, pick(q, "11∶7")).mc, undefined);
    assert.equal(opt(q, pick(q, ratio(M.simplest([2, 1])))).mc, "massbycount");
    has(q.feedback.ref, "(2 × 44)∶28 = 88∶28 = 22∶7");
  });
  it("c-cm-tt-type：尾气转化不属于四种基本反应类型", function () {
    assert.equal(bt("tail"), "none");
    assert.equal(ALL["c-cm-tt-type"].answer.correct, pick(ALL["c-cm-tt-type"], "不属于化合、分解、置换、复分解中的任何一种"));
    assert.equal(M.kind("CO"), "compound");
    assert.equal(M.kind("NO"), "compound");
  });
  it("c-cm-tt-atoms：合成氨 4 个分子 → 2 个，原子 N 2、H 6 不变", function () {
    assert.deepEqual([M.molecules(R.nh3.left), M.molecules(R.nh3.right)], [4, 2]);
    assert.deepEqual(M.atoms(R.nh3.left), { N: 2, H: 6 });
    assert.deepEqual(M.atoms(R.nh3.right), { N: 2, H: 6 });
    assert.equal(ALL["c-cm-tt-atoms"].answer.correct, pick(ALL["c-cm-tt-atoms"], "原子的种类和个数"));
    has(ALL["c-cm-tt-atoms"].stem, M.eqText("nh3"));
  });
  it("c-cm-tt-methtype：甲醇反应不属于四种基本反应类型；生成物都是化合物", function () {
    assert.equal(bt("meth"), "none");
    assert.deepEqual(R.meth.right.map(function (x) { return M.kind(x[0]); }), ["compound", "compound"]);
    assert.equal(ALL["c-cm-tt-methtype"].answer.correct, pick(ALL["c-cm-tt-methtype"], "不属于四种基本反应类型中的任何一种"));
    has(ALL["c-cm-tt-methtype"].stem, M.eqText("meth"));
  });
  it("c-cm-tr-methanol：参加反应 2 CO₂ + 6 H₂ → 22∶3；把剩余 H₂ 算进去 44∶7；分子个数比 1∶3", function () {
    var q = ALL["c-cm-tr-methanol"];
    var s = M.strip(R.meth.before, R.meth.after);
    var co2 = s.reacted[0][1], h2 = s.reacted[1][1];
    assert.deepEqual([co2, h2], [2, 6]);
    assert.equal(q.answer.correct, pick(q, ratio(M.simplest([M.mr("CO2") * co2, M.mr("H2") * h2]))));
    var raw = ratio(M.simplest([M.mr("CO2") * 2, M.mr("H2") * 7]));
    assert.equal(raw, "44∶7");
    assert.equal(opt(q, pick(q, raw)).mc, "leftoverreacts");
    assert.equal(opt(q, pick(q, ratio(M.simplest([co2, h2])))).mc, "massbycount");
    assert.deepEqual(M.massRatio(R.meth.left, R.meth.right, "CO2", "H2"), [22, 3]);
  });
  it("c-cm-tr-nh3：7 → 8 个分子，原子守恒，置换反应", function () {
    var q = ALL["c-cm-tr-nh3"];
    assert.deepEqual([M.molecules(R.nh3burn.left), M.molecules(R.nh3burn.right)], [7, 8]);
    assert.ok(M.sameAtoms(M.atoms(R.nh3burn.left), M.atoms(R.nh3burn.right)));
    assert.equal(bt("nh3burn"), "displace");
    assert.equal(q.answer.correct, pick(q, "该反应属于置换反应"));
    has(q.stem, M.eqText("nh3burn"));
  });
  it("c-cm-inv：反应后 N₂ 有 2 个氮原子 → 反应前 2 个 NO；1 个 CO 没参加反应", function () {
    var q = ALL["c-cm-inv"];
    var after = [["CO2", 2], ["N2", 1], ["CO", 1]];
    var nN = M.atoms(after).N;
    assert.equal(nN, 2);
    var before = [["CO", 3], ["NO", nN]];
    assert.ok(M.sameAtoms(M.atoms(before), M.atoms(after)), "反推的个数原子守恒");
    assert.deepEqual(M.strip(before, after).leftover, [["CO", 1]]);
    assert.equal(q.answer.correct, pick(q, nN + " 个"));
    assert.equal(opt(q, pick(q, "3 个")).mc, "leftoverreacts");
    assert.ok(!M.sameAtoms(M.atoms([["CO", 3], ["NO", 3]]), M.atoms(after)), "3 个 NO 原子不守恒");
  });
});

describe("C-M 题库：位置、理由、用词", function () {
  function posOf(sec) { return sec.options.map(function (o) { return o.id; }).indexOf(sec.correct) + 1; }
  function rule(seq, what) {
    var n = seq.length, max = Math.ceil(n / 2), cnt = {};
    seq.forEach(function (p) { cnt[p] = (cnt[p] || 0) + 1; });
    Object.keys(cnt).forEach(function (p) { assert.ok(cnt[p] <= max, what + "：位置 " + p + " 有 " + cnt[p] + " 道"); });
    for (var i = 2; i < n; i++) assert.ok(!(seq[i] === seq[i - 1] && seq[i] === seq[i - 2]), what + "：连续 3 道在位置 " + seq[i]);
    assert.ok(seq.some(function (p, i) { return i > 0 && p === seq[i - 1]; }), what + "：至少一处相邻两道同位");
  }
  it("正确选项、正确理由的位置序列与任务书一致", function () {
    var ans = BANK.map(function (q) { return posOf(q.answer); });
    var rs = BANK.filter(function (q) { return q.reason; }).map(function (q) { return posOf(q.reason); });
    assert.deepEqual(ans, POS.ans);
    assert.deepEqual(rs, POS.rs);
    rule(ans, "cm 答案");
    rule(rs, "cm 理由");
  });
  it("理由里不出现正确选项的原文或数值", function () {
    BANK.forEach(function (q) {
      if (!q.reason) return;
      var ct = opt(q, q.answer.correct).text;
      q.reason.options.forEach(function (r) {
        assert.ok(r.text.indexOf(ct) < 0, q.id + " 的理由 " + r.id + " 写出了正确答案");
        (ct.match(/\d+(?:∶\d+)?/g) || []).forEach(function (n) {
          assert.ok(r.text.indexOf(n) < 0, q.id + " 的理由 " + r.id + " 写出了数值 " + n);
        });
        // 比里的每个数也单独查（例如 22∶7 的 22、7）：理由里的数字（只按整段数字比）不能是正确选项里的数
        var nums = (r.text.match(/\d+/g) || []);
        (ct.match(/\d+/g) || []).forEach(function (n) {
          assert.ok(nums.indexOf(n) < 0, q.id + " 的理由 " + r.id + " 出现了正确选项里的数 " + n);
        });
      });
    });
  });
  it("引用的标签在标签库里，每个至少 2 道题、2 种情境；新标签有名称、desc、refute", function () {
    var used = {};
    BANK.forEach(function (q) {
      q.answer.options.concat(q.reason ? q.reason.options : []).forEach(function (o) { if (o.mc) (used[o.mc] = used[o.mc] || {})[q.context] = true; });
    });
    assert.deepEqual(Object.keys(used).sort(), ["displaceanyelement", "leftoverreacts", "massbycount", "moleculecount"]);
    Object.keys(used).forEach(function (t) {
      assert.ok(TAGS[t] && TAGS[t].name && TAGS[t].desc && TAGS[t].refute, t);
      assert.ok(Object.keys(used[t]).length >= 2, t + "：至少 2 种情境");
    });
  });
  it("模块完整性：1 道预测、6 道二段式（每道带标签）、2 道迁移、1 道逆向", function () {
    var n = {};
    BANK.forEach(function (q) { n[q.type] = (n[q.type] || 0) + 1; });
    assert.deepEqual(n, { predict: 1, twotier: 6, transfer: 2, inverse: 1 });
  });
  it("题目文字：化学式用 Unicode 下标、比用「∶」，不出现禁用词（化合价只在 tr-nh3 的选项 d 和参考解释里）", function () {
    // 标签 id（moleculecount）不是给学生看的文字：先去掉 id、correct、mc 这几个字段
    var text = JSON.stringify(BANK.map(function (q) { return [q.stem, q.answer, q.reason, q.feedback, q.explain]; })).replace(/"(id|correct|mc)":"[^"]*"/g, "");
    FORBIDDEN.forEach(function (w) { assert.ok(text.indexOf(w) < 0, "出现了「" + w + "」"); });
    assert.ok(!/[A-Za-z][0-9]/.test(text), "化学式里不出现 ASCII 下标");
    assert.ok(!/\d:\d/.test(text), "比不用半角冒号");
  });
});
