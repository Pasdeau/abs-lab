/* ABS-LAB「气体制取装置」页面脚本（chemistry/gas-lab.html）
 *
 * 三个情境（标签页切换，一次只显示一个，每个是一个任务 data-task，进度键 chem_gas_tasks）：
 *   pick     选发生装置：五种药品 × 两张装置卡（A 固体加热型、B 固液常温型）；进阶里是 B 型装置的三种改法；
 *   collect  选收集方法：四种气体 × 三种方法（排水法、向上排空气法、向下排空气法），O₂、CO₂ 收满后可以「验满」；
 *   bottle   多功能瓶：瓶里装什么（空气 / 装满水 / 浓硫酸 / 澄清石灰水）× 通入什么气体，点长管或短管表示从这根管进；
 *            挂预测关卡 c-cg-poe（外部部件 cg-bottle）。
 * 判断全部由 js/gas-model.js（window.ABSChemGas）给出，和题库、单元测试用的是同一份函数。
 *
 * 为什么这样写：
 *   - 结构照溶解度页（chemistry/js/solubility.js）：标签页、?task=、#qz-<题目 id>、进度合并写入、外部部件、练一练。
 *   - 装置图是自己画的简化 SVG（试管、铁架台、酒精灯、锥形瓶、漏斗、集气瓶、水槽），不照搬课本或试卷插图；
 *     只在点按以后整块重画（不在拖动里），用字符串拼好交给 HTML 解析器（老 iOS 上 SVG 元素的 innerHTML 不可靠）。
 *   - 多功能瓶的两个管口是盖在图上的透明按钮（点击区 ≥ 44 × 44 px，键盘也能按），位置按图的坐标换成百分数。
 *   - 动画只用 CSS（气体占的地方从一头长出来、气泡往上冒）；「减少动画」时 CSS 把动画关掉，直接显示结果。
 *   - 界面上只出现初中课本的说法；比较密度用的相对分子质量只在模型里用。
 * 语法不超过 ES2019，与 shared/*.js 一样用 var + function。
 */
