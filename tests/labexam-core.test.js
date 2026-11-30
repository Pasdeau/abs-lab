/* 实验操作考试清单的纯逻辑和数据（任务书 4.3 节）：node --test tests/
 *   shared/labexam-core.js：validate、shuffle、gradeOrder、level、countMastered、recordOk、parisDay
 *   shared/labexam/physics.json、chemistry.json：都通过 validate；map 键都在 search-index.json 里；卡片数和 auth.js 的 LABEXAM_TOTAL 一致；
 *   links.json 里 lx-* 的 target 都指向存在的卡片
 */
"use strict";
var describe = require("node:test").describe;
var it = require("node:test").it;
var assert = require("node:assert/strict");
var fs = require("node:fs");
var path = require("node:path");

var C = require("../shared/labexam-core.js");
var ROOT = path.join(__dirname, "..");
function J(rel) { return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8")); }
var PHY = J("shared/labexam/physics.json"), CHEM = J("shared/labexam/chemistry.json");
var KEYS = {};
J("shared/search-index.json").items.forEach(function (x) { KEYS[x.s + ":" + x.k] = true; });

describe("清单数据", function () {
  it("两份数据都通过 validate", function () {
    assert.deepEqual(C.validate(PHY), []);
    assert.deepEqual(C.validate(CHEM), []);
  });
  it("卡片数：物理 10 + 22，化学 10 + 13；和 auth.js 的 LABEXAM_TOTAL 一致", function () {
    assert.equal(PHY.ops.length, 10); assert.equal(PHY.items.length, 22);
    assert.equal(CHEM.ops.length, 10); assert.equal(CHEM.items.length, 13);
    var src = fs.readFileSync(path.join(ROOT, "shared/auth.js"), "utf8");
    var m = /LABEXAM_TOTAL = \{ p: (\d+), c: (\d+) \}/.exec(src);
    assert.ok(m, "auth.js 里有 LABEXAM_TOTAL");
    assert.equal(+m[1], C.cards(PHY).length);
    assert.equal(+m[2], C.cards(CHEM).length);
  });
  it("每个 map 键都在 search-index.json 里", function () {
    C.cards(PHY).concat(C.cards(CHEM)).forEach(function (c) {
      (c.map || []).forEach(function (k) { assert.ok(KEYS[k], c.id + " 的 " + k); });
    });
  });
  it("分值：A、B 单元的主实验 16 分、副实验 6 分；分值没查到的不填", function () {
    var n = {};
    PHY.items.concat(CHEM.items).forEach(function (c) { n[c.kind] = (n[c.kind] || 0) + 1; });
    assert.deepEqual(n, { main: 10, sub: 14, unknown: 10, syllabus: 1 });
    assert.equal(CHEM.items.filter(function (c) { return c.kind === "syllabus"; })[0].id, "c-o2");
  });
  it("页面上那句「不是官方评分表原文」写在共用脚本里", function () {
    var js = fs.readFileSync(path.join(ROOT, "shared/labexam.js"), "utf8");
    assert.ok(js.indexOf("步骤按课本和公开的操作规范整理，不是官方评分表原文；考试以学校发的评分表为准。") >= 0);
  });
  it("links.json 的 lx-* target：卡片存在、page 是「清单页#卡片 id」、done 键对", function () {
    var L = J("shared/links.json");
    var ids = {};
    C.cards(PHY).forEach(function (c) { ids[c.id] = "p"; });
    C.cards(CHEM).forEach(function (c) { ids[c.id] = "c"; });
    var n = 0;
    Object.keys(L.targets).filter(function (t) { return t.indexOf("lx-") === 0; }).forEach(function (t) {
      var x = L.targets[t], id = t.slice(3), sub = ids[id];
      assert.ok(sub, t + " 指向存在的卡片");
      assert.equal(x.page, (sub === "p" ? "physics" : "chemistry") + "/lab-exam.html#" + id);
      assert.deepEqual(x.done, [sub === "p" ? "lab_exam_p_done" : "lab_exam_c_done", id]);
      assert.equal(x.lab, sub === "p" ? "labexam-p" : "labexam-c");
      n++;
    });
    assert.equal(n, 35);
  });
});

describe("labexam-core", function () {
  it("validate 能查出问题：id 重复、步骤不够、ops 不存在、判断题不是 2 道", function () {
    var bad = {
      ops: [{ id: "x-op", title: "t", steps: ["1", "2", "3"], faults: ["f"], judge: [{ text: "a", ok: true, why: "w" }] }],
      items: [
        { id: "x-op", title: "t", kind: "main", score: 16, ops: [], steps: ["1", "2", "3"], faults: ["f"], conclusion: "c" },
        { id: "x-b", title: "t", kind: "sub", score: 6, ops: ["nope"], steps: ["1", "2"], faults: ["f"], conclusion: "c" }
      ]
    };
    var p = C.validate(bad).join("\n");
    ["id 重复", "steps 至少 3 条", "nope 不存在", "恰好 2 道判断题"].forEach(function (w) { assert.ok(p.indexOf(w) >= 0, w + "\n" + p); });
  });
  it("shuffle：可复现、是一个排列、不等于原顺序（包括 2 步、3 步的卡）", function () {
    for (var n = 2; n <= 8; n++) {
      var steps = []; for (var i = 0; i < n; i++) steps.push("s" + i);
      for (var seed = 0; seed < 200; seed++) {
        var a = C.shuffle(steps, seed);
        assert.deepEqual(a, C.shuffle(steps, seed));
        assert.deepEqual(a.slice().sort(), steps.map(function (_, k) { return k; }));
        assert.ok(a.some(function (v, k) { return v !== k; }), "n=" + n + " seed=" + seed);
      }
    }
    assert.deepEqual(C.shuffle(["a", "b", "c"], "p-lens-small"), C.shuffle(["a", "b", "c"], "p-lens-small"));
  });
  it("gradeOrder：全对 ok、firstWrong -1；第一处不对的位置；没排完", function () {
    var s = ["a", "b", "c", "d"];
    assert.deepEqual(C.gradeOrder([0, 1, 2, 3], s), { ok: true, firstWrong: -1 });
    assert.deepEqual(C.gradeOrder([0, 2, 1, 3], s), { ok: false, firstWrong: 1 });
    assert.deepEqual(C.gradeOrder([3, 2, 1, 0], s), { ok: false, firstWrong: 0 });
    assert.deepEqual(C.gradeOrder([0, 1], s), { ok: false, firstWrong: 2 });
  });
  it("level 的四种状态；同一天排对两次还是「排对过」", function () {
    assert.equal(C.level(undefined), 0);
    assert.equal(C.level({}), 0);
    assert.equal(C.level({ seen: true, okDays: [] }), 1);
    assert.equal(C.level({ seen: true, okDays: ["2026-12-03"] }), 2);
    assert.equal(C.level({ seen: true, okDays: ["2026-12-03", "2026-12-03"] }), 2);
    assert.equal(C.level({ seen: true, okDays: ["2026-12-03", "2026-12-04"] }), 3);
  });
  it("recordOk：去重、排序、最多留 5 个；countMastered 只数 level 3", function () {
    var e = C.recordOk(null, "2026-12-03");
    assert.deepEqual(e, { seen: true, okDays: ["2026-12-03"] });
    e = C.recordOk(e, "2026-12-03");
    assert.deepEqual(e.okDays, ["2026-12-03"]);
    ["2026-12-05", "2026-12-04", "2026-12-06", "2026-12-07", "2026-12-08"].forEach(function (d) { e = C.recordOk(e, d); });
    assert.deepEqual(e.okDays, ["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08"]);
    var log = { "p-op-ruler": e, "p-lens-small": { seen: true, okDays: ["2026-12-03"] }, "zzz": e };
    assert.equal(C.countMastered(log, PHY), 1); // zzz 不在数据里，不数
  });
  it("parisDay：按巴黎时间的日期（UTC 23:30 在巴黎已经是第二天）", function () {
    assert.equal(C.parisDay(new Date("2026-12-03T23:30:00Z")), "2026-12-04");
    assert.equal(C.parisDay(new Date("2026-07-03T21:30:00Z")), "2026-07-03");
    assert.equal(C.parisDay(new Date("2026-07-03T22:30:00Z")), "2026-07-04");
  });
});
