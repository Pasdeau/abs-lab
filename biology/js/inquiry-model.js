/* ABS-LAB 实验设计工作台的模型（biology/inquiry.html）。UMD：浏览器里是 window.ABSLabInquiry，node 里 require 直接用。
 *
 * 对照实验只能有一个变量（课本「科学探究」）：
 *   diffs(a, b)          两组之间不同的条件名，如 ["水分", "空气"]
 *   checkDesign(design)  方案的问题清单 [{ code, text }]，没有问题时是空数组：
 *                          multivariable 除了要研究的条件，还有别的条件不同
 *                          nocontrol     只有一组，或者要研究的条件在各组之间没有不同
 *                          smallsample   每组的生物少于 10（种子、鼠妇）
 *                          norepeat      鼠妇实验统计少于 5 次
 *   design = { question: "水分" | "空气" | "温度" | "光" | "唾液", organism: "seed" | "pillbug" | "saliva",
 *              groups: [ { conditions: { 条件名: 取值 }, n: 数量, repeats: 统计次数 } ] }
 * 结果都是「示意数据」（固定数值或固定种子的随机数），界面上这样标。
 * 语法不超过 ES2019。
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ABSLabInquiry = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // 问题 → 要研究的条件（变量）
  var QVAR = { "水分": "水分", "空气": "空气", "温度": "温度", "光": "光照", "唾液": "唾液" };

  /* ---------- 种子萌发：四个瓶子，每瓶 10 粒 ---------- */
  // 水淹没种子：水不缺，缺的是空气。所以 ② 和 ③ 只差在空气（水分都写「有」）
  var BOTTLES = {
    1: { label: "①", text: "不加水，25℃", conditions: { "水分": "没有水", "空气": "充足", "温度": "25℃" }, sprout: 0 },
    2: { label: "②", text: "加适量水，25℃", conditions: { "水分": "有水", "空气": "充足", "温度": "25℃" }, sprout: 9 },
    3: { label: "③", text: "加水淹没种子，25℃", conditions: { "水分": "有水", "空气": "不足", "温度": "25℃" }, sprout: 0 },
    4: { label: "④", text: "加适量水，放进冰箱（约 5℃）", conditions: { "水分": "有水", "空气": "充足", "温度": "约 5℃" }, sprout: 0 }
  };
  var SEED_N = 10;

  function diffs(a, b) {
    var ca = (a && a.conditions) || a || {}, cb = (b && b.conditions) || b || {};
    var keys = [];
    Object.keys(ca).concat(Object.keys(cb)).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
    return keys.filter(function (k) { return String(ca[k]) !== String(cb[k]); });
  }

  // 一组生物叫什么：种子「粒」，鼠妇「只」
  var UNIT = { seed: "粒", pillbug: "只" };
  var WHAT = { seed: "种子", pillbug: "鼠妇" };

  function checkDesign(design) {
    var out = [];
    var d = design || {};
    var v = QVAR[d.question] || d.question;
    var groups = Array.isArray(d.groups) ? d.groups : [];
    var org = d.organism || "";
    if (groups.length < 2) {
      out.push({ code: "nocontrol", text: "只有一组，没有可以比较的对照组：不知道不处理时会怎样。" });
    } else {
      var varies = false, extra = [];
      for (var i = 0; i < groups.length; i++) {
        for (var j = i + 1; j < groups.length; j++) {
          diffs(groups[i], groups[j]).forEach(function (k) {
            if (k === v) varies = true;
            else if (extra.indexOf(k) < 0) extra.push(k);
          });
        }
      }
      if (!varies) out.push({ code: "nocontrol", text: "要研究的「" + v + "」在各组之间没有不同，没有形成对照。" });
      if (extra.length) {
        out.push({
          code: "multivariable",
          text: (varies ? "除了" + v + "，" : "") + extra.join("、") + "也不一样，分不清是谁的影响。"
        });
      }
    }
    if (UNIT[org]) {
      var small = groups.filter(function (g) { return typeof g.n === "number" && g.n < 10; });
      if (small.length) {
        out.push({
          code: "smallsample",
          text: "每组只有 " + small[0].n + " " + UNIT[org] + WHAT[org] + "，数量太少，偶然性大（要用 10 " + UNIT[org] + "左右）。"
        });
      }
    }
    if (org === "pillbug") {
      var few = groups.filter(function (g) { return typeof g.repeats === "number" && g.repeats < 5; });
      if (few.length) {
        out.push({ code: "norepeat", text: "只统计了 " + few[0].repeats + " 次，结果偶然性大（要多次统计，取平均值）。" });
      }
    }
    return out;
  }

  /* ---------- 种子：哪两瓶能回答哪个问题 ---------- */
  function seedDesign(question, a, b) {
    return {
      question: question, organism: "seed",
      groups: [a, b].map(function (k) { return { conditions: BOTTLES[k].conditions, n: SEED_N }; })
    };
  }
  function seedResult(k) { return BOTTLES[k] ? BOTTLES[k].sprout : null; }
  // 四瓶两两组合里，每个问题能用的那一对
  function seedPairs() {
    var out = {};
    ["水分", "空气", "温度"].forEach(function (q) {
      out[q] = [];
      for (var a = 1; a <= 4; a++) {
        for (var b = a + 1; b <= 4; b++) {
          if (!checkDesign(seedDesign(q, a, b)).length) out[q].push([a, b]);
        }
      }
    });
    return out;
  }

  /* ---------- 鼠妇：纸盒左右两侧 ---------- */
  // 每只鼠妇停在哪一侧：按两侧的「喜欢程度」之比随机。阴暗 4、明亮 1（只有光不同时阴暗侧的可能性是 0.8）；
  // 湿土 3、干土 1；常温 2、放冰袋 1（别的条件也不同时，结果混在一起，分不清是谁的影响）
  var W = { "光照": { "阴暗": 4, "明亮": 1 }, "土": { "湿土": 3, "干土": 1 }, "温度": { "常温": 2, "放冰袋": 1 } };
  function sideWeight(c) {
    var w = 1;
    Object.keys(W).forEach(function (k) { w *= (W[k][c[k]] || 1); });
    return w;
  }
  function rng(seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // left、right：{ 光照, 土, 温度 }；n 只；repeats 次（每分钟一次）。返回每次两侧的只数和平均值
  function pillbugRun(left, right, n, repeats, seed) {
    var wl = sideWeight(left), wr = sideWeight(right), pl = wl / (wl + wr);
    var r = rng(seed), rows = [], sl = 0, sr = 0;
    for (var i = 0; i < repeats; i++) {
      var l = 0;
      for (var j = 0; j < n; j++) if (r() < pl) l++;
      rows.push({ left: l, right: n - l });
      sl += l; sr += n - l;
    }
    return { rows: rows, avgLeft: repeats ? sl / repeats : 0, avgRight: repeats ? sr / repeats : 0, pLeft: pl };
  }
  function pillbugDesign(left, right, n, repeats) {
    return {
      question: "光", organism: "pillbug",
      groups: [{ conditions: left, n: n, repeats: repeats }, { conditions: right, n: n, repeats: repeats }]
    };
  }

  /* ---------- 唾液：两支试管，等量馒头碎屑，10 分钟后滴碘液 ---------- */
  // 加入物：唾液（2 mL 唾液）/ 清水（2 mL 清水）/ 不加。条件里把「有没有唾液」和「液体多少」分开记：
  // 清水和唾液只差在有没有唾液；什么都不加，液体的量也不同
  var ADD = {
    "唾液": { "唾液": "有", "液体的量": "2 mL" },
    "清水": { "唾液": "没有", "液体的量": "2 mL" },
    "不加": { "唾液": "没有", "液体的量": "没有" }
  };
  function tubeConditions(add, temp) {
    var a = ADD[add] || ADD["不加"];
    return { "唾液": a["唾液"], "液体的量": a["液体的量"], "温度": temp };
  }
  // 变不变蓝：淀粉被消化了就不变蓝。只有加了唾液、37℃ 时淀粉被消化
  function salivaResult(add, temp) { return !(add === "唾液" && temp === "37℃"); }
  function salivaDesign(question, t1, t2) {
    return {
      question: question, organism: "saliva",
      groups: [t1, t2].map(function (t) { return { conditions: tubeConditions(t.add, t.temp) }; })
    };
  }

  return {
    QVAR: QVAR, BOTTLES: BOTTLES, SEED_N: SEED_N,
    diffs: diffs, checkDesign: checkDesign,
    seedDesign: seedDesign, seedResult: seedResult, seedPairs: seedPairs,
    pillbugRun: pillbugRun, pillbugDesign: pillbugDesign, sideWeight: sideWeight,
    tubeConditions: tubeConditions, salivaResult: salivaResult, salivaDesign: salivaDesign, rng: rng
  };
});
