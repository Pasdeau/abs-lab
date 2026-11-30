/* ABS-LAB 实验操作考试清单的纯逻辑（physics/lab-exam.html、chemistry/lab-exam.html 共用）。
 * UMD：浏览器里是 window.ABSLabExamCore，node 里 require 直接用（tests/labexam-core.test.js）。
 *
 *   validate(data)            → 问题清单（空数组 = 通过）：id 唯一；每张卡 steps ≥ 3；题目卡的 ops 都存在；基本操作卡恰好 2 道 judge
 *   shuffle(steps, seed)      → 打乱后的下标数组（可复现，不会和原顺序相同）
 *   gradeOrder(picked, steps) → { ok, firstWrong }：picked 是按点选顺序排的原下标；firstWrong 是第一处不对的位置（从 0 数），全对时为 -1
 *   level(log)                → 0 未看 / 1 看过 / 2 排对过（okDays ≥ 1）/ 3 会了（okDays 里至少 2 个不同的日期）
 *   countMastered(log, data)  → level 为 3 的卡数
 *   recordOk(entry, day)      → 往 okDays 加一天（去重、按日期排序、最多留 5 个）
 *   parisDay(date)            → "2026-12-03"：按巴黎时间的日期
 * 语法不超过 ES2019。
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ABSLabExamCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var KINDS = { main: "主实验", sub: "副实验", unknown: "分值未查到", syllabus: "课标必做" };
  var MAX_DAYS = 5;

  function cards(data) {
    return ((data && data.ops) || []).concat((data && data.items) || []);
  }

  function validate(data) {
    var out = [];
    if (!data || typeof data !== "object") return ["数据不是对象"];
    var ops = Array.isArray(data.ops) ? data.ops : [];
    var items = Array.isArray(data.items) ? data.items : [];
    if (!Array.isArray(data.ops)) out.push("缺少 ops");
    if (!Array.isArray(data.items)) out.push("缺少 items");
    var seen = {}, opIds = {};
    ops.forEach(function (c) { if (c && c.id) opIds[c.id] = true; });
    cards(data).forEach(function (c, i) {
      var where = (c && c.id) || "第 " + (i + 1) + " 张卡";
      if (!c || typeof c.id !== "string" || !/^[a-z][a-z0-9-]{2,47}$/.test(c.id)) out.push(where + "：id 不合规");
      else if (seen[c.id]) out.push(where + "：id 重复");
      else seen[c.id] = true;
      if (!c || typeof c.title !== "string" || !c.title) out.push(where + "：缺少标题");
      if (!c || !Array.isArray(c.steps) || c.steps.length < 3) out.push(where + "：steps 至少 3 条");
      if (!c || !Array.isArray(c.faults) || !c.faults.length) out.push(where + "：缺少常见扣分");
    });
    ops.forEach(function (c) {
      if (!c || !Array.isArray(c.judge) || c.judge.length !== 2) out.push((c && c.id) + "：基本操作卡要恰好 2 道判断题");
      else c.judge.forEach(function (j, k) {
        if (!j || typeof j.text !== "string" || typeof j.ok !== "boolean" || typeof j.why !== "string") out.push(c.id + "：第 " + (k + 1) + " 道判断题不完整");
      });
    });
    items.forEach(function (c) {
      if (!c) return;
      if (!KINDS[c.kind]) out.push(c.id + "：kind 应是 main / sub / unknown / syllabus");
      if (c.kind === "main" && c.score !== 16) out.push(c.id + "：主实验的 score 应是 16");
      if (c.kind === "sub" && c.score !== 6) out.push(c.id + "：副实验的 score 应是 6");
      if ((c.kind === "unknown" || c.kind === "syllabus") && c.score != null) out.push(c.id + "：分值没查到的卡不填 score");
      (c.ops || []).forEach(function (o) { if (!opIds[o]) out.push(c.id + "：用到的基本操作 " + o + " 不存在"); });
      if (typeof c.conclusion !== "string" || !c.conclusion) out.push(c.id + "：缺少结论");
    });
    return out;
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
  // 字符串（卡片 id）→ 种子
  function hash(str) {
    var h = 2166136261;
    str = String(str);
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  // 返回打乱后的原下标；和原顺序相同时把前两项对调（步骤至少 2 条时一定不同）
  function shuffle(steps, seed) {
    var n = (steps && steps.length) || 0;
    var idx = [];
    for (var i = 0; i < n; i++) idx.push(i);
    var r = rng(typeof seed === "number" ? seed : hash(seed));
    for (var k = n - 1; k > 0; k--) {
      var j = Math.floor(r() * (k + 1));
      var t = idx[k]; idx[k] = idx[j]; idx[j] = t;
    }
    if (n > 1 && idx.every(function (v, p) { return v === p; })) { idx[0] = 1; idx[1] = 0; }
    return idx;
  }

  function gradeOrder(picked, steps) {
    var n = (steps && steps.length) || 0;
    var p = picked || [];
    for (var i = 0; i < n; i++) {
      if (p[i] !== i) return { ok: false, firstWrong: i };
    }
    return { ok: p.length === n, firstWrong: p.length === n ? -1 : n };
  }

  function distinctDays(log) {
    var seen = {};
    ((log && log.okDays) || []).forEach(function (d) { if (typeof d === "string" && d) seen[d] = true; });
    return Object.keys(seen).length;
  }
  function level(log) {
    if (!log) return 0;
    var n = distinctDays(log);
    if (n >= 2) return 3;
    if (n >= 1) return 2;
    return log.seen ? 1 : 0;
  }
  function countMastered(log, data) {
    var m = log || {};
    return cards(data).filter(function (c) { return c && level(m[c.id]) === 3; }).length;
  }
  function recordOk(entry, day) {
    var e = entry && typeof entry === "object" ? entry : {};
    var days = Array.isArray(e.okDays) ? e.okDays.slice() : [];
    if (days.indexOf(day) < 0) days.push(day);
    days.sort();
    if (days.length > MAX_DAYS) days = days.slice(days.length - MAX_DAYS);
    return { seen: true, okDays: days };
  }

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  // 巴黎时间的日期；老浏览器不认识时区时退回设备本地日期
  function parisDay(date) {
    var d = date || new Date();
    try {
      var parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
      var o = {};
      parts.forEach(function (p) { o[p.type] = p.value; });
      if (o.year && o.month && o.day) return o.year + "-" + o.month + "-" + o.day;
    } catch (e) { /* 退回本地日期 */ }
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  return {
    KINDS: KINDS, cards: cards, validate: validate, shuffle: shuffle, gradeOrder: gradeOrder,
    level: level, countMastered: countMastered, recordOk: recordOk, parisDay: parisDay, hash: hash
  };
});
