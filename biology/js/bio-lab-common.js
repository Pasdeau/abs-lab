/* 生物两个新实验页（genetics.html、inquiry.html）共用的骨架：标签页、任务进度、预测关卡（外部部件）、练一练。
 * 做法照搬溶解度页（chemistry/js/solubility.js），只是把共同的部分抽出来，两页各写自己的情境。
 *
 *   var lab = ABSBioLab.setup({
 *     keys: ["cross", "sim", "sex"], progressKey: "bio_gene_tasks", module: "bg", qidPrefix: "b-bg-",
 *     practice: "gene-practice", more: "gene-more",
 *     gate: { widget: "bg-sim", qid: "b-bg-poe", tab: "sim", cover: el, promptHost: el, ansHost: el,
 *             bind: function (api) { return { lock, unlock, reset, result }; }, onStage: function (stage) {}, free: function () {} },
 *     onShow: function (key) {}
 *   });
 *   lab.markTask("cross"); lab.tasks(); lab.show("sim"); lab.cur(); lab.gate(); lab.more();
 * 语法不超过 ES2019。
 */
(function () {
  "use strict";

  function setup(o) {
    var Q = window.ABSLabQuiz;
    var KEYS = o.keys;
    var TASKS = load();
    var CUR = KEYS[0];

    function load() {
      var out = {}, A = window.ABSLabAuth, saved = null;
      KEYS.forEach(function (k) { out[k] = false; });
      if (A && typeof A.getProgress === "function") { try { saved = A.getProgress(o.progressKey, null); } catch (e) { saved = null; } }
      if (saved && typeof saved === "object") KEYS.forEach(function (k) { out[k] = !!saved[k]; });
      return out;
    }
    function markTask(k) {
      if (TASKS[k]) return;
      // 先读一次存着的进度再合并：别的标签页里刚完成的任务不会被这里覆盖掉
      var cur = load();
      KEYS.forEach(function (x) { TASKS[x] = !!(TASKS[x] || cur[x]); });
      TASKS[k] = true;
      var A = window.ABSLabAuth, val = {};
      KEYS.forEach(function (x) { val[x] = !!TASKS[x]; });
      if (A && typeof A.setProgress === "function") { try { A.setProgress(o.progressKey, val); } catch (e) { /* 存储不可用 */ } }
      paintTabs();
    }

    var tabs = Array.prototype.slice.call(document.querySelectorAll('.bl-tabs [role="tab"][data-tab]'));
    function paintTabs() { tabs.forEach(function (b) { b.classList.toggle("is-done", !!TASKS[b.getAttribute("data-tab")]); }); }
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
      if (typeof o.onShow === "function") o.onShow(key);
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
    var re = new RegExp("^#qz-(" + o.qidPrefix.replace(/-/g, "\\-") + "[a-z0-9-]+)$");
    var HASH_QID = re.test(HASH) ? HASH.slice(4) : "";
    (function pickInitialTab() {
      var task = null;
      try { task = new URLSearchParams(location.search).get("task"); } catch (e) {
        var mm = /[?&]task=([a-z]+)/.exec(location.search || "");
        task = mm ? mm[1] : null;
      }
      if (task && show(task, false)) return;
      if (o.gate && HASH_QID === o.gate.qid) show(o.gate.tab, false);
      else show(KEYS[0], false);
    })();
    paintTabs();
    window.addEventListener("abs-auth-changed", function () { TASKS = load(); paintTabs(); });

    function scrollToQid(qid) {
      var t = document.getElementById("qz-" + qid);
      if (t && t.scrollIntoView) { try { t.scrollIntoView({ block: "start" }); } catch (e) { t.scrollIntoView(true); } }
    }
    function fail(el, text) {
      if (!el) return;
      while (el.firstChild) el.removeChild(el.firstChild);
      var p = document.createElement("p");
      p.className = "bl-load";
      p.appendChild(document.createTextNode(text));
      el.appendChild(p);
    }

    /* ---------- 预测关卡 ---------- */
    var gateP = Promise.resolve(null);
    var g = o.gate;
    if (g && Q && typeof Q.registerExternal === "function" && typeof Q.mount === "function") {
      var bound = false;
      Q.registerExternal(g.widget, {
        cover: g.cover,
        bind: function (api) { bound = true; return g.bind(api); }
      });
      gateP = Promise.resolve().then(function () {
        return Q.mount(g.ansHost, { items: [g.qid], mode: "poe", promptHost: g.promptHost });
      }).then(function (ctrl) {
        var card = ctrl && ctrl.cards && ctrl.cards[0];
        if (!card || !bound) { g.free(); return ctrl || null; }
        var el = card.el;
        var stageOf = function () { return typeof card.stage === "function" ? card.stage() : el && el.getAttribute("data-stage"); };
        g.onStage(stageOf());
        if (el && typeof MutationObserver === "function") {
          new MutationObserver(function () { g.onStage(el.getAttribute("data-stage")); }).observe(el, { attributes: true, attributeFilter: ["data-stage"] });
        }
        if (HASH_QID === g.qid) scrollToQid(g.qid);
        return ctrl;
      }).catch(function (e) {
        if (window.console && console.warn) console.warn("预测关卡加载失败", e);
        g.free();
        return null;
      });
    } else if (g) {
      g.free();
    }

    /* ---------- 练一练 ---------- */
    var MORE_FAIL = "题目没有加载成功，请检查网络后刷新页面。";
    var practice = document.getElementById(o.practice), more = document.getElementById(o.more), moreP = null, moreFailed = false;
    function ensureMore() {
      if (moreP) return moreP;
      if (!Q || typeof Q.mount !== "function" || typeof Q.load !== "function") {
        fail(more, MORE_FAIL);
        moreP = Promise.resolve(null);
        return moreP;
      }
      var p = Q.load().then(function (bank) {
        var ids = bank.items.filter(function (it) { return it.module === o.module && it.retest === true; }).map(function (it) { return it.id; });
        if (!ids.length) throw new Error("题库里没有 " + o.module + " 的题");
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
    if (HASH_QID && (!g || HASH_QID !== g.qid)) openMore().then(function () { scrollToQid(HASH_QID); });

    return {
      show: show, markTask: markTask, cur: function () { return CUR; },
      tasks: function () { var o2 = {}; KEYS.forEach(function (k) { o2[k] = !!TASKS[k]; }); return o2; },
      done: function (k) { return !!TASKS[k]; },
      gate: function () { return gateP; }, more: openMore
    };
  }

  window.ABSBioLab = { setup: setup };
})();
