/* ABS-LAB「实验设计工作台」页面脚本（biology/inquiry.html）
 *
 * 三个情境（标签页切换，一次只显示一个，每个是一个任务 data-task；进度键 bio_inquiry_tasks）：
 *   seed     种子萌发：四个瓶子（每瓶 10 粒），先选问题（水分 / 空气 / 温度），再点两个瓶子组成对照，检查方案。
 *            挂预测关卡 b-bd-poe（外部部件 bd-seed）：三个问题都选对过一次对照为完成条件。
 *   pillbug  光对鼠妇分布的影响：纸盒两侧的光照、土、温度，鼠妇数量、统计次数；默认方案检查不通过，让她自己改。
 *   saliva   唾液对淀粉的消化：两支试管的加入物、温度；两个问题各做过一次检查通过的方案。
 * 共同的「检查方案」：「检查我的方案」把 checkDesign 的问题逐条列出；没有问题时才能点「做实验」看结果（示意数据）。
 * 判断、结果都由 js/inquiry-model.js（window.ABSLabInquiry）算，和单元测试同一份函数。
 * 语法不超过 ES2019。
 */
(function () {
  "use strict";

  var M = window.ABSLabInquiry;
  var BL = window.ABSBioLab;
  if (!M || !BL) return;
  var SEED_CONCL = { "水分": "种子萌发需要一定的水分。", "空气": "种子萌发需要充足的空气。", "温度": "种子萌发需要适宜的温度。" };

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
  function f1(v) { return (Math.round(v * 10) / 10).toFixed(1); }
  function pressGroup(sel, attr, val) {
    Array.prototype.forEach.call(document.querySelectorAll(sel), function (b) { b.setAttribute("aria-pressed", b.getAttribute(attr) === String(val) ? "true" : "false"); });
  }
  // 检查结果：问题清单（每条带 data-code），或者「方案没问题」
  function showIssues(el, issues) {
    clear(el);
    if (!issues) { el.className = "bl-issues"; return; }
    if (!issues.length) {
      el.className = "bl-issues is-ok";
      el.appendChild(document.createTextNode("✓ 方案没问题：只有要研究的条件不同，可以做实验了。"));
      return;
    }
    el.className = "bl-issues is-bad";
    el.appendChild(h("b", { text: "方案还有问题：" }));
    el.appendChild(h("ul", null, issues.map(function (x) { return h("li", { "data-code": x.code, text: x.text }); })));
  }

  var lab = null;
  function markTask(k) { if (lab) lab.markTask(k); }

  /* ==================== 情境 seed：种子萌发（预测关卡 bd-seed） ==================== */
  var seed = (function () {
    var st = { q: "水分", picked: [], issues: null, ran: false, solved: {}, locked: false, api: null, stage: "", doneSent: false };
    var host = $("iq-bottles"), issuesEl = $("iq-seed-issues"), resEl = $("iq-seed-result"), solvedEl = $("iq-seed-solved");
    var checkBtn = document.querySelector('[data-iq-check="seed"]'), runBtn = document.querySelector('[data-iq-run="seed"]');
    var qBtns = Array.prototype.slice.call(document.querySelectorAll("[data-iq-q]"));
    // 「和其他瓶不同的条件」：取值和四个瓶子里多数的取值不同（① 的水分、③ 的空气、④ 的温度）
    var MODE = {};
    ["水分", "空气", "温度"].forEach(function (k) {
      var cnt = {};
      [1, 2, 3, 4].forEach(function (i) { var v = M.BOTTLES[i].conditions[k]; cnt[v] = (cnt[v] || 0) + 1; });
      MODE[k] = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; })[0];
    });
    var cards = {};
    [1, 2, 3, 4].forEach(function (i) {
      var B = M.BOTTLES[i];
      var sprout = h("span", { cls: "iq-sprout", "data-iq-sprout": String(i) });
      var b = h("button", { type: "button", cls: "iq-bottle", "data-iq-bottle": String(i), "aria-pressed": "false" }, [
        h("b", { text: B.label + " 号瓶" }), h("span", { cls: "iq-bt", text: B.text }),
        h("ul", { cls: "iq-conds" }, ["水分", "空气", "温度"].map(function (k) {
          return h("li", { cls: B.conditions[k] !== MODE[k] ? "is-diff" : "" }, [h("span", { text: k }), B.conditions[k]]);
        })),
        sprout
      ]);
      b.addEventListener("click", function () { pick(i); });
      host.appendChild(b);
      cards[i] = { btn: b, sprout: sprout };
    });
    function pick(i) {
      if (st.locked) return;
      var k = st.picked.indexOf(i);
      if (k >= 0) st.picked.splice(k, 1);
      else { st.picked.push(i); if (st.picked.length > 2) st.picked.shift(); }
      invalidate();
    }
    function setQ(q) { if (st.locked) return; st.q = q; invalidate(); }
    qBtns.forEach(function (b) { b.addEventListener("click", function () { setQ(b.getAttribute("data-iq-q")); }); });
    function invalidate() { st.issues = null; st.ran = false; paint(); }
    function design() {
      var groups = st.picked.map(function (i) { return { conditions: M.BOTTLES[i].conditions, n: M.SEED_N }; });
      return { question: st.q, organism: "seed", groups: groups };
    }
    function check() {
      if (st.locked) return;
      st.issues = M.checkDesign(design());
      st.ran = false;
      if (!st.issues.length) { st.solved[st.q] = true; progress(); }
      paint();
    }
    function run() {
      if (st.locked || !st.issues || st.issues.length) return;
      st.ran = true;
      paint();
    }
    function progress() {
      var n = Object.keys(st.solved).length;
      if (st.api) {
        try { st.api.onProgress(n / 3); } catch (e) { /* 引擎没接 */ }
        if (n >= 3 && !st.doneSent) { st.doneSent = true; try { st.api.done(); } catch (e) { /* 同上 */ } }
      }
      if (n >= 3) markTask("seed");
    }
    checkBtn.addEventListener("click", check);
    runBtn.addEventListener("click", run);
    function paint() {
      pressGroup("[data-iq-q]", "data-iq-q", st.q);
      qBtns.forEach(function (b) { b.disabled = st.locked; });
      [1, 2, 3, 4].forEach(function (i) {
        cards[i].btn.setAttribute("aria-pressed", st.picked.indexOf(i) >= 0 ? "true" : "false");
        cards[i].btn.disabled = st.locked;
        cards[i].sprout.textContent = st.ran && st.picked.indexOf(i) >= 0 ? "7 天后：萌发 " + M.seedResult(i) + " 粒" : "";
      });
      checkBtn.disabled = st.locked;
      runBtn.disabled = st.locked || !st.issues || !!st.issues.length;
      showIssues(issuesEl, st.issues);
      clear(resEl);
      if (st.ran) {
        var a = st.picked[0], b = st.picked[1];
        resEl.appendChild(h("p", { cls: "iq-concl" }, [
          M.BOTTLES[a].label + " 萌发 " + M.seedResult(a) + " 粒，" + M.BOTTLES[b].label + " 萌发 " + M.seedResult(b) + " 粒。结论：" + SEED_CONCL[st.q],
          h("span", { cls: "bl-demo", text: "示意数据" })
        ]));
      }
      var ks = ["水分", "空气", "温度"];
      clear(solvedEl);
      solvedEl.appendChild(document.createTextNode("选对过对照的问题："));
      ks.forEach(function (k, i) {
        if (i) solvedEl.appendChild(document.createTextNode("、"));
        solvedEl.appendChild(st.solved[k] ? h("b", { text: k + " ✓" }) : document.createTextNode(k));
      });
    }
    // 「实际结果」：四个瓶子 7 天后的示意（只有 ② 萌发 9 粒）
    function figure() {
      var items = [];
      [1, 2, 3, 4].forEach(function (i, k) {
        var x0 = k * 10 + 1, n = M.seedResult(i);
        items.push({ t: "polygon", pts: [[x0, 1], [x0 + 8, 1], [x0 + 8, 11], [x0, 11]], fill: false, accent: n > 0 });
        items.push({ t: "text", at: [x0 + 4, 13.5], s: M.BOTTLES[i].label, pos: "c" });
        items.push({ t: "text", at: [x0 + 4, 6], s: n + " 粒", pos: "c" });
      });
      return { view: [0, 40, 0, 16], aspect: "fill", axes: null, items: items };
    }
    paint();
    return {
      bind: function (a) {
        st.api = a;
        return {
          lock: function () { st.locked = true; paint(); },
          unlock: function () { st.locked = false; st.solved = {}; st.doneSent = false; invalidate(); },
          reset: function () { st.q = "水分"; st.picked = []; st.solved = {}; st.doneSent = false; invalidate(); },
          result: function () { return { figure: figure(), note: "7 天后四个瓶子里萌发的种子数（示意数据）：只有 ② 萌发了 9 粒" }; }
        };
      },
      onStage: function (s) { st.stage = s || ""; if (st.stage === "feedback") markTask("seed"); },
      free: function () { st.api = null; st.locked = false; paint(); },
      get: function () {
        return { q: st.q, picked: st.picked.slice(), issues: st.issues ? st.issues.map(function (x) { return x.code; }) : null,
                 ran: st.ran, solved: Object.keys(st.solved), locked: st.locked };
      }
    };
  })();

  /* ==================== 情境 pillbug：光对鼠妇分布的影响 ==================== */
  var pillbug = (function () {
    var VALUES = { "光照": ["明亮", "阴暗"], "土": ["湿土", "干土"], "温度": ["常温", "放冰袋"] };
    var st = {
      L: { "光照": "明亮", "土": "湿土", "温度": "常温" }, R: { "光照": "明亮", "土": "湿土", "温度": "常温" },
      n: 1, repeats: 1, issues: null, run: null, seed: 501
    };
    var body = $("iq-box"), issuesEl = $("iq-pillbug-issues"), resEl = $("iq-pillbug-result");
    var checkBtn = document.querySelector('[data-iq-check="pillbug"]'), runBtn = document.querySelector('[data-iq-run="pillbug"]');
    var cells = {};
    Object.keys(VALUES).forEach(function (k) {
      var tr = h("tr", null, [h("th", { scope: "row", text: k })]);
      ["L", "R"].forEach(function (side) {
        var b = h("button", { type: "button", cls: "iq-cell", "data-iq-side": side, "data-iq-cond": k });
        b.addEventListener("click", function () {
          var vs = VALUES[k], cur = st[side][k];
          st[side][k] = vs[(vs.indexOf(cur) + 1) % vs.length];
          invalidate();
        });
        cells[side + k] = b;
        tr.appendChild(h("td", null, [b]));
      });
      body.appendChild(tr);
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-iq-nv]"), function (b) {
      b.addEventListener("click", function () { st.n = +b.getAttribute("data-iq-nv"); invalidate(); });
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-iq-rv]"), function (b) {
      b.addEventListener("click", function () { st.repeats = +b.getAttribute("data-iq-rv"); invalidate(); });
    });
    function invalidate() { st.issues = null; st.run = null; paint(); }
    function design() { return M.pillbugDesign(st.L, st.R, st.n, st.repeats); }
    checkBtn.addEventListener("click", function () { st.issues = M.checkDesign(design()); st.run = null; paint(); });
    runBtn.addEventListener("click", function () {
      if (!st.issues || st.issues.length) return;
      st.seed += 1;
      st.run = M.pillbugRun(st.L, st.R, st.n, st.repeats, st.seed);
      paint();
      markTask("pillbug");
    });
    function sideName(c) { return c["光照"] === "阴暗" ? "阴暗" : "明亮"; }
    function paint() {
      var diff = M.diffs(st.L, st.R);
      Object.keys(VALUES).forEach(function (k) {
        ["L", "R"].forEach(function (side) {
          var b = cells[side + k], v = st[side][k];
          b.textContent = v;
          b.setAttribute("data-v", v);
          b.classList.toggle("is-diff", diff.indexOf(k) >= 0);
        });
      });
      pressGroup("[data-iq-nv]", "data-iq-nv", st.n);
      pressGroup("[data-iq-rv]", "data-iq-rv", st.repeats);
      runBtn.disabled = !st.issues || !!st.issues.length;
      showIssues(issuesEl, st.issues);
      clear(resEl);
      var r = st.run;
      if (!r) return;
      var last = r.rows[r.rows.length - 1];
      function side(c, cnt, label) {
        var dark = c["光照"] === "阴暗";
        var el = h("div", { cls: "iq-side " + (dark ? "is-dark" : "is-light") }, [h("b", { text: label + "（" + sideName(c) + "）：" + cnt + " 只" })]);
        for (var i = 0; i < cnt; i++) el.appendChild(h("span", { cls: "iq-bug" }));
        return el;
      }
      resEl.appendChild(h("p", { cls: "bl-note", text: "最后一次统计时鼠妇的位置：" }));
      resEl.appendChild(h("div", { cls: "iq-dots" }, [side(st.L, last.left, "左侧"), side(st.R, last.right, "右侧")]));
      var tb = h("tbody");
      r.rows.forEach(function (x, i) { tb.appendChild(h("tr", null, [h("th", { scope: "row", text: "第 " + (i + 1) + " 次" }), h("td", { text: String(x.left) }), h("td", { text: String(x.right) })])); });
      var tbl = h("table", { cls: "iq-tbl" }, [
        h("thead", null, [h("tr", null, [h("th", { scope: "col", text: "统计" }), h("th", { scope: "col", text: "左侧（" + sideName(st.L) + "）" }), h("th", { scope: "col", text: "右侧（" + sideName(st.R) + "）" })])]),
        tb,
        h("tfoot", null, [h("tr", null, [h("th", { scope: "row", text: "平均" }), h("td", { "data-iq-avg": "L", text: f1(r.avgLeft) }), h("td", { "data-iq-avg": "R", text: f1(r.avgRight) })])])
      ]);
      resEl.appendChild(h("div", { cls: "iq-tbl-wrap" }, [tbl]));
      var darkAvg = st.L["光照"] === "阴暗" ? r.avgLeft : r.avgRight, lightAvg = st.L["光照"] === "阴暗" ? r.avgRight : r.avgLeft;
      resEl.appendChild(h("p", { cls: "iq-concl" }, [
        "阴暗一侧平均 " + f1(darkAvg) + " 只，明亮一侧平均 " + f1(lightAvg) + " 只。结论：光会影响鼠妇的分布，鼠妇适于生活在阴暗的环境中。",
        h("span", { cls: "bl-demo", text: "示意数据" })
      ]));
    }
    paint();
    return {
      get: function () {
        return { L: Object.assign({}, st.L), R: Object.assign({}, st.R), n: st.n, repeats: st.repeats,
                 issues: st.issues ? st.issues.map(function (x) { return x.code; }) : null,
                 avgLeft: st.run ? st.run.avgLeft : null, avgRight: st.run ? st.run.avgRight : null };
      }
    };
  })();

  /* ==================== 情境 saliva：唾液对淀粉的消化 ==================== */
  var saliva = (function () {
    var ADDS = ["唾液", "清水", "不加"], TEMPS = ["37℃", "0℃"];
    var ADD_TEXT = { "唾液": "2 mL 唾液", "清水": "2 mL 清水", "不加": "不加" };
    // 默认：1 号加唾液、2 号什么都不加，都是 37℃（液体的量也不同，让她自己发现）
    var st = { q: "唾液", tubes: [{ add: "唾液", temp: "37℃" }, { add: "不加", temp: "37℃" }], issues: null, ran: false, solved: {} };
    var host = $("iq-tubes"), issuesEl = $("iq-saliva-issues"), resEl = $("iq-saliva-result"), solvedEl = $("iq-saliva-solved");
    var checkBtn = document.querySelector('[data-iq-check="saliva"]'), runBtn = document.querySelector('[data-iq-run="saliva"]');
    var glasses = [];
    st.tubes.forEach(function (t, i) {
      var addSeg = h("div", { cls: "bl-seg", role: "group", "aria-label": (i + 1) + " 号试管加入" });
      ADDS.forEach(function (a) {
        var b = h("button", { type: "button", "data-iq-tube": String(i), "data-iq-add": a, text: ADD_TEXT[a] });
        b.addEventListener("click", function () { st.tubes[i].add = a; invalidate(); });
        addSeg.appendChild(b);
      });
      var tSeg = h("div", { cls: "bl-seg", role: "group", "aria-label": (i + 1) + " 号试管温度" });
      TEMPS.forEach(function (tp) {
        var b = h("button", { type: "button", "data-iq-tube": String(i), "data-iq-temp": tp, text: tp });
        b.addEventListener("click", function () { st.tubes[i].temp = tp; invalidate(); });
        tSeg.appendChild(b);
      });
      var g = h("span", { cls: "iq-glass", "data-iq-glass": String(i) });
      glasses.push(g);
      host.appendChild(h("div", { cls: "iq-tube" }, [h("span", { cls: "iq-tube-h", text: (i + 1) + " 号试管 · 馒头碎屑" }), addSeg, tSeg, g]));
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-iq-sq]"), function (b) {
      b.addEventListener("click", function () { st.q = b.getAttribute("data-iq-sq"); invalidate(); });
    });
    function invalidate() { st.issues = null; st.ran = false; paint(); }
    checkBtn.addEventListener("click", function () {
      st.issues = M.checkDesign(M.salivaDesign(st.q, st.tubes[0], st.tubes[1]));
      st.ran = false;
      paint();
    });
    runBtn.addEventListener("click", function () {
      if (!st.issues || st.issues.length) return;
      st.ran = true;
      st.solved[st.q] = true;
      if (st.solved["唾液"] && st.solved["温度"]) markTask("saliva");
      paint();
    });
    function conclusion(b1, b2) {
      if (b1 === b2) return "两支试管颜色一样，这样的条件下看不出" + (st.q === "唾液" ? "唾液" : "温度") + "的影响。";
      if (st.q === "唾液") return "加唾液的试管不变蓝，加清水的变蓝：唾液能消化淀粉。";
      return "37℃ 的试管不变蓝，0℃ 的变蓝：温度会影响唾液对淀粉的消化。";
    }
    function paint() {
      pressGroup("[data-iq-sq]", "data-iq-sq", st.q);
      st.tubes.forEach(function (t, i) {
        pressGroup('[data-iq-tube="' + i + '"][data-iq-add]', "data-iq-add", t.add);
        pressGroup('[data-iq-tube="' + i + '"][data-iq-temp]', "data-iq-temp", t.temp);
        if (st.ran) glasses[i].setAttribute("data-blue", M.salivaResult(t.add, t.temp) ? "true" : "false");
        else glasses[i].removeAttribute("data-blue");
      });
      runBtn.disabled = !st.issues || !!st.issues.length;
      showIssues(issuesEl, st.issues);
      clear(resEl);
      if (st.ran) {
        var b1 = M.salivaResult(st.tubes[0].add, st.tubes[0].temp), b2 = M.salivaResult(st.tubes[1].add, st.tubes[1].temp);
        resEl.appendChild(h("p", { cls: "iq-concl" }, [
          "滴加碘液后：1 号" + (b1 ? "变蓝" : "不变蓝") + "，2 号" + (b2 ? "变蓝" : "不变蓝") + "。" + conclusion(b1, b2),
          h("span", { cls: "bl-demo", text: "示意数据" })
        ]));
      }
      solvedEl.textContent = "做过的问题：" + (st.solved["唾液"] ? "唾液 ✓" : "唾液") + "、" + (st.solved["温度"] ? "温度 ✓" : "温度");
    }
    paint();
    return {
      get: function () {
        return { q: st.q, tubes: st.tubes.map(function (t) { return { add: t.add, temp: t.temp }; }),
                 issues: st.issues ? st.issues.map(function (x) { return x.code; }) : null, ran: st.ran,
                 blue: st.ran ? st.tubes.map(function (t) { return M.salivaResult(t.add, t.temp); }) : null,
                 solved: Object.keys(st.solved) };
      }
    };
  })();

  /* ==================== 标签页、预测关卡、练一练 ==================== */
  lab = BL.setup({
    keys: ["seed", "pillbug", "saliva"], progressKey: "bio_inquiry_tasks", module: "bd", qidPrefix: "b-bd-",
    practice: "iq-practice", more: "iq-more",
    gate: {
      widget: "bd-seed", qid: "b-bd-poe", tab: "seed",
      cover: $("iq-seed-stage"), promptHost: $("qz-seed-prompt"), ansHost: $("qz-seed-ans"),
      bind: seed.bind, onStage: seed.onStage, free: seed.free
    }
  });

  /* ==================== 测试钩子（只给端到端测试用） ==================== */
  window.__inquiry = {
    tab: function () { return lab.cur(); },
    show: function (k) { return lab.show(k, false); },
    tasks: function () { return lab.tasks(); },
    gate: function () { return lab.gate(); },
    more: function () { return lab.more(); },
    seed: function () { return seed.get(); },
    pillbug: function () { return pillbug.get(); },
    saliva: function () { return saliva.get(); }
  };
})();
