/* ABS-LAB「最短路径与最值」页面脚本（math/extremum.html）
 *
 * 三个情境（标签页切换，一次只显示一个，每个是一个任务 data-task），每个情境里两个小场景，用两个按钮切换：
 *   mirror  将军饮马：river 河边取水（拖 P 沿 l，联动函数板 PA + PB）、square 正方形里的对称（拖 P 沿 AC）；
 *   perp    垂线段最短：point 点到直线（拖 P 沿 l）、rect 矩形的对角线（拖 P 沿斜边 AB，EF = CP）；
 *   circle  动点的路线：right 正方形里的直角（拖 E 沿 DC，P 留下轨迹；挂预测关卡 m-m3-poe，外部部件 m3-circle）、
 *           fold 折叠（拖 F 沿 AD，A′ 留下轨迹）。
 * 读数、最值、对称点、交点、轨迹都由 js/extremum-model.js（window.ABSMathExtr）算，和题库、单元测试用的是同一份函数。
 *
 * 为什么这样写：
 *   - 一屏只放一个可拖动对象和一个联动图（任务书第 2 节）：每个小场景一块几何板、一个可拖动的点；只有河边取水多一块函数板。
 *   - 六个小场景结构相同（点沿一条线段走，参数和线段上的位置成正比），共用 makeScene：约束、吸附、读数、「就是这里」。
 *     离最优位置很近时吸到最优位置（同动点页的 PQ_SNAP），读数正好显示准确的最小值，不用手指对准 1 个像素。
 *   - 拖动在 svgkit 的 rAF 帧里回调本文件；回调里只改属性和文字节点，不建节点、不用 innerHTML。
 *     轨迹小点事先建好（t 每隔一小段一个），走过的那一段才显示，拖动时只切换 display。
 *     读数用 textNode.nodeValue 改，不触发 linker.js 盯着的 childList 变动。
 *   - 「就是这里」：当前值不超过最小值 + 0.02 记为找到（任务书 6.2）。
 * 语法不超过 ES2019，与 shared/*.js 一样用 var + function。
 */
