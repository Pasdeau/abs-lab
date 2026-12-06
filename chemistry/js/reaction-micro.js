/* ABS-LAB「微观反应示意图」页面脚本（chemistry/reaction-micro.html）
 *
 * 三个情境（标签页切换，一次只显示一个，每个是一个任务 data-task）：
 *   read   读图写方程式：点分子成对划掉没参加反应的分子，再调化学计量数，原子个数表全部 ✓ 且是最简整数比时显示方程式；
 *          进阶里算质量比（相对分子质量 × 化学计量数）；
 *   count  分子变了，原子没变：「下一步」反应前 → 分子拆成原子 → 原子重新组合成新分子，计数板每一步都更新；
 *          挂预测关卡 c-cm-poe（外部部件 cm-count）；
 *   type   物质类别与反应类型：给每种物质点选单质 / 化合物，选反应类型，「核对」列出小表并对照定义说明。
 * 分子、原子个数、划掉、反应类型、质量比、分子的位置都由 js/micro-model.js（window.ABSChemMicro）算，
 * 和题库（题图由 figure() 生成）、单元测试用的是同一份函数。
 *
 * 为什么这样写：
 *   - 画法和题图同一套（带元素符号的圆，颜色只是辅助）；分子的位置用模型的 layout()，页面上整体放大 K 倍画成 SVG，
 *     字号、线宽写在 CSS 里（SVG 坐标里直接写 0.5 px 的字，部分浏览器的最小字号会把它放大）。
 *   - 每个分子外面有一个看不见的点击区（一个格子，390 px 宽时约 60 × 47 px），手指点在原子之间的空白处也算点中。
 *   - count 的原子用 CSS transform 移动（0.35 s），「减少动画」时直接切换。
 *   - 界面上只用初中的说法（化学计量数、相对分子质量、单质、化合物、氧化物、四种基本反应类型）。
 * 语法不超过 ES2019，与 shared/*.js 一样用 var + function。
 */