(function () {
  "use strict";

  var C = window.ABSChemGas;
  var Q = window.ABSLabQuiz;
  var KEYS = ["pick", "collect", "bottle"];
  var PROGRESS_KEY = "chem_gas_tasks";
  var WIDGET_ID = "cg-bottle";
  var QID_POE = "c-cg-poe";

  function $(id) { return document.getElementById(id); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function setMsg(el, text, kind) {
    if (!el) return;
    el.textContent = text || "";
    el.classList.toggle("is-ok", kind === "ok");
    el.classList.toggle("is-bad", kind === "bad");
  }
  function svgHtml(view, body, label, cls) {
    return '<svg class="gl-svg' + (cls ? " " + cls : "") + '" viewBox="' + view + '" role="img" aria-label="' + esc(label) +
      '" xmlns="http://www.w3.org/2000/svg" focusable="false">' + body + "</svg>";
  }
  function f2(v) { return String(Math.round(v * 100) / 100); }
  function pts(list) { return list.map(function (p) { return f2(p[0]) + "," + f2(p[1]); }).join(" "); }

  /* ==================== 任务进度（chem_gas_tasks） ==================== */
  function loadTasks() {
    var out = { pick: false, collect: false, bottle: false };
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
      try { A.setProgress(PROGRESS_KEY, { pick: TASKS.pick, collect: TASKS.collect, bottle: TASKS.bottle }); } catch (e) { /* 存储不可用：本页照常显示完成 */ }
    }
    paintTabs();
  }

  /* ==================== 标签页 ==================== */
  var tabs = $$('.gl-tabs [role="tab"][data-tab]');
  var CUR = "pick";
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
  var HASH_QID = /^#qz-(c-cg-[a-z0-9-]+)$/.test(HASH) ? HASH.slice(4) : "";
  function pickInitialTab() {
    var task = null;
    try { task = new URLSearchParams(location.search).get("task"); } catch (e) {
      var mm = /[?&]task=([a-z]+)/.exec(location.search || "");
      task = mm ? mm[1] : null;
    }
    if (task && show(task, false)) return;
    if (HASH_QID === QID_POE) show("bottle", false);
  }

  if (!C || typeof C.bottle !== "function") {
    KEYS.forEach(function (k) {
      var w = $("gas-" + k + "-stage");
      if (w) {
        var p = document.createElement("p");
        p.className = "gl-load";
        p.appendChild(document.createTextNode("装置图没有加载成功，请刷新页面再试。"));
        w.parentNode.insertBefore(p, w);
        w.style.display = "none";
      }
    });
    paintTabs();
    pickInitialTab();
    return;
  }

  /* ==================== 装置图（自己画的简化 SVG） ==================== */
  // A 固体加热型：铁架台、试管（口略向下倾斜，口里一团棉花）、酒精灯、导管
  function drawHeat() {
    var b = "";
    b += '<rect class="g-base" x="8" y="110" width="66" height="6" rx="2"/>';
    b += '<line class="g-metal" x1="18" y1="110" x2="18" y2="12"/>';
    b += '<line class="g-metal" x1="18" y1="40" x2="62" y2="45"/>';
    b += '<line x1="46" y1="40" x2="128" y2="51" stroke="var(--ink)" stroke-width="15" stroke-linecap="round"/>';
    b += '<line x1="46" y1="40" x2="129" y2="51" stroke="var(--surface)" stroke-width="11" stroke-linecap="round"/>';
    b += '<circle class="g-solid" cx="51" cy="42" r="2.4"/><circle class="g-solid" cx="57" cy="43.5" r="2.4"/><circle class="g-solid" cx="54" cy="46" r="2.2"/>';
    b += '<circle class="g-cotton" cx="117" cy="49" r="4"/><circle class="g-cotton" cx="121" cy="51" r="3.4"/>';
    b += '<polyline class="g-thin" stroke-width="2.4" points="131,51 151,53 151,86"/>';
    b += '<path class="g-lamp" d="M40 112 L40 97 Q60 87 80 97 L80 112 Z"/>';
    b += '<rect class="g-lamp" x="56" y="85" width="8" height="6"/>';
    b += '<line class="g-thin" x1="60" y1="85" x2="60" y2="78"/>';
    b += '<path class="g-flame" d="M60 58 Q68 70 60 79 Q52 70 60 58 Z"/>';
    return svgHtml("0 0 160 120", b, "固体加热型装置：铁架台夹着试管，试管口略向下倾斜，下面是酒精灯");
  }
  // B 固液常温型：锥形瓶 + 长颈漏斗（或分液漏斗、多孔隔板和止水夹）+ 导管
  function drawLiquid(v) {
    var b = "";
    var level = v === "plate" ? 78 : 96;
    var lx = 58 + (112 - level) / 42 * 14, rx = 102 - (112 - level) / 42 * 14;
    b += '<path class="g-water" d="M59 111 L101 111 L' + f2(rx) + " " + level + " L" + f2(lx) + " " + level + ' Z"/>';
    b += '<line class="g-surf" x1="' + f2(lx) + '" y1="' + level + '" x2="' + f2(rx) + '" y2="' + level + '"/>';
    if (v === "plate") {
      b += '<line x1="62" y1="90" x2="98" y2="90" stroke="var(--ink)" stroke-width="3" stroke-dasharray="4 3"/>';
      b += '<rect class="g-solid" x="68" y="82" width="7" height="7" rx="1.5"/><rect class="g-solid" x="78" y="83" width="8" height="6" rx="1.5"/><rect class="g-solid" x="88" y="82" width="6" height="7" rx="1.5"/>';
    } else {
      b += '<circle class="g-solid" cx="72" cy="108" r="2.6"/><circle class="g-solid" cx="80" cy="109" r="2.6"/><circle class="g-solid" cx="88" cy="108" r="2.6"/>';
    }
    b += '<path class="g-glass" fill-opacity="0" d="M58 112 L102 112 L88 70 L88 50 L72 50 L72 70 Z"/>';
    b += '<rect class="g-stop" x="70" y="44" width="20" height="9" rx="2"/>';
    b += '<polyline class="g-thin" stroke-width="2.4" points="85,44 85,32 148,32 148,64"/>';
    if (v === "plate") b += '<rect x="114" y="27" width="8" height="10" rx="2" fill="var(--muted)"/>';
    if (v === "sep") {
      b += '<ellipse class="g-glass" cx="76" cy="16" rx="10" ry="11"/>';
      b += '<rect class="g-stop" x="73" y="2" width="6" height="5"/>';
      b += '<line class="g-thin" stroke-width="2.4" x1="76" y1="27" x2="76" y2="66"/>';
      b += '<line class="g-metal" x1="69" y1="33" x2="83" y2="33"/>';
    } else {
      b += '<path class="g-glass" d="M62 8 L90 8 L78 26 L74 26 Z"/>';
      b += '<line class="g-thin" stroke-width="2.4" x1="76" y1="26" x2="76" y2="' + (v === "plate" ? 96 : 104) + '"/>';
    }
    var name = v === "sep" ? "分液漏斗" : v === "plate" ? "长颈漏斗、多孔隔板和止水夹" : "长颈漏斗";
    return svgHtml("0 0 160 120", b, "固液常温型装置：锥形瓶、" + name + "、导管");
  }
  // 收集方法：water 排水法（水槽 + 倒立的集气瓶）、up 向上排空气法（瓶口向上）、down 向下排空气法（瓶口向下）。
  // o：{ fill: "ok"|"none"|"dissolve"|"escape", gas: "O₂", verify: null|"glow"|"out" }
  function drawCollect(method, o) {
    o = o || {};
    var b = "", label = C.METHOD_NAME[method];
    if (method === "water") {
      b += '<rect class="g-water" x="9" y="60" width="102" height="31"/>';
      b += '<rect class="g-water" x="47" y="19" width="30" height="41"/>';
      if (o.fill === "ok") {
        b += '<rect class="g-gas gl-grow from-top" x="47" y="19" width="30" height="50"/>';
      }
      b += '<line class="g-surf" x1="9" y1="60" x2="46" y2="60"/><line class="g-surf" x1="78" y1="60" x2="111" y2="60"/>';
      b += '<path class="g-ln" d="M8 50 L8 92 L112 92 L112 50"/>';
      b += '<path class="g-ln" d="M46 80 L46 24 Q46 18 52 18 L72 18 Q78 18 78 24 L78 80"/>';
      b += '<polyline class="g-thin" stroke-width="2.4" points="2,34 26,34 26,87 58,87 58,74"/>';
      if (o.fill === "ok" || o.fill === "dissolve") b += bubbles([[58, 70], [60, 64], [57, 58]], o.fill === "dissolve");
    } else if (method === "up") {
      if (o.fill === "ok") b += '<rect class="g-gas gl-grow from-bottom" x="41" y="30" width="38" height="61"/>';
      b += '<path class="g-ln" d="M40 24 L40 88 Q40 92 44 92 L76 92 Q80 92 80 88 L80 24"/>';
      b += '<line x1="36" y1="21" x2="56" y2="21" stroke="var(--muted)" stroke-width="3" stroke-linecap="round"/>';
      b += '<polyline class="g-thin" stroke-width="2.4" points="118,6 66,6 66,86"/>';
      if (o.fill === "ok" && !o.verify) b += arrowSvg([[50, 22], [50, 2]], "out") + textSvg(28, 12, "空气", "out");
      if (o.fill === "escape") b += arrowSvg([[52, 30], [52, 2]], "bad") + textSvg(26, 40, o.gas + " 跑掉了", "bad");
      if (o.verify) b += stick(o.verify, 24);
    } else {
      if (o.fill === "ok") b += '<rect class="g-gas gl-grow from-top" x="41" y="25" width="38" height="56"/>';
      b += '<path class="g-ln" d="M40 92 L40 28 Q40 24 44 24 L76 24 Q80 24 80 28 L80 92"/>';
      b += '<polyline class="g-thin" stroke-width="2.4" points="118,98 66,98 66,30"/>';
      if (o.fill === "ok") b += arrowSvg([[50, 84], [50, 99]], "out") + textSvg(26, 90, "空气", "out");
      if (o.fill === "escape") b += arrowSvg([[52, 80], [52, 99]], "bad") + textSvg(24, 70, o.gas + " 沉出去", "bad");
    }
    return svgHtml("0 0 120 100", b, label + "示意图", o.cls);
  }
  // 验满：木条横放在瓶口（不伸进瓶内）。glow 复燃（氧气），out 熄灭（二氧化碳）
  function stick(kind, mouthY) {
    var y = mouthY - 5, s = "";
    s += '<line class="g-stick" x1="4" y1="' + (y - 10) + '" x2="54" y2="' + y + '"/>';
    if (kind === "glow") s += '<path class="g-flame gl-fade" d="M58 ' + (y - 12) + " Q64 " + (y - 3) + " 58 " + (y + 3) + " Q52 " + (y - 3) + " 58 " + (y - 12) + ' Z"/>';
    else s += '<path class="g-smoke gl-fade" d="M56 ' + (y - 2) + " q-4 -6 0 -10 q4 -5 0 -10" + '"/>';
    return s;
  }
  function bubbles(list, fade) {
    return list.map(function (p, i) {
      return '<circle class="g-bub gl-rise d' + (i % 4) + '" cx="' + p[0] + '" cy="' + p[1] + '" r="3"' + (fade ? ' opacity="0.7"' : "") + "/>";
    }).join("");
  }
  function arrowSvg(ab, kind) {
    var a = ab[0], c = ab[1], dx = c[0] - a[0], dy = c[1] - a[1], L = Math.sqrt(dx * dx + dy * dy) || 1;
    var ux = dx / L, uy = dy / L, h = 7, w = 4.5;
    var h1 = [c[0] - ux * h - uy * w, c[1] - uy * h + ux * w], h2 = [c[0] - ux * h + uy * w, c[1] - uy * h - ux * w];
    var cls = "g-arrow g-" + (kind === "in" ? "in" : kind === "bad" ? "bad" : "out");
    return '<polyline class="' + cls + ' gl-fade" points="' + pts([a, c]) + '"/><polyline class="' + cls + ' gl-fade" points="' + pts([h1, c, h2]) + '"/>';
  }
  function textSvg(x, y, s, kind) {
    return '<text class="g-tx g-tx-' + kind + ' gl-fade" x="' + f2(x) + '" y="' + f2(y) + '" text-anchor="middle">' + esc(s) + "</text>";
  }

  /* ==================== 情境 pick：选发生装置 ==================== */
  var pick = (function () {
    var host = $("gas-reagents"), info = $("gas-reagent-info"), msg = $("gas-pick-msg"), taskEl = $("gas-pick-task");
    var vmsg = $("gas-variant-msg");
    var cards = { heat: $("gas-card-heat"), liquid: $("gas-card-liquid") };
    var vcards = { long: $("gas-var-long"), sep: $("gas-var-sep"), plate: $("gas-var-plate") };
    var st = { reagent: "kmno4", gen: null, ok: null, solved: {}, variant: null, vres: null, attempts: 0 };
    var btns = {};
    C.REAGENT_IDS.forEach(function (id) {
      var r = C.REAGENTS[id];
      var b = document.createElement("button");
      b.type = "button";
      b.className = "gl-opt";
      b.setAttribute("data-gas-reagent", id);
      b.setAttribute("aria-pressed", "false");
      b.innerHTML = esc(r.name) + "<small>" + esc(r.state) + " · " + esc(r.cond) + "</small>";
      b.addEventListener("click", function () { setReagent(id); });
      host.appendChild(b);
      btns[id] = b;
    });
    cards.heat.innerHTML = drawHeat() + "A 固体加热型";
    cards.liquid.innerHTML = drawLiquid("long") + "B 固液常温型";
    var vname = { long: "长颈漏斗", sep: "分液漏斗", plate: "多孔隔板和止水夹" };
    Object.keys(vcards).forEach(function (v) {
      vcards[v].innerHTML = drawLiquid(v) + vname[v];
      vcards[v].addEventListener("click", function () { setVariant(v); });
    });
    cards.heat.addEventListener("click", function () { choose("heat"); });
    cards.liquid.addEventListener("click", function () { choose("liquid"); });

    function setReagent(id) {
      st.reagent = id; st.gen = null; st.ok = null;
      setMsg(msg, "");
      if (st.variant) setVariant(st.variant); // 换了药品：进阶里的改法按新药品重新判断
      paint();
    }
    function choose(gen) {
      var res = C.checkGenerator(st.reagent, gen);
      st.gen = gen; st.ok = res.ok; st.attempts++;
      setMsg(msg, res.text, res.ok ? "ok" : "bad");
      if (res.ok) st.solved[st.reagent] = true;
      paint();
      checkTask();
    }
    function setVariant(v) {
      st.variant = v;
      st.vres = C.variant(st.reagent, v);
      setMsg(vmsg, C.REAGENTS[st.reagent].name + "：" + st.vres.text, st.vres.ok ? "ok" : "bad");
      cards.liquid.innerHTML = drawLiquid(v) + "B 固液常温型";
      paint();
    }
    function nSolved() { return Object.keys(st.solved).length; }
    function checkTask() {
      if (nSolved() >= 4 && st.solved.kmno4 && st.solved.h2o2) markTask("pick");
    }
    function paint() {
      var r = C.REAGENTS[st.reagent];
      C.REAGENT_IDS.forEach(function (id) {
        btns[id].setAttribute("aria-pressed", id === st.reagent ? "true" : "false");
        btns[id].classList.toggle("is-solved", !!st.solved[id]);
      });
      info.innerHTML = "<b>" + esc(r.name) + "</b>：反应物状态 " + esc(r.state) + "，反应条件 " + esc(r.cond) + "，制得 " + esc(C.GASES[r.gas].f) + "。";
      Object.keys(cards).forEach(function (g) {
        if (st.gen === g) cards[g].setAttribute("data-res", st.ok ? "ok" : "bad");
        else cards[g].removeAttribute("data-res");
        cards[g].setAttribute("aria-pressed", st.gen === g ? "true" : "false");
      });
      Object.keys(vcards).forEach(function (v) {
        if (st.variant === v && st.vres) vcards[v].setAttribute("data-res", st.vres.ok ? "ok" : "bad");
        else vcards[v].removeAttribute("data-res");
        vcards[v].setAttribute("aria-pressed", st.variant === v ? "true" : "false");
      });
      taskEl.innerHTML = TASKS.pick
        ? "这个情境已经完成。"
        : "已选对 <b>" + nSolved() + "</b> / 5 种药品的发生装置（选对 4 种就完成，其中要有高锰酸钾和过氧化氢）。";
    }
    paint();
    return {
      paint: paint,
      get: function () {
        return { reagent: st.reagent, gen: st.gen, ok: st.ok, solved: Object.keys(st.solved).sort(), variant: st.variant,
          variantOk: st.vres ? st.vres.ok : null, variantControl: st.vres ? st.vres.control : null,
          msg: msg.textContent, variantMsg: vmsg.textContent, done: !!TASKS.pick };
      }
    };
  })();

  /* ==================== 情境 collect：选收集方法 ==================== */
  var collect = (function () {
    var host = $("gas-gases"), info = $("gas-gas-info"), scene = $("gas-collect-scene"), msg = $("gas-collect-msg");
    var vbtn = document.querySelector("[data-gas-verify]"), vmsg = $("gas-verify-msg"), taskEl = $("gas-collect-task");
    var cards = { water: $("gas-m-water"), up: $("gas-m-up"), down: $("gas-m-down") };
    var st = { gas: "O2", method: null, res: null, solved: {}, verified: null };
    var btns = {};
    C.GAS_IDS.forEach(function (id) {
      var g = C.GASES[id];
      var b = document.createElement("button");
      b.type = "button";
      b.className = "gl-opt";
      b.setAttribute("data-gas-gas", id);
      b.setAttribute("aria-pressed", "false");
      b.innerHTML = esc(g.f) + "<small>" + esc(g.name) + "</small>";
      b.addEventListener("click", function () { setGas(id); });
      host.appendChild(b);
      btns[id] = b;
    });
    Object.keys(cards).forEach(function (m) {
      cards[m].innerHTML = drawCollect(m, {}) + esc(C.METHOD_NAME[m]);
      cards[m].addEventListener("click", function () { choose(m); });
    });
    if (vbtn) vbtn.addEventListener("click", verify);

    function setGas(id) {
      st.gas = id; st.method = null; st.res = null; st.verified = null;
      scene.innerHTML = "";
      setMsg(msg, ""); setMsg(vmsg, "");
      paint();
    }
    function choose(m) {
      var res = C.collect(st.gas, m);
      st.method = m; st.res = res; st.verified = null;
      var g = C.GASES[st.gas];
      var fill = res.ok ? "ok" : res.code === "dissolve" ? "dissolve" : "escape";
      scene.innerHTML = drawCollect(m, { fill: fill, gas: g.f, cls: "gl-big" });
      var text = res.text;
      if (res.ok && m === "water") text += "瓶口有大气泡冒出时，说明已经收满。";
      setMsg(msg, text, res.ok ? "ok" : "bad");
      setMsg(vmsg, "");
      if (res.ok) st.solved[st.gas] = true;
      paint();
      if (C.GAS_IDS.every(function (x) { return st.solved[x]; })) markTask("collect");
    }
    function canVerify() { return !!(st.res && st.res.ok && st.method === "up" && C.GASES[st.gas].testOk); }
    function verify() {
      if (!canVerify()) return;
      var g = C.GASES[st.gas];
      st.verified = st.gas === "O2" ? "glow" : "out";
      scene.innerHTML = drawCollect(st.method, { fill: "ok", gas: g.f, verify: st.verified, cls: "gl-big" });
      setMsg(vmsg, g.test + "。" + g.testOk + "。", "ok");
    }
    function paint() {
      var g = C.GASES[st.gas];
      C.GAS_IDS.forEach(function (id) {
        btns[id].setAttribute("aria-pressed", id === st.gas ? "true" : "false");
        btns[id].classList.toggle("is-solved", !!st.solved[id]);
      });
      info.innerHTML = "<b>" + esc(g.name) + "（" + esc(g.f) + "）</b>：" + esc(g.sol) + "；密度" + esc(g.dens) + "。";
      Object.keys(cards).forEach(function (m) {
        if (st.method === m && st.res) cards[m].setAttribute("data-res", st.res.ok ? "ok" : "bad");
        else cards[m].removeAttribute("data-res");
        cards[m].setAttribute("aria-pressed", st.method === m ? "true" : "false");
      });
      if (vbtn) vbtn.hidden = !canVerify();
      var n = C.GAS_IDS.filter(function (x) { return st.solved[x]; }).length;
      taskEl.innerHTML = TASKS.collect ? "这个情境已经完成。" : "已选对 <b>" + n + "</b> / 4 种气体的收集方法。";
    }
    paint();
    return {
      paint: paint,
      get: function () {
        return { gas: st.gas, method: st.method, ok: st.res ? st.res.ok : null, code: st.res ? st.res.code : null,
          solved: C.GAS_IDS.filter(function (x) { return st.solved[x]; }), verified: st.verified, canVerify: canVerify(),
          msg: msg.textContent, verifyMsg: vmsg.textContent, done: !!TASKS.collect };
      }
    };
  })();

  /* ==================== 情境 bottle：多功能瓶（预测关卡 cg-bottle） ==================== */
  var bottle = (function () {
    var B = C.BOTTLE, K = 24, TOP = B.view[3];
    var stage = $("gas-bottle-stage"), panel = $("gas-bottle"), svgHost = $("gas-bottle-svg"), msg = $("gas-bottle-msg");
    var modeHost = $("gas-modes"), gasHost = $("gas-bgases");
    var tubes = { long: document.querySelector('[data-gas-tube="long"]'), short: document.querySelector('[data-gas-tube="short"]') };
    var checks = {};
    $$("#gas-bottle-checks [data-chk]").forEach(function (li) { checks[li.getAttribute("data-chk")] = li; });
    var st = {
      mode: "water", gas: "O2", inlet: null, res: null,
      // 预测关卡挂上之前先按锁定处理：引擎加载题库要一会儿，这期间的操作不算数。引擎没加载成功时放开（free）
      locked: !!(Q && typeof Q.registerExternal === "function"),
      api: null, stage: "", tried: { long: false, short: false }, pct: -1, gateDone: false,
      ok: { heavy: false, light: false, water: false, dry: false, lime: false }
    };
    var modeBtns = {}, gasBtns = {};
    C.MODE_IDS.forEach(function (m) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "gl-opt"; b.setAttribute("data-gas-mode", m); b.setAttribute("aria-pressed", "false");
      b.textContent = C.MODE_NAME[m];
      b.addEventListener("click", function () { if (!st.locked) { st.mode = m; clearRes(); paint(); } });
      modeHost.appendChild(b); modeBtns[m] = b;
    });
    C.GAS_IDS.forEach(function (id) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "gl-opt"; b.setAttribute("data-gas-bgas", id); b.setAttribute("aria-pressed", "false");
      b.innerHTML = esc(C.GASES[id].f) + "<small>" + esc(C.GASES[id].name) + "</small>";
      b.addEventListener("click", function () { if (!st.locked) { st.gas = id; clearRes(); paint(); } });
      gasHost.appendChild(b); gasBtns[id] = b;
    });
    Object.keys(tubes).forEach(function (k) {
      if (tubes[k]) tubes[k].addEventListener("click", function () { pushGas(k); });
    });

    function P(x, y) { return [x * K, (TOP - y) * K]; }
    function poly(list) { return pts(list.map(function (p) { return P(p[0], p[1]); })); }
    // 瓶身内部、高度 y0～y1 之间的多边形（肩部是斜线）
    function band(y0, y1) {
      var a = C.wallAt(y0), b = C.wallAt(y1), out = [[a[0], y0], [a[1], y0]];
      if (y0 < B.shoulder && y1 > B.shoulder) out.push([B.x1, B.shoulder]);
      out.push([b[1], y1], [b[0], y1]);
      if (y0 < B.shoulder && y1 > B.shoulder) out.push([B.x0, B.shoulder]);
      return out;
    }
    var AY = B.arrowY;
    function inArrow(t) { return t === "long" ? arrowSvg([P(0.2, AY), P(2.8, AY)], "in") : arrowSvg([P(9.8, AY), P(7.2, AY)], "in"); }
    function outArrow(t, kind) { return t === "long" ? arrowSvg([P(2.8, AY), P(0.2, AY)], kind) : arrowSvg([P(7.2, AY), P(9.8, AY)], kind); }
    function label(t, s, kind) { var x = t === "long" ? 1.5 : 8.5, p = P(x, AY + 0.35); return textSvg(p[0], p[1], s, kind); }
    function bubbleCol(x, y0, y1) {
      var out = [], n = 4;
      for (var i = 0; i < n; i++) { var p = P(x + (i % 2 ? 0.25 : -0.25), y0 + (y1 - y0) * i / n); out.push(p); }
      return bubbles(out, false);
    }

    function draw() {
      var liq = C.liquidOf(st.mode), r = st.res, g = C.GASES[st.gas], b = "", over = "", top = "";
      var level = liq ? liq.level : null;
      var liqCls = st.mode === "water" ? "g-water" : st.mode === "dry" ? "g-acid" : st.mode === "lime" ? "g-lime" : "";
      if (liq) b += '<polygon class="' + liqCls + (r && r.turbid ? " is-turbid" : "") + '" points="' + poly(C.liquidPts(level)) + '"/>';
      if (r) {
        var t = r.inlet, o = r.other;
        top += inArrow(t) + label(t, g.f + " 进", "in");
        if (r.code === "ok") {
          if (st.mode === "air") {
            over += C.heavier(st.gas)
              ? '<polygon class="g-gas gl-grow from-bottom" points="' + poly(band(B.bottom + 0.05, 6.2)) + '"/>'
              : '<polygon class="g-gas gl-grow from-top" points="' + poly(band(2.2, B.neckY)) + '"/>';
            top += outArrow(o, "out") + label(o, "空气出", "out");
          } else if (st.mode === "water") {
            over += '<polygon class="g-gas gl-grow from-top" points="' + poly(band(2.6, B.neckY)) + '"/>';
            top += outArrow(o, "out") + label(o, "水出", "out");
          } else {
            over += bubbleCol(B.longX, B.longEnd + 0.3, level - 0.2);
            top += outArrow(o, "out") + label(o, (st.mode === "dry" ? "干燥的 " : "") + g.f + " 出", "out");
          }
        } else if (r.code === "escape") {
          if (st.mode === "water") over += bubbleCol(B.longX, B.longEnd + 0.3, B.full - 0.3);
          top += outArrow(o, "bad") + label(o, g.f + " 跑掉", "bad");
        } else if (r.code === "pushout") {
          over += '<polygon class="g-gas gl-grow from-top" points="' + poly(band(1.8, level)) + '"/>';
          top += outArrow(o, "bad") + label(o, (st.mode === "dry" ? "浓硫酸" : "石灰水") + "被压出", "bad");
        } else if (r.code === "dissolve") {
          var ep = t === "long" ? [B.longX, B.longEnd] : [B.shortX, B.shortEnd];
          over += bubbles([P(ep[0], ep[1] - 0.2), P(ep[0] + 0.3, ep[1] - 0.6)], true);
        }
      }
      var s = "";
      s += b + over;
      s += '<polyline class="g-ln" stroke-width="2.6" points="' + poly(C.bodyPts()) + '"/>';
      s += '<polygon class="g-stop" points="' + poly(C.stopperPts()) + '"/>';
      s += '<polyline class="g-ln" stroke-width="3.2" points="' + poly(C.longTube()) + '"/>';
      s += '<polyline class="g-ln" stroke-width="3.2" points="' + poly(C.shortTube()) + '"/>';
      s += top;
      var lbl = "多功能瓶，瓶里" + (st.mode === "air" ? "是空气" : "装" + C.MODE_NAME[st.mode].replace("装满", "满")) + "：长管伸到接近瓶底，短管刚穿过瓶塞" +
        (r ? "；" + g.name + "从" + C.TUBE_NAME[r.inlet] + "进" : "");
      svgHost.innerHTML = svgHtml("0 0 " + f2(10 * K) + " " + f2(TOP * K), s, lbl);
    }

    function clearRes() { st.inlet = null; st.res = null; setMsg(msg, ""); }
    function pushGas(t) {
      if (st.locked) return;
      var r = C.bottle(st.mode, st.gas, t);
      st.inlet = t; st.res = r;
      setMsg(msg, r.text, r.ok ? "ok" : "bad");
      if (r.ok) {
        if (st.mode === "air") st.ok[C.heavier(st.gas) ? "heavy" : "light"] = true;
        else if (st.mode === "lime") { if (st.gas === "CO2") st.ok.lime = true; }   // 石灰水只认 CO₂：检验的就是它
        else st.ok[st.mode] = true;
      }
      // 预测关卡的进度：「装满水 + O₂」下长管、短管各试一次
      if (st.api && !st.gateDone && st.mode === "water" && st.gas === "O2") {
        st.tried[t] = true;
        var n = (st.tried.long ? 1 : 0) + (st.tried.short ? 1 : 0);
        if (n * 50 !== st.pct) { st.pct = n * 50; try { st.api.onProgress(n / 2); } catch (e) { /* 引擎没接 */ } }
        if (n === 2) { st.gateDone = true; try { st.api.done(); } catch (e) { /* 同上 */ } }
      }
      paint();
      checkTask();
    }
    function allOk() { return st.ok.heavy && st.ok.light && st.ok.water && st.ok.dry && st.ok.lime; }
    function checkTask() { if (st.gateDone && allOk()) markTask("bottle"); }

    function paint() {
      C.MODE_IDS.forEach(function (m) { modeBtns[m].setAttribute("aria-pressed", m === st.mode ? "true" : "false"); modeBtns[m].disabled = st.locked; });
      C.GAS_IDS.forEach(function (id) { gasBtns[id].setAttribute("aria-pressed", id === st.gas ? "true" : "false"); gasBtns[id].disabled = st.locked; });
      Object.keys(tubes).forEach(function (k) {
        if (!tubes[k]) return;
        tubes[k].disabled = st.locked;
        tubes[k].setAttribute("aria-pressed", st.inlet === k ? "true" : "false");
      });
      Object.keys(checks).forEach(function (k) { checks[k].classList.toggle("is-on", !!st.ok[k]); });
      stage.classList.toggle("gl-locked", st.locked);
      if (panel) panel.classList.toggle("gl-locked", st.locked);
      draw();
    }
    function toStart() {
      st.mode = "water"; st.gas = "O2"; st.tried = { long: false, short: false }; st.pct = -1;
      clearRes();
    }
    function result() {
      return { figure: C.resultFigure(), note: "装满水时：氧气从短管进，聚在上方，把水从长管压出去" };
    }
    paint();
    return {
      bind: function (a) {
        st.api = a;
        return {
          lock: function () { st.locked = true; paint(); },
          unlock: function () { st.locked = false; st.gateDone = false; toStart(); paint(); },
          reset: function () { st.gateDone = false; toStart(); paint(); },
          result: result
        };
      },
      bound: function () { return !!st.api; },
      setStage: function (s) {
        st.stage = s || "";
        if (st.stage === "feedback" || st.stage === "free") { st.gateDone = true; checkTask(); }
      },
      free: function () { st.api = null; st.locked = false; st.gateDone = true; paint(); checkTask(); },
      push: pushGas,
      get: function () {
        var r = st.res;
        return {
          mode: st.mode, gas: st.gas, inlet: st.inlet, ok: r ? r.ok : null, code: r ? r.code : null, turbid: r ? !!r.turbid : null,
          msg: msg.textContent, locked: st.locked, stage: st.stage || null, tried: { long: st.tried.long, short: st.tried.short },
          gateDone: st.gateDone, checks: { heavy: st.ok.heavy, light: st.ok.light, water: st.ok.water, dry: st.ok.dry, lime: st.ok.lime },
          done: !!TASKS.bottle
        };
      }
    };
  })();

  /* ==================== 初始标签页、深链 ==================== */
  paintTabs();
  pickInitialTab();
  window.addEventListener("abs-auth-changed", function () { TASKS = loadTasks(); paintTabs(); pick.paint(); collect.paint(); });
  var _mark = markTask;
  markTask = function (k) { _mark(k); pick.paint(); collect.paint(); };

  /* ==================== 预测关卡（外部部件 cg-bottle）、练一练 ==================== */
  function scrollToQid(qid) {
    var t = $("qz-" + qid);
    if (t && t.scrollIntoView) { try { t.scrollIntoView({ block: "start" }); } catch (e) { t.scrollIntoView(true); } }
  }
  function fail(el, text) {
    if (!el) return;
    while (el.firstChild) el.removeChild(el.firstChild);
    var p = document.createElement("p");
    p.className = "gl-load";
    p.appendChild(document.createTextNode(text));
    el.appendChild(p);
  }

  var gateP = Promise.resolve(null);
  var ansHost = $("qz-bottle-ans"), promptHost = $("qz-bottle-prompt");
  if (Q && typeof Q.registerExternal === "function" && typeof Q.mount === "function") {
    Q.registerExternal(WIDGET_ID, {
      cover: $("gas-bottle-stage"),
      bind: function (a) { return bottle.bind(a); }
    });
    gateP = Promise.resolve().then(function () {
      return Q.mount(ansHost, { items: [QID_POE], mode: "poe", promptHost: promptHost });
    }).then(function (ctrl) {
      var card = ctrl && ctrl.cards && ctrl.cards[0];
      if (!card || !bottle.bound()) { bottle.free(); return ctrl || null; }
      var el = card.el;
      bottle.setStage(typeof card.stage === "function" ? card.stage() : el && el.getAttribute("data-stage"));
      if (el && typeof MutationObserver === "function") {
        new MutationObserver(function () { bottle.setStage(el.getAttribute("data-stage")); }).observe(el, { attributes: true, attributeFilter: ["data-stage"] });
      }
      if (HASH_QID === QID_POE) scrollToQid(QID_POE);
      return ctrl;
    }).catch(function (e) {
      if (window.console && console.warn) console.warn("预测关卡加载失败", e);
      bottle.free();
      return null;
    });
  } else {
    bottle.free();
  }

  // 练一练：默认收起，第一次展开时才 mount。没加载成功时写一句提示，收起再展开时再试一次
  var MORE_FAIL = "题目没有加载成功，请检查网络后刷新页面。";
  var practice = $("gas-practice"), more = $("gas-more"), moreP = null, moreFailed = false;
  function ensureMore() {
    if (moreP) return moreP;
    if (!Q || typeof Q.mount !== "function" || typeof Q.load !== "function") {
      fail(more, MORE_FAIL);
      moreP = Promise.resolve(null);
      return moreP;
    }
    // cg 里 retest: true 的题（二段式、迁移、逆向），按题库顺序；预测关卡在多功能瓶情境里，不在这里出
    var p = Q.load().then(function (bank) {
      var ids = bank.items.filter(function (it) { return it.module === "cg" && it.retest === true; }).map(function (it) { return it.id; });
      if (!ids.length) throw new Error("题库里没有 cg 的题");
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

  /* ==================== 测试钩子（只给端到端测试用，只读 + 少量操作） ==================== */
  window.__gas = {
    tab: function () { return CUR; },
    show: function (key) { return show(key, false); },
    tasks: function () { return { pick: !!TASKS.pick, collect: !!TASKS.collect, bottle: !!TASKS.bottle }; },
    gate: function () { return gateP; },
    more: function () { return openMore(); },
    pick: function () { return pick.get(); },
    collect: function () { return collect.get(); },
    bottle: function () { return bottle.get(); }
  };
})();