(function () {
  "use strict";

  var S = window.ABSLabSVG;
  var M = window.ABSMathExtr;
  var Q = window.ABSLabQuiz;
  var KEYS = ["mirror", "perp", "circle"];
  var SCENES = { mirror: ["river", "square"], perp: ["point", "rect"], circle: ["right", "fold"] };
  var TAB_OF = { river: "mirror", square: "mirror", point: "perp", rect: "perp", right: "circle", fold: "circle" };
  var PROGRESS_KEY = "math_extr_tasks";
  var WIDGET_ID = "m3-circle";
  var QID_POE = "m-m3-poe";
  var FOUND_TOL = 0.02;   // 「就是这里」：当前值 ≤ 最小值 + 0.02 记为找到
  var GATE_COVER = 0.8;   // 预测关卡的完成条件：E 拖过的范围覆盖 DC 的 80% 以上
  var CIRCLE_OPEN = 0.5;  // 「显示隐藏的圆」：E 拖过 DC 的一半以后才可点
  var GEO_PAD = 22;
  var MAXH = "46vh";

  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function fx2(v) { var s = (Math.round(v * 100) / 100).toFixed(2); return s === "-0.00" ? "0.00" : s; }
  function textOf(el) {
    if (!el) return { nodeValue: "" };
    if (!el.firstChild || el.firstChild.nodeType !== 3) el.insertBefore(document.createTextNode(""), el.firstChild);
    return el.firstChild;
  }
  function setText(tn, s) { if (tn.nodeValue !== s) tn.nodeValue = s; }
  function setShown(h, on) { if (h && typeof h.show === "function") h.show(!!on); }
  function setHot(h, on) { if (h && typeof h.toggle === "function") h.toggle("sk-hot", !!on); }
  function destroyBoard(b) { if (b && typeof b.destroy === "function") { try { b.destroy(); } catch (e) { /* 已拆掉 */ } } }
  function lerp(A, B, t) { return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]; }
  function afterKey(P, fn) {
    if (!P || !P.node || !P.node.addEventListener) return;
    P.node.addEventListener("keydown", function () {
      var raf = window.requestAnimationFrame || function (cb) { return setTimeout(cb, 16); };
      raf(function () { fn(false); });
    });
  }
  function msgSet(el, state, html) {
    if (!el) return;
    el.setAttribute("data-state", state || "");
    while (el.firstChild) el.removeChild(el.firstChild);
    if (!html) return;
    // html 只是本文件里写死的几段文字：[粗体, 普通] 交替
    html.forEach(function (part, i) {
      if (!part) return;
      if (i % 2 === 0) { var b = document.createElement("b"); b.appendChild(document.createTextNode(part)); el.appendChild(b); }
      else el.appendChild(document.createTextNode(part));
    });
  }

  /* ==================== 任务进度（math_extr_tasks） ==================== */
  function loadTasks() {
    var out = { mirror: false, perp: false, circle: false };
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
    var cur = loadTasks();
    KEYS.forEach(function (x) { TASKS[x] = !!(TASKS[x] || cur[x]); });
    TASKS[k] = true;
    var A = window.ABSLabAuth;
    if (A && typeof A.setProgress === "function") {
      try { A.setProgress(PROGRESS_KEY, { mirror: TASKS.mirror, perp: TASKS.perp, circle: TASKS.circle }); } catch (e) { /* 存储不可用：本页照常显示完成 */ }
    }
    paintTabs();
  }

  /* ==================== 标签页、小场景 ==================== */
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.ex-tabs [role="tab"][data-tab]'));
  var CUR = "mirror";
  var CUR_SCENE = { mirror: "river", perp: "point", circle: "right" };
  var PANELS = {};   // 小场景 key → 场景对象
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
    var T = PANELS[CUR_SCENE[key]];
    if (T && T.resize) T.resize();
    return true;
  }
  function showScene(sk) {
    var tab = TAB_OF[sk];
    if (!tab) return false;
    CUR_SCENE[tab] = sk;
    var sec = document.querySelector('section[data-task="' + tab + '"]');
    if (!sec) return false;
    Array.prototype.forEach.call(sec.querySelectorAll(".ex-scenes button[data-scene]"), function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-scene") === sk ? "true" : "false");
    });
    Array.prototype.forEach.call(sec.querySelectorAll("[data-scene-box]"), function (box) {
      box.hidden = box.getAttribute("data-scene-box") !== sk;
    });
    var T = PANELS[sk];
    if (T && T.resize) T.resize();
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
  Array.prototype.forEach.call(document.querySelectorAll(".ex-scenes button[data-scene]"), function (b) {
    b.addEventListener("click", function () { showScene(b.getAttribute("data-scene")); });
  });

  /* ==================== 画板没加载成功 ==================== */
  if (!S || typeof S.board !== "function" || !S.on || !S.geo || !M) {
    Array.prototype.forEach.call(document.querySelectorAll(".ex-boards"), function (w) {
      var p = document.createElement("p");
      p.className = "ex-load";
      p.appendChild(document.createTextNode("画板没有加载成功，请刷新页面再试。"));
      w.parentNode.insertBefore(p, w);
      w.style.display = "none";
    });
    paintTabs();
    pickInitial();
    return;
  }

  /* ==================== 任务完成条件 ==================== */
  var FOUND = { river: false, square: false, point: false, rect: false, right: false, fold: false };
  var GATE = { done: false };   // 预测关卡做完（卡片到了反馈或「做过」阶段；预测关卡没挂上时按完成条件算）
  function checkTasks() {
    if (FOUND.river && FOUND.square) markTask("mirror");
    if (FOUND.point && FOUND.rect) markTask("perp");
    if (GATE.done && FOUND.fold) markTask("circle");
  }
  function paintFound(sk) {
    var b = document.querySelector('.ex-scenes button[data-scene="' + sk + '"]');
    if (b) b.classList.toggle("is-found", !!FOUND[sk]);
  }

  /* ==================== 小场景的共同部分 ==================== */
  // cfg：
  //   key、boardId、readEl / read(v, st) → 读数、msgId；
  //   seg: [a, b] 可拖动点走的线段（世界坐标），range: [p0, p1] 两端对应的参数（x、s、t、f）；start 初始参数；
  //   value(p) 当前值；min { p, value, exact, why }；snap 吸附的参数范围；
  //   view、ariaLabel、label（点的字母）、labelPos、color、aria(p, v) 读屏文字；
  //   draw(b, st) 画静态和随参数变化的图形；onSync(st, fromDrag) 每次同步后；
  function makeScene(cfg) {
    var st = { p: cfg.start, v: cfg.value(cfg.start), minP: cfg.start, maxP: cfg.start, locked: false, text: "" };
    var b = null, P = null;
    var msgEl = $(cfg.msgId);
    var p0 = cfg.range[0], p1 = cfg.range[1], A = cfg.seg[0], B = cfg.seg[1];
    function tOf(p) { return clamp((p - p0) / (p1 - p0), 0, 1); }
    function pOf(t) { return p0 + (p1 - p0) * t; }
    st.pt = lerp(A, B, tOf(cfg.start));
    // 约束：线段 A→B；参数离最优位置 snap 以内时吸到最优位置
    function constraint() {
      var base = S.on.segment(A, B), L = S.geo.dist(A, B), tStar = tOf(cfg.min.p);
      function sn(r) {
        if (!r) return r;
        var p = pOf(r.t);
        if (Math.abs(p - cfg.min.p) < cfg.snap) return { p: lerp(A, B, tStar), t: tStar, s: tStar * L };
        return r;
      }
      return {
        kind: "segment",
        project: function (q) { return sn(base.project(q)); },
        along: function (m, ds) { return sn(base.along(m, ds)); },
        span: base.span
      };
    }
    function build(host) {
      b = S.board(host, {
        view: cfg.view, aspect: "equal", height: "auto", maxHeight: MAXH, axes: null, grid: false, pad: GEO_PAD,
        ariaLabel: cfg.ariaLabel
      });
      cfg.draw(b, st);
      P = b.point(st.pt, {
        draggable: true, r: 7, hit: 22, step: cfg.step || 0.1, label: cfg.label, pos: cfg.labelPos || "ne",
        constrain: constraint(), color: cfg.color || "blue",
        ariaLabel: cfg.ariaName,
        ariaText: function (pt, m) { var p = pOf(m && typeof m.t === "number" ? m.t : tOf(st.p)); return cfg.aria(p, cfg.value(p)); }
      });
      P.on("start", function () { if (msgEl && msgEl.getAttribute("data-state") === "more") msgSet(msgEl, "", null); });
      P.on("drag", function () { sync(true); });
      P.on("end", function () { sync(false); });
      afterKey(P, sync);
      if (st.locked) P.enable(false);
      sync(false);
    }
    function sync(fromDrag) {
      var m = P && typeof P.meta === "function" ? P.meta() : null;
      var p = m && typeof m.t === "number" ? pOf(m.t) : st.p;
      st.p = p; st.v = cfg.value(p); st.pt = P ? P.get() : lerp(A, B, tOf(p));
      if (p < st.minP) st.minP = p;
      if (p > st.maxP) st.maxP = p;
      var line = cfg.read(st.v, st);
      if (line !== st.text) { st.text = line; cfg.paintRead(line, st); }
      if (cfg.onSync) cfg.onSync(st, fromDrag);
      if (!fromDrag && b) b.update();
    }
    function here() {
      var ok = st.v <= cfg.min.value + FOUND_TOL;
      if (ok) {
        FOUND[cfg.key] = true;
        paintFound(cfg.key);
        msgSet(msgEl, "found", ["找到了：最小值 = " + cfg.min.exact, "。" + cfg.min.why]);
        checkTasks();
      } else {
        msgSet(msgEl, "more", [null, "还能更小，继续拖"]);
      }
      return { found: ok, value: st.v, text: msgEl ? msgEl.textContent : "" };
    }
    var btn = document.querySelector('[data-ex-here="' + cfg.key + '"]');
    if (btn) btn.addEventListener("click", function () { if (!st.locked) here(); });
    var api = {
      st: st, cfg: cfg,
      build: function () { destroyBoard(b); build($(cfg.boardId)); },
      resize: function () { if (b) b.resize(); if (cfg.resizeMore) cfg.resizeMore(); },
      set: function (p) {
        if (!P) return null;
        P.set(lerp(A, B, tOf(p)));
        sync(false);
        return api.get();
      },
      here: here,
      board: function () { return b; },
      handle: function () { return P; },
      lock: function () { st.locked = true; if (P) P.enable(false); if (btn) btn.disabled = true; },
      unlock: function () { st.locked = false; if (P) P.enable(true); if (btn) btn.disabled = false; },
      resetRange: function () { st.minP = st.p; st.maxP = st.p; },
      get: function () {
        var o = { key: cfg.key, p: st.p, value: st.v, read: st.text, pt: st.pt.slice(), minP: st.minP, maxP: st.maxP,
          found: !!FOUND[cfg.key], min: cfg.min.value, exact: cfg.min.exact, locked: st.locked,
          msg: msgEl ? msgEl.textContent : "", msgState: msgEl ? msgEl.getAttribute("data-state") || "" : "" };
        if (cfg.extra) cfg.extra(o, st);
        return o;
      }
    };
    return api;
  }
  function readInto(id) {
    var tn = textOf($(id));
    return function (line) { setText(tn, line); };
  }
  function mark(b, fn, opts) { return b.polyline(fn, opts); }

  /* ==================== mirror · 河边取水 ==================== */
  var RM = M.riverMin();
  var fnBoard = null;
  var river = makeScene({
    key: "river", boardId: "ex-river-board", msgId: "ex-river-msg",
    seg: M.RIVER.l, range: [M.RIVER.x0, M.RIVER.x1], start: 1.5, snap: 0.1,
    value: function (x) { return M.riverSum(x); },
    min: { p: RM.x, value: RM.value, exact: RM.exact + " ≈ " + RM.approx, why: "P 在 A′B 上时，A′P + PB 正好是线段 A′B：两点之间，线段最短。" },
    view: [-1.5, 9.5, -3.7, 3.7], ariaLabel: "河岸 l、村庄 A 和 B、取水点 P", label: "P", labelPos: "s",
    ariaName: "可拖动的点 P，沿河岸 l 移动",
    aria: function (x) { return "P 在 l 上，x = " + fx2(x) + "，PA + PB = " + fx2(M.riverSum(x)); },
    read: function (v) { return "PA + PB ≈ " + fx2(v); },
    paintRead: readInto("ex-river-read"),
    draw: function (b, st) {
      var A = M.RIVER.A, B = M.RIVER.B, A1 = RM.A1;
      b.segment(M.RIVER.l[0], M.RIVER.l[1], { color: "ink", width: 2, cls: "ex-noptr" });
      b.text(M.RIVER.l[1], "l", { pos: "ne", cls: "ex-noptr" });
      var mir = [
        b.segment(A, A1, { color: "muted", dash: true, width: 1, cls: "ex-noptr" }),
        b.segment(A1, function () { return st.pt; }, { color: "coral", dash: true, width: 2, cls: "ex-noptr" }),
        b.segment(A1, B, { color: "purple", dash: true, width: 1.5, cls: "ex-noptr" }),
        b.point(A1, { r: 4, color: "coral", label: "A′", pos: "e", cls: "ex-noptr" })
      ];
      b.segment(A, function () { return st.pt; }, { color: "blue", width: 2.5, cls: "ex-noptr" });
      b.segment(function () { return st.pt; }, B, { color: "green", width: 2.5, cls: "ex-noptr" });
      b.point(A, { r: 5, color: "ink", label: "A", pos: "nw", cls: "ex-noptr" });
      b.point(B, { r: 5, color: "ink", label: "B", pos: "ne", cls: "ex-noptr" });
      st.mirror = mir;
      mir.forEach(function (h) { setShown(h, !!st.mirrorOn); });
    },
    onSync: function (st) { if (fnBoard) fnBoard.update(); },
    resizeMore: function () { if (fnBoard) fnBoard.resize(); },
    extra: function (o, st) { o.mirrorOn = !!st.mirrorOn; }
  });
  PANELS.river = river;

  /* ==================== mirror · 正方形里的对称 ==================== */
  var SM = M.squareMin(), SQ = M.SQUARE;
  var square = makeScene({
    key: "square", boardId: "ex-square-board", msgId: "ex-square-msg",
    seg: [SQ.A, SQ.C], range: [0, 1], start: 0.75, snap: 0.02, step: 0.05,
    value: function (s) { return M.squareSum(s); },
    min: { p: SM.s, value: SM.value, exact: SM.exact + " ≈ " + SM.approx, why: "P 在 DE 上时，PE + PD 正好是线段 DE：两点之间，线段最短。" },
    view: [-0.4, 4.4, -0.4, 4.4], ariaLabel: "正方形 ABCD、AB 的中点 E、对角线 AC 上的点 P", label: "P", labelPos: "nw",
    ariaName: "可拖动的点 P，沿对角线 AC 移动",
    aria: function (s, v) { return "P 在 AC 上，AP = " + fx2(s * 4 * Math.SQRT2) + "，PE + PB = " + fx2(v); },
    read: function (v) { return "PE + PB ≈ " + fx2(v); },
    paintRead: readInto("ex-square-read"),
    draw: function (b, st) {
      b.polygon([SQ.A, SQ.B, SQ.C, SQ.D], { fill: false, color: "ink", width: 2, cls: "ex-noptr" });
      b.segment(SQ.A, SQ.C, { color: "muted", dash: true, width: 1, cls: "ex-noptr" });
      var mir = [
        b.segment(function () { return st.pt; }, SQ.D, { color: "coral", dash: true, width: 2, cls: "ex-noptr" }),
        b.segment(SQ.D, SQ.E, { color: "purple", dash: true, width: 1.5, cls: "ex-noptr" })
      ];
      b.segment(function () { return st.pt; }, SQ.E, { color: "blue", width: 2.5, cls: "ex-noptr" });
      b.segment(function () { return st.pt; }, SQ.B, { color: "green", width: 2.5, cls: "ex-noptr" });
      b.text(SQ.A, "A", { pos: "sw", cls: "ex-noptr" });
      b.text(SQ.B, "B", { pos: "se", cls: "ex-noptr" });
      b.text(SQ.C, "C", { pos: "ne", cls: "ex-noptr" });
      var dLab = b.text(SQ.D, "D", { pos: "nw", cls: "ex-noptr" });
      b.point(SQ.E, { r: 5, color: "ink", label: "E", pos: "s", cls: "ex-noptr" });
      mir.push(b.point(SQ.D, { r: 5, color: "coral", cls: "ex-noptr" }));
      st.mirror = mir; st.dLab = dLab;
      mir.forEach(function (h) { setShown(h, !!st.mirrorOn); });
    },
    extra: function (o, st) { o.mirrorOn = !!st.mirrorOn; }
  });
  PANELS.square = square;

  // 「作对称点」：切换对称点和虚线的显示，下面写一句为什么
  Array.prototype.forEach.call(document.querySelectorAll("[data-ex-mirror]"), function (btn) {
    var sk = btn.getAttribute("data-ex-mirror"), T = PANELS[sk], note = $("ex-" + sk + "-note");
    btn.addEventListener("click", function () {
      var on = !T.st.mirrorOn;
      T.st.mirrorOn = on;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      (T.st.mirror || []).forEach(function (h) { setShown(h, on); });
      if (T.st.dLab) setHot(T.st.dLab, on);
      if (note) note.hidden = !on;
      var bd = T.board(); if (bd) bd.update();
    });
  });

  /* ==================== perp · 点到直线 ==================== */
  var PM = M.perpMin();
  var point = makeScene({
    key: "point", boardId: "ex-point-board", msgId: "ex-point-msg",
    seg: M.PERP.l, range: [M.PERP.x0, M.PERP.x1], start: 4.5, snap: 0.1,
    value: function (x) { return M.perpDist(x); },
    min: { p: PM.x, value: PM.value, exact: PM.exact, why: "AP ⊥ l 时最短：垂线段最短。" },
    view: [-1.5, 6.5, -0.8, 3.7], ariaLabel: "直线 l、直线外一点 A、l 上的点 P", label: "P", labelPos: "s",
    ariaName: "可拖动的点 P，沿直线 l 移动",
    aria: function (x, v) { return "P 在 l 上，x = " + fx2(x) + "，AP = " + fx2(v); },
    read: function (v) { return "AP ≈ " + fx2(v); },
    paintRead: readInto("ex-point-read"),
    draw: function (b, st) {
      var A = M.PERP.A;
      b.segment(M.PERP.l[0], M.PERP.l[1], { color: "ink", width: 2, cls: "ex-noptr" });
      b.text(M.PERP.l[1], "l", { pos: "ne", cls: "ex-noptr" });
      b.segment(A, function () { return st.pt; }, { color: "blue", width: 2.5, cls: "ex-noptr" });
      st.rmark = mark(b, function () { return M.rightMark(st.pt, A, [st.pt[0] + 1, 0], 0.35); }, { color: "coral", width: 1.5, cls: "ex-noptr" });
      b.point(A, { r: 5, color: "ink", label: "A", pos: "n", cls: "ex-noptr" });
      setShown(st.rmark, false);
    },
    onSync: function (st) {
      var on = Math.abs(st.p - PM.x) < 1e-9;
      if (on !== st.perpOn) { st.perpOn = on; setShown(st.rmark, on); }
    },
    extra: function (o, st) { o.rightAngle = !!st.perpOn; }
  });
  PANELS.point = point;

  /* ==================== perp · 矩形的对角线 ==================== */
  var RCM = M.rectMin(), RC = M.RECT;
  var rectEF = textOf($("ex-rect-ef")), rectCP = textOf($("ex-rect-cp"));
  var rect = makeScene({
    key: "rect", boardId: "ex-rect-board", msgId: "ex-rect-msg",
    seg: [RC.A, RC.B], range: [0, 1], start: 0.7, snap: 0.012, step: 0.1,
    value: function (s) { return M.rectEF(s).EF; },
    min: { p: RCM.s, value: RCM.value, exact: RCM.exact, why: "CP ⊥ AB 时 CP 最短，EF = CP 也最短。" },
    view: [-0.8, 8.8, -0.8, 6.8], ariaLabel: "直角三角形 ABC、斜边上的点 P、矩形 PECF", label: "P", labelPos: "ne",
    ariaName: "可拖动的点 P，沿斜边 AB 移动",
    aria: function (s) { var r = M.rectEF(s); return "P 在 AB 上，EF = " + fx2(r.EF) + "，CP = " + fx2(r.CP); },
    read: function (v, st) { var r = M.rectEF(st.p); return "EF ≈ " + fx2(r.EF) + "|CP ≈ " + fx2(r.CP); },
    paintRead: function (line) { var a = line.split("|"); setText(rectEF, a[0]); setText(rectCP, a[1]); },
    draw: function (b, st) {
      function R() { return M.rectEF(st.p); }
      b.polygon(function () { var r = R(); return [r.P, r.E, RC.C, r.F]; }, { fill: true, color: "sun", cls: "ex-noptr ex-fillonly" });
      b.polygon([RC.C, RC.A, RC.B], { fill: false, color: "ink", width: 2, cls: "ex-noptr" });
      b.segment(function () { return st.pt; }, function () { return R().E; }, { color: "muted", width: 1.5, cls: "ex-noptr" });
      b.segment(function () { return st.pt; }, function () { return R().F; }, { color: "muted", width: 1.5, cls: "ex-noptr" });
      b.segment(function () { return R().E; }, function () { return R().F; }, { color: "coral", width: 2.5, cls: "ex-noptr" });
      b.segment(RC.C, function () { return st.pt; }, { color: "blue", width: 2.5, cls: "ex-noptr" });
      b.text(RC.C, "C", { pos: "sw", cls: "ex-noptr" });
      b.text(RC.A, "A", { pos: "nw", cls: "ex-noptr" });
      b.text(RC.B, "B", { pos: "se", cls: "ex-noptr" });
      b.text(function () { return R().E; }, "E", { pos: "w", cls: "ex-noptr" });
      b.text(function () { return R().F; }, "F", { pos: "s", cls: "ex-noptr" });
    },
    extra: function (o, st) { var r = M.rectEF(st.p); o.EF = r.EF; o.CP = r.CP; o.readEF = rectEF.nodeValue; o.readCP = rectCP.nodeValue; }
  });
  PANELS.rect = rect;

  /* ==================== circle · 正方形里的直角（预测关卡 m3-circle） ==================== */
  var RTM = M.rightMin(), RT = M.RIGHT;
  var TRAIL_STEP = 0.1;
  var rightBtnCircle = document.querySelector('[data-ex-circle="right"]'), rightBtnCO = document.querySelector("[data-ex-co]");
  var rightHint = $("ex-right-hint");
  var circlePanel = $("ex-circle");
  var gate = { api: null, stage: "", pct: -1, doneSent: false };
  var right = makeScene({
    key: "right", boardId: "ex-right-board", msgId: "ex-right-msg",
    seg: [RT.D, RT.C], range: [0, 4], start: 0, snap: 0.1,
    value: function (t) { return M.rightP(t).CP; },
    min: { p: RTM.t, value: RTM.value, exact: RTM.exact + " ≈ " + RTM.approx, why: "P 在 CO 上时离 C 最近：CP = CO − 半径。" },
    view: [-2.3, 4.6, -0.5, 4.5], ariaLabel: "正方形 ABCD、DC 上的点 E、CB 上的点 F、AE 与 DF 的交点 P", label: "E", labelPos: "s",
    ariaName: "可拖动的点 E，沿 DC 移动", color: "purple",
    aria: function (t, v) { return "E 在 DC 上，DE = " + fx2(t) + "，CP = " + fx2(v); },
    read: function (v) { return "CP ≈ " + fx2(v); },
    paintRead: readInto("ex-right-read"),
    draw: function (b, st) {
      function R() { return M.rightP(st.p); }
      b.polygon([RT.A, RT.B, RT.C, RT.D], { fill: false, color: "ink", width: 2, cls: "ex-noptr" });
      st.circ = b.circle(RT.O, RT.r, { color: "purple", dash: true, width: 1.5, cls: "ex-noptr" });
      st.oPt = b.point(RT.O, { r: 4, color: "purple", label: "O", pos: "w", cls: "ex-noptr" });
      st.co = b.segment(RT.C, RT.O, { color: "coral", width: 2, cls: "ex-noptr" });
      b.segment(RT.A, function () { return R().E; }, { color: "blue", width: 2, cls: "ex-noptr" });
      b.segment(RT.D, function () { return R().F; }, { color: "green", width: 2, cls: "ex-noptr" });
      b.segment(RT.C, function () { return R().P; }, { color: "muted", dash: true, width: 1.5, cls: "ex-noptr" });
      st.rmark = mark(b, function () { var r = R(); return M.rightMark(r.P, RT.A, r.F, 0.28); }, { color: "coral", width: 1.5, cls: "ex-noptr" });
      // 轨迹小点：t = 0, 0.1, …, 4 各一个，走过的那一段才显示
      st.trail = [];
      var n = Math.round(4 / TRAIL_STEP);
      for (var i = 0; i <= n; i++) {
        var t = i * TRAIL_STEP, d = b.point(M.rightP(t).P, { r: 2.5, color: "purple", cls: "ex-noptr" });
        d.t = t; d.on = true;
        st.trail.push(d);
      }
      b.text(RT.A, "A", { pos: "nw", cls: "ex-noptr" });
      b.text(RT.B, "B", { pos: "ne", cls: "ex-noptr" });
      b.text(RT.C, "C", { pos: "se", cls: "ex-noptr" });
      b.text(RT.D, "D", { pos: "sw", cls: "ex-noptr" });
      b.point(function () { return R().F; }, { r: 4.5, color: "green", label: "F", pos: "e", cls: "ex-noptr" });
      b.point(function () { return R().P; }, { r: 5, color: "blue", label: "P", pos: "n", cls: "ex-noptr" });
      setShown(st.circ, !!st.circleOn); setShown(st.oPt, !!st.circleOn); setShown(st.co, !!st.coOn);
      paintTrail(st);
    },
    onSync: function (st) {
      paintTrail(st);
      var cov = (st.maxP - st.minP) / 4;
      if (rightBtnCircle) rightBtnCircle.disabled = st.locked || cov < CIRCLE_OPEN;
      // 预测关卡的进度：E 拖过的范围占 DC 的多少（到 80% 算完成）
      if (gate.api && !gate.doneSent) {
        var pr = clamp(cov / GATE_COVER, 0, 1), pct = Math.round(pr * 100);
        if (pct !== gate.pct) { gate.pct = pct; gate.api.onProgress(pr); }
        if (cov >= GATE_COVER - 1e-9) { gate.doneSent = true; gate.api.done(); }
      }
      if (!gate.api && cov >= GATE_COVER - 1e-9 && gate.free) { GATE.done = true; checkTasks(); }
    },
    extra: function (o, st) {
      o.t = st.p; var r = M.rightP(st.p); o.P = r.P; o.E = r.E; o.F = r.F; o.CP = r.CP;
      o.trail = st.trail.filter(function (d) { return d.on; }).map(function (d) { return M.rightP(d.t).P; });
      o.circleOn = !!st.circleOn; o.coOn = !!st.coOn; o.cover = (st.maxP - st.minP) / 4;
      o.circleBtn = rightBtnCircle ? !rightBtnCircle.disabled : false;
      o.gateDone = GATE.done; o.stage = gate.stage || null; o.gateSent = gate.doneSent;
      o.poe = circlePanel ? circlePanel.getAttribute("data-poe") : null;
    }
  });
  PANELS.right = right;
  function paintTrail(st) {
    if (!st.trail) return;
    for (var i = 0; i < st.trail.length; i++) {
      var d = st.trail[i], on = d.t >= st.minP - 1e-9 && d.t <= st.maxP + 1e-9;
      if (on !== d.on) { d.on = on; setShown(d, on); }
    }
  }
  if (rightBtnCircle) rightBtnCircle.addEventListener("click", function () {
    var st = right.st, on = !st.circleOn;
    st.circleOn = on;
    rightBtnCircle.setAttribute("aria-pressed", on ? "true" : "false");
    setShown(st.circ, on); setShown(st.oPt, on);
    $("ex-right-note").hidden = !on;
    if (rightBtnCO) rightBtnCO.disabled = !on;
    if (!on && st.coOn) { st.coOn = false; setShown(st.co, false); $("ex-right-co").hidden = true; if (rightBtnCO) rightBtnCO.setAttribute("aria-pressed", "false"); }
  });
  if (rightBtnCO) rightBtnCO.addEventListener("click", function () {
    var st = right.st, on = !st.coOn;
    st.coOn = on;
    rightBtnCO.setAttribute("aria-pressed", on ? "true" : "false");
    setShown(st.co, on);
    $("ex-right-co").hidden = !on;
  });

  /* ==================== circle · 折叠 ==================== */
  var FM = M.foldMin(), FD = M.FOLD;
  var FOLD_STEP = 0.25;
  var fold = makeScene({
    key: "fold", boardId: "ex-fold-board", msgId: "ex-fold-msg",
    seg: [[FD.f0, 0], [FD.f1, 0]], range: [FD.f0, FD.f1], start: 3, snap: 0.15, step: 0.1,
    value: function (f) { return M.foldA(f).A1C; },
    min: { p: FM.f, value: FM.value, exact: FM.exact, why: "A′ 落在线段 EC 上时离 C 最近：A′C = EC − EA′ = 13 − 5。" },
    view: [-1.2, 12.8, -1.2, 10.8], ariaLabel: "矩形 ABCD、AB 的中点 E、AD 上的点 F、折叠后的 A′", label: "F", labelPos: "s",
    ariaName: "可拖动的点 F，沿 AD 移动", color: "purple",
    aria: function (f, v) { return "F 在 AD 上，AF = " + fx2(f) + "，A′C = " + fx2(v); },
    read: function (v) { return "A′C ≈ " + fx2(v); },
    paintRead: readInto("ex-fold-read"),
    draw: function (b, st) {
      function R() { return M.foldA(st.p); }
      b.polygon([FD.A, FD.B, FD.C, FD.D], { fill: false, color: "ink", width: 2, cls: "ex-noptr" });
      st.circ = b.circle(FD.E, 5, { color: "purple", dash: true, width: 1.5, cls: "ex-noptr" });
      b.polygon(function () { var r = R(); return [FD.E, r.F, r.A1]; }, { fill: true, color: "sun", width: 1.5, cls: "ex-noptr ex-tri" });
      b.segment(FD.E, function () { return R().F; }, { color: "ink", dash: true, width: 2, cls: "ex-noptr" });
      b.segment(function () { return R().A1; }, FD.C, { color: "blue", width: 2.5, cls: "ex-noptr" });
      st.trail = [];
      var n = Math.round((FD.f1 - FD.f0) / FOLD_STEP);
      for (var i = 0; i <= n; i++) {
        var f = FD.f0 + i * FOLD_STEP, d = b.point(M.foldA(f).A1, { r: 2.5, color: "purple", cls: "ex-noptr" });
        d.t = f; d.on = true;
        st.trail.push(d);
      }
      b.text(FD.A, "A", { pos: "sw", cls: "ex-noptr" });
      b.text(FD.B, "B", { pos: "nw", cls: "ex-noptr" });
      b.text(FD.C, "C", { pos: "ne", cls: "ex-noptr" });
      b.text(FD.D, "D", { pos: "se", cls: "ex-noptr" });
      b.point(FD.E, { r: 5, color: "ink", label: "E", pos: "w", cls: "ex-noptr" });
      b.point(function () { return R().A1; }, { r: 5, color: "blue", label: "A′", pos: "n", cls: "ex-noptr" });
      setShown(st.circ, !!st.circleOn);
      paintTrail(st);
    },
    onSync: function (st) { paintTrail(st); },
    extra: function (o, st) {
      var r = M.foldA(st.p); o.f = st.p; o.A1 = r.A1; o.EA1 = r.EA1; o.A1C = r.A1C; o.circleOn = !!st.circleOn;
      o.trail = st.trail.filter(function (d) { return d.on; }).map(function (d) { return M.foldA(d.t).A1; });
    }
  });
  PANELS.fold = fold;
  var foldBtn = document.querySelector('[data-ex-circle="fold"]');
  if (foldBtn) foldBtn.addEventListener("click", function () {
    var st = fold.st, on = !st.circleOn;
    st.circleOn = on;
    foldBtn.setAttribute("aria-pressed", on ? "true" : "false");
    setShown(st.circ, on);
    $("ex-fold-note").hidden = !on;
  });

  /* ==================== 建画板 ==================== */
  ["river", "square", "point", "rect", "right", "fold"].forEach(function (k) { PANELS[k].build(); });
  // 河边取水的函数板：横轴 x，纵轴 PA + PB，当前点跟着动
  fnBoard = S.board($("ex-river-fn"), {
    view: [-1, 9, 6.5, 13], aspect: "fill", height: "auto", maxHeight: "34vh",
    axes: { x: "x", y: "PA + PB", xt: [0, 2, 4, 6, 8], yt: [8, 10, 12] }, grid: true, pad: 24, ariaLabel: "PA + PB 随 x 变化的图象"
  });
  fnBoard.fn(function (x) { return M.riverSum(x); }, { domain: [-1, 9], color: "blue", width: 2.5, cls: "ex-noptr" });
  fnBoard.segment(function () { return [river.st.p, 6.5]; }, function () { return [river.st.p, river.st.v]; }, { dash: true, color: "muted", width: 1, cls: "ex-noptr" });
  fnBoard.point(function () { return [river.st.p, river.st.v]; }, { r: 6, color: "coral", cls: "ex-noptr" });

  /* ==================== 预测关卡（外部部件 m3-circle） ==================== */
  var rightStage = $("ex-right-stage");
  function gateLock() {
    right.lock();
    if (rightStage) rightStage.classList.add("ex-locked");
    if (rightBtnCircle) rightBtnCircle.disabled = true;
    if (rightBtnCO) rightBtnCO.disabled = true;
  }
  function gateUnlock() {
    right.unlock();
    if (rightStage) rightStage.classList.remove("ex-locked");
    right.set(right.st.p);
  }
  function gateReset() {
    // 重新预测：E 回到 D，走过的范围、轨迹、进度清零（done 可以再报一次），隐藏的圆和 CO 收起来
    var st = right.st;
    st.circleOn = false; st.coOn = false;
    setShown(st.circ, false); setShown(st.oPt, false); setShown(st.co, false);
    $("ex-right-note").hidden = true; $("ex-right-co").hidden = true;
    if (rightBtnCircle) rightBtnCircle.setAttribute("aria-pressed", "false");
    if (rightBtnCO) { rightBtnCO.setAttribute("aria-pressed", "false"); rightBtnCO.disabled = true; }
    gate.pct = -1; gate.doneSent = false;
    right.set(0);
    right.resetRange();
    right.set(0);
  }
  function gateResult() {
    var sq = [RT.A, RT.B, RT.C, RT.D];
    return {
      figure: {
        view: [-2.4, 4.4, -0.4, 4.4], aspect: "equal", axes: null,
        items: [
          { t: "polygon", pts: sq, fill: false, color: "muted" },
          { t: "circle", c: RT.O, r: RT.r, dash: true },
          { t: "polyline", pts: M.rightTrail(0.1), accent: true },
          { t: "text", at: RT.A, s: "A", pos: "nw" }, { t: "text", at: RT.D, s: "D", pos: "sw" },
          { t: "point", at: RT.O, label: "O", pos: "w" }
        ]
      },
      note: "P 的路线（实线）在以 AD 为直径的圆（虚线）上"
    };
  }
  // 情境 circle 的 data-poe：before = 还没提交过预测（卡片在 predict，或引擎还没挂上），after = 提交过（operate 及以后、free）。
  // before 时 .ex-after-poe（开头那句、「显示隐藏的圆」「连 CO」）整个不显示，免得题目还没答就看到「圆」；
  // 「重新预测」回到 before 时，折叠里已打开的隐藏的圆也收起来（它的说明里有「圆」字）
  function setPoe(after) {
    if (!circlePanel) return;
    var v = after ? "after" : "before";
    if (circlePanel.getAttribute("data-poe") === v) return;
    circlePanel.setAttribute("data-poe", v);
    if (!after && fold.st.circleOn) {
      fold.st.circleOn = false;
      setShown(fold.st.circ, false);
      $("ex-fold-note").hidden = true;
      if (foldBtn) foldBtn.setAttribute("aria-pressed", "false");
    }
  }
  function setStage(s) {
    gate.stage = s || "";
    setPoe(gate.stage !== "" && gate.stage !== "predict");
    if (rightHint) rightHint.hidden = gate.stage !== "operate";
    if (gate.stage === "feedback" || gate.stage === "free") { GATE.done = true; checkTasks(); }
  }
  // 引擎加载题库要一会儿，这期间先锁着（拖动的结果不算数）；引擎没加载成功时放开
  var hasQ = !!(Q && typeof Q.registerExternal === "function" && typeof Q.mount === "function");
  if (hasQ) gateLock();
  function freeGate() { gate.api = null; gate.free = true; setPoe(true); gateUnlock(); right.set(right.st.p); }

  /* ==================== 初始标签页、深链 ==================== */
  paintTabs();
  var HASH = String(location.hash || "");
  var HASH_QID = /^#qz-(m-m3-[a-z0-9-]+)$/.test(HASH) ? HASH.slice(4) : "";
  function pickInitial() {
    var task = null;
    try { task = new URLSearchParams(location.search).get("task"); } catch (e) {
      var mm = /[?&]task=([a-z]+)/.exec(location.search || "");
      task = mm ? mm[1] : null;
    }
    if (task && show(task, false)) return;
    if (HASH_QID === QID_POE) { show("circle", false); showScene("right"); }
  }
  pickInitial();
  window.addEventListener("abs-auth-changed", function () { TASKS = loadTasks(); paintTabs(); });

  function scrollToQid(qid) {
    var t = $("qz-" + qid);
    if (t && t.scrollIntoView) { try { t.scrollIntoView({ block: "start" }); } catch (e) { t.scrollIntoView(true); } }
  }
  function fail(el, text) {
    if (!el) return;
    while (el.firstChild) el.removeChild(el.firstChild);
    var p = document.createElement("p");
    p.className = "ex-load";
    p.appendChild(document.createTextNode(text));
    el.appendChild(p);
  }

  var gateP = Promise.resolve(null);
  var ansHost = $("qz-circle-ans"), promptHost = $("qz-circle-prompt");
  if (hasQ) {
    Q.registerExternal(WIDGET_ID, {
      cover: rightStage,
      bind: function (a) {
        gate.api = a; gate.free = false;
        return { lock: gateLock, unlock: gateUnlock, reset: gateReset, result: gateResult };
      }
    });
    gateP = Promise.resolve().then(function () {
      return Q.mount(ansHost, { items: [QID_POE], mode: "poe", promptHost: promptHost });
    }).then(function (ctrl) {
      var card = ctrl && ctrl.cards && ctrl.cards[0];
      if (!card || !gate.api) { freeGate(); return ctrl || null; }
      var el = card.el;
      setStage(typeof card.stage === "function" ? card.stage() : el && el.getAttribute("data-stage"));
      if (el && typeof MutationObserver === "function") {
        new MutationObserver(function () { setStage(el.getAttribute("data-stage")); }).observe(el, { attributes: true, attributeFilter: ["data-stage"] });
      }
      if (HASH_QID === QID_POE) scrollToQid(QID_POE);
      return ctrl;
    }).catch(function (e) {
      if (window.console && console.warn) console.warn("预测关卡加载失败", e);
      freeGate();
      return null;
    });
  } else {
    freeGate();
  }

  // 练一练：默认收起，第一次展开时才 mount
  var practice = $("ex-practice"), more = $("ex-more"), moreP = null;
  function ensureMore() {
    if (moreP) return moreP;
    if (!Q || typeof Q.mount !== "function" || typeof Q.load !== "function") {
      fail(more, "题目没有加载成功，请检查网络后刷新页面。");
      moreP = Promise.resolve(null);
      return moreP;
    }
    moreP = Q.load().then(function (bank) {
      var ids = bank.items.filter(function (it) { return it.module === "m3" && it.retest === true; }).map(function (it) { return it.id; });
      return Q.mount(more, { items: ids, mode: "practice" });
    }).catch(function (e) {
      if (window.console && console.warn) console.warn("练一练加载失败", e);
      fail(more, "题目没有加载成功，请检查网络后刷新页面。");
      return null;
    });
    return moreP;
  }
  if (practice) practice.addEventListener("toggle", function () { if (practice.open) ensureMore(); });
  function openMore() {
    if (practice && !practice.open) practice.open = true;
    return ensureMore();
  }
  if (HASH_QID && HASH_QID !== QID_POE) openMore().then(function () { scrollToQid(HASH_QID); });

  /* ==================== 测试钩子（只给端到端测试用） ==================== */
  // set(小场景, 参数)：把可拖动的点放到参数对应的位置（river、point 是 x；square、rect 是 s；right 是 t = DE；fold 是 f = AF），
  // 和拖动结束一样同步读数、轨迹、预测关卡的进度。参数离最优位置很近时同样吸到最优位置
  window.__extr = {
    tab: function () { return CUR; },
    show: function (key) { return show(key, false); },
    scene: function (tab) { return CUR_SCENE[tab || CUR]; },
    pick: function (sk) { var t = TAB_OF[sk]; if (!t) return false; show(t, false); return showScene(sk); },
    get: function (sk) { var T = PANELS[sk || CUR_SCENE[CUR]]; return T ? T.get() : null; },
    set: function (sk, v) { var T = PANELS[sk]; return T ? T.set(+v) : null; },
    here: function (sk) { var T = PANELS[sk]; return T && !T.st.locked ? T.here() : null; },
    board: function (sk) { var T = PANELS[sk || CUR_SCENE[CUR]]; return T ? T.board() : null; },
    fnBoard: function () { return fnBoard; },
    handle: function (sk) { var T = PANELS[sk || CUR_SCENE[CUR]]; return T ? T.handle() : null; },
    found: function () { var o = {}; Object.keys(FOUND).forEach(function (k) { o[k] = FOUND[k]; }); return o; },
    tasks: function () { return { mirror: !!TASKS.mirror, perp: !!TASKS.perp, circle: !!TASKS.circle }; },
    gate: function () { return gateP; },
    more: function () { return openMore(); }
  };
})();
