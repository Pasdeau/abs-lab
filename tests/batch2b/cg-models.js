/* chemistry/js/gas-model.js 的单元测试（任务书 5.1 节；由 tests/batch2b-models.test.js 引入）：
 *   五种药品的发生装置和多孔隔板；四种气体 × 三种收集方法的 ok；
 *   bottle 四种用法 × 四种气体 × 两根管的结果（列成表逐项断言）；
 *   bottleFigure：长管下端离瓶底不超过瓶高的 1/8，短管下端在瓶塞下不远处；water、dry、lime 画液面，air 不画。
 */
"use strict";
var describe = require("node:test").describe;
var it = require("node:test").it;
var assert = require("node:assert/strict");

var G = require("../../chemistry/js/gas-model.js");

describe("C-G 模型：药品与发生装置（任务书 5.1）", function () {
  it("五种药品的发生装置、能不能用多孔隔板、制得的气体", function () {
    var want = {
      kmno4: ["heat", null, "O2"], h2o2: ["liquid", false, "O2"], caco3: ["liquid", true, "CO2"],
      zn: ["liquid", true, "H2"], nh4cl: ["heat", null, "NH3"]
    };
    assert.deepEqual(G.REAGENT_IDS, ["kmno4", "h2o2", "caco3", "zn", "nh4cl"]);
    G.REAGENT_IDS.forEach(function (id) {
      assert.equal(G.generator(id), want[id][0], id + " 的发生装置");
      assert.equal(G.canPlate(id), want[id][1], id + " 能不能用多孔隔板");
      assert.equal(G.REAGENTS[id].gas, want[id][2], id + " 制得的气体");
    });
    assert.equal(G.GEN_NAME.heat, "固体加热型");
    assert.equal(G.GEN_NAME.liquid, "固液常温型");
    assert.throws(function () { G.generator("xx"); });
  });
  it("状态和条件（课本说法）", function () {
    assert.deepEqual(G.REAGENT_IDS.map(function (id) { return G.REAGENTS[id].state + "/" + G.REAGENTS[id].cond; }),
      ["固体/加热", "液体 + 粉末/常温", "块状固体 + 液体/常温", "颗粒 + 液体/常温", "固体 + 固体/加热"]);
  });
  it("checkGenerator：对了写原因，错了说明看状态和条件", function () {
    var r = G.checkGenerator("nh4cl", "heat");
    assert.equal(r.ok, true);
    assert.ok(r.text.indexOf("反应物都是固体，需要加热") >= 0, r.text);
    var w = G.checkGenerator("h2o2", "heat");
    assert.equal(w.ok, false);
    assert.ok(w.text.indexOf("先看反应物的状态和要不要加热") >= 0, w.text);
    G.REAGENT_IDS.forEach(function (id) {
      ["heat", "liquid"].forEach(function (g) { assert.equal(G.checkGenerator(id, g).ok, g === G.generator(id)); });
    });
  });
  it("B 型装置的三种改法：长颈漏斗不能控制，分液漏斗控制速率，多孔隔板控制发生和停止（二氧化锰粉末不能用）", function () {
    assert.equal(G.variant("h2o2", "long").control, "none");
    assert.equal(G.variant("h2o2", "sep").control, "rate");
    var p = G.variant("h2o2", "plate");
    assert.equal(p.ok, false);
    assert.ok(p.text.indexOf("二氧化锰是粉末") >= 0 && p.text.indexOf("漏下去") >= 0, p.text);
    ["caco3", "zn"].forEach(function (id) {
      assert.deepEqual([G.variant(id, "plate").ok, G.variant(id, "plate").control], [true, "startstop"]);
    });
    assert.ok(G.variant("h2o2", "long").text.indexOf("液面以下") >= 0);
    assert.equal(G.variant("kmno4", "sep").ok, false);
    assert.throws(function () { G.variant("zn", "xx"); });
  });
});

