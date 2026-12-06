/* chemistry/js/micro-model.js 的单元测试（任务书第 4.1 节）：由 tests/batch2b-models.test.js 引入。
 *   每个反应都配平（原子守恒）；molecules；strip（h2burn、meth）；massRatio；basicType；figure 里每个框的原子个数。
 */
"use strict";
var describe = require("node:test").describe;
var it = require("node:test").it;
var assert = require("node:assert/strict");

var M = require("../../chemistry/js/micro-model.js");
var R = M.REACTIONS;

describe("micro-model：化学式", function () {
  it("相对原子质量、parse、sub、mr", function () {
    assert.deepEqual(M.AR, { H: 1, C: 12, N: 14, O: 16, Cu: 64 });
    assert.deepEqual(M.parse("CH3OH"), { C: 1, H: 4, O: 1 });
    assert.deepEqual(M.parse("CuO"), { Cu: 1, O: 1 });
    assert.equal(M.sub("CH3OH"), "CH₃OH");
    assert.equal(M.sub("H2O"), "H₂O");
    assert.deepEqual(["CO2", "N2", "NH3", "CH3OH", "CuO"].map(M.mr), [44, 28, 17, 32, 80]);
  });
  it("simplest、isSimplest", function () {
    assert.deepEqual(M.simplest([2, 4, 2]), [1, 2, 1]);
    assert.deepEqual(M.simplest([88, 28]), [22, 7]);
    assert.equal(M.isSimplest([2, 2, 2]), false);
    assert.equal(M.isSimplest([2, 1, 2]), true);
  });
});

