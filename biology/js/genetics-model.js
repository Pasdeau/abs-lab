/* ABS-LAB 遗传概率实验室的模型（biology/genetics.html）。UMD：浏览器里是 window.ABSLabGene，node 里 require 直接用。
 *
 * 只写初中课本的说法：基因组成、性状、显性性状 / 隐性性状、生殖细胞（精子、卵细胞）、遗传图解。
 * 一对基因用大写字母 A（显性）和小写字母 a（隐性）表示，基因组成写法统一把大写字母放前面：AA、Aa、aa。
 *
 *   gametes("Aa")          → ["A", "a"]：两种生殖细胞机会相等（"AA" → ["A","A"]）
 *   cross("Aa", "Aa")      → 2×2 组合表、子代基因组成计数和比例、显性 / 隐性的比例（最简分数）
 *   prob("Aa", "aa", "dominant") → { frac: "1/2", value: 0.5 }
 *   sexCross()             → 父 XY、母 XX：精子 X、Y 各 1/2，卵细胞全是 X，子代 XX∶XY = 1∶1
 *   simulate(p1, p2, n, seed) / simulateSex(n, seed)：可复现的随机抽取（mulberry32）
 * 语法不超过 ES2019。
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ABSLabGene = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var VALID = { AA: 1, Aa: 1, aa: 1 };

  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a || 1; }
  // 最简分数：{ n, d, text: "1/4", value: 0.25 }；0 写成 "0"，1 写成 "1"
  function frac(n, d) {
    var g = gcd(n, d);
    n /= g; d /= g;
    var text = n === 0 ? "0" : d === 1 ? String(n) : n + "/" + d;
    return { n: n, d: d, text: text, value: n / d };
  }
  // 比例化成最简整数比：[3, 1] → "3∶1"；有 0 的项略去由调用方决定
  function ratio(list) {
    var nz = list.filter(function (x) { return x > 0; });
    var g = nz.reduce(function (a, b) { return gcd(a, b); }, nz[0] || 1);
    return list.map(function (x) { return x / g; });
  }
  // 两个字母组成基因组成：大写放前面
  function join(x, y) { return x === "A" || y !== "A" ? x + y : y + x; }

  function check(g) {
    if (!VALID[g]) throw new Error("基因组成只能是 AA、Aa、aa：" + g);
  }
  function gametes(g) {
    check(g);
    return [g.charAt(0), g.charAt(1)];
  }
  function isDominant(g) { return g.indexOf("A") >= 0; }

  function cross(p1, p2) {
    var a = gametes(p1), b = gametes(p2);
    // grid[i][j]：父本第 i 个生殖细胞 × 母本第 j 个生殖细胞
    var grid = a.map(function (x) { return b.map(function (y) { return join(x, y); }); });
    var count = { AA: 0, Aa: 0, aa: 0 };
    grid.forEach(function (row) { row.forEach(function (g) { count[g]++; }); });
    var dom = count.AA + count.Aa, rec = count.aa;
    var gr = ratio([count.AA, count.Aa, count.aa]);
    var pr = ratio([dom, rec]);
    return {
      p1: p1, p2: p2, gametes1: a, gametes2: b, grid: grid, count: count,
      genoFrac: { AA: frac(count.AA, 4), Aa: frac(count.Aa, 4), aa: frac(count.aa, 4) },
      genoRatio: { AA: gr[0], Aa: gr[1], aa: gr[2] },
      dominant: frac(dom, 4), recessive: frac(rec, 4),
      traitRatio: { dominant: pr[0], recessive: pr[1] },
      allDominant: rec === 0, allRecessive: dom === 0
    };
  }

  function prob(p1, p2, which) {
    var c = cross(p1, p2);
    var f = which === "recessive" ? c.recessive : c.dominant;
    return { frac: f.text, value: f.value };
  }

  function sexCross() {
    var sperm = ["X", "Y"], egg = ["X", "X"];
    var grid = sperm.map(function (s) { return egg.map(function (e) { return e + s; }); });
    var n = { XX: 0, XY: 0 };
    grid.forEach(function (row) { row.forEach(function (g) { n[g]++; }); });
    return {
      father: "XY", mother: "XX",
      sperm: [{ type: "X", frac: frac(1, 2) }, { type: "Y", frac: frac(1, 2) }],
      egg: [{ type: "X", frac: frac(1, 1) }],
      grid: grid, count: n, girl: frac(n.XX, 4), boy: frac(n.XY, 4), ratio: ratio([n.XX, n.XY])
    };
  }

  // mulberry32：32 位种子的小随机数发生器，同一个种子每次得到同样的序列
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

  // 每生一个后代：从父本、母本的两种生殖细胞里各随机取一个（机会相等），组合起来
  function simulate(p1, p2, n, seed) {
    var a = gametes(p1), b = gametes(p2), r = rng(seed);
    var out = [], tally = { AA: 0, Aa: 0, aa: 0, dominant: 0, recessive: 0 };
    for (var i = 0; i < n; i++) {
      var x = a[r() < 0.5 ? 0 : 1], y = b[r() < 0.5 ? 0 : 1];
      var g = join(x, y), dom = isDominant(g);
      tally[g]++;
      if (dom) tally.dominant++; else tally.recessive++;
      out.push({ from1: x, from2: y, geno: g, dominant: dom, recessiveSoFar: tally.recessive, n: i + 1 });
    }
    return { list: out, count: tally, recessiveShare: n ? tally.recessive / n : 0 };
  }

  function simulateSex(n, seed) {
    var r = rng(seed), out = [], tally = { boy: 0, girl: 0 };
    for (var i = 0; i < n; i++) {
      var s = r() < 0.5 ? "X" : "Y";
      var boy = s === "Y";
      if (boy) tally.boy++; else tally.girl++;
      out.push({ sperm: s, geno: boy ? "XY" : "XX", boy: boy, n: i + 1 });
    }
    return { list: out, count: tally, boyShare: n ? tally.boy / n : 0 };
  }

  return {
    gametes: gametes, cross: cross, prob: prob, sexCross: sexCross,
    simulate: simulate, simulateSex: simulateSex, rng: rng, frac: frac, isDominant: isDominant
  };
});