describe("C-G 模型：气体与收集方法", function () {
  it("相对分子质量只在代码里比密度：O₂、CO₂ 比空气重，H₂、NH₃ 比空气轻", function () {
    assert.equal(G.AIR, 29);
    assert.deepEqual(G.GAS_IDS.map(function (g) { return G.GASES[g].mr; }), [32, 44, 2, 17]);
    assert.deepEqual(G.GAS_IDS.filter(G.heavier), ["O2", "CO2"]);
    assert.deepEqual(G.GAS_IDS.filter(G.lighter), ["H2", "NH3"]);
    assert.deepEqual(G.GAS_IDS.map(function (g) { return G.GASES[g].f; }), ["O₂", "CO₂", "H₂", "NH₃"]);
  });
  it("四种气体 × 三种收集方法的 ok（表）", function () {
    var T = {
      O2: { water: true, up: true, down: false },
      CO2: { water: false, up: true, down: false },
      H2: { water: true, up: false, down: true },
      NH3: { water: false, up: false, down: true }
    };
    G.GAS_IDS.forEach(function (g) {
      G.METHOD_IDS.forEach(function (m) { assert.equal(G.collect(g, m).ok, T[g][m], g + " × " + m); });
      assert.deepEqual(G.methodsFor(g), G.METHOD_IDS.filter(function (m) { return T[g][m]; }));
    });
  });
  it("说明文字：CO₂ 排水法、CO₂ 向下排空气法", function () {
    assert.equal(G.collect("CO2", "water").text, "二氧化碳能溶于水，一般不用排水法。");
    assert.equal(G.collect("CO2", "down").text, "二氧化碳比空气重，会从朝下的瓶口沉出去。");
    assert.equal(G.collect("NH3", "water").code, "dissolve");
    assert.throws(function () { G.collect("O2", "side"); });
  });
});

describe("C-G 模型：多功能瓶 bottle(mode, gas, inlet)", function () {
  // [ok, code] 按 [长管进, 短管进]
  var T = {
    air: { O2: [[true, "ok"], [false, "escape"]], CO2: [[true, "ok"], [false, "escape"]], H2: [[false, "escape"], [true, "ok"]], NH3: [[false, "escape"], [true, "ok"]] },
    water: { O2: [[false, "escape"], [true, "ok"]], CO2: [[false, "dissolve"], [false, "dissolve"]], H2: [[false, "escape"], [true, "ok"]], NH3: [[false, "dissolve"], [false, "dissolve"]] },
    dry: { O2: [[true, "ok"], [false, "pushout"]], CO2: [[true, "ok"], [false, "pushout"]], H2: [[true, "ok"], [false, "pushout"]], NH3: [[false, "reacts"], [false, "reacts"]] },
    lime: { O2: [[true, "ok"], [false, "pushout"]], CO2: [[true, "ok"], [false, "pushout"]], H2: [[true, "ok"], [false, "pushout"]], NH3: [[false, "dissolve"], [false, "dissolve"]] }
  };
  G.MODE_IDS.forEach(function (mode) {
    G.GAS_IDS.forEach(function (g) {
      it(mode + " × " + g, function () {
        ["long", "short"].forEach(function (t, i) {
          var r = G.bottle(mode, g, t);
          assert.deepEqual([r.ok, r.code], T[mode][g][i], mode + " × " + g + " × " + t + "：" + r.text);
          assert.ok(r.text.length > 8);
          assert.equal(r.inlet, t);
          assert.equal(r.other, t === "long" ? "short" : "long");
        });
      });
    });
  });
  it("石灰水：只有 CO₂ 变浑浊；O₂、H₂ ok 但说明「石灰水没有变浑浊」；NH₃ 长管、短管都被吸收", function () {
    assert.equal(G.bottle("lime", "CO2", "long").turbid, true);
    ["long", "short"].forEach(function (t) {
      var r = G.bottle("lime", "NH3", t);
      assert.equal(r.turbid, false);
      assert.equal(r.text, "氨气极易溶于水，通入石灰水会被吸收，石灰水也不会变浑浊。");
    });
    ["O2", "H2"].forEach(function (g) {
      var r = G.bottle("lime", g, "long");
      assert.equal(r.ok, true);
      assert.equal(r.turbid, false);
      assert.ok(r.text.indexOf("石灰水没有变浑浊") >= 0, r.text);
    });
  });
  it("说明：装满水长管进 → 水排不出去；浓硫酸短管进 → 被压出；CO₂ 装满水 → 一般不用排水法", function () {
    assert.ok(G.bottle("water", "O2", "long").text.indexOf("水排不出去") >= 0);
    assert.ok(G.bottle("dry", "O2", "short").text.indexOf("浓硫酸从长管压出来") >= 0);
    assert.ok(G.bottle("water", "CO2", "short").text.indexOf("一般不用排水法") >= 0);
    assert.ok(G.bottle("dry", "NH3", "long").text.indexOf("不能用浓硫酸干燥氨气") >= 0);
  });
  it("rightInlet", function () {
    assert.equal(G.rightInlet("air", "CO2"), "long");
    assert.equal(G.rightInlet("air", "H2"), "short");
    assert.equal(G.rightInlet("water", "O2"), "short");
    assert.equal(G.rightInlet("water", "NH3"), null);
    assert.equal(G.rightInlet("dry", "H2"), "long");
    assert.throws(function () { G.bottle("oil", "O2", "long"); });
    assert.throws(function () { G.bottle("air", "O2", "mid"); });
  });
});

