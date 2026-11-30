/* ABS-LAB「遗传概率实验室」页面脚本（biology/genetics.html）
 *
 * 三个情境（标签页切换，一次只显示一个，每个是一个任务 data-task；进度键 bio_gene_tasks）：
 *   cross  遗传图解：两组三选一（AA / Aa / aa）选亲本，画「亲代 → 生殖细胞 → 子代」和 2×2 组合表；
 *          看过至少 3 种不同的亲本组合（其中有 Aa × Aa 和 Aa × aa）算完成。例子（豌豆 / 耳垂）收在「进阶」里。
 *   sim    抽签模拟：默认 Aa × Aa，生 1 / 10 / 100 个；最近 12 个每 4 个一组，条形图 + 理论值参考线。
 *          挂预测关卡 b-bg-poe（外部部件 bg-sim）：累计生过 100 个为完成条件；关卡进行中亲本锁在 Aa × Aa。
 *   sex    生男生女：图解 + 生 1 / 20 个；预设「已经生了两个女孩，下一个呢？」模拟 200 次第三个孩子。
 * 概率、组合、随机数都由 js/genetics-model.js（window.ABSLabGene）算，和题库、单元测试同一份函数。
 * 随机数用固定种子（可复现）：同一次打开页面，同样的操作得到同样的结果，端到端测试可以核对具体值。
 * 只写初中课本的说法；高中的说法只在 sim 底部默认收起、标「高中」的小框里出现一句。
 * 语法不超过 ES2019。
 */