(function () {
  "use strict";

  var M = window.ABSChemMicro;
  var Q = window.ABSLabQuiz;
  var KEYS = ["read", "count", "type"];
  var PROGRESS_KEY = "chem_micro_tasks";
  var WIDGET_ID = "cm-count";
  var QID_POE = "c-cm-poe";
  var SVGNS = "http://www.w3.org/2000/svg";
  var K = 40;   // 页面 SVG：模型的 1 个单位画成 40 个 SVG 单位

  function $(id) { return document.getElementById(id); }
  function clear(el) { if (el) while (el.firstChild) el.removeChild(el.firstChild); }
  function svgEl(tag, attrs, parent) {
    var n = document.createElementNS(SVGNS, tag);
    if (attrs) for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function h(tag, cls, text, parent) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.appendChild(document.createTextNode(text));
    if (parent) parent.appendChild(n);
    return n;
  }
  function setText(el, s) { if (el && el.textContent !== s) el.textContent = s; }
  function f1(v) { return String(Math.round(v * 10) / 10); }
  function hint(el, s, kind) {
    if (!el) return;
    setText(el, s || "");
    el.classList.toggle("is-bad", kind === "bad");
    el.classList.toggle("is-good", kind === "good");
  }

  /* ==================== 任务进度（chem_micro_tasks） ==================== */
  function loadTasks() {
    var out = { read: false, count: false, type: false };
    var A = window.ABSLabAuth, saved = null;
    if (A && typeof A.getProgress === "function") {
      try { saved = A.getProgress(PROGRESS_KEY, null); } catch (e) { saved = null; }
    }
    if (saved && typeof saved === "object") KEYS.forEach(function (k) { out[k] = !!saved[k]; });
    return out;
  }
  var TASKS = loadTasks();
  function markTask(k) {
    if (TASKS[k]) return;
    // 先读一次存着的进度再合并：别的标签页里刚完成的任务不会被这里覆盖掉
    var cur = loadTasks();
    KEYS.forEach(function (x) { TASKS[x] = !!(TASKS[x] || cur[x]); });
    TASKS[k] = true;
    var A = window.ABSLabAuth;
    if (A && typeof A.setProgress === "function") {
      try { A.setProgress(PROGRESS_KEY, { read: TASKS.read, count: TASKS.count, type: TASKS.type }); } catch (e) { /* 存储不可用：本页照常显示完成 */ }
    }
    paintTabs();
  }

  /* ==================== 标签页 ==================== */
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.rm-tabs [role="tab"][data-tab]'));
  var CUR = "read";
  function paintTabs() {
    tabs.forEach(function (b) { b.classList.toggle("is-done", !!TASKS[b.getAttribute("data-tab")]); });
  }
  function show(key, focus) {
    if (KEYS.indexOf(key) < 0) return false;
    CUR = key;
    tabs.forEach(function (b) {
      var on = b.getAttribute("data-tab") === key;
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.setAttribute("tabindex", on ? "0" : "-1");
      if (on && focus) { try { b.focus(); } catch (e) { /* 老浏览器 */ } }
    });
    KEYS.forEach(function (k) {
      var p = document.querySelector('section[data-task="' + k + '"]');
      if (p) p.hidden = k !== key;
    });
    return true;
  }
  tabs.forEach(function (b, i) {
    b.addEventListener("click", function () { show(b.getAttribute("data-tab"), false); });
    b.addEventListener("keydown", function (e) {
      var d = e.key === "ArrowRight" || e.key === "Right" ? 1 : e.key === "ArrowLeft" || e.key === "Left" ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      var n = tabs[(i + d + tabs.length) % tabs.length];
      show(n.getAttribute("data-tab"), true);
    });
  });

  var HASH = String(location.hash || "");
  var HASH_QID = /^#qz-(c-cm-[a-z0-9-]+)$/.test(HASH) ? HASH.slice(4) : "";
  function pickInitialTab() {
    var task = null;
    try { task = new URLSearchParams(location.search).get("task"); } catch (e) {
      var mm = /[?&]task=([a-z]+)/.exec(location.search || "");
      task = mm ? mm[1] : null;
    }
    if (task && show(task, false)) return;
    if (HASH_QID === QID_POE) show("count", false);
  }

  if (!M || typeof M.layout !== "function") {
    KEYS.forEach(function (k) {
      var w = $("rxn-" + k + "-stage");
      if (w) { var p = h("p", "rm-load", "示意图没有加载成功，请刷新页面再试。"); w.parentNode.insertBefore(p, w); w.style.display = "none"; }
    });
    paintTabs();
    pickInitialTab();
    return;
  }

  /* ==================== 化学式、方程式 ==================== */
  function coefStr(n) { return n > 1 ? String(n) : ""; }
  // 化学方程式（条件写在等号上方，两个条件时第二个写在下方；样式照化学导图的 E()）
  function eqNode(left, right, top, bot, up) {
    var root = h("span", "rm-eq");
    function side(list, parent, withUp) {
      list.forEach(function (x, i) {
        if (i) parent.appendChild(document.createTextNode(" + "));
        h("span", "rm-t", coefStr(x[1]) + M.sub(x[0]) + (withUp && up && up.indexOf(x[0]) >= 0 ? "↑" : ""), parent);
      });
    }
    side(left, root, false);
    var r = h("span", "rm-eqr", null, root);
    var s = h("span", "rm-eqs", null, r);
    s.setAttribute("aria-label", (top || "") + (bot ? "，" + bot : ""));
    h("span", "rm-c", top || "", s);
    h("span", "rm-ln", null, s);
    h("span", "rm-c", bot || "", s);
    side(right, r, true);
    return root;
  }
  function rxEq(rx) { return eqNode(rx.left, rx.right, rx.top, rx.bot, rx.up); }
  function legendInto(el, els) {
    clear(el);
    M.EL_ORDER.forEach(function (e) {
      if (!els[e]) return;
      var s = h("span", null, null, el);
      h("i", "rm-lg-" + e, null, s).setAttribute("aria-hidden", "true");
      s.appendChild(document.createTextNode(e + " " + M.EL_NAME[e]));
    });
  }
  function elsOf(lists) {
    var o = {};
    lists.forEach(function (l) { (l || []).forEach(function (x) { var p = M.parse(x[0]); for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) o[k] = true; }); });
    return o;
  }

  /* ==================== 画示意图（read、type：反应前、反应后两个方框） ==================== */
  function atomNode(parent, at, ox, oy) {
    var g = svgEl("g", { "class": "rm-at rm-at-" + at.el }, parent);
    svgEl("circle", { cx: f1((at.c[0] - ox) * K), cy: f1((oy - at.c[1]) * K), r: f1(at.r * K) }, g);
    var t = svgEl("text", { x: f1((at.c[0] - ox) * K), y: f1((oy - at.c[1]) * K), dy: "0.35em" }, g);
    t.appendChild(document.createTextNode(at.el));
    return g;
  }
  // spec = { before, after, top, bot }；opts.tap(side, i, mol) 点分子时调用
  function drawPair(host, spec, opts) {
    clear(host);
    opts = opts || {};
    var L = M.layout({ before: spec.before, after: spec.after });
    var X0 = -0.3, YT = L.H + 1.0, W = L.W + 0.6, HH = L.H + 1.3;
    function X(x) { return f1((x - X0) * K); }
    function Y(y) { return f1((YT - y) * K); }
    // 能点的图（read）不能用 role="img"：读屏软件会把里面的分子按钮当成图片的一部分藏起来
    var svg = svgEl("svg", { viewBox: "0 0 " + f1(W * K) + " " + f1(HH * K), role: opts.tap ? "group" : "img", "aria-label": spec.label || "微观反应示意图" }, host);
    ["before", "after"].forEach(function (k) {
      var b = L.boxes[k];
      svgEl("rect", { "class": "rm-box", x: X(b[0]), y: Y(b[3]), width: f1((b[1] - b[0]) * K), height: f1((b[3] - b[2]) * K), rx: 10 }, svg);
      var t = svgEl("text", { "class": "rm-boxt", x: X((b[0] + b[1]) / 2), y: Y(L.H + 0.35) }, svg);
      t.appendChild(document.createTextNode(k === "before" ? "反应前" : "反应后"));
    });
    var a = L.arrow;
    svgEl("path", { "class": "rm-arrow", d: "M" + X(a[0]) + " " + Y(a[2]) + "H" + X(a[1]) + "M" + X(a[1] - 0.35) + " " + Y(a[2] + 0.25) + "L" + X(a[1]) + " " + Y(a[2]) + "L" + X(a[1] - 0.35) + " " + Y(a[2] - 0.25) }, svg);
    if (spec.top) { var ct = svgEl("text", { "class": "rm-cond", x: X((a[0] + a[1]) / 2), y: Y(a[2] + 0.25) }, svg); ct.appendChild(document.createTextNode(spec.top)); }
    if (spec.bot) { var cb = svgEl("text", { "class": "rm-cond", x: X((a[0] + a[1]) / 2), y: Y(a[2] - 0.75) }, svg); cb.appendChild(document.createTextNode(spec.bot)); }
    var out = { svg: svg, before: [], after: [] };
    ["before", "after"].forEach(function (side) {
      (L[side] || []).forEach(function (m, i) {
        var g = svgEl("g", { "class": "rm-mol" + (opts.tap ? " is-tap" : ""), "data-rm-mol": side + ":" + m.f + ":" + i }, svg);
        var cw = M.CELL_W, ch = M.CELL_H;
        svgEl("rect", { "class": "rm-hit", x: X(m.c[0] - cw / 2 + 0.04), y: Y(m.c[1] + ch / 2 - 0.04), width: f1((cw - 0.08) * K), height: f1((ch - 0.08) * K), rx: 8 }, g);
        var ag = svgEl("g", { "class": "rm-atoms" }, g);
        m.atoms.forEach(function (at) { atomNode(ag, at, X0, YT); });
        svgEl("line", { "class": "rm-slash", x1: X(m.c[0] - 1.2), y1: Y(m.c[1] - 0.8), x2: X(m.c[0] + 1.2), y2: Y(m.c[1] + 0.8) }, g);
        if (opts.tap) {
          g.setAttribute("role", "button");
          g.setAttribute("tabindex", "0");
          g.setAttribute("aria-label", (side === "before" ? "反应前的 " : "反应后的 ") + M.sub(m.f) + " 分子");
          g.addEventListener("click", function () { opts.tap(side, i, m); });
          g.addEventListener("keydown", function (e) {
            if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") { e.preventDefault(); opts.tap(side, i, m); }
          });
        }
        out[side].push({ f: m.f, el: g });
      });
    });
    return out;
  }

  /* ==================== 情境 read：读图写方程式 ==================== */
  var read = (function () {
    var IDS = ["tail", "nh3", "h2burn", "meth"];
    var figHost = $("rxn-read-fig"), hintEl = $("rxn-read-hint"), msgEl = $("rxn-read-msg"), eqEl = $("rxn-read-eq");
    var coefHost = $("rxn-read-coefs"), tbody = document.querySelector("#rxn-read-atoms tbody");
    var undoBtn = document.querySelector("[data-rm-undo]");
    var selA = $("rxn-mass-a"), selB = $("rxn-mass-b"), massOut = $("rxn-mass-out");
    var btns = Array.prototype.slice.call(document.querySelectorAll("[data-rm-read]"));
    var st = { id: "h2burn", struck: [], coefs: [], solved: {}, leftoverOK: {}, pic: null, flashT: 0 };
    var outs = [];

    function rx() { return M.REACTIONS[st.id]; }
    function species() {
      var r = rx();
      return r.left.map(function (x) { return { f: x[0], side: "left" }; }).concat(r.right.map(function (x) { return { f: x[0], side: "right" }; }));
    }
    function leftoverTotal() { var n = 0; M.strip(rx().before, rx().after).leftover.forEach(function (x) { n += x[1]; }); return n; }
    function strikeDone() { return st.struck.length === leftoverTotal(); }
    function paintStrikes() {
      if (!st.pic) return;
      ["before", "after"].forEach(function (side) { st.pic[side].forEach(function (m) { m.el.classList.remove("is-struck"); }); });
      st.struck.forEach(function (p) {
        st.pic.before[p.b].el.classList.add("is-struck");
        st.pic.after[p.a].el.classList.add("is-struck");
      });
      if (undoBtn) undoBtn.disabled = !st.struck.length;
    }
    function isStruck(side, i) {
      for (var k = 0; k < st.struck.length; k++) if ((side === "before" ? st.struck[k].b : st.struck[k].a) === i) return true;
      return false;
    }
    function flash(el) {
      el.classList.add("is-flash");
      clearTimeout(st.flashT);
      st.flashT = setTimeout(function () { el.classList.remove("is-flash"); }, 600);
    }
    function tap(side, i, m) {
      var other = side === "before" ? "after" : "before";
      var el = st.pic[side][i].el;
      if (isStruck(side, i)) { hint(hintEl, "这个分子已经划掉了；要恢复，点「撤销上一次划掉」。", ""); return; }
      // 另一个方框里同种、还没划掉的分子（从后往前找）
      var j = -1;
      for (var k = st.pic[other].length - 1; k >= 0; k--) {
        if (st.pic[other][k].f === m.f && !isStruck(other, k)) { j = k; break; }
      }
      var anyOther = st.pic[other].some(function (x) { return x.f === m.f; });
      if (!anyOther) {
        flash(el);
        if (side === "after") hint(hintEl, "这是新生成的分子，不能划掉。", "bad");
        else hint(hintEl, "反应后没有这种分子：它参加了反应，不能划掉。", "bad");
        return;
      }
      if (j < 0) { flash(el); hint(hintEl, "另一边同种的分子都已经划掉了。", "bad"); return; }
      st.struck.push(side === "after" ? { a: i, b: j, f: m.f } : { a: j, b: i, f: m.f });
      paintStrikes();
      if (strikeDone()) hint(hintEl, "划掉了一对 " + M.sub(m.f) + "：它反应前后都在，没有参加反应。剩下的才是参加反应的分子和新生成的分子。", "good");
      else hint(hintEl, "划掉了一对 " + M.sub(m.f) + "：它反应前后都在，没有参加反应。", "good");
      update();
    }
    function undo() {
      if (!st.struck.length) return;
      st.struck.pop();
      paintStrikes();
      hint(hintEl, "撤销了上一次划掉。", "");
      update();
    }

    function buildCoefs() {
      clear(coefHost);
      species().forEach(function (s, i) {
        var box = h("div", "rm-coef", null, coefHost);
        box.setAttribute("data-rm-coef", s.f);
        h("span", "rm-side", s.side === "left" ? "反应物" : "生成物", box);
        var fEl = h("span", "rm-f", "", box);
        var row = h("div", "rm-step", null, box);
        var minus = h("button", null, "−", row);
        minus.type = "button";
        minus.setAttribute("data-rm-dec", s.f);
        minus.setAttribute("aria-label", M.sub(s.f) + " 的化学计量数减 1");
        var out = h("output", null, "1", row);
        var plus = h("button", null, "+", row);
        plus.type = "button";
        plus.setAttribute("data-rm-inc", s.f);
        plus.setAttribute("aria-label", M.sub(s.f) + " 的化学计量数加 1");
        minus.addEventListener("click", function () { setCoef(i, st.coefs[i] - 1); });
        plus.addEventListener("click", function () { setCoef(i, st.coefs[i] + 1); });
        outs[i] = { f: fEl, out: out, minus: minus, plus: plus, sp: s };
      });
    }
    function setCoef(i, v) {
      v = Math.max(1, Math.min(9, v));
      st.coefs[i] = v;
      update();
    }
    function sides() {
      var sp = species(), L = [], R = [];
      sp.forEach(function (s, i) { (s.side === "left" ? L : R).push([s.f, st.coefs[i]]); });
      return { L: L, R: R };
    }
    function sameAsModel(sd) {
      var r = rx();
      function eq(a, b) { return a.length === b.length && a.every(function (x, i) { return x[0] === b[i][0] && x[1] === b[i][1]; }); }
      return eq(sd.L, r.left) && eq(sd.R, r.right);
    }
    var last = { ok: false };
    function update() {
      var sd = sides();
      outs.forEach(function (o, i) {
        setText(o.out, String(st.coefs[i]));
        setText(o.f, coefStr(st.coefs[i]) + M.sub(o.sp.f));
        o.minus.disabled = st.coefs[i] <= 1;
        o.plus.disabled = st.coefs[i] >= 9;
      });
      var al = M.atoms(sd.L), ar = M.atoms(sd.R);
      var els = M.EL_ORDER.filter(function (e) { return al[e] || ar[e]; });
      clear(tbody);
      var rows = [];
      els.forEach(function (e) {
        var tr = h("tr", null, null, tbody);
        tr.setAttribute("data-rm-el", e);
        var a = al[e] || 0, b = ar[e] || 0, ok = a === b;
        h("th", null, e + "（" + M.EL_NAME[e] + "）", tr).setAttribute("scope", "row");
        h("td", null, a + " 个", tr);
        h("td", null, b + " 个", tr);
        var td = h("td", ok ? "is-ok" : "is-no", ok ? "✓" : "✗", tr);
        td.setAttribute("data-ok", ok ? "true" : "false");
        rows.push({ el: e, before: a, after: b, ok: ok });
      });
      var allOk = rows.every(function (r) { return r.ok; });
      var simp = M.isSimplest(st.coefs);
      var right = allOk && simp && sameAsModel(sd);
      eqEl.hidden = !right;
      if (right) {
        clear(eqEl);
        eqEl.appendChild(rxEq(rx()));
        var hasLeft = leftoverTotal() > 0;
        st.solved[st.id] = true;
        if (hasLeft && strikeDone()) st.leftoverOK[st.id] = true;
        if (hasLeft && !strikeDone()) hint(msgEl, "方程式写对了。别忘了在图里划掉没有参加反应的分子。", "");
        else hint(msgEl, "原子个数表全部 ✓，化学计量数是最简整数比：方程式写对了。", "good");
        checkTask();
      } else if (allOk && !simp) {
        hint(msgEl, "每一行都相等了，再化成最简整数比。", "");
      } else {
        hint(msgEl, "", "");
      }
      last = { rows: rows, allOk: allOk, simplest: simp, right: right };
      massUpdate();
    }
    function checkTask() {
      var ids = Object.keys(st.solved);
      var anyLeft = Object.keys(st.leftoverOK).length > 0;
      if (ids.length >= 2 && anyLeft) markTask("read");
    }

    // 进阶：质量比（相对分子质量 × 化学计量数）
    function mrCalc(f) {
      var p = M.parse(f), parts = [];
      M.EL_ORDER.forEach(function (e) { if (p[e]) parts.push(M.AR[e] + (p[e] > 1 ? " × " + p[e] : "")); });
      return parts.join(" + ");
    }
    function fillSelects() {
      [selA, selB].forEach(function (sel) {
        if (!sel) return;
        clear(sel);
        species().forEach(function (s) { var o = h("option", null, M.sub(s.f), sel); o.value = s.f; });
      });
      var sp = species();
      if (selA) selA.value = sp[0].f;
      if (selB) selB.value = rx().left.length > 1 ? sp[1].f : sp[sp.length - 1].f;
      // 尾气：默认看 CO₂ 和 N₂（两种生成物）
      if (st.id === "tail" && selA && selB) { selA.value = "CO2"; selB.value = "N2"; }
    }
    function massUpdate() {
      if (!massOut || !selA || !selB) return;
      clear(massOut);
      var a = selA.value, b = selB.value;
      if (!a || !b) return;
      if (a === b) { massOut.appendChild(document.createTextNode("选两种不同的物质。")); return; }
      var sp = species(), ca = 1, cb = 1;
      sp.forEach(function (s, i) { if (s.f === a) ca = st.coefs[i]; if (s.f === b) cb = st.coefs[i]; });
      var ma = M.mr(a), mb = M.mr(b), sa = ma * ca, sb = mb * cb, r = M.simplest([sa, sb]);
      var lines = [
        M.sub(a) + " 的相对分子质量 = " + mrCalc(a) + " = " + ma,
        M.sub(b) + " 的相对分子质量 = " + mrCalc(b) + " = " + mb,
        "质量比 = (" + ma + " × " + ca + ")∶(" + mb + " × " + cb + ") = " + sa + "∶" + sb + " = " + r[0] + "∶" + r[1]
      ];
      lines.forEach(function (s, i) { if (i) massOut.appendChild(document.createElement("br")); massOut.appendChild(document.createTextNode(s)); });
      if (!last.right) {
        massOut.appendChild(document.createElement("br"));
        massOut.appendChild(document.createTextNode("（上面的化学计量数还不对：先把方程式写对，算出来的才是这个反应里的质量比。）"));
      }
    }
    if (selA) selA.addEventListener("change", massUpdate);
    if (selB) selB.addEventListener("change", massUpdate);

    function pick(id) {
      if (IDS.indexOf(id) < 0) return false;
      st.id = id;
      st.struck = [];
      var r = rx();
      btns.forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-rm-read") === id ? "true" : "false"); });
      st.pic = drawPair(figHost, { before: r.before, after: r.after, top: r.top, bot: r.bot, label: r.name + "的微观示意图" }, { tap: tap });
      legendInto($("rxn-read-legend"), elsOf([r.before, r.after]));
      st.coefs = species().map(function () { return 1; });
      outs = [];
      buildCoefs();
      fillSelects();
      paintStrikes();
      hint(hintEl, leftoverTotal() ? "点反应后方框里的分子：反应前后都有的同种分子，先成对划掉。" : "点反应后方框里的分子，看看有没有反应前后都有的同种分子。", "");
      update();
      return true;
    }
    btns.forEach(function (b) { b.addEventListener("click", function () { pick(b.getAttribute("data-rm-read")); }); });
    if (undoBtn) undoBtn.addEventListener("click", undo);
    pick(st.id);

    return {
      pick: pick,
      get: function () {
        return {
          id: st.id, struck: st.struck.map(function (p) { return p.f; }), strikeDone: strikeDone(), leftover: leftoverTotal(),
          coefs: species().map(function (s, i) { return [s.f, st.coefs[i]]; }),
          rows: last.rows, allOk: last.allOk, simplest: last.simplest, right: last.right,
          eq: eqEl.hidden ? "" : eqEl.textContent.replace(/\s+/g, " ").trim(),
          hint: hintEl.textContent, msg: msgEl.textContent, mass: massOut ? massOut.textContent : "",
          solved: Object.keys(st.solved), leftoverOK: Object.keys(st.leftoverOK), done: !!TASKS.read
        };
      }
    };
  })();

  /* ==================== 情境 count：分子变了，原子没变（预测关卡 cm-count） ==================== */
  var count = (function () {
    var IDS = ["tail", "water", "nh3"], COLS = 3;
    var STEP_TEXT = ["第 1 步（共 3 步）：反应前", "第 2 步（共 3 步）：分子拆成原子", "第 3 步（共 3 步）：原子重新组合成新分子（反应后）"];
    var BOX_TITLE = ["反应前", "分子拆成原子", "反应后"];
    var stage = $("rxn-count-stage"), panel = $("rxn-count"), figHost = $("rxn-count-fig");
    var stepEl = $("rxn-count-step"), sumEl = $("rxn-count-sum"), nowH = $("rxn-count-now-h");
    var tbody = document.querySelector("#rxn-count-board tbody");
    var nextBtn = document.querySelector("[data-rm-next]"), restartBtn = document.querySelector("[data-rm-restart]");
    var btns = Array.prototype.slice.call(document.querySelectorAll("[data-rm-count]"));
    var st = {
      id: "tail", step: 0, reached: {},
      // 预测关卡挂上之前先按锁定处理；引擎没加载成功时放开（见文件末尾）
      locked: !!(Q && typeof Q.registerExternal === "function"),
      doneSent: false
    };
    var atomsEls = [], titleEl = null, api = null, stageName = "";

    function rx() { return M.REACTIONS[st.id]; }
    // 三步里每个原子的位置：反应前的分子、散开、反应后的分子（同种原子按顺序一一对应）
    function positions() {
      var r = rx();
      var rows = Math.max(Math.ceil(M.molecules(r.before) / COLS), Math.ceil(M.molecules(r.after) / COLS), 2);
      var H = rows * M.CELL_H + 0.6, W = COLS * M.CELL_W + 0.6;
      var b = M.boxCells(r.before, 0, H, COLS), a = M.boxCells(r.after, 0, H, COLS);
      var A0 = [], A2 = {};
      b.forEach(function (m) { m.atoms.forEach(function (at) { A0.push({ el: at.el, r: at.r, p0: at.c }); }); });
      a.forEach(function (m) { m.atoms.forEach(function (at) { (A2[at.el] = A2[at.el] || []).push(at.c); }); });
      var used = {};
      A0.forEach(function (at) { var k = used[at.el] || 0; at.p2 = A2[at.el][k]; used[at.el] = k + 1; });
      // 散开：按元素排好，铺满方框（错开一点，看起来是散开的原子）
      var sorted = A0.slice().sort(function (x, y) { return M.EL_ORDER.indexOf(x.el) - M.EL_ORDER.indexOf(y.el); });
      var n = sorted.length, cols = Math.ceil(n / 2), sx = (W - 0.6) / cols;
      sorted.forEach(function (at, i) {
        var row = Math.floor(i / cols), col = i % cols;
        at.p1 = [0.3 + (col + 0.5) * sx + (row % 2 ? 0.25 : -0.25), H - 0.3 - (row + 0.5) * ((H - 0.6) / 2)];
      });
      return { H: H, W: W, atoms: A0 };
    }
    var P = null;
    function build() {
      clear(figHost);
      P = positions();
      var X0 = -0.3, YT = P.H + 1.0;
      var svg = svgEl("svg", { viewBox: "0 0 " + f1((P.W + 0.6) * K) + " " + f1((P.H + 1.3) * K), role: "img", "aria-label": rx().name + "：分子拆成原子、原子重新组合" }, figHost);
      svgEl("rect", { "class": "rm-box", x: f1(0.3 * K), y: f1(1.0 * K), width: f1(P.W * K), height: f1(P.H * K), rx: 10 }, svg);
      titleEl = svgEl("text", { "class": "rm-boxt", x: f1((P.W / 2 + 0.3) * K), y: f1(0.65 * K) }, svg);
      titleEl.appendChild(document.createTextNode(""));
      atomsEls = P.atoms.map(function (at) {
        var g = svgEl("g", { "class": "rm-at rm-at-" + at.el + " rm-move" }, svg);
        svgEl("circle", { cx: 0, cy: 0, r: f1(at.r * K) }, g);
        var t = svgEl("text", { x: 0, y: 0, dy: "0.35em" }, g);
        t.appendChild(document.createTextNode(at.el));
        g.setAttribute("data-rm-atom", at.el);
        return { g: g, at: at, X0: X0, YT: YT };
      });
      legendInto($("rxn-count-legend"), elsOf([rx().before]));
      place();
    }
    function place() {
      var key = st.step === 0 ? "p0" : st.step === 1 ? "p1" : "p2";
      atomsEls.forEach(function (o) {
        var p = o.at[key];
        var x = (p[0] - o.X0) * K, y = (o.YT - p[1]) * K;
        o.g.style.transform = "translate(" + f1(x) + "px," + f1(y) + "px)";
        o.g.setAttribute("transform", "translate(" + f1(x) + " " + f1(y) + ")");
      });
      setText(titleEl, BOX_TITLE[st.step]);
    }
    function board() {
      var r = rx();
      var ab = M.atoms(r.before), aa = M.atoms(r.after);
      var mb = M.molecules(r.before), ma = M.molecules(r.after);
      var now = st.step === 0 ? mb : st.step === 1 ? null : ma;
      setText(nowH, st.step === 2 ? "反应后" : st.step === 1 ? "拆开后" : "现在");
      clear(tbody);
      function row(key, label, b, n) {
        var tr = h("tr", null, null, tbody);
        tr.setAttribute("data-rm-cnt", key);
        tr.setAttribute("data-before", String(b));
        tr.setAttribute("data-now", n == null ? "" : String(n));
        h("th", null, label, tr).setAttribute("scope", "row");
        h("td", null, b + " 个", tr);
        h("td", null, n == null ? "—（拆成了原子）" : n + " 个", tr);
      }
      row("mol", "分子（粒子）总数", mb, now);
      M.EL_ORDER.forEach(function (e) { if (ab[e]) row(e, e + "（" + M.EL_NAME[e] + "）", ab[e], st.step === 2 ? aa[e] : ab[e]); });
      setText(stepEl, STEP_TEXT[st.step]);
      sumEl.hidden = st.step !== 2;
    }
    function paintBtns() {
      btns.forEach(function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-rm-count") === st.id ? "true" : "false");
        b.disabled = st.locked;
      });
      if (nextBtn) nextBtn.disabled = st.locked || st.step >= 2;
      if (restartBtn) restartBtn.disabled = st.locked || st.step === 0;
    }
    function sync() {
      place();
      board();
      paintBtns();
      if (st.locked) return;
      if (st.step === 2) st.reached[st.id] = true;
      if (IDS.every(function (k) { return st.reached[k]; })) markTask("count");
      if (api && !st.doneSent && st.id === "tail") {
        api.onProgress(st.step / 2);
        if (st.step === 2) { st.doneSent = true; api.done(); }
      }
    }
    function pick(id) {
      if (IDS.indexOf(id) < 0 || st.locked) return false;
      st.id = id;
      st.step = 0;
      build();
      sync();
      return true;
    }
    function next() { if (st.locked || st.step >= 2) return; st.step++; sync(); }
    function restart() { if (st.locked) return; st.step = 0; sync(); }
    btns.forEach(function (b) { b.addEventListener("click", function () { pick(b.getAttribute("data-rm-count")); }); });
    if (nextBtn) nextBtn.addEventListener("click", next);
    if (restartBtn) restartBtn.addEventListener("click", restart);

    function lock() {
      st.locked = true;
      stage.classList.add("rm-locked");
      if (panel) panel.classList.add("rm-locked");
      paintBtns();
    }
    function unlock() {
      st.locked = false;
      stage.classList.remove("rm-locked");
      if (panel) panel.classList.remove("rm-locked");
      sync();
    }
    // 重新预测：回到尾气转化的第 1 步，完成条件可以再报一次
    function reset() {
      st.id = "tail"; st.step = 0; st.doneSent = false;
      build();
      place(); board(); paintBtns();
    }
    // 「实际结果」：两组柱子：左边分子总数 4 → 3；右边 C、N、O 原子个数前后相同（2、2、4）
    function result() {
      var r = M.REACTIONS.tail, ab = M.atoms(r.before), aa = M.atoms(r.after);
      var groups = [["分子数", M.molecules(r.before), M.molecules(r.after)]];
      ["C", "N", "O"].forEach(function (e) { groups.push([e, ab[e], aa[e]]); });
      // 卡片里这张图只有半屏宽：标签只写「分子数」「C」「N」「O」，图例写在下面的说明里
      var items = [], x = 0.3;
      groups.forEach(function (g, gi) {
        if (gi === 1) x += 0.6;
        [[g[1], "muted"], [g[2], "blue"]].forEach(function (b, k) {
          var x0 = x + k * 0.8, x1 = x0 + 0.7;
          items.push({ t: "polygon", pts: [[x0, 0], [x1, 0], [x1, b[0]], [x0, b[0]]], fill: true, color: b[1] });
          items.push({ t: "text", at: [(x0 + x1) / 2, b[0]], s: String(b[0]), pos: "n" });
        });
        items.push({ t: "text", at: [x + 0.75, 0], s: g[0], pos: "s" });
        x += 2.0;
      });
      items.push({ t: "segment", a: [0.1, 0], b: [x - 0.2, 0], color: "ink" });
      return {
        figure: { view: [0, x - 0.1, -1.6, 5.6], aspect: "fill", ratio: 0.8, pad: 8, axes: null, items: items, alt: "尾气转化前后：分子总数 4 → 3；C、N、O 原子个数前后都是 2、2、4" },
        note: "尾气转化前后：左边一组是分子总数，右边是 C、N、O 原子的个数（灰：反应前，蓝：反应后）"
      };
    }

    if (st.locked) { stage.classList.add("rm-locked"); if (panel) panel.classList.add("rm-locked"); }
    build();
    place(); board(); paintBtns();
    return {
      pick: pick, next: next, restart: restart,
      get: function () {
        var r = rx();
        var rows = Array.prototype.map.call(tbody.querySelectorAll("tr[data-rm-cnt]"), function (tr) {
          return { key: tr.getAttribute("data-rm-cnt"), before: tr.getAttribute("data-before"), now: tr.getAttribute("data-now") };
        });
        return {
          id: st.id, step: st.step, locked: st.locked, stage: stageName || null, gateDone: st.doneSent,
          molBefore: M.molecules(r.before), molAfter: M.molecules(r.after), board: rows,
          reached: Object.keys(st.reached), sum: !sumEl.hidden, done: !!TASKS.count
        };
      },
      bind: function (a) { api = a; return { lock: lock, unlock: unlock, reset: reset, result: result }; },
      setStage: function (s) { stageName = s || ""; if (stageName === "feedback") markTask("count"); },
      bound: function () { return !!api; },
      free: function () { api = null; unlock(); }
    };
  })();

  /* ==================== 情境 type：物质类别与反应类型 ==================== */
  var type = (function () {
    var IDS = ["tail", "nh3", "water", "meth", "ccuo"];
    var figHost = $("rxn-type-fig"), kindsHost = $("rxn-type-kinds"), resEl = $("rxn-type-res"), tallyEl = $("rxn-type-tally");
    var cnote = $("rxn-type-cnote"), mnote = $("rxn-type-mnote"), eqEl = $("rxn-type-eq");
    var checkBtn = document.querySelector("[data-rm-check]");
    var rxBtns = Array.prototype.slice.call(document.querySelectorAll("[data-rm-type-rx]"));
    var typeBtns = Array.prototype.slice.call(document.querySelectorAll("[data-rm-type]"));
    var st = { id: "tail", kinds: {}, type: null, checked: null, solved: {} };

    function rx() { return M.REACTIONS[st.id]; }
    function species() {
      var r = rx();
      return r.left.map(function (x) { return { f: x[0], side: "left" }; }).concat(r.right.map(function (x) { return { f: x[0], side: "right" }; }));
    }
    function buildKinds() {
      clear(kindsHost);
      species().forEach(function (s) {
        var row = h("div", "rm-kind", null, kindsHost);
        row.setAttribute("data-rm-sp", s.f);
        var fe = h("div", "rm-f", M.sub(s.f), row);
        h("small", null, s.side === "left" ? "反应物" : "生成物", fe);
        var pk = h("div", "rm-pick", null, row);
        pk.setAttribute("role", "group");
        pk.setAttribute("aria-label", M.sub(s.f) + " 是单质还是化合物");
        ["element", "compound"].forEach(function (v) {
          var b = h("button", null, M.KIND_NAME[v], pk);
          b.type = "button";
          b.setAttribute("data-rm-kind", s.f + ":" + v);
          b.setAttribute("aria-pressed", "false");
          b.addEventListener("click", function () { st.kinds[s.f] = v; changed(); });
        });
      });
    }
    function changed() {
      Array.prototype.forEach.call(kindsHost.querySelectorAll("[data-rm-kind]"), function (b) {
        var p = b.getAttribute("data-rm-kind").split(":");
        b.setAttribute("aria-pressed", st.kinds[p[0]] === p[1] ? "true" : "false");
      });
      typeBtns.forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-rm-type") === st.type ? "true" : "false"); });
      var all = species().every(function (s) { return !!st.kinds[s.f]; });
      if (checkBtn) checkBtn.disabled = !(all && st.type);
      // 改了选择：上一次的核对结果作废
      if (st.checked) { st.checked = null; resEl.hidden = true; clear(resEl); }
    }
    function check() {
      var r = rx(), sp = species();
      var all = sp.every(function (s) { return !!st.kinds[s.f]; });
      if (!all || !st.type) return;
      var kindOk = true, wrongKinds = 0;
      clear(resEl);
      var tbl = h("table", "rm-tbl", null, resEl);
      var th = h("thead", null, null, tbl), tr0 = h("tr", null, null, th);
      ["物质", "类别", "你选的"].forEach(function (s) { h("th", null, s, tr0).setAttribute("scope", "col"); });
      var tb = h("tbody", null, null, tbl);
      [["left", "反应物"], ["right", "生成物"]].forEach(function (grp) {
        var list = sp.filter(function (s) { return s.side === grp[0]; });
        var ne = list.filter(function (s) { return M.kind(s.f) === "element"; }).length;
        var hr = h("tr", null, null, tb);
        var hc = h("th", null, grp[1] + " " + list.length + " 种：" + (ne === 0 ? "都是化合物" : ne === list.length ? "都是单质" : "单质 " + ne + " 种、化合物 " + (list.length - ne) + " 种"), hr);
        hc.setAttribute("colspan", "3");
        hc.setAttribute("scope", "rowgroup");
        list.forEach(function (s) {
          var k = M.kind(s.f), ok = st.kinds[s.f] === k;
          if (!ok) { kindOk = false; wrongKinds++; }
          var tr = h("tr", null, null, tb);
          tr.setAttribute("data-rm-row", s.f);
          h("th", null, M.sub(s.f), tr).setAttribute("scope", "row");
          var td = h("td", null, M.KIND_NAME[k], tr);
          if (M.isOxide(s.f)) h("span", "rm-ox", "氧化物", td);
          h("td", ok ? "is-ok" : "is-no", (ok ? "✓ " : "✗ ") + M.KIND_NAME[st.kinds[s.f]], tr);
        });
      });
      var tr = M.typeReason(r.left, r.right, st.type);
      var v = h("p", "rm-verdict " + (tr.ok ? "is-ok" : "is-no"), (tr.ok ? "✓ " : "✗ ") + "你选的是「" + M.TYPE_NAME[st.type] + "」。" + tr.text, resEl);
      v.setAttribute("data-rm-verdict", tr.ok ? "ok" : "no");
      if (!kindOk) h("p", "rm-verdict is-no", "有 " + wrongKinds + " 种物质的类别选错了：看它由几种元素组成，一种元素的是单质，两种或两种以上的是化合物。", resEl);
      if (M.isOxide) {
        var ox = sp.filter(function (s) { return M.isOxide(s.f); }).map(function (s) { return M.sub(s.f); });
        if (ox.length) h("p", "rm-note", "氧化物（两种元素、其中一种是氧）：" + ox.join("、") + "。", resEl);
      }
      resEl.hidden = false;
      var solved = kindOk && tr.ok;
      st.checked = { kindOk: kindOk, typeOk: tr.ok, answer: tr.answer, text: tr.text, solved: solved };
      if (solved) st.solved[st.id] = tr.answer;
      tally();
    }
    function tally() {
      var ids = Object.keys(st.solved);
      var none = ids.some(function (k) { return st.solved[k] === "none"; });
      setText(tallyEl, "判断对了 " + ids.length + " 个反应" + (ids.length ? "（" + ids.map(function (k) { return M.REACTIONS[k].name.replace(/（.*）/, ""); }).join("、") + "）" : "") +
        "。要判断对 4 个，其中至少 1 个是「都不是」" + (none ? "（已经有了）" : "") + "。");
      if (ids.length >= 4 && none) markTask("type");
    }
    function pick(id) {
      if (IDS.indexOf(id) < 0) return false;
      st.id = id; st.kinds = {}; st.type = null; st.checked = null;
      var r = rx();
      rxBtns.forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-rm-type-rx") === id ? "true" : "false"); });
      // 示意图上的个数照模型的 REACTIONS（任务书 4.1 节）：甲醇的反应后还画着 1 个没参加反应的 H₂，下面用小字点明
      drawPair(figHost, { before: r.before, after: r.after, top: r.top, bot: r.bot, label: r.name + "的微观示意图" }, null);
      legendInto($("rxn-type-legend"), elsOf([r.before, r.after]));
      cnote.hidden = id !== "ccuo";
      var lo = M.strip(r.before, r.after).leftover;
      if (mnote) {
        mnote.hidden = !lo.length;
        setText(mnote, lo.length ? "反应后方框里的 " + lo.map(function (x) { return x[1] + " 个 " + M.sub(x[0]); }).join("、") +
          " 反应前后都有，没有参加反应，不是生成物；判断类别和反应类型看下面的化学方程式。" : "");
      }
      clear(eqEl);
      eqEl.appendChild(rxEq(r));
      buildKinds();
      resEl.hidden = true; clear(resEl);
      changed();
      return true;
    }
    rxBtns.forEach(function (b) { b.addEventListener("click", function () { pick(b.getAttribute("data-rm-type-rx")); }); });
    typeBtns.forEach(function (b) { b.addEventListener("click", function () { st.type = b.getAttribute("data-rm-type"); changed(); }); });
    if (checkBtn) checkBtn.addEventListener("click", check);
    pick(st.id);
    tally();
    return {
      pick: pick,
      get: function () {
        return {
          id: st.id, kinds: JSON.parse(JSON.stringify(st.kinds)), type: st.type, checked: st.checked,
          result: resEl.hidden ? "" : resEl.textContent.replace(/\s+/g, " ").trim(), solved: JSON.parse(JSON.stringify(st.solved)),
          tally: tallyEl.textContent, done: !!TASKS.type
        };
      }
    };
  })();

  /* ==================== 初始标签页、深链 ==================== */
  paintTabs();
  pickInitialTab();
  window.addEventListener("abs-auth-changed", function () { TASKS = loadTasks(); paintTabs(); });

  /* ==================== 预测关卡（外部部件 cm-count）、练一练 ==================== */
  function scrollToQid(qid) {
    var t = $("qz-" + qid);
    if (t && t.scrollIntoView) { try { t.scrollIntoView({ block: "start" }); } catch (e) { t.scrollIntoView(true); } }
  }
  function fail(el, text) {
    if (!el) return;
    clear(el);
    h("p", "rm-load", text, el);
  }

  var gateP = Promise.resolve(null);
  var ansHost = $("qz-count-ans"), promptHost = $("qz-count-prompt");
  if (Q && typeof Q.registerExternal === "function" && typeof Q.mount === "function") {
    Q.registerExternal(WIDGET_ID, {
      cover: $("rxn-count-stage"),
      bind: function (a) { return count.bind(a); }
    });
    gateP = Promise.resolve().then(function () {
      return Q.mount(ansHost, { items: [QID_POE], mode: "poe", promptHost: promptHost });
    }).then(function (ctrl) {
      var card = ctrl && ctrl.cards && ctrl.cards[0];
      if (!card || !count.bound()) { count.free(); return ctrl || null; }
      var el = card.el;
      count.setStage(typeof card.stage === "function" ? card.stage() : el && el.getAttribute("data-stage"));
      if (el && typeof MutationObserver === "function") {
        new MutationObserver(function () { count.setStage(el.getAttribute("data-stage")); }).observe(el, { attributes: true, attributeFilter: ["data-stage"] });
      }
      if (HASH_QID === QID_POE) scrollToQid(QID_POE);
      return ctrl;
    }).catch(function (e) {
      if (window.console && console.warn) console.warn("预测关卡加载失败", e);
      count.free();
      return null;
    });
  } else {
    count.free();
  }

  // 练一练：默认收起，第一次展开时才 mount
  var MORE_FAIL = "题目没有加载成功，请检查网络后刷新页面。";
  var practice = $("rxn-practice"), more = $("rxn-more"), moreP = null, moreFailed = false;
  function ensureMore() {
    if (moreP) return moreP;
    if (!Q || typeof Q.mount !== "function" || typeof Q.load !== "function") {
      fail(more, MORE_FAIL);
      moreP = Promise.resolve(null);
      return moreP;
    }
    // cm 里 retest: true 的题（二段式、迁移、逆向），按题库顺序；预测关卡在 count 情境里，不在这里出
    var p = Q.load().then(function (bank) {
      var ids = bank.items.filter(function (it) { return it.module === "cm" && it.retest === true; }).map(function (it) { return it.id; });
      if (!ids.length) throw new Error("题库里没有 cm 的题");
      return Q.mount(more, { items: ids, mode: "practice" }).then(function (ctrl) {
        if (!ctrl || !ctrl.cards || !ctrl.cards.length) throw new Error("没有挂上题目卡片");
        return ctrl;
      });
    }).catch(function (e) {
      if (window.console && console.warn) console.warn("练一练加载失败", e);
      fail(more, MORE_FAIL);
      if (moreP === p) { if (practice && practice.open) moreFailed = true; else moreP = null; }
      return null;
    });
    moreP = p;
    return p;
  }
  if (practice) {
    practice.addEventListener("toggle", function () {
      if (practice.open) ensureMore();
      else if (moreFailed) { moreFailed = false; moreP = null; }
    });
  }
  function openMore() {
    if (practice && !practice.open) practice.open = true;
    return ensureMore();
  }
  if (HASH_QID && HASH_QID !== QID_POE) {
    openMore().then(function () { scrollToQid(HASH_QID); });
  }

  /* ==================== 测试钩子（只给端到端测试用） ==================== */
  window.__rxn = {
    tab: function () { return CUR; },
    show: function (key) { return show(key, false); },
    tasks: function () { return { read: !!TASKS.read, count: !!TASKS.count, type: !!TASKS.type }; },
    read: function () { return read.get(); },
    count: function () { return count.get(); },
    type: function () { return type.get(); },
    gate: function () { return gateP; },
    more: function () { return openMore(); }
  };
})();
