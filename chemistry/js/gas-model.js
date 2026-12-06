/* ABS-LAB 化学模型：气体制取装置（chemistry/gas-lab.html）
 *
 * 浏览器里是 window.ABSChemGas，node 里 require 得到同一个对象：
 *   - 页面用它判断发生装置、收集方法、多功能瓶的进气管，画多功能瓶；
 *   - tests/batch2b/cg-content.js 用它重新算出题库 chemistry-cg.json 的正确项、干扰项和题图，
 *     tests/batch2b/cg-models.js 测模型本身（任务书 5.1 节）。
 * 初中写法：界面只出现课本的说法（发生装置、收集装置、排水法、向上 / 向下排空气法、比空气大 / 小）。
 * 比较密度用的相对分子质量（O₂ 32、CO₂ 44、H₂ 2、NH₃ 17，空气按 29 算）只在代码里用。
 * 语法不超过 ES2019（不用 ?. 和 ??），与 shared/*.js 一样用 var + function。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.ABSChemGas = api;
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";

  /* ==================== 药品与发生装置 ==================== */
  // gen：heat 固体加热型（试管口放一团棉花，略向下倾斜）；liquid 固液常温型。
  // plate：能不能用带多孔隔板的装置（块状固体放在隔板上）；固体加热型不适用，记 null
  var REAGENTS = {
    kmno4: { id: "kmno4", name: "高锰酸钾", state: "固体", cond: "加热", gas: "O2", gen: "heat", plate: null,
      why: "反应物是固体，需要加热" },
    h2o2: { id: "h2o2", name: "过氧化氢溶液 + 二氧化锰", state: "液体 + 粉末", cond: "常温", gas: "O2", gen: "liquid", plate: false,
      why: "反应物是液体和固体（粉末），常温下就能反应", noPlate: "二氧化锰是粉末，会从隔板漏下去，不能用" },
    caco3: { id: "caco3", name: "大理石（或石灰石）+ 稀盐酸", state: "块状固体 + 液体", cond: "常温", gas: "CO2", gen: "liquid", plate: true,
      why: "反应物是块状固体和液体，常温下就能反应" },
    zn: { id: "zn", name: "锌粒 + 稀硫酸", state: "颗粒 + 液体", cond: "常温", gas: "H2", gen: "liquid", plate: true,
      why: "反应物是固体颗粒和液体，常温下就能反应" },
    nh4cl: { id: "nh4cl", name: "氯化铵 + 熟石灰", state: "固体 + 固体", cond: "加热", gas: "NH3", gen: "heat", plate: null,
      why: "反应物都是固体，需要加热" }
  };
  var REAGENT_IDS = ["kmno4", "h2o2", "caco3", "zn", "nh4cl"];
  var GEN_NAME = { heat: "固体加热型", liquid: "固液常温型" };

  function reagent(id) {
    var r = REAGENTS[id];
    if (!r) throw new Error("没有这种药品：" + id);
    return r;
  }
  function generator(id) { return reagent(id).gen; }
  function canPlate(id) { return reagent(id).plate; }
  // 选发生装置的核对：对了写原因，错了说明看什么
  function checkGenerator(id, gen) {
    var r = reagent(id);
    if (gen === r.gen) return { ok: true, text: "对：" + r.why + "，用" + GEN_NAME[r.gen] + "。" };
    return { ok: false, text: "再想想：先看反应物的状态和要不要加热。" };
  }
  // B 型（固液常温型）装置的三种改法：long 长颈漏斗、sep 分液漏斗、plate 带多孔隔板和止水夹。
  // control：能控制什么（"none" 不能控制、"rate" 反应速率、"startstop" 反应的发生和停止）
  function variant(id, v) {
    var r = reagent(id);
    if (r.gen !== "liquid") return { ok: false, control: "none", text: "这种药品要用固体加热型，用不到漏斗。" };
    if (v === "long") return { ok: true, control: "none", text: "长颈漏斗：下端要伸到液面以下，防止气体从漏斗跑掉。没有活塞，液体加进去就收不回来，不能控制反应速率。" };
    if (v === "sep") return { ok: true, control: "rate", text: "分液漏斗：有活塞，能控制液体滴加的速率，从而控制反应速率。" };
    if (v === "plate") {
      if (r.plate === false) return { ok: false, control: "none", text: r.noPlate + "。" };
      return { ok: true, control: "startstop", text: "多孔隔板和止水夹：块状固体放在隔板上，关上止水夹时液体被压回，和固体分开，反应停止：能控制反应的发生和停止。" };
    }
    throw new Error("没有这种改法：" + v);
  }

  /* ==================== 气体与收集方法 ==================== */
  var AIR = 29;
  var GASES = {
    O2: { id: "O2", f: "O₂", name: "氧气", mr: 32, water: "low", sol: "不易溶于水", dens: "比空气略大",
      methods: ["water", "up"], test: "带火星的木条放在瓶口，复燃则满", testOk: "带火星的木条复燃：已经收满" },
    CO2: { id: "CO2", f: "CO₂", name: "二氧化碳", mr: 44, water: "soluble", sol: "能溶于水（还能和水反应）", dens: "比空气大",
      methods: ["up"], test: "燃着的木条放在瓶口，熄灭则满", testOk: "燃着的木条熄灭：已经收满" },
    H2: { id: "H2", f: "H₂", name: "氢气", mr: 2, water: "insoluble", sol: "难溶于水", dens: "比空气小（最轻的气体）",
      methods: ["water", "down"], test: "点燃前要检验纯度", testOk: null },
    NH3: { id: "NH3", f: "NH₃", name: "氨气", mr: 17, water: "very", sol: "极易溶于水", dens: "比空气小",
      methods: ["down"], test: "不能用浓硫酸干燥", testOk: null }
  };
  var GAS_IDS = ["O2", "CO2", "H2", "NH3"];
  var METHOD_IDS = ["water", "up", "down"];
  var METHOD_NAME = { water: "排水法", up: "向上排空气法", down: "向下排空气法" };

  function gas(id) {
    var g = GASES[id];
    if (!g) throw new Error("没有这种气体：" + id);
    return g;
  }
  // 和空气比密度（只在代码里用相对分子质量比）
  function heavier(id) { return gas(id).mr > AIR; }
  function lighter(id) { return gas(id).mr < AIR; }

  function collect(id, method) {
    var g = gas(id);
    if (method === "water") {
      if (g.water === "soluble") return { ok: false, code: "dissolve", text: "二氧化碳能溶于水，一般不用排水法。" };
      if (g.water === "very") return { ok: false, code: "dissolve", text: g.name + "极易溶于水，不能用排水法。" };
      return { ok: true, code: "ok", text: "对：" + g.name + g.sol + "，进到倒立的集气瓶里，把水从瓶口压出去，瓶子收满。" };
    }
    if (method === "up") {
      if (heavier(id)) return { ok: true, code: "ok", text: "对：" + g.name + "密度" + g.dens + "，沉到瓶底，把空气从朝上的瓶口赶出去。" };
      return { ok: false, code: "escape", text: g.name + "比空气轻，会从朝上的瓶口跑出去，收集不满。" };
    }
    if (method === "down") {
      if (lighter(id)) return { ok: true, code: "ok", text: "对：" + g.name + "密度" + g.dens + "，聚在瓶顶，把空气从朝下的瓶口赶出去。" };
      return { ok: false, code: "escape", text: g.name + "比空气重，会从朝下的瓶口沉出去。" };
    }
    throw new Error("没有这种收集方法：" + method);
  }
  // 能用的收集方法（按 water、up、down 的顺序）
  function methodsFor(id) { return METHOD_IDS.filter(function (m) { return collect(id, m).ok; }); }

  /* ==================== 多功能瓶 ==================== */
  // 瓶塞上一长一短两根导管，长管伸到接近瓶底。mode：air 瓶里是空气（收集）、water 装满水（排水法收集）、
  // dry 装浓硫酸（干燥）、lime 装澄清石灰水（检验 CO₂）。inlet：long / short（气体从这根管进）。
  var MODE_IDS = ["air", "water", "dry", "lime"];
  var MODE_NAME = { air: "空气", water: "装满水", dry: "浓硫酸", lime: "澄清石灰水" };
  var TUBE_NAME = { long: "长管", short: "短管" };

  function bottle(mode, id, inlet) {
    var g = gas(id);
    if (inlet !== "long" && inlet !== "short") throw new Error("没有这根管：" + inlet);
    var other = inlet === "long" ? "short" : "long";
    var res;
    if (mode === "air") {
      var want = heavier(id) ? "long" : "short";
      if (inlet === want) {
        res = { ok: true, code: "ok", out: "air",
          text: heavier(id)
            ? g.name + "比空气重，沉在瓶底，把空气往上赶，空气从短管排出：长管进、短管出。"
            : g.name + "比空气轻，聚在瓶的上部，把空气往下压，空气从伸到瓶底的长管排出：短管进、长管出。" };
      } else {
        res = { ok: false, code: "escape", out: "gas",
          text: heavier(id)
            ? g.name + "比空气重，从短管进来就沉到瓶底，又从伸到瓶底的长管跑掉，瓶里的空气赶不出去，收集不满。"
            : g.name + "比空气轻，从长管进到瓶底就往上跑，又从短管跑掉，瓶里的空气赶不出去，收集不满。" };
      }
    } else if (mode === "water") {
      if (g.water === "soluble") res = { ok: false, code: "dissolve", out: null, text: "二氧化碳能溶于水，一般不用排水法收集。" };
      else if (g.water === "very") res = { ok: false, code: "dissolve", out: null, text: "氨气极易溶于水，不能用排水法收集。" };
      else if (inlet === "short") {
        res = { ok: true, code: "ok", out: "water",
          text: g.name + g.sol + "，进到瓶里聚在上方，把水往下压，水从伸到瓶底的长管排出：短管进、长管出。" };
      } else {
        res = { ok: false, code: "escape", out: "gas",
          text: g.name + "从长管进到瓶底，冒上来又从短管跑掉，水排不出去，收集不到。" };
      }
    } else if (mode === "dry") {
      if (id === "NH3") res = { ok: false, code: "reacts", out: null, text: "浓硫酸会和氨气反应，不能用浓硫酸干燥氨气。" };
      else if (inlet === "long") {
        res = { ok: true, code: "ok", out: "gas",
          text: g.name + "从长管进，穿过浓硫酸，水分被吸收，干燥的气体从短管出。" };
      } else {
        res = { ok: false, code: "pushout", out: "liquid",
          text: "气体从短管进，聚在液面上方，把浓硫酸从长管压出来，气体也没有穿过浓硫酸。" };
      }
    } else if (mode === "lime") {
      if (id === "NH3") {
        // 长管、短管都一样：氨气被石灰水里的水吸收
        res = { ok: false, code: "dissolve", out: null, text: "氨气极易溶于水，通入石灰水会被吸收，石灰水也不会变浑浊。" };
      } else if (inlet === "short") {
        res = { ok: false, code: "pushout", out: "liquid",
          text: "气体从短管进，聚在液面上方，把石灰水从长管压出来，气体没有穿过石灰水。" };
      } else if (id === "CO2") {
        res = { ok: true, code: "ok", out: "gas", turbid: true,
          text: "二氧化碳从长管进，穿过澄清石灰水，石灰水变浑浊：说明气体是二氧化碳。" };
      } else {
        res = { ok: true, code: "ok", out: "gas", turbid: false,
          text: g.name + "从长管进，穿过澄清石灰水，石灰水没有变浑浊：不是二氧化碳。" };
      }
    } else {
      throw new Error("没有这种用法：" + mode);
    }
    if (res.turbid == null) res.turbid = false;
    res.mode = mode; res.gas = id; res.inlet = inlet; res.other = other;
    return res;
  }
  // 这一组（mode × 气体）里能做对的进气管；没有能做对的返回 null
  function rightInlet(mode, id) {
    if (bottle(mode, id, "long").ok) return "long";
    if (bottle(mode, id, "short").ok) return "short";
    return null;
  }

  /* ==================== 多功能瓶的图（世界坐标，y 向上） ==================== */
  // 瓶身：宽口瓶，底在 y = 0.6，瓶口在 y = 8.6（瓶高 8）；瓶塞 7.9～9.2；
  // 长管 x = 4.3，下端 1.3（离瓶底 0.7 ≤ 瓶高 / 8）；短管 x = 5.7，下端 7.3（瓶塞下 0.6）；两根管在瓶外 y = 10.4 处折向两边
  var B = {
    view: [0, 10, 0, 12.4],
    x0: 2, x1: 8, bottom: 0.6, shoulder: 7.0, neckX0: 3.6, neckX1: 6.4, neckY: 7.8, mouth: 8.6,
    stopperBot: 7.9, stopperTop: 9.2,
    longX: 4.3, longEnd: 1.3, shortX: 5.7, shortEnd: 7.3, pipeY: 10.4, longOut: 0.5, shortOut: 9.5,
    full: 7.6, half: 4.2, arrowY: 11.15
  };
  B.height = B.mouth - B.bottom;
  function bodyPts() {
    return [[B.neckX0, B.mouth], [B.neckX0, B.neckY], [B.x0, B.shoulder], [B.x0, B.bottom], [B.x1, B.bottom],
      [B.x1, B.shoulder], [B.neckX1, B.neckY], [B.neckX1, B.mouth]];
  }
  function stopperPts() {
    return [[B.neckX0 - 0.25, B.stopperTop], [B.neckX1 + 0.25, B.stopperTop], [B.neckX1, B.stopperBot], [B.neckX0, B.stopperBot]];
  }
  function longTube() { return [[B.longOut, B.pipeY], [B.longX, B.pipeY], [B.longX, B.longEnd]]; }
  function shortTube() { return [[B.shortX, B.shortEnd], [B.shortX, B.pipeY], [B.shortOut, B.pipeY]]; }
  // 瓶壁在高度 y 处的左右 x（肩部是斜线）
  function wallAt(y) {
    if (y <= B.shoulder) return [B.x0, B.x1];
    var t = (y - B.shoulder) / (B.neckY - B.shoulder);
    return [B.x0 + (B.neckX0 - B.x0) * t, B.x1 + (B.neckX1 - B.x1) * t];
  }
  // 液体：从瓶底到液面 level 的多边形（level ≤ neckY）
  function liquidPts(level) {
    var w = wallAt(level), pts = [[B.x0, B.bottom], [B.x1, B.bottom]];
    if (level > B.shoulder) pts.push([B.x1, B.shoulder]);
    pts.push([round(w[1], 4), level], [round(w[0], 4), level]);
    if (level > B.shoulder) pts.push([B.x0, B.shoulder]);
    return pts;
  }
  var LIQUID = { water: { level: B.full, color: "blue", name: "水" }, dry: { level: B.half, color: "sun", name: "浓硫酸" },
    lime: { level: B.half, color: "cyan", name: "澄清石灰水" } };
  function liquidOf(mode) { return LIQUID[mode] || null; }

  function round(v, n) { var k = Math.pow(10, n); var r = Math.round(v * k) / k; return r === 0 ? 0 : r; }

  // 箭头：一条线段 + 一个箭头（折线）；给 figure 用
  function arrow(a, b, color) {
    var dx = b[0] - a[0], dy = b[1] - a[1], L = Math.sqrt(dx * dx + dy * dy) || 1;
    var ux = dx / L, uy = dy / L, nx = -uy, ny = ux, h = 0.45, w = 0.28;
    var h1 = [round(b[0] - ux * h + nx * w, 4), round(b[1] - uy * h + ny * w, 4)];
    var h2 = [round(b[0] - ux * h - nx * w, 4), round(b[1] - uy * h - ny * w, 4)];
    var o = color ? { color: color } : {};
    return [
      assign({ t: "segment", a: [a[0], a[1]], b: [b[0], b[1]], width: 2.5 }, o),
      assign({ t: "polyline", pts: [h1, [b[0], b[1]], h2], width: 2.5 }, o)
    ];
  }
  function assign(t, s) { for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k)) t[k] = s[k]; return t; }

  // 题图（声明式，给 ABSLabSVG.figure 用）：瓶身、瓶塞、长管、短管，标注「长管」「短管」；water、dry、lime 时画液体和液面
  function bottleFigure(mode) {
    if (MODE_IDS.indexOf(mode) < 0) throw new Error("没有这种用法：" + mode);
    var items = [];
    var liq = liquidOf(mode);
    if (liq) {
      items.push({ t: "polygon", pts: liquidPts(liq.level), color: liq.color });
      var w = wallAt(liq.level);
      items.push({ t: "segment", a: [round(w[0], 4), liq.level], b: [round(w[1], 4), liq.level], color: liq.color, width: 2 });
    }
    items.push({ t: "polyline", pts: bodyPts(), color: "ink", width: 2.5 });
    items.push({ t: "polygon", pts: stopperPts(), color: "muted" });
    items.push({ t: "polyline", pts: longTube(), color: "ink", width: 3 });
    items.push({ t: "polyline", pts: shortTube(), color: "ink", width: 3 });
    items.push({ t: "text", at: [1.5, B.pipeY], s: "长管", pos: "s" });
    items.push({ t: "text", at: [8.5, B.pipeY], s: "短管", pos: "s" });
    var alt = { air: "多功能瓶，瓶里是空气", water: "多功能瓶，装满水", dry: "多功能瓶，装有浓硫酸", lime: "多功能瓶，装有澄清石灰水" }[mode];
    return {
      view: B.view.slice(), aspect: "equal", axes: null, pad: 10, maxHeight: 260,
      alt: alt + "：瓶塞上一长一短两根导管，长管伸到接近瓶底，短管刚穿过瓶塞",
      items: items
    };
  }
  // 预测关卡「实际结果」：装满水的瓶 + 两个箭头（O₂ 从短管进，水从长管出）
  function resultFigure() {
    var f = bottleFigure("water");
    var y = B.arrowY;
    f.items = f.items.concat(arrow([9.8, y], [7.3, y], "coral"), arrow([2.7, y], [0.2, y], "blue"));
    f.items.push({ t: "text", at: [8.55, y], s: "O₂ 进", pos: "n", color: "coral" });
    f.items.push({ t: "text", at: [1.45, y], s: "水出", pos: "n", color: "blue" });
    f.view = [0, 10, 0, 12.6];
    f.alt = "装满水的多功能瓶：氧气从短管进，水从长管排出";
    return f;
  }

  return {
    REAGENTS: REAGENTS, REAGENT_IDS: REAGENT_IDS, GEN_NAME: GEN_NAME,
    reagent: reagent, generator: generator, canPlate: canPlate, checkGenerator: checkGenerator, variant: variant,
    AIR: AIR, GASES: GASES, GAS_IDS: GAS_IDS, METHOD_IDS: METHOD_IDS, METHOD_NAME: METHOD_NAME,
    gas: gas, heavier: heavier, lighter: lighter, collect: collect, methodsFor: methodsFor,
    MODE_IDS: MODE_IDS, MODE_NAME: MODE_NAME, TUBE_NAME: TUBE_NAME, bottle: bottle, rightInlet: rightInlet,
    BOTTLE: B, bodyPts: bodyPts, stopperPts: stopperPts, longTube: longTube, shortTube: shortTube,
    wallAt: wallAt, liquidPts: liquidPts, liquidOf: liquidOf, arrow: arrow,
    bottleFigure: bottleFigure, resultFigure: resultFigure
  };
});