(function () {
  "use strict";

  var G = window.ABSLabGene;
  var BL = window.ABSBioLab;
  if (!G || !BL) return;
  var GENOS = ["AA", "Aa", "aa"];
  var SIM_SEED = 20261130;     // 抽签模拟的种子；「重来」以后换下一个
  var SEX_SEED = 7310;
  var PRESET_SEED = 2026;
  var REDUCED = (function () { try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } })();

  var EX = {
    pea: { title: "豌豆茎的高矮（高茎 A，矮茎 a）", dom: "高茎", rec: "矮茎", r1: "父本", r2: "母本", short: "豌豆" },
    ear: { title: "耳垂（有耳垂 A，无耳垂 a）", dom: "有耳垂", rec: "无耳垂", r1: "父亲", r2: "母亲", short: "耳垂" }
  };

  function $(id) { return document.getElementById(id); }
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === "cls") el.className = v;
      else if (k === "text") el.textContent = v;
      else el.setAttribute(k, v === true ? "" : v);
    });
    (kids || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return el;
  }
  function clear(el) { while (el && el.firstChild) el.removeChild(el.firstChild); }
  function pct(v) { return (Math.round(v * 1000) / 10).toFixed(1) + "%"; }
  function trait(ex, g) { return G.isDominant(g) ? ex.dom : ex.rec; }
  function sortPair(a, b) { return GENOS.indexOf(a) <= GENOS.indexOf(b) ? a + "×" + b : b + "×" + a; }
  // 「AA∶Aa∶aa = 1∶2∶1」只写出现了的那几种
  function genoRatioText(c) {
    var ks = GENOS.filter(function (k) { return c.count[k] > 0; });
    if (ks.length === 1) return "全部是 " + ks[0];
    return ks.join("∶") + " = " + ks.map(function (k) { return c.genoRatio[k]; }).join("∶");
  }
  function traitText(c, ex) {
    if (c.allDominant) return "全部是" + ex.dom;
    if (c.allRecessive) return "全部是" + ex.rec;
    return ex.dom + "∶" + ex.rec + " = " + c.traitRatio.dominant + "∶" + c.traitRatio.recessive +
      "（" + ex.dom + " " + c.dominant.text + "，" + ex.rec + " " + c.recessive.text + "）";
  }
  function ind(g, ex, cap) {
    return h("span", { cls: "gn-ind " + (G.isDominant(g) ? "is-dom" : "is-rec") }, [h("b", { text: g }), h("small", { text: cap || trait(ex, g) })]);
  }
  function gam(x, cls) { return h("span", { cls: "gn-gam" + (cls ? " " + cls : ""), text: x }); }
  function segButtons(host, cur, onPick, ex, attr) {
    clear(host);
    GENOS.forEach(function (g) {
      var b = h("button", { type: "button", "aria-pressed": g === cur ? "true" : "false" }, [g, h("small", { text: trait(ex, g) })]);
      b.setAttribute(attr, g);
      b.addEventListener("click", function () { if (!b.disabled) onPick(g); });
      host.appendChild(b);
    });
  }

  var lab = null; // ABSBioLab.setup 的返回值（下面三个情境建好以后再建）
  function markTask(k) { if (lab) lab.markTask(k); }

  /* ==================== 情境 cross：遗传图解 ==================== */
  var cross = (function () {
    var st = { ex: "pea", p1: "Aa", p2: "Aa", seen: {} };
    var pick1 = document.querySelector('[data-gene-pick="1"]'), pick2 = document.querySelector('[data-gene-pick="2"]');
    var chart = $("gene-chart"), sum = $("gene-cross-sum"), taskNote = $("gene-cross-task");
    function paint() {
      var ex = EX[st.ex];
      $("gene-cross-title").textContent = ex.title;
      document.querySelector('[data-gene-role="1"]').textContent = ex.r1;
      document.querySelector('[data-gene-role="2"]').textContent = ex.r2;
      segButtons(pick1, st.p1, function (g) { st.p1 = g; paint(); }, ex, "data-gene-g");
      segButtons(pick2, st.p2, function (g) { st.p2 = g; paint(); }, ex, "data-gene-g");
      Array.prototype.forEach.call(document.querySelectorAll("[data-gene-ex]"), function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-gene-ex") === st.ex ? "true" : "false");
      });
      var c = G.cross(st.p1, st.p2);
      clear(chart);
      chart.appendChild(h("span", { cls: "gn-rowh", text: "亲代" }));
      chart.appendChild(h("div", { cls: "gn-line" }, [ind(st.p1, ex, ex.r1 + " · " + trait(ex, st.p1)), h("span", { cls: "gn-x", text: "×" }), ind(st.p2, ex, ex.r2 + " · " + trait(ex, st.p2))]));
      chart.appendChild(h("span", { cls: "gn-rowh", text: "生殖细胞" }));
      chart.appendChild(h("div", { cls: "gn-line" }, [gam(c.gametes1[0]), gam(c.gametes1[1]), h("span", { cls: "gn-sep" }), gam(c.gametes2[0]), gam(c.gametes2[1])]));
      chart.appendChild(h("span", { cls: "gn-rowh", text: "子代" }));
      var tb = h("table", { cls: "gn-grid", "aria-label": "子代的组合表" });
      var tr0 = h("tr", null, [h("th", { scope: "col", text: ex.r1 + " ＼ " + ex.r2 })]);
      c.gametes2.forEach(function (x) { tr0.appendChild(h("th", { scope: "col" }, [gam(x)])); });
      tb.appendChild(tr0);
      c.grid.forEach(function (row, i) {
        var tr = h("tr", null, [h("th", { scope: "row" }, [gam(c.gametes1[i])])]);
        row.forEach(function (g) {
          tr.appendChild(h("td", { cls: G.isDominant(g) ? "is-dom" : "is-rec", "data-gene-cell": g }, [g, h("small", { text: trait(ex, g) })]));
        });
        tb.appendChild(tr);
      });
      chart.appendChild(h("div", { cls: "gn-line" }, [tb]));
      clear(sum);
      sum.appendChild(h("div", null, ["子代基因组成：", h("b", { "data-gene-geno": true, text: genoRatioText(c) })]));
      sum.appendChild(h("div", null, ["子代性状：", h("b", { "data-gene-trait": true, text: traitText(c, ex) })]));
      st.seen[sortPair(st.p1, st.p2)] = true;
      var n = Object.keys(st.seen).length, a = !!st.seen["Aa×Aa"], b = !!st.seen["Aa×aa"];
      taskNote.textContent = "已看过 " + n + " 种亲本组合" + (a && b && n >= 3 ? " ✓" : "（看 3 种以上，其中要有 Aa × Aa 和 Aa × aa）");
      if (n >= 3 && a && b) markTask("cross");
    }
    Array.prototype.forEach.call(document.querySelectorAll("[data-gene-ex]"), function (b) {
      b.addEventListener("click", function () { st.ex = b.getAttribute("data-gene-ex"); paint(); });
    });
    paint();
    return {
      set: function (p1, p2) { st.p1 = p1; st.p2 = p2; paint(); },
      get: function () {
        var c = G.cross(st.p1, st.p2);
        return { ex: st.ex, p1: st.p1, p2: st.p2, seen: Object.keys(st.seen), geno: genoRatioText(c), trait: traitText(c, EX[st.ex]) };
      }
    };
  })();

  /* ==================== 情境 sim：抽签模拟（预测关卡 bg-sim） ==================== */
  var sim = (function () {
    var st = { p1: "Aa", p2: "Aa", n: 0, seed: SIM_SEED, locked: false, stage: "", api: null, doneSent: false, pct: -1, run: null };
    var stage = $("gene-sim-stage"), recent = $("gene-recent"), bars = $("gene-bars"), total = $("gene-total");
    var bag1 = $("gene-bag-1"), bag2 = $("gene-bag-2");
    var births = Array.prototype.slice.call(document.querySelectorAll("[data-gene-birth]"));
    var resetBtn = document.querySelector("[data-gene-reset]");
    var sp1 = document.querySelector('[data-gene-simpick="1"]'), sp2 = document.querySelector('[data-gene-simpick="2"]');
    var advNote = $("gene-sim-adv-note");
    var animTimer = 0;

    function result() { return st.n ? G.simulate(st.p1, st.p2, st.n, st.seed) : null; }
    function advOpen() { return !st.locked && (!st.api || st.stage === "free" || st.stage === "feedback"); }
    function paintBags(pick1, pick2) {
      var g1 = G.gametes(st.p1), g2 = G.gametes(st.p2);
      clear(bag1); clear(bag2);
      g1.forEach(function (x, i) { bag1.appendChild(gam(x, pick1 === i ? "is-pick" : "")); });
      g2.forEach(function (x, i) { bag2.appendChild(gam(x, pick2 === i ? "is-pick" : "")); });
    }
    function paint() {
      var ex = EX.pea, r = st.run;
      $("gene-sim-title").textContent = st.p1 + " × " + st.p2 + "（豌豆）";
      clear(recent);
      var list = r ? r.list.slice(-12) : [];
      if (!list.length) recent.appendChild(h("span", { cls: "gn-empty", text: "还没有后代" }));
      // 按后代的序号分组：第 1～4 个一组、5～8 一组……，组之间画浅色分隔
      var grp = null, lastG = -1;
      list.forEach(function (k) {
        var gi = Math.floor((k.n - 1) / 4);
        if (gi !== lastG) { grp = h("span", { cls: "gn-group" }); recent.appendChild(grp); lastG = gi; }
        grp.appendChild(h("span", { cls: "gn-kid " + (k.dominant ? "is-dom" : "is-rec"), title: "第 " + k.n + " 个：" + k.geno, text: k.dominant ? "高" : "矮" }));
      });
      var c = G.cross(st.p1, st.p2), n = st.n;
      var dom = r ? r.count.dominant : 0, rec = r ? r.count.recessive : 0;
      clear(bars);
      [{ k: "dom", lbl: ex.dom, v: dom, ref: c.dominant }, { k: "rec", lbl: ex.rec, v: rec, ref: c.recessive }].forEach(function (x) {
        var share = n ? x.v / n : 0;
        var track = h("span", { cls: "gn-bar-track" }, [h("span", { cls: "gn-bar-fill is-" + x.k, style: "width:" + (share * 100).toFixed(1) + "%" })]);
        if (x.k === "rec") track.appendChild(h("span", { cls: "gn-ref", style: "left:" + (x.ref.value * 100).toFixed(1) + "%", title: "理论 " + x.ref.text }));
        bars.appendChild(h("div", { cls: "gn-bar", "data-gene-bar": x.k }, [
          h("span", { cls: "gn-bar-lbl", text: x.lbl }), track,
          h("span", { cls: "gn-bar-val", "data-gene-val": x.k, text: x.v + " 个 · " + (n ? pct(share) : "—") })
        ]));
      });
      total.textContent = "";
      total.appendChild(document.createTextNode("一共生了 "));
      total.appendChild(h("b", { "data-gene-n": true, text: String(n) }));
      total.appendChild(document.createTextNode(" 个。"));
      total.appendChild(h("span", { cls: "gn-ref-note", text: "红色虚线" }));
      total.appendChild(document.createTextNode("是" + ex.rec + "的理论占比 " + c.recessive.text + "（" + pct(c.recessive.value) + "）。数量少时比例大起大落，多了以后靠近它。"));
      births.forEach(function (b) { b.disabled = st.locked; });
      if (resetBtn) resetBtn.disabled = st.locked;
      var open = advOpen();
      segButtons(sp1, st.p1, function (g) { setParents(g, st.p2); }, ex, "data-gene-sg");
      segButtons(sp2, st.p2, function (g) { setParents(st.p1, g); }, ex, "data-gene-sg");
      Array.prototype.forEach.call(sp1.children, function (b) { b.disabled = !open; });
      Array.prototype.forEach.call(sp2.children, function (b) { b.disabled = !open; });
      if (advNote) advNote.hidden = open;
      stage.classList.toggle("gn-locked", st.locked);
    }
    function progress() {
      if (!st.api) { if (st.n >= 100) markTask("sim"); return; }
      var p = Math.min(1, st.n / 100);
      if (p !== st.pct) { st.pct = p; try { st.api.onProgress(p); } catch (e) { /* 引擎没接 */ } }
      if (st.n >= 100 && !st.doneSent) { st.doneSent = true; try { st.api.done(); } catch (e) { /* 同上 */ } }
      // 任务完成：完成预测关卡，或者累计生过至少 100 个（两者有一个就算）
      if (st.n >= 100) markTask("sim");
    }
    function birth(k) {
      if (st.locked) return;
      st.n += k;
      st.run = result();
      var last = st.run.list[st.run.list.length - 1];
      var g1 = G.gametes(st.p1), g2 = G.gametes(st.p2);
      // 抽到的那两个生殖细胞亮一下（≤ 300 ms；减少动画时不亮）
      if (!REDUCED) {
        paintBags(g1.indexOf(last.from1), g2.indexOf(last.from2));
        clearTimeout(animTimer);
        animTimer = setTimeout(function () { paintBags(-1, -1); }, 280);
      }
      paint();
      progress();
    }
    function restart(newSeed) {
      st.n = 0; st.run = null; st.pct = -1;
      if (newSeed) st.seed += 1;
      paintBags(-1, -1);
      paint();
      if (st.api) { try { st.api.onProgress(0); } catch (e) { /* 引擎没接 */ } }
    }
    function setParents(p1, p2) {
      if (!advOpen()) return;
      st.p1 = p1; st.p2 = p2;
      restart(false);
    }
    births.forEach(function (b) { b.addEventListener("click", function () { birth(+b.getAttribute("data-gene-birth")); }); });
    if (resetBtn) resetBtn.addEventListener("click", function () { if (!st.locked) restart(true); });

    // 「实际结果」：她这一次的隐性占比随后代数变化的折线（前 12 个波动大，到 100 个附近靠近 25%），参考线 25%
    function figure() {
      var n = Math.max(100, st.n);
      var r = G.simulate("Aa", "Aa", n, st.seed).list.slice(0, 100);
      var pts = r.map(function (k) { return [k.n, Math.round(k.recessiveSoFar / k.n * 1000) / 10]; });
      return {
        view: [0, 100, 0, 60], aspect: "fill", pad: [18, 44, 18, 18],
        axes: { x: "后代数", y: "矮茎 %", xt: [12, 100], yt: [25] },
        items: [
          { t: "segment", a: [0, 25], b: [100, 25], dash: true, color: "red" },
          { t: "polyline", pts: pts }
        ]
      };
    }
    paintBags(-1, -1);
    paint();
    return {
      bind: function (a) {
        st.api = a;
        return {
          lock: function () { st.locked = true; paint(); },
          unlock: function () {
            st.locked = false;
            st.doneSent = false;
            restart(false);
          },
          reset: function () { st.p1 = "Aa"; st.p2 = "Aa"; st.doneSent = false; restart(false); },
          result: function () { return { figure: figure(), note: "你生出的后代里，矮茎所占的比例随后代数的变化（红色虚线是 25%）" }; }
        };
      },
      onStage: function (s) {
        st.stage = s || "";
        if (st.stage === "feedback") markTask("sim");
        paint();
      },
      free: function () { st.api = null; st.locked = false; paint(); },
      birth: birth, restart: restart,
      get: function () {
        var r = st.run;
        return {
          p1: st.p1, p2: st.p2, n: st.n, seed: st.seed, locked: st.locked, stage: st.stage,
          dominant: r ? r.count.dominant : 0, recessive: r ? r.count.recessive : 0,
          recessiveShare: r ? r.recessiveShare : 0, recent: r ? r.list.slice(-12).map(function (k) { return k.geno; }) : []
        };
      }
    };
  })();

  /* ==================== 情境 sex：生男生女 ==================== */
  var sex = (function () {
    var st = { n: 0, run: null, preset: false, presetRun: null };
    var chart = $("gene-sex-chart"), recent = $("gene-sex-recent"), bars = $("gene-sex-bars"), total = $("gene-sex-total"), pre = $("gene-preset");
    var sc = G.sexCross();
    (function drawChart() {
      function pers(geno, cap) { return h("span", { cls: "gn-ind " + (geno === "XY" ? "is-dom" : "is-rec") }, [h("b", { text: geno }), h("small", { text: cap })]); }
      chart.appendChild(h("span", { cls: "gn-rowh", text: "亲代" }));
      chart.appendChild(h("div", { cls: "gn-line" }, [pers("XY", "父亲"), h("span", { cls: "gn-x", text: "×" }), pers("XX", "母亲")]));
      chart.appendChild(h("span", { cls: "gn-rowh", text: "生殖细胞" }));
      chart.appendChild(h("div", { cls: "gn-line" }, [
        h("span", { cls: "gn-ind" }, [h("b", { text: "含 X" }), h("small", { text: "精子 " + sc.sperm[0].frac.text })]),
        h("span", { cls: "gn-ind" }, [h("b", { text: "含 Y" }), h("small", { text: "精子 " + sc.sperm[1].frac.text })]),
        h("span", { cls: "gn-sep" }),
        h("span", { cls: "gn-ind" }, [h("b", { text: "含 X" }), h("small", { text: "卵细胞（全部）" })])
      ]));
      chart.appendChild(h("span", { cls: "gn-rowh", text: "子代" }));
      chart.appendChild(h("div", { cls: "gn-line" }, [
        pers("XX", "女孩 " + sc.girl.text), pers("XY", "男孩 " + sc.boy.text)
      ]));
    })();
    function paint() {
      var r = st.run, n = st.n;
      clear(recent);
      var list = r ? r.list.slice(-12) : [];
      if (!list.length) recent.appendChild(h("span", { cls: "gn-empty", text: "还没有孩子" }));
      list.forEach(function (k) { recent.appendChild(h("span", { cls: "gn-kid " + (k.boy ? "is-boy" : "is-girl"), text: k.boy ? "男" : "女" })); });
      var boy = r ? r.count.boy : 0, girl = r ? r.count.girl : 0;
      clear(bars);
      [{ k: "boy", lbl: "男孩", v: boy }, { k: "girl", lbl: "女孩", v: girl }].forEach(function (x) {
        var share = n ? x.v / n : 0;
        bars.appendChild(h("div", { cls: "gn-bar", "data-gene-sexbar": x.k }, [
          h("span", { cls: "gn-bar-lbl", text: x.lbl }),
          h("span", { cls: "gn-bar-track" }, [h("span", { cls: "gn-bar-fill is-" + x.k, style: "width:" + (share * 100).toFixed(1) + "%" }), h("span", { cls: "gn-ref", style: "left:50%" })]),
          h("span", { cls: "gn-bar-val", "data-gene-sexval": x.k, text: x.v + " 个 · " + (n ? pct(share) : "—") })
        ]));
      });
      total.textContent = "一共生了 " + n + " 个。红色虚线是 1/2（50%）。";
      check();
    }
    function check() { if (st.n >= 50 && st.preset) markTask("sex"); }
    function birth(k) { st.n += k; st.run = G.simulateSex(st.n, SEX_SEED); paint(); }
    function preset() {
      st.preset = true;
      st.presetRun = G.simulateSex(200, PRESET_SEED);
      var b = st.presetRun.count.boy;
      clear(pre);
      pre.appendChild(h("div", null, ["已经有：", h("span", { cls: "gn-kid is-girl", text: "女" }), h("span", { cls: "gn-kid is-girl", text: "女" }), "　下一个呢？"]));
      pre.appendChild(h("div", null, [
        "模拟 200 个这样的家庭生第三个孩子：男孩 ", h("b", { "data-gene-preset-boy": true, text: String(b) }), " 个，占 ",
        h("b", { "data-gene-preset-share": true, text: pct(b / 200) }), "，约 1/2。"
      ]));
      pre.appendChild(h("div", { cls: "bl-note", text: "前面生了几个女孩，不改变下一次受精时含 X、含 Y 的精子各占 1/2。" }));
      check();
    }
    Array.prototype.forEach.call(document.querySelectorAll("[data-gene-sexbirth]"), function (b) {
      b.addEventListener("click", function () { birth(+b.getAttribute("data-gene-sexbirth")); });
    });
    document.querySelector("[data-gene-sexreset]").addEventListener("click", function () { st.n = 0; st.run = null; paint(); });
    document.querySelector("[data-gene-preset]").addEventListener("click", preset);
    paint();
    return {
      birth: birth, preset: preset,
      get: function () {
        return { n: st.n, boy: st.run ? st.run.count.boy : 0, girl: st.run ? st.run.count.girl : 0, preset: st.preset,
                 presetBoy: st.presetRun ? st.presetRun.count.boy : null };
      }
    };
  })();

  /* ==================== 标签页、预测关卡、练一练 ==================== */
  lab = BL.setup({
    keys: ["cross", "sim", "sex"], progressKey: "bio_gene_tasks", module: "bg", qidPrefix: "b-bg-",
    practice: "gene-practice", more: "gene-more",
    gate: {
      widget: "bg-sim", qid: "b-bg-poe", tab: "sim",
      cover: $("gene-sim-stage"), promptHost: $("qz-sim-prompt"), ansHost: $("qz-sim-ans"),
      bind: sim.bind, onStage: sim.onStage, free: sim.free
    }
  });
  // cross 在建页面时已经看过默认的 Aa × Aa；lab 建好以前 markTask 不起作用，这里补一次判断
  cross.set(cross.get().p1, cross.get().p2);

  /* ==================== 测试钩子（只给端到端测试用） ==================== */
  window.__gene = {
    tab: function () { return lab.cur(); },
    show: function (k) { return lab.show(k, false); },
    tasks: function () { return lab.tasks(); },
    gate: function () { return lab.gate(); },
    more: function () { return lab.more(); },
    cross: function () { return cross.get(); },
    sim: function () { return sim.get(); },
    sex: function () { return sex.get(); }
  };
})();
