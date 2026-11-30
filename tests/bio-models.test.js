/* 第 2 批 A 生物两个模型的测试（任务书 5.1、6.1 节）：node --test tests/
 *   biology/js/genetics-model.js：六种亲本组合、生殖细胞、性别、模拟（可复现、大数时靠近 1/4）
 *   biology/js/inquiry-model.js：diffs、checkDesign、种子四瓶两两组合、鼠妇、唾液
 */
"use strict";
var describe = require("node:test").describe;
var it = require("node:test").it;
var assert = require("node:assert/strict");

var G = require("../biology/js/genetics-model.js");
var M = require("../biology/js/inquiry-model.js");

describe("genetics-model：生殖细胞和六种亲本组合", function () {
  it("gametes：AA → A、A；Aa → A、a；aa → a、a；写错时报错", function () {
    assert.deepEqual(G.gametes("AA"), ["A", "A"]);
    assert.deepEqual(G.gametes("Aa"), ["A", "a"]);
    assert.deepEqual(G.gametes("aa"), ["a", "a"]);
    assert.throws(function () { G.gametes("aA"); });
  });
  it("Aa × Aa：AA∶Aa∶aa = 1∶2∶1，显性∶隐性 = 3∶1", function () {
    var c = G.cross("Aa", "Aa");
    assert.deepEqual(c.count, { AA: 1, Aa: 2, aa: 1 });
    assert.deepEqual(c.genoRatio, { AA: 1, Aa: 2, aa: 1 });
    assert.deepEqual(c.traitRatio, { dominant: 3, recessive: 1 });
    assert.equal(c.dominant.text, "3/4");
    assert.equal(c.recessive.text, "1/4");
    assert.deepEqual(c.grid, [["AA", "Aa"], ["Aa", "aa"]]); // 大写字母放前面
  });
  it("Aa × aa：显性∶隐性 = 1∶1", function () {
    var c = G.cross("Aa", "aa");
    assert.deepEqual(c.traitRatio, { dominant: 1, recessive: 1 });
    assert.deepEqual(c.count, { AA: 0, Aa: 2, aa: 2 });
    assert.equal(c.dominant.text, "1/2");
  });
  it("AA × aa：全部 Aa，全显性", function () {
    var c = G.cross("AA", "aa");
    assert.deepEqual(c.count, { AA: 0, Aa: 4, aa: 0 });
    assert.ok(c.allDominant);
    assert.equal(c.dominant.text, "1");
    assert.equal(c.recessive.text, "0");
  });
  it("AA × Aa：AA∶Aa = 1∶1，全显性", function () {
    var c = G.cross("AA", "Aa");
    assert.deepEqual(c.count, { AA: 2, Aa: 2, aa: 0 });
    assert.equal(c.genoRatio.AA, 1);
    assert.equal(c.genoRatio.Aa, 1);
    assert.ok(c.allDominant);
  });
  it("aa × aa：全隐性", function () {
    var c = G.cross("aa", "aa");
    assert.deepEqual(c.count, { AA: 0, Aa: 0, aa: 4 });
    assert.ok(c.allRecessive);
  });
  it("AA × AA：全 AA", function () {
    assert.deepEqual(G.cross("AA", "AA").count, { AA: 4, Aa: 0, aa: 0 });
  });
  it("prob：返回最简分数和小数；反过来写亲本结果一样", function () {
    assert.deepEqual(G.prob("Aa", "Aa", "recessive"), { frac: "1/4", value: 0.25 });
    assert.deepEqual(G.prob("Aa", "aa", "dominant"), { frac: "1/2", value: 0.5 });
    assert.deepEqual(G.prob("aa", "Aa", "dominant"), G.prob("Aa", "aa", "dominant"));
    assert.deepEqual(G.prob("AA", "aa", "recessive"), { frac: "0", value: 0 });
  });
});

describe("genetics-model：生男生女", function () {
  it("父 XY、母 XX；精子 X、Y 各 1/2，卵细胞全是 X；子代 XX∶XY = 1∶1", function () {
    var s = G.sexCross();
    assert.equal(s.father, "XY");
    assert.equal(s.mother, "XX");
    assert.deepEqual(s.sperm.map(function (x) { return [x.type, x.frac.text]; }), [["X", "1/2"], ["Y", "1/2"]]);
    assert.deepEqual(s.egg.map(function (x) { return [x.type, x.frac.text]; }), [["X", "1"]]);
    assert.deepEqual(s.count, { XX: 2, XY: 2 });
    assert.deepEqual(s.ratio, [1, 1]);
    assert.equal(s.boy.text, "1/2");
  });
});