describe("micro-model：反应表", function () {
  it("七个反应，示意图个数和化学计量数照任务书", function () {
    assert.deepEqual(Object.keys(R), ["tail", "nh3", "water", "h2burn", "meth", "ccuo", "nh3burn"]);
    assert.deepEqual([R.tail.before, R.tail.after], [[["CO", 2], ["NO", 2]], [["CO2", 2], ["N2", 1]]]);
    assert.deepEqual([R.nh3.before, R.nh3.after], [[["N2", 1], ["H2", 3]], [["NH3", 2]]]);
    assert.deepEqual([R.water.before, R.water.after], [[["H2O", 2]], [["H2", 2], ["O2", 1]]]);
    assert.deepEqual([R.h2burn.before, R.h2burn.after], [[["H2", 2], ["O2", 2]], [["H2O", 2], ["O2", 1]]]);
    assert.deepEqual([R.meth.before, R.meth.after], [[["CO2", 2], ["H2", 7]], [["CH3OH", 2], ["H2O", 2], ["H2", 1]]]);
    assert.deepEqual([R.ccuo.before, R.ccuo.after], [[["C", 1], ["CuO", 2]], [["Cu", 2], ["CO2", 1]]]);
    assert.deepEqual([R.nh3burn.before, R.nh3burn.after], [[["NH3", 4], ["O2", 3]], [["N2", 2], ["H2O", 6]]]);
  });
  it("每个反应都配平；示意图前后的原子也守恒", function () {
    Object.keys(R).forEach(function (k) {
      assert.ok(M.balanced(R[k].left, R[k].right), k + " 方程式配平");
      assert.ok(M.sameAtoms(M.atoms(R[k].before), M.atoms(R[k].after)), k + " 示意图原子守恒");
      assert.ok(M.isSimplest(R[k].left.concat(R[k].right).map(function (x) { return x[1]; })), k + " 最简整数比");
    });
  });
  it("方程式的写法", function () {
    assert.equal(M.eqText("tail"), "2CO + 2NO =催化剂= 2CO₂ + N₂");
    assert.equal(M.eqText("nh3"), "N₂ + 3H₂ =高温、高压、催化剂= 2NH₃");
    assert.equal(M.eqText("water"), "2H₂O =通电= 2H₂↑ + O₂↑");
    assert.equal(M.eqText("h2burn"), "2H₂ + O₂ =点燃= 2H₂O");
    assert.equal(M.eqText("meth"), "CO₂ + 3H₂ =催化剂= CH₃OH + H₂O");
    assert.equal(M.eqText("ccuo"), "C + 2CuO =高温= 2Cu + CO₂↑");
    assert.equal(M.eqText("nh3burn"), "4NH₃ + 3O₂ =点燃= 2N₂ + 6H₂O");
  });
  it("molecules：tail 4→3、water 2→3、nh3 4→2、nh3burn 7→8", function () {
    function ba(k) { return [M.molecules(R[k].before), M.molecules(R[k].after)]; }
    assert.deepEqual(ba("tail"), [4, 3]);
    assert.deepEqual(ba("water"), [2, 3]);
    assert.deepEqual(ba("nh3"), [4, 2]);
    assert.deepEqual(ba("nh3burn"), [7, 8]);
    assert.deepEqual(M.atoms(R.tail.before), { C: 2, O: 4, N: 2 });
  });
  it("strip：h2burn 参加反应 H₂∶O₂ = 2∶1、剩 1 个 O₂；meth 参加反应 2 个 CO₂、6 个 H₂、剩 1 个 H₂", function () {
    var s = M.strip(R.h2burn.before, R.h2burn.after);
    assert.deepEqual(s, { reacted: [["H2", 2], ["O2", 1]], produced: [["H2O", 2]], leftover: [["O2", 1]] });
    assert.deepEqual(M.simplest(s.reacted.map(function (x) { return x[1]; })), [2, 1]);
    var t = M.strip(R.meth.before, R.meth.after);
    assert.deepEqual(t, { reacted: [["CO2", 2], ["H2", 6]], produced: [["CH3OH", 2], ["H2O", 2]], leftover: [["H2", 1]] });
    assert.deepEqual(M.strip(R.tail.before, R.tail.after).leftover, []);
  });
  it("massRatio：tail 中 CO₂∶N₂ = 22∶7，meth 中 CO₂∶H₂ = 22∶3", function () {
    assert.deepEqual(M.massRatio(R.tail.left, R.tail.right, "CO2", "N2"), [22, 7]);
    assert.deepEqual(M.massRatio(R.meth.left, R.meth.right, "CO2", "H2"), [22, 3]);
  });
  it("kind、isOxide", function () {
    assert.equal(M.kind("O2"), "element");
    assert.equal(M.kind("Cu"), "element");
    assert.equal(M.kind("CH3OH"), "compound");
    assert.deepEqual(["CO", "NO", "CO2", "H2O", "CuO", "NH3", "CH3OH", "O2"].map(M.isOxide), [true, true, true, true, true, false, false, false]);
  });
  it("basicType：tail none、meth none、nh3 combine、water decompose、ccuo displace、nh3burn displace", function () {
    function bt(k) { return M.basicType(R[k].left, R[k].right); }
    assert.deepEqual(["tail", "meth", "nh3", "water", "ccuo", "nh3burn"].map(bt), ["none", "none", "combine", "decompose", "displace", "displace"]);
    // 复分解只在 flags.exchange 时返回
    assert.equal(M.basicType([["NaOH", 1], ["HCl", 1]], [["NaCl", 1], ["H2O", 1]]), "none");
    assert.equal(M.basicType([["NaOH", 1], ["HCl", 1]], [["NaCl", 1], ["H2O", 1]], { exchange: true }), "exchange");
  });
  it("typeReason：尾气选置换 → 写出「反应物都是化合物」", function () {
    var r = M.typeReason(R.tail.left, R.tail.right, "displace");
    assert.equal(r.ok, false);
    assert.equal(r.answer, "none");
    assert.ok(r.text.indexOf("反应物都是化合物") >= 0, r.text);
    assert.equal(M.typeReason(R.ccuo.left, R.ccuo.right, "displace").ok, true);
    assert.equal(M.typeReason(R.nh3.left, R.nh3.right, "combine").ok, true);
    assert.equal(M.typeReason(R.water.left, R.water.right, "decompose").ok, true);
    assert.equal(M.typeReason(R.meth.left, R.meth.right, "none").ok, true);
  });
});

