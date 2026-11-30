/* shared/auth.js 在 node 里跑（模拟 window、localStorage、sessionStorage、fetch）：node --test tests/
 *   任务书 3.6 节：从云端拉下更新的进度时，本机的 updatedAt 等于云端的值（不改成当前时间），下次打开不再推回云端；
 *   3.2 节：新进度键在空数据里、getSummary 的新字段（旧数据没有这些键时按没做过算）。
 */
"use strict";
var describe = require("node:test").describe;
var it = require("node:test").it;
var assert = require("node:assert/strict");
var fs = require("node:fs");
var path = require("node:path");
var vm = require("node:vm");

var SRC = fs.readFileSync(path.join(__dirname, "..", "shared", "auth.js"), "utf8");

function makeStorage(init) {
  var m = Object.assign({}, init || {});
  return {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
    setItem: function (k, v) { m[k] = String(v); },
    removeItem: function (k) { delete m[k]; },
    key: function (i) { return Object.keys(m)[i]; },
    get length() { return Object.keys(m).length; },
    _m: m
  };
}

// 跑一次 auth.js：返回 { win, calls（fetch 记录）, ready（initCloud 跑完） }
function boot(local, cloud) {
  var calls = [];
  function Storage() {}
  var ls = makeStorage(local), ss = makeStorage();
  // auth.js 改写 Storage.prototype.setItem 来同步「桥接键」；这里把两个存储挂到同一个原型上
  Storage.prototype.getItem = function (k) { return this._s.getItem(k); };
  Storage.prototype.setItem = function (k, v) { return this._s.setItem(k, v); };
  Storage.prototype.removeItem = function (k) { return this._s.removeItem(k); };
  var L = Object.create(Storage.prototype); L._s = ls;
  var S = Object.create(Storage.prototype); S._s = ss;
  var win = {
    localStorage: L, sessionStorage: S, location: { hostname: "localhost", protocol: "http:", origin: "http://localhost", href: "http://localhost/abs-lab/x.html", pathname: "/abs-lab/x.html" },
    addEventListener: function () {}, dispatchEvent: function () {}
  };
  win.window = win;
  function json(o) { return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(o); } }); }
  var fetch = function (url, opt) {
    calls.push({ url: String(url), method: (opt && opt.method) || "GET" });
    if (/auth$/.test(url)) return json({ ok: true, cloudEnabled: true });
    if (/progress$/.test(url) && (!opt || opt.method === "GET")) return json({ ok: true, data: cloud.data, updatedAt: cloud.updatedAt });
    return json({ ok: true, updatedAt: new Date().toISOString() });
  };
  var ctx = {
    window: win, document: { currentScript: { src: "http://localhost/abs-lab/shared/auth.js" } }, localStorage: L, sessionStorage: S, Storage: Storage,
    fetch: fetch, console: console, setTimeout: setTimeout, clearTimeout: clearTimeout, Date: Date, JSON: JSON, Object: Object,
    CustomEvent: function () {}, location: win.location, Promise: Promise, navigator: { userAgent: "node" }
  };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return { win: win, ls: ls, calls: calls, ctx: ctx };
}
// vm 里建的对象原型不同，比较前先转成本上下文的普通对象
function plain(x) { return JSON.parse(JSON.stringify(x)); }
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

describe("auth.js：云端进度", function () {
  it("云端更新时拉下来，本机 updatedAt 等于云端的值；之后不推回云端", async function () {
    var cloudTs = "2026-12-01T10:00:00.000Z";
    var local = {
      "abslab.currentUser": "kid", "abslab.token": "tok",
      "abslab.accounts": JSON.stringify({ kid: { createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-20T00:00:00.000Z", data: { updatedAt: "2026-11-20T00:00:00.000Z" } } })
    };
    var keys = SRC.match(/var (CURRENT_KEY|TOKEN_KEY|ACCOUNTS_KEY|STORAGE_KEY)\s*=\s*"[^"]+"/g) || [];
    // 按 auth.js 里真正的键名重写本机存储（键名改了这里也跟着走）
    var names = {};
    keys.forEach(function (s) { var m = /var (\w+)\s*=\s*"([^"]+)"/.exec(s); names[m[1]] = m[2]; });
    var acc = names.ACCOUNTS_KEY || names.STORAGE_KEY;
    assert.ok(names.CURRENT_KEY && names.TOKEN_KEY && acc, "在 auth.js 里找到存储键名：" + JSON.stringify(names));
    var init = {};
    init[names.CURRENT_KEY] = "kid"; init[names.TOKEN_KEY] = "tok"; init[acc] = local["abslab.accounts"];
    var b = boot(init, { data: { bio_gene_tasks: { cross: true, sim: false, sex: false } }, updatedAt: cloudTs });
    await wait(50);
    var A = b.win.ABSLabAuth;
    assert.ok(A, "window.ABSLabAuth");
    var stored = JSON.parse(b.ls.getItem(acc));
    assert.equal(stored.kid.data.updatedAt, cloudTs, "本机数据的 updatedAt 保留云端的值");
    assert.equal(stored.kid.updatedAt, cloudTs, "账号的 updatedAt 也是云端的值");
    assert.deepEqual(plain(A.getProgress("bio_gene_tasks")), { cross: true, sim: false, sex: false });
    await wait(800);
    assert.equal(b.calls.filter(function (c) { return /progress$/.test(c.url) && c.method === "POST"; }).length, 0, "拉下来以后不推回云端");

    // 「下次打开」：同一份本机存储再跑一次 auth.js，云端还是那份 → 时间相同，不推也不拉
    var again = boot(b.ls._m, { data: { bio_gene_tasks: { cross: true, sim: false, sex: false } }, updatedAt: cloudTs });
    await wait(800);
    assert.equal(again.calls.filter(function (c) { return /progress$/.test(c.url) && c.method === "POST"; }).length, 0, "第二次打开没有 POST");

    // 真正改动一项进度：照常推送一次
    again.win.ABSLabAuth.setProgress("bio_gene_tasks", { cross: true, sim: true, sex: false });
    await wait(800);
    assert.equal(again.calls.filter(function (c) { return /progress$/.test(c.url) && c.method === "POST"; }).length, 1, "改了进度后推送一次");
  });
});

describe("auth.js：新进度键和 getSummary", function () {
  it("空数据里有新键；旧数据没有这些键时按没做过算", async function () {
    var b = boot({}, { data: {}, updatedAt: null });
    await wait(20);
    var A = b.win.ABSLabAuth;
    assert.deepEqual(plain(A.getProgress("bio_gene_tasks")), { cross: false, sim: false, sex: false });
    assert.deepEqual(plain(A.getProgress("bio_inquiry_tasks")), { seed: false, pillbug: false, saliva: false });
    assert.deepEqual(plain(A.getProgress("lab_exam_log")), { p: {}, c: {} });
    var s = A.getSummary();
    assert.deepEqual([s.geneDone, s.geneTotal, s.inquiryDone, s.inquiryTotal, s.labPDone, s.labPTotal, s.labCDone, s.labCTotal], [0, 3, 0, 3, 0, 32, 0, 23]);
    A.setProgress("bio_gene_tasks", { cross: true, sim: true, sex: false });
    A.setProgress("lab_exam_log", { p: { "p-op-ruler": { seen: true, okDays: ["2026-12-03", "2026-12-04"] }, "p-lens-small": { seen: true, okDays: ["2026-12-03"] } }, c: {} });
    s = A.getSummary();
    assert.equal(s.geneDone, 2);
    assert.equal(s.labPDone, 1);
    assert.equal(s.labCDone, 0);
  });
});