describe("genetics-model：模拟", function () {
  it("同一个种子结果完全相同；不同种子不同", function () {
    var a = G.simulate("Aa", "Aa", 500, 42), b = G.simulate("Aa", "Aa", 500, 42), c = G.simulate("Aa", "Aa", 500, 43);
    assert.deepEqual(a, b);
    assert.notDeepEqual(a.list.map(function (x) { return x.geno; }), c.list.map(function (x) { return x.geno; }));
  });
  it("前缀一致：先生 10 个再生到 100 个，和一次生 100 个的前 10 个相同", function () {
    var a = G.simulate("Aa", "Aa", 10, 9), b = G.simulate("Aa", "Aa", 100, 9);
    assert.deepEqual(a.list, b.list.slice(0, 10));
  });
  it("Aa × Aa 生 10000 个：隐性占比在 0.25 ± 0.02 内", function () {
    [1, 2, 3, 20261130].forEach(function (seed) {
      var r = G.simulate("Aa", "Aa", 10000, seed);
      assert.ok(Math.abs(r.recessiveShare - 0.25) <= 0.02, "seed " + seed + "：" + r.recessiveShare);
      assert.equal(r.count.dominant + r.count.recessive, 10000);
      assert.equal(r.count.AA + r.count.Aa + r.count.aa, 10000);
    });
  });
  it("每个后代的两个字母分别来自父本、母本的生殖细胞；aa × aa 只生出 aa", function () {
    G.simulate("Aa", "aa", 200, 5).list.forEach(function (k) {
      assert.ok(["A", "a"].indexOf(k.from1) >= 0);
      assert.equal(k.from2, "a");
    });
    assert.equal(G.simulate("aa", "aa", 50, 1).count.aa, 50);
    assert.equal(G.simulate("AA", "aa", 50, 1).count.Aa, 50);
  });
  it("simulateSex：可复现；10000 个里男孩占比在 0.5 ± 0.02 内", function () {
    assert.deepEqual(G.simulateSex(300, 8), G.simulateSex(300, 8));
    var r = G.simulateSex(10000, 11);
    assert.ok(Math.abs(r.boyShare - 0.5) <= 0.02, String(r.boyShare));
    assert.equal(r.count.boy + r.count.girl, 10000);
  });
  it("页面用的固定种子：抽签模拟 100 个隐性 25 个，预设 200 次里男孩 93 个（端到端测试核对这两个数）", function () {
    assert.equal(G.simulate("Aa", "Aa", 100, 20261130).count.recessive, 25);
    assert.equal(G.simulateSex(200, 2026).count.boy, 93);
  });
});

