/* ABS-LAB 实验操作考试清单（physics/lab-exam.html、chemistry/lab-exam.html 共用）
 *
 * 页面只放一个空的 <main id="lx-root" data-lx-sub="p|c" data-lx-data="清单数据">，其余都由本脚本按数据画出来：
 *   顶部说明（考试怎么考 + 「不是官方评分表原文」的声明）、「考试题目 / 基本操作」两个标签页、
 *   题目卡的筛选（主实验 / 副实验 / 分值未查到 / 课标必做）、「打印本页清单」、卡片列表。
 * 每张卡：一行标题 + 分值标签 + 状态（未看 / 看过 / 排对过 / 会了），点开是详情：
 *   用到的基本操作（点了跳到那张卡）、步骤、⚠ 常见扣分、结论 / 记录、自测（排序题；基本操作卡另有 2 道判断题）。
 * 锚点：#卡片 id 直接打开这张卡并滚动到它（导图上的「动手」标签就这样链过来）。
 *
 * 进度（shared/auth.js）：lab_exam_log[p|c][id] = { seen, okDays }，lab_exam_p_done / lab_exam_c_done[id] = true（排序全对过一次）。
 * 打开详情记 seen；排序全对记当天（巴黎时间）。判分、状态、日期都在 shared/labexam-core.js 里。
 * 打印：打印样式只留标题、步骤、扣分点（两个标签页的卡都印，详情全部展开），见 shared/labexam.css。
 * 语法不超过 ES2019。
 */