describe("C-G 模型：bottleFigure", function () {
  var B = G.BOTTLE;
  function find(f, pts) {
    return f.items.filter(function (x) { return x.t === "polyline" && JSON.stringify(x.pts) === JSON.stringify(pts); })[0];
  }
  G.MODE_IDS.forEach(function (mode) {
    it(mode + "：瓶身、瓶塞、长管、短管、标注；长管下端接近瓶底，短管下端在瓶塞下不远处", function () {
      var f = G.bottleFigure(mode);
      assert.equal(f.aspect, "equal");
      assert.deepEqual(f.view, [0, 10, 0, 12.4]);
      var body = find(f, G.bodyPts()), lt = find(f, G.longTube()), st = find(f, G.shortTube());
      assert.ok(body && lt && st, "有瓶身、长管、短管");
      var bottom = Math.min.apply(null, body.pts.map(function (p) { return p[1]; }));
      var top = Math.max.apply(null, body.pts.map(function (p) { return p[1]; }));
      var H = top - bottom;
      assert.equal(H, B.height);
      var longEnd = lt.pts[lt.pts.length - 1], shortEnd = st.pts[0];
      assert.ok(longEnd[1] - bottom > 0 && longEnd[1] - bottom <= H / 8, "长管下端离瓶底 " + (longEnd[1] - bottom) + "，瓶高 " + H);
      var stopper = f.items.filter(function (x) { return x.t === "polygon" && x.color === "muted"; })[0];
      var stopBot = Math.min.apply(null, stopper.pts.map(function (p) { return p[1]; }));
      assert.ok(stopBot - shortEnd[1] > 0 && stopBot - shortEnd[1] <= H / 8, "短管下端在瓶塞下 " + (stopBot - shortEnd[1]));
      assert.ok(longEnd[0] > B.neckX0 && longEnd[0] < B.neckX1 && shortEnd[0] > B.neckX0 && shortEnd[0] < B.neckX1, "两根管都穿过瓶塞");
      var texts = f.items.filter(function (x) { return x.t === "text"; }).map(function (x) { return x.s; });
      assert.deepEqual(texts, ["长管", "短管"]);
      var liq = f.items.filter(function (x) { return x.t === "polygon" && x.color !== "muted"; });
      if (mode === "air") assert.equal(liq.length, 0, "空气：不画液面");
      else {
        assert.equal(liq.length, 1, mode + "：画液体");
        var level = Math.max.apply(null, liq[0].pts.map(function (p) { return p[1]; }));
        assert.ok(level > longEnd[1], "液面高过长管下端");
        if (mode === "water") assert.ok(level > shortEnd[1], "装满水：液面高过短管下端");
        else assert.ok(level < shortEnd[1], "浓硫酸、石灰水：液面在短管下端以下");
      }
    });
  });
  it("resultFigure：装满水的瓶 + O₂ 从短管进（向左指向短管）、水从长管出（向左离开长管）", function () {
    var f = G.resultFigure();
    var segs = f.items.filter(function (x) { return x.t === "segment" && x.width === 2.5; });
    assert.equal(segs.length, 2);
    var inA = segs[0], outA = segs[1];
    assert.ok(inA.a[0] > inA.b[0] && inA.b[0] > B.shortX, "O₂ 的箭头指向短管的管口");
    assert.ok(outA.a[0] > outA.b[0] && outA.a[0] < B.longX, "水的箭头从长管的管口出去");
    var texts = f.items.filter(function (x) { return x.t === "text"; }).map(function (x) { return x.s; });
    assert.deepEqual(texts, ["长管", "短管", "O₂ 进", "水出"]);
    assert.throws(function () { G.bottleFigure("oil"); });
  });
});