describe("micro-model：figure", function () {
  var SPECS = [
    { before: [["CO", 2], ["NO", 2]], after: null, cond: "催化剂" },
    { before: [["H2", 2], ["O2", 2]], after: [["H2O", 2], ["O2", 1]], cond: "点燃" },
    { before: [["CO2", 2], ["H2", 7]], after: [["CH3OH", 2], ["H2O", 2], ["H2", 1]], cond: "催化剂" },
    { before: [["CO", 3]], extraBefore: "+ ? 个 NO", after: [["CO2", 2], ["N2", 1], ["CO", 1]], cond: "催化剂" },
    { before: [["C", 1], ["CuO", 2]], after: [["Cu", 2], ["CO2", 1]], cond: "高温" }
  ];
  function countIn(fig, box) {
    var out = {};
    fig.items.forEach(function (it) {
      if (it.t !== "text" || !M.AR[it.s]) return;
      if (it.at[0] >= box[0] && it.at[0] <= box[1] && it.at[1] >= box[2] && it.at[1] <= box[3]) out[it.s] = (out[it.s] || 0) + 1;
    });
    return out;
  }
  SPECS.forEach(function (sp, i) {
    it("图 " + (i + 1) + "：每个框的原子按元素计数等于 spec 算出来的个数", function () {
      var fig = M.figure(sp), L = M.layout(sp);
      assert.deepEqual(countIn(fig, L.boxes.before), M.atoms(sp.before));
      if (sp.after) assert.deepEqual(countIn(fig, L.boxes.after), M.atoms(sp.after));
      else {
        assert.deepEqual(countIn(fig, L.boxes.after), {});
        assert.ok(fig.items.some(function (it) { return it.t === "text" && it.s === "？"; }), "反应后写「？」");
      }
      // 每个原子一个圆 + 一个元素符号
      var nc = fig.items.filter(function (it) { return it.t === "circle"; }).length;
      var na = 0, all = M.atoms(sp.before.concat(sp.after || []));
      Object.keys(all).forEach(function (k) { na += all[k]; });
      assert.equal(nc, na);
      assert.ok(fig.items.some(function (it) { return it.t === "text" && it.s === sp.cond; }), "箭头上写条件");
      if (sp.extraBefore) assert.ok(fig.items.some(function (it) { return it.t === "text" && it.s === sp.extraBefore; }));
      var legend = fig.items[fig.items.length - 1].s;
      var els = Object.keys(all);
      ["C", "O", "N", "H", "Cu"].forEach(function (e) { assert.equal(legend.indexOf(e + " ") >= 0, els.indexOf(e) >= 0, "图例 " + e + "：" + legend); });
      assert.equal(fig.aspect, "equal");
    });
  });
  it("图例只列图里出现的原子，顺序 C、O、N、H", function () {
    assert.equal(M.figure(SPECS[2]).items.slice(-1)[0].s, "C 碳原子　O 氧原子　H 氢原子");
    assert.equal(M.figure(SPECS[0]).items.slice(-1)[0].s, "C 碳原子　O 氧原子　N 氮原子");
  });
  it("同一分子的原子挨在一起：分子之间（不同格子）不重叠", function () {
    var L = M.layout(SPECS[2]);
    L.before.concat(L.after).forEach(function (m) {
      m.atoms.forEach(function (a) {
        assert.ok(Math.abs(a.c[0] - m.c[0]) + a.r <= M.CELL_W / 2 + 1e-9, m.f + " 横向在格子里");
        assert.ok(Math.abs(a.c[1] - m.c[1]) + a.r <= M.CELL_H / 2 + 1e-9, m.f + " 纵向在格子里");
      });
    });
  });
});
