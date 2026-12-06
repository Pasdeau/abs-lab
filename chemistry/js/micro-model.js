/* ABS-LAB 化学模型：微观反应示意图（chemistry/reaction-micro.html）
 *
 * 浏览器里是 window.ABSChemMicro，node 里 require 得到同一个对象：
 *   - 实验页用它数分子和原子、成对划掉没参加反应的分子、判断单质 / 化合物 / 氧化物和基本反应类型、算质量比、排分子的位置；
 *   - shared/quiz/items/chemistry-cm.json 的题图由 figure() 生成，tests/batch2b/cm-content.js 重新生成并逐项比对；
 *     tests/batch2b/cm-models.js 核对配平、分子个数、strip、massRatio、basicType 和 figure 里的原子个数。
 * 化学式内部用 ASCII 写法（"CH3OH"），显示用 sub()（"CH₃OH"）。
 * 初中写法：只用化学计量数、相对分子质量、相对原子质量、单质、化合物、氧化物、四种基本反应类型。
 * 语法不超过 ES2019（不用 ?. 和 ??），与 shared/*.js 一样用 var + function。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.ABSChemMicro = api;
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";

  /* ==================== 化学式 ==================== */
  // 相对原子质量（初中课本取整数）
  var AR = { H: 1, C: 12, N: 14, O: 16, Cu: 64 };
  var EL_NAME = { C: "碳原子", O: "氧原子", N: "氮原子", H: "氢原子", Cu: "铜原子" };
  var EL_ORDER = ["C", "O", "N", "H", "Cu"];   // 图例的顺序
  var SUBS = "₀₁₂₃₄₅₆₇₈₉";

  function parse(f) {
    var out = {}, re = /([A-Z][a-z]?)(\d*)/g, m;
    f = String(f || "");
    while ((m = re.exec(f))) {
      if (!m[1]) break;
      out[m[1]] = (out[m[1]] || 0) + (m[2] ? +m[2] : 1);
    }
    return out;
  }
  // 化学式里字母（或右括号）后面的数字写成下标；开头的数字（化学计量数）不变
  function sub(f) {
    return String(f || "").replace(/([A-Za-z\)])(\d+)/g, function (all, a, d) {
      var s = "";
      for (var i = 0; i < d.length; i++) s += SUBS.charAt(+d.charAt(i));
      return a + s;
    });
  }
  function mr(f) {
    var p = parse(f), s = 0;
    for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) s += (AR[k] || 0) * p[k];
    return s;
  }

  /* ==================== 数分子、数原子 ==================== */
  // side = [["CO", 2], ["NO", 2]]
  function molecules(side) {
    var n = 0;
    (side || []).forEach(function (x) { n += +x[1] || 0; });
    return n;
  }
  function atoms(side) {
    var out = {};
    (side || []).forEach(function (x) {
      var p = parse(x[0]), c = +x[1] || 0;
      for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) out[k] = (out[k] || 0) + p[k] * c;
    });
    return out;
  }
  function sameAtoms(a, b) {
    var ka = Object.keys(a).filter(function (k) { return a[k]; }).sort();
    var kb = Object.keys(b).filter(function (k) { return b[k]; }).sort();
    if (ka.join() !== kb.join()) return false;
    return ka.every(function (k) { return a[k] === b[k]; });
  }
  function countOf(side, f) {
    var n = 0;
    (side || []).forEach(function (x) { if (x[0] === f) n += +x[1] || 0; });
    return n;
  }
  // 反应前后都有的同种分子成对划掉（每种取两边较小的个数）
  function strip(before, after) {
    var reacted = [], produced = [], leftover = [];
    (before || []).forEach(function (x) {
      var k = Math.min(+x[1] || 0, countOf(after, x[0]));
      if (k > 0) leftover.push([x[0], k]);
      if (x[1] - k > 0) reacted.push([x[0], x[1] - k]);
    });
    (after || []).forEach(function (x) {
      var k = Math.min(+x[1] || 0, countOf(before, x[0]));
      if (x[1] - k > 0) produced.push([x[0], x[1] - k]);
    });
    return { reacted: reacted, produced: produced, leftover: leftover };
  }
  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a; }
  function simplest(coefs) {
    var g = 0;
    coefs.forEach(function (c) { g = gcd(g, c); });
    return coefs.map(function (c) { return g ? c / g : c; });
  }
  function isSimplest(coefs) {
    var g = 0;
    coefs.forEach(function (c) { g = gcd(g, c); });
    return g === 1;
  }
  // a、b 两种物质的质量比：相对分子质量 × 化学计量数，化成最简整数比
  function massRatio(left, right, a, b) {
    var all = (left || []).concat(right || []);
    var ca = countOf(all, a), cb = countOf(all, b);
    return simplest([mr(a) * ca, mr(b) * cb]);
  }
  // 配平检查：左右两边每种原子的个数是否相等
  function balanced(left, right) { return sameAtoms(atoms(left), atoms(right)); }

  /* ==================== 物质类别、反应类型 ==================== */
  function kind(f) { return Object.keys(parse(f)).length === 1 ? "element" : "compound"; }
  function isOxide(f) {
    var ks = Object.keys(parse(f));
    return ks.length === 2 && ks.indexOf("O") >= 0;
  }
  var KIND_NAME = { element: "单质", compound: "化合物" };
  var TYPE_NAME = { combine: "化合反应", decompose: "分解反应", displace: "置换反应", exchange: "复分解反应", none: "都不是" };
  var TYPES = ["combine", "decompose", "displace", "exchange", "none"];
  function kinds(side) { return (side || []).map(function (x) { return kind(x[0]); }); }
  function oneEach(side) {
    var k = kinds(side);
    return k.length === 2 && k.indexOf("element") >= 0 && k.indexOf("compound") >= 0;
  }
  function basicType(left, right, flags) {
    var nl = (left || []).length, nr = (right || []).length;
    if (nl >= 2 && nr === 1) return "combine";
    if (nl === 1 && nr >= 2) return "decompose";
    if (oneEach(left) && oneEach(right)) return "displace";
    if (flags && flags.exchange && nl === 2 && nr === 2 &&
        kinds(left).concat(kinds(right)).every(function (k) { return k === "compound"; })) return "exchange";
    return "none";
  }
  // 「核对」里的说明：对照所选类型的定义说对或不对（页面直接显示这句话）
  function sideWords(side) {
    var k = kinds(side);
    var ne = k.filter(function (x) { return x === "element"; }).length, n = k.length;
    if (ne === 0) return n === 1 ? "只有一种化合物" : "都是化合物";
    if (ne === n) return n === 1 ? "只有一种单质" : "都是单质";
    if (n === 2) return "是一种单质和一种化合物";
    return "有 " + n + " 种（单质 " + ne + " 种）";
  }
  function typeReason(left, right, choice, flags) {
    var ans = basicType(left, right, flags), nl = left.length, nr = right.length;
    var ok = choice === ans;
    var why;
    if (choice === "combine") {
      why = "化合反应是「多变一」：反应物两种或两种以上，生成物只有一种；";
      why += ok ? "这里反应物 " + nl + " 种，生成物 1 种，符合。" : (nr !== 1 ? "这里的生成物有 " + nr + " 种。" : "这里的反应物只有 1 种。");
    } else if (choice === "decompose") {
      why = "分解反应是「一变多」：反应物只有一种，生成物两种或两种以上；";
      why += ok ? "这里反应物 1 种，生成物 " + nr + " 种，符合。" : (nl !== 1 ? "这里的反应物有 " + nl + " 种。" : "这里的生成物只有 1 种。");
    } else if (choice === "displace") {
      why = "置换反应要一种单质和一种化合物反应，生成另一种单质和另一种化合物；";
      if (ok) why += "这里的反应物" + sideWords(left) + "，生成物" + sideWords(right) + "，符合。";
      else if (!oneEach(left)) why += "这里的反应物" + sideWords(left) + "。";
      else why += "这里的生成物" + sideWords(right) + "。";
    } else if (choice === "exchange") {
      why = "复分解反应是两种化合物互相交换成分，生成另外两种化合物；";
      if (ok) why += "这里符合。";
      else if (kinds(left).indexOf("element") >= 0) why += "这里的反应物里有单质。";
      else if (kinds(right).indexOf("element") >= 0) why += "这里的生成物里有单质。";
      else why += "这里不是两种化合物互相交换成分。";
    } else {
      if (ok) why = "反应物" + sideWords(left) + "（" + nl + " 种），生成物" + sideWords(right) + "（" + nr + " 种）：不是多变一、一变多，也不符合置换反应、复分解反应的定义。";
      else why = "这个反应符合" + TYPE_NAME[ans] + "的定义：反应物" + sideWords(left) + "（" + nl + " 种），生成物" + sideWords(right) + "（" + nr + " 种）。";
    }
    return { ok: ok, answer: ans, text: why };
  }

  /* ==================== 反应 ==================== */
  // before / after：示意图上画的分子个数；left / right：配平后的化学计量数；
  // cond：条件；top / bot：方程式等号上方、下方写的字（两个以上条件时最后一个写在下方）；up：标 ↑ 的生成物
  var REACTIONS = {
    tail: { id: "tail", name: "汽车尾气转化", before: [["CO", 2], ["NO", 2]], after: [["CO2", 2], ["N2", 1]],
      left: [["CO", 2], ["NO", 2]], right: [["CO2", 2], ["N2", 1]], cond: "催化剂", top: "催化剂", bot: "", up: [] },
    nh3: { id: "nh3", name: "合成氨", before: [["N2", 1], ["H2", 3]], after: [["NH3", 2]],
      left: [["N2", 1], ["H2", 3]], right: [["NH3", 2]], cond: "高温、高压、催化剂", top: "高温、高压", bot: "催化剂", up: [] },
    water: { id: "water", name: "电解水", before: [["H2O", 2]], after: [["H2", 2], ["O2", 1]],
      left: [["H2O", 2]], right: [["H2", 2], ["O2", 1]], cond: "通电", top: "通电", bot: "", up: ["H2", "O2"] },
    h2burn: { id: "h2burn", name: "氢气燃烧（氧气有剩余）", before: [["H2", 2], ["O2", 2]], after: [["H2O", 2], ["O2", 1]],
      left: [["H2", 2], ["O2", 1]], right: [["H2O", 2]], cond: "点燃", top: "点燃", bot: "", up: [] },
    meth: { id: "meth", name: "二氧化碳制甲醇（氢气有剩余）", before: [["CO2", 2], ["H2", 7]], after: [["CH3OH", 2], ["H2O", 2], ["H2", 1]],
      left: [["CO2", 1], ["H2", 3]], right: [["CH3OH", 1], ["H2O", 1]], cond: "催化剂", top: "催化剂", bot: "", up: [] },
    ccuo: { id: "ccuo", name: "木炭还原氧化铜", before: [["C", 1], ["CuO", 2]], after: [["Cu", 2], ["CO2", 1]],
      left: [["C", 1], ["CuO", 2]], right: [["Cu", 2], ["CO2", 1]], cond: "高温", top: "高温", bot: "", up: ["CO2"] },
    // 只用于题目和测试，不上页面（保留迁移题的新情境）
    nh3burn: { id: "nh3burn", name: "氨气在纯氧中燃烧", before: [["NH3", 4], ["O2", 3]], after: [["N2", 2], ["H2O", 6]],
      left: [["NH3", 4], ["O2", 3]], right: [["N2", 2], ["H2O", 6]], cond: "点燃", top: "点燃", bot: "", up: [] }
  };
  // 题目里的写法：「2CO + 2NO =催化剂= 2CO₂ + N₂」（条件夹在两个等号之间，↑ 按课本标）
  function sideText(side, up) {
    return side.map(function (x) {
      return (x[1] > 1 ? x[1] : "") + sub(x[0]) + (up && up.indexOf(x[0]) >= 0 ? "↑" : "");
    }).join(" + ");
  }
  function eqText(id) {
    var r = REACTIONS[id];
    return sideText(r.left) + " =" + r.cond + "= " + sideText(r.right, r.up);
  }

  /* ==================== 分子的画法（页面和题图共用） ==================== */
  // 原子半径（世界单位）：H 小一些，Cu 大一些
  var RADIUS = { H: 0.34, C: 0.48, N: 0.48, O: 0.48, Cu: 0.54 };
  // 每种分子里原子的相对位置（y 向上）；同一分子的原子挨在一起
  var SHAPES = {
    H2: [["H", -0.34, 0], ["H", 0.34, 0]],
    O2: [["O", -0.44, 0], ["O", 0.44, 0]],
    N2: [["N", -0.44, 0], ["N", 0.44, 0]],
    CO: [["C", -0.44, 0], ["O", 0.44, 0]],
    NO: [["N", -0.44, 0], ["O", 0.44, 0]],
    CO2: [["O", -0.88, 0], ["C", 0, 0], ["O", 0.88, 0]],
    H2O: [["O", 0, 0.15], ["H", -0.62, -0.27], ["H", 0.62, -0.27]],
    NH3: [["N", 0, 0.15], ["H", -0.66, -0.22], ["H", 0.66, -0.22], ["H", 0, -0.62]],
    CH3OH: [["C", -0.4, 0], ["H", -1.1, 0], ["H", -0.4, 0.7], ["H", -0.4, -0.7], ["O", 0.48, 0], ["H", 0.95, 0.5]],
    CuO: [["Cu", -0.5, 0], ["O", 0.5, 0]],
    Cu: [["Cu", 0, 0]],
    C: [["C", 0, 0]]
  };
  function shape(f) {
    if (SHAPES[f]) return SHAPES[f];
    // 没列出的分子：原子排成一行
    var p = parse(f), out = [], k;
    for (k in p) if (Object.prototype.hasOwnProperty.call(p, k)) for (var i = 0; i < p[k]; i++) out.push(k);
    return out.map(function (e, i) { return [e, (i - (out.length - 1) / 2) * 0.9, 0]; });
  }
  function r3(v) { var x = Math.round(v * 1000) / 1000; return x === 0 ? 0 : x; }

  var CELL_W = 3.0, CELL_H = 2.3, BOX_PAD = 0.3, COLS = 2, GAP = 2.8, EXTRA_H = 0.9;
  var BOX_W = COLS * CELL_W + 2 * BOX_PAD;
  // 一个方框里的分子：按行排（每行 cols 个），最后一行只有一个时放在中间。返回每个分子的中心
  function boxCells(list, x0, yTop, cols) {
    cols = cols || COLS;
    var mols = [];
    (list || []).forEach(function (x) { for (var i = 0; i < x[1]; i++) mols.push({ f: x[0], k: i }); });
    var n = mols.length;
    mols.forEach(function (m, i) {
      var row = Math.floor(i / cols), col = i % cols;
      var inRow = Math.min(cols, n - row * cols);
      var cx = x0 + BOX_PAD + (col + 0.5) * CELL_W + (cols - inRow) * CELL_W / 2;
      m.c = [r3(cx), r3(yTop - BOX_PAD - (row + 0.5) * CELL_H)];
      m.atoms = shape(m.f).map(function (a) { return { el: a[0], c: [r3(m.c[0] + a[1]), r3(m.c[1] + a[2])], r: RADIUS[a[0]] || 0.48 }; });
    });
    return mols;
  }
  function rowsOf(list, cols) { return Math.ceil(molecules(list) / (cols || COLS)); }
  // 两个方框的位置和每个分子、原子的位置（页面画图、figure 都用它）
  function layout(spec) {
    spec = spec || {};
    var before = spec.before || [], after = spec.after || null;
    var rows = Math.max(1, rowsOf(before), after ? rowsOf(after) : 1);
    var extra = spec.extraBefore ? EXTRA_H : 0;
    var H = rows * CELL_H + 2 * BOX_PAD + extra;
    var bx = [0, BOX_W], ax = [BOX_W + GAP, 2 * BOX_W + GAP];
    return {
      H: r3(H), W: r3(ax[1]),
      boxes: { before: [bx[0], r3(bx[1]), 0, r3(H)], after: [r3(ax[0]), r3(ax[1]), 0, r3(H)] },
      arrow: [r3(BOX_W + 0.3), r3(BOX_W + GAP - 0.3), r3(H / 2)],
      before: boxCells(before, bx[0], H),
      after: after ? boxCells(after, ax[0], H) : null,
      extraAt: extra ? [r3(BOX_W / 2), r3(BOX_PAD + 0.25)] : null
    };
  }
  // 原子的颜色（figure 用 svgkit 的颜色名）：C 灰黑（浅灰底）、O 红、N 蓝、H 白底黑边、Cu 橙；同时写元素符号
  var FIG_COLOR = { C: ["ink", true], O: ["red", true], N: ["blue", true], H: ["ink", false], Cu: ["coral", true] };
  function legendText(els) {
    return EL_ORDER.filter(function (e) { return els[e]; }).map(function (e) { return e + " " + EL_NAME[e]; }).join("　");
  }
  // 引擎用的静态图：spec = { before: […], after: […] 或 null, cond: "催化剂", extraBefore: "+ ? 个 NO" }
  function figure(spec) {
    var L = layout(spec), items = [], els = {};
    function box(b) { items.push({ t: "polygon", pts: [[b[0], b[2]], [b[1], b[2]], [b[1], b[3]], [b[0], b[3]]], fill: false, color: "muted" }); }
    box(L.boxes.before);
    box(L.boxes.after);
    items.push({ t: "text", at: [r3(BOX_W / 2), r3(L.H + 0.55)], s: "反应前" });
    items.push({ t: "text", at: [r3((L.boxes.after[0] + L.boxes.after[1]) / 2), r3(L.H + 0.55)], s: "反应后" });
    var a = L.arrow;
    items.push({ t: "segment", a: [a[0], a[2]], b: [a[1], a[2]], color: "ink" });
    items.push({ t: "polyline", pts: [[r3(a[1] - 0.35), r3(a[2] + 0.25)], [a[1], a[2]], [r3(a[1] - 0.35), r3(a[2] - 0.25)]], color: "ink" });
    if (spec.cond) items.push({ t: "text", at: [r3((a[0] + a[1]) / 2), r3(a[2] + 0.15)], s: spec.cond, pos: "n" });
    function mols(list) {
      list.forEach(function (m) {
        m.atoms.forEach(function (at) {
          var c = FIG_COLOR[at.el] || ["ink", true];
          els[at.el] = true;
          var it = { t: "circle", c: at.c, r: at.r, color: c[0] };
          if (c[1]) it.fill = true;
          items.push(it);
          items.push({ t: "text", at: at.c, s: at.el });
        });
      });
    }
    mols(L.before);
    if (L.after) mols(L.after);
    else items.push({ t: "text", at: [r3((L.boxes.after[0] + L.boxes.after[1]) / 2), r3(L.H / 2)], s: "？" });
    if (spec.extraBefore) items.push({ t: "text", at: L.extraAt, s: spec.extraBefore });
    items.push({ t: "text", at: [r3(L.W / 2), -0.75], s: legendText(els) });
    var alt = "微观反应示意图：反应前 " + (spec.before || []).map(function (x) { return x[1] + " 个 " + sub(x[0]); }).join("、") +
      (spec.extraBefore ? "，" + spec.extraBefore.replace(/^\+\s*/, "还有 ") : "") +
      "；反应后 " + (spec.after ? spec.after.map(function (x) { return x[1] + " 个 " + sub(x[0]); }).join("、") : "未画出");
    return {
      view: [-0.3, r3(L.W + 0.3), -1.4, r3(L.H + 1.1)], aspect: "equal", pad: 6, axes: null, alt: alt, items: items
    };
  }

  return {
    AR: AR, EL_NAME: EL_NAME, EL_ORDER: EL_ORDER, KIND_NAME: KIND_NAME, TYPE_NAME: TYPE_NAME, TYPES: TYPES,
    parse: parse, sub: sub, mr: mr, molecules: molecules, atoms: atoms, sameAtoms: sameAtoms, strip: strip,
    gcd: gcd, simplest: simplest, isSimplest: isSimplest, massRatio: massRatio, balanced: balanced,
    kind: kind, isOxide: isOxide, basicType: basicType, typeReason: typeReason,
    REACTIONS: REACTIONS, eqText: eqText, sideText: sideText,
    RADIUS: RADIUS, SHAPES: SHAPES, shape: shape, layout: layout, boxCells: boxCells, legendText: legendText,
    CELL_W: CELL_W, CELL_H: CELL_H, BOX_W: BOX_W, figure: figure
  };
});