describe("inquiry-model：diffs、checkDesign", function () {
  var B = M.BOTTLES;
  it("diffs：两瓶之间不同的条件", function () {
    assert.deepEqual(M.diffs(B[1], B[2]), ["水分"]);
    assert.deepEqual(M.diffs(B[2], B[3]), ["空气"]);
    assert.deepEqual(M.diffs(B[2], B[4]), ["温度"]);
    assert.deepEqual(M.diffs(B[1], B[3]), ["水分", "空气"]);
    assert.deepEqual(M.diffs(B[1], B[4]), ["水分", "温度"]);
    assert.deepEqual(M.diffs(B[3], B[4]), ["空气", "温度"]);
    assert.deepEqual(M.diffs(B[2], B[2]), []);
  });
  it("种子四瓶两两组合：只有 ①②、②③、②④ 三对能回答问题，分别是水分、空气、温度", function () {
    assert.deepEqual(M.seedPairs(), { "水分": [[1, 2]], "空气": [[2, 3]], "温度": [[2, 4]] });
  });
  it("种子：每一对、每一个问题的检查结果", function () {
    var want = {
      "1-2": { "水分": [], "空气": ["nocontrol", "multivariable"], "温度": ["nocontrol", "multivariable"] },
      "1-3": { "水分": ["multivariable"], "空气": ["multivariable"], "温度": ["nocontrol", "multivariable"] },
      "1-4": { "水分": ["multivariable"], "空气": ["nocontrol", "multivariable"], "温度": ["multivariable"] },
      "2-3": { "水分": ["nocontrol", "multivariable"], "空气": [], "温度": ["nocontrol", "multivariable"] },
      "2-4": { "水分": ["nocontrol", "multivariable"], "空气": ["nocontrol", "multivariable"], "温度": [] },
      "3-4": { "水分": ["nocontrol", "multivariable"], "空气": ["multivariable"], "温度": ["multivariable"] }
    };
    Object.keys(want).forEach(function (pair) {
      var ab = pair.split("-").map(Number);
      Object.keys(want[pair]).forEach(function (q) {
        var got = M.checkDesign(M.seedDesign(q, ab[0], ab[1])).map(function (x) { return x.code; });
        assert.deepEqual(got, want[pair][q], pair + " " + q);
      });
    });
    var t = M.checkDesign(M.seedDesign("水分", 1, 3))[0].text;
    assert.ok(t.indexOf("除了水分") >= 0 && t.indexOf("空气") >= 0, t);
  });
  it("种子只放一瓶：nocontrol；示意结果只有 ② 萌发 9 粒", function () {
    assert.deepEqual(M.checkDesign({ question: "水分", organism: "seed", groups: [{ conditions: B[2].conditions, n: 10 }] }).map(function (x) { return x.code; }), ["nocontrol"]);
    assert.deepEqual([1, 2, 3, 4].map(M.seedResult), [0, 9, 0, 0]);
  });
  it("鼠妇：默认方案（两侧都明亮、1 只、1 次）→ 没有对照、数量太少、只统计一次", function () {
    var same = { "光照": "明亮", "土": "湿土", "温度": "常温" };
    assert.deepEqual(M.checkDesign(M.pillbugDesign(same, same, 1, 1)).map(function (x) { return x.code; }), ["nocontrol", "smallsample", "norepeat"]);
  });
  it("鼠妇：只有光不同、10 只、5 次及以上 → 通过；5 只 → smallsample；同时换了土 → multivariable", function () {
    var dark = { "光照": "阴暗", "土": "湿土", "温度": "常温" }, bright = { "光照": "明亮", "土": "湿土", "温度": "常温" };
    assert.deepEqual(M.checkDesign(M.pillbugDesign(dark, bright, 10, 5)), []);
    assert.deepEqual(M.checkDesign(M.pillbugDesign(dark, bright, 10, 10)), []);
    assert.deepEqual(M.checkDesign(M.pillbugDesign(dark, bright, 5, 10)).map(function (x) { return x.code; }), ["smallsample"]);
    assert.deepEqual(M.checkDesign(M.pillbugDesign(dark, bright, 10, 1)).map(function (x) { return x.code; }), ["norepeat"]);
    var dry = { "光照": "明亮", "土": "干土", "温度": "常温" };
    assert.deepEqual(M.checkDesign(M.pillbugDesign(dark, dry, 10, 10)).map(function (x) { return x.code; }), ["multivariable"]);
  });
  it("鼠妇：只有光不同时阴暗侧的可能性 0.8；可复现；10 只 10 次阴暗侧平均更多；1 只时结果只有 0 或 1", function () {
    var dark = { "光照": "阴暗", "土": "湿土", "温度": "常温" }, bright = { "光照": "明亮", "土": "湿土", "温度": "常温" };
    var r = M.pillbugRun(dark, bright, 10, 10, 502);
    assert.ok(Math.abs(r.pLeft - 0.8) < 1e-12);
    assert.deepEqual(r, M.pillbugRun(dark, bright, 10, 10, 502));
    assert.ok(r.avgLeft > r.avgRight, JSON.stringify(r));
    assert.equal(r.rows.length, 10);
    r.rows.forEach(function (x) { assert.equal(x.left + x.right, 10); });
    M.pillbugRun(dark, bright, 1, 10, 3).rows.forEach(function (x) { assert.ok(x.left === 0 || x.left === 1); });
    var big = M.pillbugRun(dark, bright, 10, 1000, 1);
    assert.ok(Math.abs(big.avgLeft - 8) < 0.2, String(big.avgLeft));
  });
  it("唾液：37℃ 唾液不变蓝；37℃ 清水变蓝；0℃ 唾液变蓝；不加变蓝", function () {
    assert.equal(M.salivaResult("唾液", "37℃"), false);
    assert.equal(M.salivaResult("清水", "37℃"), true);
    assert.equal(M.salivaResult("唾液", "0℃"), true);
    assert.equal(M.salivaResult("不加", "37℃"), true);
  });
  it("唾液：两个问题的检查", function () {
    function codes(q, a, b) { return M.checkDesign(M.salivaDesign(q, a, b)).map(function (x) { return x.code; }); }
    assert.deepEqual(codes("唾液", { add: "唾液", temp: "37℃" }, { add: "清水", temp: "37℃" }), []);
    assert.deepEqual(codes("唾液", { add: "唾液", temp: "37℃" }, { add: "不加", temp: "37℃" }), ["multivariable"]);
    assert.deepEqual(codes("唾液", { add: "唾液", temp: "37℃" }, { add: "清水", temp: "0℃" }), ["multivariable"]);
    assert.deepEqual(codes("温度", { add: "唾液", temp: "37℃" }, { add: "唾液", temp: "0℃" }), []);
    assert.deepEqual(codes("温度", { add: "唾液", temp: "37℃" }, { add: "唾液", temp: "37℃" }), ["nocontrol"]);
    assert.deepEqual(codes("唾液", { add: "唾液", temp: "37℃" }, { add: "唾液", temp: "0℃" }), ["nocontrol", "multivariable"]);
  });
});