(function () {
  "use strict";

  var CORE = window.ABSLabExamCore;
  var ROOT = document.getElementById("lx-root");
  if (!ROOT || !CORE) return;
  var SUB = ROOT.getAttribute("data-lx-sub") === "c" ? "c" : "p";
  var DATA_URL = ROOT.getAttribute("data-lx-data");
  var DONE_KEY = SUB === "c" ? "lab_exam_c_done" : "lab_exam_p_done";
  var LOG_KEY = "lab_exam_log";
  var LEVEL_TEXT = ["未看", "看过", "排对过", "会了"];
  var KIND_TAG = { main: "主实验 16 分", sub: "副实验 6 分", unknown: "分值未查到", syllabus: "课标必做" };
  var FILTERS = [
    { k: "all", t: "全部" },
    { k: "main", t: "主实验（16 分）" },
    { k: "sub", t: "副实验（6 分）" },
    { k: "unknown", t: "分值未查到" },
    { k: "syllabus", t: "课标必做" }
  ];
  // 卡片详情里多给一行「去实验台先弄懂原理」（任务书 4.4 节）
  var EXTRA = {
    "c-naoh-spoil": { text: "想先弄懂原理 → 反应后溶质成分 · 变质探究", href: "solute.html?task=spoil" },
    "c-neutralize": { text: "→ 中和反应实验台", href: "neutralization.html" },
    "c-o2": { text: "→ 气体制取装置", href: "gas-lab.html?task=pick" },
    "c-co2": { text: "→ 气体制取装置", href: "gas-lab.html?task=pick" },
    "c-op-gas": { text: "→ 气体制取装置", href: "gas-lab.html?task=collect" },
    "p-lamp-r": { text: "→ 电学实验台", href: "circuits-lab.html" },
    "p-lamp-brightness": { text: "→ 电学实验台", href: "circuits-lab.html" },
    "p-parallel-i": { text: "→ 电学实验台", href: "circuits-lab.html" },
    "p-series-u": { text: "→ 电学实验台", href: "circuits-lab.html" },
    "p-fault": { text: "→ 电学实验台", href: "circuits-lab.html" }
  };

  var DATA = null, BY = {}, OPS = {};
  var TAB = "items", FILTER = "all";
  var ORDER = {};   // 卡片 id → 排序自测的状态 { order: 打乱后的原下标, picked: [], result: null }
  var JUDGE = {};   // 卡片 id → [选了什么（true / false / null）, …]

  /* ---------- 小工具 ---------- */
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
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }

  /* ---------- 进度 ---------- */
  function auth() { return window.ABSLabAuth; }
  function readLog() {
    var A = auth(), all = null;
    if (A && typeof A.getProgress === "function") { try { all = A.getProgress(LOG_KEY, null); } catch (e) { all = null; } }
    all = all && typeof all === "object" ? all : {};
    return all;
  }
  function myLog() { var all = readLog(); return all[SUB] && typeof all[SUB] === "object" ? all[SUB] : {}; }
  function writeLog(id, entry) {
    var A = auth();
    if (!A || typeof A.setProgress !== "function") return;
    // 先读一次再合并：别的标签页刚写进去的记录不会被覆盖
    var all = readLog();
    var mine = all[SUB] && typeof all[SUB] === "object" ? all[SUB] : {};
    mine[id] = entry;
    all[SUB] = mine;
    if (!all.p) all.p = {};
    if (!all.c) all.c = {};
    try { A.setProgress(LOG_KEY, all); } catch (e) { /* 存储不可用：本页照常显示 */ }
  }
  function markSeen(id) {
    var e = myLog()[id];
    if (e && e.seen) return;
    var next = { seen: true, okDays: (e && Array.isArray(e.okDays)) ? e.okDays : [] };
    writeLog(id, next);
    paintStatus(id);
  }
  function markOk(id) {
    var A = auth();
    writeLog(id, CORE.recordOk(myLog()[id], CORE.parisDay(new Date())));
    if (A && typeof A.getProgress === "function" && typeof A.setProgress === "function") {
      try {
        var done = A.getProgress(DONE_KEY, null);
        done = done && typeof done === "object" ? done : {};
        if (!done[id]) { done[id] = true; A.setProgress(DONE_KEY, done); }
      } catch (e) { /* 同上 */ }
    }
    paintStatus(id);
    paintCount();
  }
  function levelOf(id) { return CORE.level(myLog()[id]); }

  /* ---------- 头部：说明、标签页、筛选、打印 ---------- */
  function intro() {
    var box = h("section", { cls: "card lx-intro", "aria-label": "考试说明" });
    box.appendChild(h("p", { cls: "lx-intro-lead" }, [
      "河南中招理化实验操作考试：", h("b", { text: "2027 年起只考物理、化学" }), "，每年 4 月，全省统一命题，仍以 30 分计入中招总成绩（两科怎么分值还没公布）。"
    ]));
    var more = h("details", { cls: "lx-more" }, [
      h("summary", { text: "以前怎么考、清单里有哪些题" }),
      h("ul", null, [
        h("li", { text: "2026 年及以前：全省统一命制 24 道试题，分 A、B、C、D 四个单元；每道题含物理、化学、生物学实验各一个，按 16∶6∶6∶2 计分（主实验 16 分、两个副实验各 6 分、整理器材 2 分），满分 30 分，每人 15 分钟。" }),
        h("li", { text: "2027 年起命题以 2022 年版课标为依据。清单里的题目名称是 2026 年考过的题目，加上课标规定的必做实验。" }),
        h("li", { text: "2027 年的练习题一般在 2 月公布，公布后更新这份清单。" })
      ])
    ]);
    box.appendChild(more);
    box.appendChild(h("p", { cls: "lx-disclaim", text: "步骤按课本和公开的操作规范整理，不是官方评分表原文；考试以学校发的评分表为准。" }));
    return box;
  }

  var tabsEl, filtersEl, countEl, lists = {};
  function head() {
    var wrap = h("div", { cls: "lx-head" });
    tabsEl = h("div", { cls: "lx-tabs", role: "tablist", "aria-label": "清单分区" });
    [{ k: "items", t: "考试题目" }, { k: "ops", t: "基本操作" }].forEach(function (x) {
      var b = h("button", { type: "button", cls: "lx-tab", role: "tab", id: "lx-tab-" + x.k, "data-lx-tab": x.k, "aria-controls": "lx-list-" + x.k }, [
        h("b", { text: x.t }), h("small", { "data-lx-n": x.k })
      ]);
      b.addEventListener("click", function () { showTab(x.k); });
      tabsEl.appendChild(b);
    });
    wrap.appendChild(tabsEl);
    var tools = h("div", { cls: "lx-tools no-print" });
    countEl = h("span", { cls: "lx-count", "aria-live": "polite" });
    var pr = h("button", { type: "button", cls: "lx-print", "data-lx-print": true, text: "打印本页清单" });
    pr.addEventListener("click", function () { try { window.print(); } catch (e) { /* 打不开打印对话框 */ } });
    tools.appendChild(countEl);
    tools.appendChild(pr);
    wrap.appendChild(tools);
    filtersEl = h("div", { cls: "lx-filters", role: "group", "aria-label": "按题目类型筛选" });
    FILTERS.forEach(function (f) {
      var n = f.k === "all" ? DATA.items.length : DATA.items.filter(function (c) { return c.kind === f.k; }).length;
      if (!n) return;
      var b = h("button", { type: "button", cls: "lx-filter", "data-lx-filter": f.k, "aria-pressed": f.k === FILTER ? "true" : "false" }, [f.t + " · " + n]);
      b.addEventListener("click", function () { setFilter(f.k); });
      filtersEl.appendChild(b);
    });
    wrap.appendChild(filtersEl);
    return wrap;
  }
  function paintCount() {
    if (!countEl) return;
    var n = CORE.countMastered(myLog(), DATA);
    countEl.textContent = "会了 " + n + " / " + CORE.cards(DATA).length;
  }
  function showTab(k) {
    TAB = k === "ops" ? "ops" : "items";
    Array.prototype.forEach.call(tabsEl.children, function (b) {
      var on = b.getAttribute("data-lx-tab") === TAB;
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.setAttribute("tabindex", on ? "0" : "-1");
    });
    lists.items.hidden = TAB !== "items";
    lists.ops.hidden = TAB !== "ops";
    filtersEl.hidden = TAB !== "items";
  }
  function setFilter(k) {
    FILTER = k;
    Array.prototype.forEach.call(filtersEl.children, function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-lx-filter") === k ? "true" : "false");
    });
    DATA.items.forEach(function (c) {
      var el = document.getElementById(c.id);
      if (el) el.classList.toggle("lx-off", k !== "all" && c.kind !== k);
    });
  }

  /* ---------- 卡片 ---------- */
  function card(c, isOp) {
    var art = h("article", { cls: "lx-card" + (isOp ? " lx-card-op" : ""), id: c.id, "data-lx-card": c.id, "data-kind": isOp ? "op" : c.kind });
    var btn = h("button", { type: "button", cls: "lx-row", "aria-expanded": "false", "aria-controls": c.id + "-body" }, [
      h("span", { cls: "lx-title", text: c.title }),
      h("span", { cls: "lx-tags" }, [
        isOp ? null : h("span", { cls: "lx-score", "data-kind": c.kind, text: KIND_TAG[c.kind] || "" }),
        h("span", { cls: "lx-st", "data-lx-st": c.id })
      ])
    ]);
    btn.addEventListener("click", function () { toggle(c.id); });
    art.appendChild(h("h3", { cls: "lx-h" }, [btn]));
    var body = h("div", { cls: "lx-body", id: c.id + "-body" });
    if (c.note) body.appendChild(h("p", { cls: "lx-note", text: c.note }));
    if (!isOp && c.ops && c.ops.length) {
      var ops = h("p", { cls: "lx-ops no-print" }, [h("span", { cls: "lx-lbl", text: "用到的基本操作" })]);
      c.ops.forEach(function (o) {
        var a = h("a", { cls: "lx-op", href: "#" + o, "data-lx-op": o, text: (OPS[o] || {}).title || o });
        a.addEventListener("click", function (e) { e.preventDefault(); openCard(o, true); setHash(o); });
        ops.appendChild(a);
      });
      body.appendChild(ops);
    }
    body.appendChild(h("h4", { cls: "lx-sub", text: "步骤" }));
    body.appendChild(h("ol", { cls: "lx-steps" }, c.steps.map(function (s) { return h("li", { text: s }); })));
    body.appendChild(h("p", { cls: "lx-faults" }, [h("b", { text: "⚠ 常见扣分：" }), c.faults.join("；") + "。"]));
    if (c.conclusion) {
      body.appendChild(h("p", { cls: "lx-concl" }, [h("b", { text: "结论 / 记录：" }), c.conclusion]));
    }
    if (EXTRA[c.id]) {
      body.appendChild(h("p", { cls: "lx-extra no-print" }, [h("a", { href: EXTRA[c.id].href, text: EXTRA[c.id].text })]));
    }
    body.appendChild(h("div", { cls: "lx-kps no-print", "data-lk-slot": true }));
    var test = h("div", { cls: "lx-test no-print", "data-lx-test": c.id });
    body.appendChild(test);
    body.hidden = true;
    art.appendChild(body);
    return art;
  }

  function paintStatus(id) {
    var el = document.querySelector('[data-lx-st="' + id + '"]');
    if (!el) return;
    var lv = levelOf(id);
    el.textContent = LEVEL_TEXT[lv];
    el.setAttribute("data-lv", String(lv));
  }

  function toggle(id, force) {
    var art = document.getElementById(id);
    if (!art) return false;
    var btn = art.querySelector(".lx-row"), body = document.getElementById(id + "-body");
    var open = typeof force === "boolean" ? force : body.hidden;
    body.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    art.classList.toggle("is-open", open);
    if (open) {
      if (!body.getAttribute("data-built")) { body.setAttribute("data-built", "1"); buildTest(id); }
      markSeen(id);
    }
    return open;
  }
  function openCard(id, scroll) {
    var c = BY[id];
    if (!c) return false;
    showTab(OPS[id] ? "ops" : "items");
    if (!OPS[id] && FILTER !== "all" && c.kind !== FILTER) setFilter("all");
    toggle(id, true);
    if (scroll) {
      var art = document.getElementById(id);
      setTimeout(function () {
        var top = art.getBoundingClientRect().top + window.pageYOffset - 64;
        try { window.scrollTo({ top: Math.max(0, top), behavior: "auto" }); } catch (e) { window.scrollTo(0, Math.max(0, top)); }
      }, 30);
    }
    return true;
  }
  function setHash(id) {
    if (window.history && typeof history.replaceState === "function") {
      try { history.replaceState(null, "", location.pathname + location.search + "#" + id); } catch (e) { /* file:// 等 */ }
    }
  }

  /* ---------- 自测：排序题、判断题 ---------- */
  function buildTest(id) {
    var host = document.querySelector('[data-lx-test="' + id + '"]');
    if (!host) return;
    clear(host);
    host.appendChild(h("h4", { cls: "lx-sub", text: "自测：按顺序点选步骤" }));
    var c = BY[id];
    if (!ORDER[id]) ORDER[id] = { order: CORE.shuffle(c.steps, CORE.hash(id + ":" + Date.now())), picked: [], result: null };
    var st = ORDER[id];
    var picked = h("ol", { cls: "lx-picked", "data-lx-picked": id });
    var pool = h("div", { cls: "lx-pool", "data-lx-pool": id });
    var msg = h("p", { cls: "lx-msg", "data-lx-msg": id, "aria-live": "polite" });
    var acts = h("div", { cls: "lx-acts" });
    var undo = h("button", { type: "button", cls: "lx-btn", "data-lx-undo": id, text: "撤销一步" });
    var redo = h("button", { type: "button", cls: "lx-btn", "data-lx-redo": id, text: "重新排" });
    undo.addEventListener("click", function () { if (st.result) return; st.picked.pop(); paintOrder(); });
    redo.addEventListener("click", function () {
      st.order = CORE.shuffle(c.steps, CORE.hash(id + ":" + Date.now()));
      st.picked = []; st.result = null; paintOrder();
    });
    acts.appendChild(undo); acts.appendChild(redo);
    host.appendChild(picked); host.appendChild(pool); host.appendChild(msg); host.appendChild(acts);

    function paintOrder() {
      clear(picked); clear(pool);
      st.picked.forEach(function (orig, i) {
        var li = h("li", { text: c.steps[orig] });
        if (st.result && !st.result.ok && i === st.result.firstWrong) li.className = "is-wrong";
        if (st.result && st.result.ok) li.className = "is-ok";
        picked.appendChild(li);
      });
      st.order.forEach(function (orig) {
        if (st.picked.indexOf(orig) >= 0) return;
        var b = h("button", { type: "button", cls: "lx-step", "data-lx-step": String(orig), text: c.steps[orig] });
        b.addEventListener("click", function () {
          if (st.result) return;
          st.picked.push(orig);
          if (st.picked.length === c.steps.length) {
            st.result = CORE.gradeOrder(st.picked, c.steps);
            if (st.result.ok) markOk(id);
          }
          paintOrder();
        });
        pool.appendChild(b);
      });
      undo.disabled = !!st.result || !st.picked.length;
      if (!st.result) {
        msg.className = "lx-msg";
        msg.textContent = st.picked.length ? "已排 " + st.picked.length + " / " + c.steps.length + " 步" : "从下面按顺序点选，点完自动判分。";
      } else if (st.result.ok) {
        msg.className = "lx-msg is-ok";
        var lv = levelOf(id);
        msg.textContent = lv >= 3 ? "全对 ✓ 已经在两天里排对过，这张卡「会了」。" : "全对 ✓ 换一天再排对一次，就算「会了」。";
      } else {
        msg.className = "lx-msg is-wrong";
        msg.textContent = "第 " + (st.result.firstWrong + 1) + " 步的顺序不对（标红的那一步），点「重新排」再来一次。";
      }
    }
    paintOrder();

    if (OPS[id] && c.judge && c.judge.length) {
      host.appendChild(h("h4", { cls: "lx-sub", text: "自测：这样做对吗？" }));
      if (!JUDGE[id]) JUDGE[id] = c.judge.map(function () { return null; });
      c.judge.forEach(function (j, k) {
        var row = h("div", { cls: "lx-judge", "data-lx-judge": id + ":" + k });
        row.appendChild(h("p", { cls: "lx-jq", text: "「" + j.text + "」" }));
        var bs = h("div", { cls: "lx-jbtns" });
        var why = h("p", { cls: "lx-why", "aria-live": "polite" });
        [{ v: true, t: "对" }, { v: false, t: "不对" }].forEach(function (o) {
          var b = h("button", { type: "button", cls: "lx-btn", "data-lx-ans": o.v ? "ok" : "no", text: o.t });
          b.addEventListener("click", function () { JUDGE[id][k] = o.v; paintJudge(); });
          bs.appendChild(b);
        });
        row.appendChild(bs); row.appendChild(why);
        host.appendChild(row);
        function paintJudge() {
          var a = JUDGE[id][k];
          Array.prototype.forEach.call(bs.children, function (b) {
            b.setAttribute("aria-pressed", a !== null && (b.getAttribute("data-lx-ans") === "ok") === a ? "true" : "false");
          });
          if (a === null) { why.textContent = ""; why.className = "lx-why"; return; }
          var right = a === j.ok;
          why.className = "lx-why " + (right ? "is-ok" : "is-wrong");
          why.textContent = (right ? "✓ 答对了。" : "✗ 再想想。") + (j.ok ? "对：" : "不对：") + j.why;
        }
        paintJudge();
      });
    }
  }

  /* ---------- 画页面 ---------- */
  function render() {
    clear(ROOT);
    ROOT.appendChild(intro());
    ROOT.appendChild(head());
    lists.items = h("div", { cls: "lx-list", id: "lx-list-items", role: "tabpanel", "aria-labelledby": "lx-tab-items" },
      DATA.items.map(function (c) { return card(c, false); }));
    lists.ops = h("div", { cls: "lx-list", id: "lx-list-ops", role: "tabpanel", "aria-labelledby": "lx-tab-ops" },
      DATA.ops.map(function (c) { return card(c, true); }));
    ROOT.appendChild(h("h2", { cls: "lx-print-h", text: "考试题目" }));
    ROOT.appendChild(lists.items);
    ROOT.appendChild(h("h2", { cls: "lx-print-h", text: "基本操作" }));
    ROOT.appendChild(lists.ops);
    tabsEl.querySelector('[data-lx-n="items"]').textContent = DATA.items.length + " 张";
    tabsEl.querySelector('[data-lx-n="ops"]').textContent = DATA.ops.length + " 张";
    CORE.cards(DATA).forEach(function (c) { paintStatus(c.id); });
    paintCount();
    showTab("items");
    fromHash(true);
  }
  function fromHash(first) {
    var id = String(location.hash || "").replace(/^#/, "");
    if (!id) return;
    try { id = decodeURIComponent(id); } catch (e) { /* 原样 */ }
    if (BY[id]) openCard(id, true);
    else if (first && (id === "ops" || id === "items")) showTab(id);
  }

  function fail(text) {
    clear(ROOT);
    ROOT.appendChild(intro());
    ROOT.appendChild(h("p", { cls: "lx-load", text: text }));
  }

  fetch(DATA_URL).then(function (r) {
    if (!r.ok) throw new Error("读取失败（" + r.status + "）");
    return r.json();
  }).then(function (d) {
    var bad = CORE.validate(d);
    if (bad.length && window.console && console.warn) console.warn("清单数据有问题", bad);
    DATA = d;
    CORE.cards(d).forEach(function (c) { BY[c.id] = c; });
    d.ops.forEach(function (c) { OPS[c.id] = c; });
    render();
  }).catch(function (e) {
    if (window.console && console.warn) console.warn("清单没有加载成功", e);
    fail("清单没有加载成功，请检查网络后刷新页面。");
  });

  window.addEventListener("hashchange", function () { fromHash(false); });
  window.addEventListener("abs-auth-changed", function () {
    if (!DATA) return;
    CORE.cards(DATA).forEach(function (c) { paintStatus(c.id); });
    paintCount();
  });

  /* ---------- 测试钩子（只给端到端测试用） ---------- */
  window.__labexam = {
    sub: SUB,
    data: function () { return DATA; },
    open: function (id) { return openCard(id, true); },
    tab: function () { return TAB; },
    order: function (id) { return ORDER[id] ? { order: ORDER[id].order.slice(), picked: ORDER[id].picked.slice(), result: ORDER[id].result } : null; },
    level: function (id) { return levelOf(id); },
    mastered: function () { return DATA ? CORE.countMastered(myLog(), DATA) : 0; }
  };
})();
