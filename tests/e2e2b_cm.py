#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""ABS-LAB 第 2 批 B · C-M「微观反应示意图」端到端测试（任务书第 8.C 节和 C-M 有关的条目）。

用法：
    python3 tests/e2e2b_cm.py                    # 全部场景，自己起 dev-server（默认端口 8096）
    python3 tests/e2e2b_cm.py --port 8096 --only cm_mobile,words
    python3 tests/e2e2b_cm.py --no-server --port 8095

场景（SCENARIOS，集成时并进 tests/e2e_batch2b.py；每个函数只用 R，端口在 R.base 里）：
  cm_offline    第 1 条：微观页、化学学科页、check.html?m=cm&t=pre 断网打开，外部请求 0、console.error / pageerror 0、390 px 无横向滚动；
  cm_targets    第 2 条：微观页三个情境上所有可点控件（按钮、标签页、可点的分子的看不见的点击区、下拉框、折叠标题）≥ 44 × 44 px；
  cm_mobile     第 3 条：read / count / type 的手机流程（390 × 844 触屏，逐步照做）；
  cm_words      第 10 条：微观页渲染后的文字（三个情境都走一遍、练一练展开）不出现禁用词；
  cm_closed     第 6 条：新账号预测关卡选 a +「有把握」→ 错题本 mc-moleculecount；第二天 review.html 出的是这个标签的重测题。
  cm_tabs       第 2 批 B 补丁：390 px 时三个标签页的新名字、大字各占一行；?task=count 照常。
Runner 和页面操作的小函数从 tests/e2e_batch1b.py 引入（那个文件的 main 有 __name__ 保护）。截图放 tests/__out__/e2e2b_cm_*.png。
"""

import argparse
import os
import re
import sys
import time
import traceback
from urllib.parse import urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import e2e_batch1b as B  # noqa: E402（没装 Playwright 时它自己打印「未运行」并退出 2）

from e2e_batch1b import (  # noqa: E402
    PWError, PWTimeout, sync_playwright, StepFail, OUT,
    wait_js, tap, wait_ext, wait_card, predict_ext, finish_ext, wait_review_state,
    no_errors_check, progress, scroll_w, tab_to, short, jd, iso, start_server, stop_server,
)

PAGE = "chemistry/reaction-micro.html"
QID = "c-cm-poe"
EXPLAIN = "原子的种类和个数不变分子拆开重新组合个数可以变"
FORBIDDEN = ["物质的量", "mol", "摩尔", "离子方程式", "电离", "氧化剂", "还原剂", "化合价升降配平"]
OFFLINE_PAGES = [PAGE, "chemistry/index.html", "check.html?m=cm&t=pre"]


class Runner(B.Runner):
    def shot(self, page, label, full=False):
        try:
            safe = re.sub(r"[^A-Za-z0-9_.-]+", "_", label)[:80]
            path = os.path.join(OUT, "e2e2b_cm_%s_%s.png" % (self.scen, safe))
            page.screenshot(path=path, full_page=full, timeout=10000)
            self.shots += 1
            return path
        except Exception as e:
            self.info("截图失败 %s: %s" % (label, e))
            return None

    def new_user(self, letter):
        import random
        return "e2bcm%s%05d" % (letter, random.randint(0, 99999))


def open_page(R, ctx, page, query=""):
    page.goto(R.url(PAGE + query), wait_until="load")
    wait_js(page, "() => !!window.__rxn", None, 10000)
    page.evaluate("async () => { await window.__rxn.gate(); return 1; }")
    page.wait_for_timeout(300)


def shown_text(page, sel):
    return page.evaluate("(s) => { var e = document.querySelector(s); return e && window.__e2e.isShown(e) ? e.innerText.replace(/\\s+/g, ' ').trim() : null; }", sel)


def rd(page):
    return page.evaluate("() => window.__rxn.read()")


# ------------------------------------------------------------------ 场景 ----

def sc_cm_offline(R):
    """断网：主机不是 localhost 的请求记下并中止；390×844 触屏逐页打开。"""
    ctx = R.new_context(mobile=True)
    total = {"ext": 0, "all": 0}
    cur = {"ext": None}

    def route_handler(route):
        u = route.request.url
        host = (urlparse(u).hostname or "").lower()
        total["all"] += 1
        if u.startswith(("http:", "https:", "ws:", "wss:")) and host not in ("localhost", "127.0.0.1", "::1"):
            total["ext"] += 1
            if cur["ext"] is not None:
                cur["ext"].append(u)
            route.abort()
            return
        route.continue_()

    ctx.route("**/*", route_handler)
    for path in OFFLINE_PAGES:
        ext, cons, perr, bad, notes, widths = [], [], [], [], [], []
        cur["ext"] = ext
        page = R.new_page(ctx, track_errors=False)
        page.on("console", lambda m, cons=cons: cons.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e, perr=perr: perr.append(str(e)))
        page.on("response", lambda r, bad=bad: bad.append("%d %s" % (r.status, r.url)) if r.status >= 400 else None)
        err = ""
        try:
            page.goto(R.url(path), wait_until="load", timeout=30000)
            try:
                page.wait_for_load_state("networkidle", timeout=10000)
            except PWTimeout:
                pass
            page.wait_for_timeout(500)
            widths.append(("首屏", scroll_w(page)))
            if path == PAGE:
                wait_js(page, "() => !!window.__rxn", None, 10000)
                page.evaluate("async () => { await window.__rxn.gate(); return 1; }")
                for key in ("read", "count", "type"):
                    t = tab_to(R, ctx, page, "__rxn", key)
                    if not (t["tab"] == key and t["shown"] and not t["others"]):
                        err = err or "标签页 %s 没切过去：%s" % (key, jd(t))
                    widths.append((key, scroll_w(page)))
                page.evaluate("async () => { await window.__rxn.more(); return 1; }")
                page.wait_for_timeout(600)
                n = page.evaluate("() => document.querySelectorAll('#rxn-more .qz-card[data-qid]').length")
                notes.append("练一练 %d 题" % n)
                if n != 9:
                    err = err or "练一练应有 9 题，实际 %d" % n
                widths.append(("练一练", scroll_w(page)))
            elif path == "chemistry/index.html":
                b = page.evaluate("() => { var a = document.querySelector('a.portal-card[href=\"reaction-micro.html\"]'); if (!a) return null; var g = a.querySelector('.badge'); return { badge: g ? g.textContent.trim() : '', shown: window.__e2e.isShown(a) }; }")
                notes.append("入口 %s" % jd(b))
                if not b or b["badge"] != "初中" or not b["shown"]:
                    err = err or "入口卡片不对：%s" % jd(b)
            else:
                page.wait_for_selector("[data-ck-start]", timeout=15000)
                tap(R, ctx, page, "[data-ck-start]")
                page.wait_for_selector(".ck-card[data-qid]", timeout=15000)
                q1 = page.evaluate("() => document.querySelector('.ck-card').getAttribute('data-qid')")
                notes.append("第 1 题 %s" % q1)
                if q1 != "c-cm-tt-water":
                    err = err or "第 1 题应为 c-cm-tt-water，实际 %s" % q1
                widths.append(("第 1 题", scroll_w(page)))
        except (PWError, PWTimeout) as e:
            err = err or short(e, 200)
        ok = not ext and not cons and not perr and not bad and not err
        parts = ["外部请求 %d" % len(ext), "console.error %d" % len(cons), "pageerror %d" % len(perr), "本地 HTTP≥400 %d" % len(bad)] + notes
        if err:
            parts.append("出错: " + err)
        for lbl, lst in (("外部", ext), ("console", cons), ("pageerror", perr), ("HTTP≥400", bad)):
            if lst:
                parts.append(lbl + ": " + " | ".join(short(c, 120) for c in lst[:3]))
        R.check("page " + path, ok, "；".join(parts), page)
        wmax = max([w for _, w in widths if w is not None] or [0])
        R.check("no_hscroll_390 " + path, bool(widths) and wmax <= 390, "scrollWidth %s" % "、".join("%s %s" % (k, w) for k, w in widths), page)
        page.close()
    cur["ext"] = None
    R.check("external_requests_total", total["ext"] == 0, "共请求 %d 个，其中外部 %d 个" % (total["all"], total["ext"]))


TARGETS_JS = r"""() => {
  var out = [], main = document.querySelector('main');
  var sel = 'button, a[href], select, summary, [role="tab"], [role="button"]';
  Array.prototype.forEach.call(main.querySelectorAll(sel), function (el) {
    if (!window.__e2e.isShown(el)) return;
    // 关联表的标签（linker.js 的 .lk-chip）不在本批范围内（第 1 批 B 记下的问题，本批不修）
    if (el.closest('.lk-chip, .lk-lab, .lk-row')) return;
    var box = el;
    if (el.getAttribute('data-rm-mol')) box = el.querySelector('.rm-hit');   // 分子：看不见的点击区
    var r = box.getBoundingClientRect();
    var name = el.getAttribute('data-rm-mol') || el.getAttribute('data-tab') || (el.textContent || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 16);
    out.push({ name: name, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 });
  });
  return out;
}"""


def sc_cm_targets(R):
    """微观页三个情境（read 的四个反应都看一遍）里所有可点控件 ≥ 44 × 44 px（分子量的是看不见的点击区）。"""
    ctx = R.new_context(mobile=True)
    page = R.new_page(ctx)
    open_page(R, ctx, page)
    seen, small = {}, []

    def scan(label):
        for t in page.evaluate(TARGETS_JS):
            key = t["name"]
            seen[key] = seen.get(key, 0) + 1
            if t["w"] < 44 or t["h"] < 44:
                small.append("%s:%s %s×%s" % (label, key, t["w"], t["h"]))

    for rx in ("tail", "nh3", "h2burn", "meth"):
        tap(R, ctx, page, '[data-rm-read="%s"]' % rx)
        page.evaluate("() => { document.getElementById('rxn-read-adv').open = true; }")
        scan("read/" + rx)
    tab_to(R, ctx, page, "__rxn", "count")
    scan("count(锁定)")
    tab_to(R, ctx, page, "__rxn", "type")
    for rx in ("tail", "ccuo"):
        tap(R, ctx, page, '[data-rm-type-rx="%s"]' % rx)
        scan("type/" + rx)
    page.evaluate("async () => { await window.__rxn.more(); return 1; }")
    page.wait_for_timeout(600)
    scan("练一练")
    mols = sum(1 for k in seen if k.startswith(("before:", "after:")))
    R.check("targets.44", not small and mols >= 20 and len(seen) > 30,
            "检查了 %d 种控件（其中分子 %d 个）；小于 44 px 的：%s" % (len(seen), mols, "；".join(small[:8]) or "无"), page)
    R.shot(page, "targets")
    no_errors_check(R, "no_page_errors", page)


def sc_cm_mobile(R):
    """C-M 手机流程（390×844 触屏）：read（氢气燃烧、二氧化碳制甲醇）、count（预测关卡）、type（四个反应）。"""
    ctx = R.new_context(mobile=True)
    page = R.new_page(ctx)
    open_page(R, ctx, page)
    p0 = progress(page, "chem_micro_tasks")
    R.check("progress.start", p0 == {"read": False, "count": False, "type": False}, "新访客 chem_micro_tasks=%s" % jd(p0), page)

    # ---- read：氢气燃烧（默认） ----
    s = rd(page)
    R.require("read.default", s["id"] == "h2burn", "默认反应 %s" % s["id"], page)
    tap(R, ctx, page, '[data-rm-mol="after:H2O:0"]')
    s = rd(page)
    R.check("read.new_molecule", "新生成的分子，不能划掉" in s["hint"] and s["struck"] == [],
            "点新生成的 H₂O：提示「%s」，划掉的 %s" % (s["hint"], s["struck"]), page)
    tap(R, ctx, page, '[data-rm-mol="after:O2:2"]')
    s = rd(page)
    cls = page.evaluate("() => [document.querySelector('[data-rm-mol=\"after:O2:2\"]').classList.contains('is-struck'), document.querySelectorAll('#rxn-read-fig .rm-mol.is-struck').length]")
    R.check("read.strike_O2", s["struck"] == ["O2"] and s["strikeDone"] and cls == [True, 2],
            "划掉剩余的 O₂：%s，划掉完成=%s，图里划掉的分子 %s" % (s["struck"], s["strikeDone"], cls), page)
    for f in ("H2", "O2", "H2O"):
        tap(R, ctx, page, '[data-rm-inc="%s"]' % f)
    s = rd(page)
    rows = {r["el"]: r["ok"] for r in s["rows"]}
    shown_o = page.evaluate("() => document.querySelector('#rxn-read-atoms tr[data-rm-el=\"O\"] td[data-ok]').textContent")
    R.check("read.222", [c[1] for c in s["coefs"]] == [2, 2, 2] and rows.get("O") is False and rows.get("H") is True and shown_o == "✗" and not s["right"],
            "化学计量数 %s：O 一行 %s（屏幕「%s」），H 一行 %s，方程式显示=%s" % (s["coefs"], rows.get("O"), shown_o, rows.get("H"), s["right"]), page)
    tap(R, ctx, page, '[data-rm-dec="O2"]')
    s = rd(page)
    eq = shown_text(page, "#rxn-read-eq")
    R.check("read.212", [c[1] for c in s["coefs"]] == [2, 1, 2] and all(r["ok"] for r in s["rows"]) and s["right"] and eq and "2H₂ + O₂" in eq and "点燃" in eq and "2H₂O" in eq,
            "调成 2、1、2：全部 ✓=%s，方程式「%s」" % (all(r["ok"] for r in s["rows"]), eq), page)
    R.shot(page, "read_h2burn")
    # 全部 ✓ 但不是最简（4、2、4）：提示化成最简整数比，不显示方程式；再调回 2、1、2
    for f in ("H2", "H2", "O2", "H2O", "H2O"):
        tap(R, ctx, page, '[data-rm-inc="%s"]' % f)
    s = rd(page)
    R.check("read.424", [c[1] for c in s["coefs"]] == [4, 2, 4] and s["allOk"] and not s["simplest"] and not s["right"]
            and "化成最简整数比" in s["msg"] and shown_text(page, "#rxn-read-eq") is None,
            "调成 %s：全部 ✓=%s，提示「%s」" % (s["coefs"], s["allOk"], s["msg"]), page)
    for f in ("H2", "H2", "O2", "H2O", "H2O"):
        tap(R, ctx, page, '[data-rm-dec="%s"]' % f)
    s = rd(page)
    R.check("read.212_again", [c[1] for c in s["coefs"]] == [2, 1, 2] and s["right"], "调回 %s：方程式显示=%s" % (s["coefs"], s["right"]), page)
    # ---- read：二氧化碳制甲醇 ----
    tap(R, ctx, page, '[data-rm-read="meth"]')
    tap(R, ctx, page, '[data-rm-mol="after:H2:4"]')
    tap(R, ctx, page, '[data-rm-inc="H2"]')
    tap(R, ctx, page, '[data-rm-inc="H2"]')
    s = rd(page)
    eq = shown_text(page, "#rxn-read-eq")
    R.check("read.meth", s["struck"] == ["H2"] and [c[1] for c in s["coefs"]] == [1, 3, 1, 1] and s["right"] and eq and "CO₂ + 3H₂" in eq and "CH₃OH + H₂O" in eq,
            "划掉剩余的 H₂ %s，化学计量数 %s，方程式「%s」" % (s["struck"], s["coefs"], eq), page)
    tap(R, ctx, page, "#rxn-read-adv > summary")
    page.select_option("#rxn-mass-a", "CO2")
    page.select_option("#rxn-mass-b", "H2")
    mass = shown_text(page, "#rxn-mass-out")
    R.check("read.mass", mass and "22∶3" in mass and "(44 × 1)∶(2 × 3)" in mass, "进阶质量比：「%s」" % mass, page)
    R.check("read.task", page.evaluate("() => window.__rxn.tasks().read") and sorted(rd(page)["solved"]) == ["h2burn", "meth"],
            "写对 %s（其中划掉了剩余分子的 %s），read 完成" % (rd(page)["solved"], rd(page)["leftoverOK"]), page)

    # ---- count：预测关卡 ----
    t = tab_to(R, ctx, page, "__rxn", "count")
    R.require("count.tab", t["tab"] == "count" and t["shown"], "切到 count：%s" % jd(t), page)
    wait_card(R, page, "#qz-count-ans", QID)
    lk = page.evaluate("() => window.__e2e.lock('#rxn-count-stage')")
    dis = page.evaluate("() => document.querySelector('[data-rm-next]').disabled")
    R.check("count.locked", lk["attr"] == "true" and lk["shown"] and dis and page.evaluate("() => window.__rxn.count().locked"),
            "第一次打开锁定：data-qz-locked=%r，遮罩可见=%s，「下一步」禁用=%s" % (lk["attr"], lk["shown"], dis), page)
    R.shot(page, "count_locked")
    predict_ext(R, ctx, page, "#qz-count-ans", "a", "sure", "count.")
    c = page.evaluate("() => window.__rxn.count()")
    R.check("count.unlocked", c["locked"] is False and c["id"] == "tail", "提交预测后解锁：%s" % jd(c), page)
    tap(R, ctx, page, "[data-rm-next]")
    page.wait_for_timeout(450)
    c1 = page.evaluate("() => window.__rxn.count()")
    tap(R, ctx, page, "[data-rm-next]")
    page.wait_for_timeout(450)
    c = page.evaluate("() => window.__rxn.count()")
    board = {r["key"]: (r["before"], r["now"]) for r in c["board"]}
    txt = shown_text(page, "#rxn-count-board")
    R.check("count.step1", c1["step"] == 1 and {r["key"]: r["now"] for r in c1["board"]}.get("mol") == "", "第 2 步分子拆开：%s" % jd(c1["board"]), page)
    R.check("count.tail_board", c["step"] == 2 and board.get("mol") == ("4", "3") and board.get("C") == ("2", "2") and board.get("N") == ("2", "2") and board.get("O") == ("4", "4")
            and txt and "4 个 3 个" in txt and c["sum"],
            "尾气放到最后一步：计数板 %s；屏幕「%s」；结论句显示=%s" % (jd(board), txt, c["sum"]), page)
    rec = finish_ext(R, ctx, page, "#qz-count-ans", EXPLAIN, ("guest", "saved"), "count.")
    R.check("count.feedback", wait_ext(R, page, "#qz-count-ans", ["feedback"]) and page.evaluate("() => window.__rxn.tasks().count"),
            "看对比 → 解释 → 反馈（记录 %r），count 完成" % rec.get("state"), page)
    R.shot(page, "count_feedback")

    # ---- type ----
    tab_to(R, ctx, page, "__rxn", "type")

    def judge(rx, kinds, typ):
        tap(R, ctx, page, '[data-rm-type-rx="%s"]' % rx)
        for f, v in kinds:
            tap(R, ctx, page, '[data-rm-kind="%s:%s"]' % (f, v))
        tap(R, ctx, page, '[data-rm-type="%s"]' % typ)
        tap(R, ctx, page, "[data-rm-check]")
        return page.evaluate("() => window.__rxn.type()"), shown_text(page, "#rxn-type-res")

    tail_k = [("CO", "compound"), ("NO", "compound"), ("CO2", "compound"), ("N2", "element")]
    x, res = judge("tail", tail_k, "displace")
    R.check("type.tail_wrong", x["checked"] and not x["checked"]["solved"] and res and "反应物都是化合物" in res and "tail" not in x["solved"],
            "尾气故意选置换：「%s」" % short(res, 200), page)
    tap(R, ctx, page, '[data-rm-type="none"]')
    tap(R, ctx, page, "[data-rm-check]")
    x = page.evaluate("() => window.__rxn.type()")
    res = shown_text(page, "#rxn-type-res")
    R.check("type.tail", x["solved"].get("tail") == "none" and "氧化物" in (res or ""), "尾气改选「都不是」：%s；核对表「%s」" % (jd(x["solved"]), short(res, 160)), page)
    x, _ = judge("nh3", [("N2", "element"), ("H2", "element"), ("NH3", "compound")], "combine")
    R.check("type.nh3", x["solved"].get("nh3") == "combine", "合成氨：化合反应 %s" % jd(x["checked"]), page)
    x, _ = judge("water", [("H2O", "compound"), ("H2", "element"), ("O2", "element")], "decompose")
    R.check("type.water", x["solved"].get("water") == "decompose", "电解水：分解反应 %s" % jd(x["checked"]), page)
    # 二氧化碳制甲醇：示意图个数照模型（反应后还画着 1 个没参加反应的 H₂），小字点明它不是生成物
    tap(R, ctx, page, '[data-rm-type-rx="meth"]')
    mc = page.evaluate("""() => { var o = {}; Array.prototype.forEach.call(document.querySelectorAll('#rxn-type-fig [data-rm-mol]'), function (g) {
      var p = g.getAttribute('data-rm-mol').split(':'); o[p[0] + ':' + p[1]] = (o[p[0] + ':' + p[1]] || 0) + 1; }); return o; }""")
    mn = shown_text(page, "#rxn-type-mnote")
    R.check("type.meth_picture", mc == {"before:CO2": 2, "before:H2": 7, "after:CH3OH": 2, "after:H2O": 2, "after:H2": 1} and mn and "没有参加反应" in mn,
            "甲醇示意图 %s；小字「%s」" % (jd(mc), mn), page)
    x, _ = judge("ccuo", [("C", "element"), ("CuO", "compound"), ("Cu", "element"), ("CO2", "compound")], "displace")
    note = shown_text(page, "#rxn-type-cnote")
    R.check("type.ccuo", x["solved"].get("ccuo") == "displace" and note and "由原子直接构成" in note, "木炭还原氧化铜：置换反应；小字「%s」" % note, page)
    R.check("type.task", page.evaluate("() => window.__rxn.tasks().type"), "判断对 4 个（含「都不是」）：%s" % x["tally"], page)
    p1 = progress(page, "chem_micro_tasks")
    R.check("progress.all", p1 == {"read": True, "count": True, "type": True}, "chem_micro_tasks=%s" % jd(p1), page)
    done = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.rm-tab'), function (b) { return b.classList.contains('is-done'); })")
    R.check("tabs.done_marks", done == [True, True, True], "三个标签上的 ✓：%s" % done, page)
    R.check("no_hscroll", scroll_w(page) <= 390, "scrollWidth=%s" % scroll_w(page), page)
    R.shot(page, "type", full=True)
    no_errors_check(R, "no_page_errors", page)


TAB_NAMES = [("read", "读图配平", "划掉 · 配平"), ("count", "数分子和原子", "拆开 · 重组"), ("type", "判断反应类型", "单质 · 化合物")]


def sc_cm_tabs(R):
    """第 2 批 B 补丁：390 px 宽时三个标签页是新名字，大字各自只占一行（高度不超过一行行高的 1.3 倍）；?task=count 照常打开 count。
    （任务完成、进度键 chem_micro_tasks 由 cm_mobile 检查。）"""
    ctx = R.new_context(mobile=True)
    page = R.new_page(ctx)
    open_page(R, ctx, page)
    tabs = page.evaluate("""() => Array.prototype.map.call(document.querySelectorAll('.rm-tab'), function (t) {
      var b = t.querySelector('b'), sm = t.querySelector('small'), cs = getComputedStyle(b);
      var lh = parseFloat(cs.lineHeight); if (!(lh > 0)) lh = parseFloat(cs.fontSize) * 1.2;
      return { task: t.getAttribute('data-tab'), id: t.id, b: b.textContent.trim(), small: sm.textContent.trim(), h: b.getBoundingClientRect().height, lh: lh, w: window.innerWidth }; })""")
    got = [(t["task"], t["b"], t["small"]) for t in tabs]
    R.check("tabs.names", got == TAB_NAMES and [t["id"] for t in tabs] == ["rxn-tab-read", "rxn-tab-count", "rxn-tab-type"],
            "三个标签页：%s" % jd(got), page)
    one = [t["h"] <= t["lh"] * 1.3 for t in tabs]
    R.check("tabs.one_line_390", all(one) and tabs and tabs[0]["w"] == 390,
            "视口 %s px；大字高度 / 行高：%s" % (tabs[0]["w"] if tabs else None, "、".join("%s %.1f/%.1f" % (t["b"], t["h"], t["lh"]) for t in tabs)), page)
    R.shot(page, "tabs_390")
    open_page(R, ctx, page, "?task=count")
    t = page.evaluate("() => ({ tab: window.__rxn.tab(), shown: window.__e2e.isShown(document.getElementById('rxn-count')), sel: document.getElementById('rxn-tab-count').getAttribute('aria-selected') })")
    R.check("deeplink.count", t["tab"] == "count" and t["shown"] and t["sel"] == "true", "?task=count：%s" % jd(t), page)
    R.check("no_hscroll", scroll_w(page) <= 390, "scrollWidth=%s" % scroll_w(page), page)
    no_errors_check(R, "no_page_errors", page)


def sc_cm_words(R):
    """界面用词：三个情境的各种状态 + 练一练展开后，渲染文字（含 svg）里不出现禁用词。"""
    ctx = R.new_context(mobile=True)
    page = R.new_page(ctx)
    open_page(R, ctx, page)
    texts, hits = [], []

    def snap(label):
        for t in page.evaluate("() => window.__e2e.texts()"):
            texts.append(t)
            for w in FORBIDDEN:
                if w in t:
                    hits.append("%s:%s「%s」" % (label, w, short(t, 40)))

    for rx in ("tail", "nh3", "h2burn", "meth"):
        tap(R, ctx, page, '[data-rm-read="%s"]' % rx)
        page.evaluate("() => { document.getElementById('rxn-read-adv').open = true; }")
        snap("read/" + rx)
    tab_to(R, ctx, page, "__rxn", "count")
    snap("count")
    tab_to(R, ctx, page, "__rxn", "type")
    for rx in ("tail", "nh3", "water", "meth", "ccuo"):
        tap(R, ctx, page, '[data-rm-type-rx="%s"]' % rx)
        snap("type/" + rx)
    page.evaluate("async () => { await window.__rxn.more(); return 1; }")
    page.wait_for_timeout(800)
    snap("练一练")
    allt = "".join(texts)
    R.check("words", not hits and len(allt) > 2000, "渲染文字 %d 字，禁用词 %s" % (len(allt), "；".join(hits[:5]) or "无"), page)
    no_errors_check(R, "no_page_errors", page)


def sc_cm_closed(R):
    """闭环（新账号）：预测关卡选 a +「有把握」→ 尾气放到最后一步 → 看对比 → 解释 → 错题本 mc-moleculecount；
    第二天 review.html：这个标签可重测的题正好是 c-cm-tt-water、c-cm-tt-atoms、c-cm-tr-nh3（没有 c-cm-poe），出的那道题在其中。"""
    ctx = R.new_context(mobile=False)
    page = R.new_page(ctx)
    R.set_day(ctx, 0)
    page.goto(R.url(PAGE + "?task=count"), wait_until="load")
    R.register(page, R.new_user("l"))
    open_page(R, ctx, page, "?task=count")
    wait_card(R, page, "#qz-count-ans", QID)
    predict_ext(R, ctx, page, "#qz-count-ans", "a", "sure", "gate.")
    tap(R, ctx, page, "[data-rm-next]")
    page.wait_for_timeout(450)
    tap(R, ctx, page, "[data-rm-next]")
    page.wait_for_timeout(450)
    rec = finish_ext(R, ctx, page, "#qz-count-ans", EXPLAIN, ("saved",), "gate.")
    R.require("gate.saved", rec.get("state") == "saved", "记录行 %r：%s" % (rec.get("state"), short(rec.get("text"), 120)), page)
    ms = R.mistakes(page)
    mk = ms.get("mc-moleculecount")
    R.require("mistake.exists", mk is not None, "api/mistakes 里有 mc-moleculecount；现有 %s" % list(ms), page)
    rv = mk.get("review") or {}
    R.check("mistake.fields", mk.get("origin") == "quiz" and mk.get("subject") == "chemistry" and QID in (mk.get("qids") or []) and rv.get("due") == iso(R.day(1)),
            "origin=%r subject=%r qids=%r due=%r" % (mk.get("origin"), mk.get("subject"), mk.get("qids"), rv.get("due")), page)
    R.set_day(ctx, 1)
    page.goto(R.url("review.html"), wait_until="load")
    st = wait_review_state(R, page, ("list", "empty", "guest", "run", "summary"))
    R.require("D1.list", st == "list", ".qz-review data-state=%r" % st, page)
    pool = page.evaluate("""async () => { var b = await window.ABSLabQuiz.load();
      return b.items.filter(function (it) { return it.retest === true && !it.widget &&
        it.answer.options.concat(it.reason ? it.reason.options : []).some(function (o) { return o.mc === 'moleculecount'; }); }).map(function (it) { return it.id; }).sort(); }""")
    tap(R, ctx, page, "[data-qz-start]")
    try:
        page.wait_for_selector(".qz-review .qz-card[data-qid]", timeout=15000)
    except PWTimeout:
        R.require("D1.card", False, "重测里没有题目卡片", page)
    qid = page.evaluate("() => { var c = document.querySelectorAll('.qz-review .qz-card[data-qid]'); return c.length ? c[c.length - 1].getAttribute('data-qid') : null; }")
    want = ["c-cm-tr-nh3", "c-cm-tt-atoms", "c-cm-tt-water"]
    R.check("D1.pool", pool == want, "带 moleculecount、可重测的题：%s（应为 %s，没有 c-cm-poe）" % (pool, want), page)
    R.check("D1.served", qid in want and qid != QID and qid == "c-cm-tr-nh3", "第二天重测出的题 %r（同等条件下按 id 取第一道）" % qid, page)
    R.shot(page, "review")
    no_errors_check(R, "no_page_errors", page)


SCENARIOS = {"cm_offline": sc_cm_offline, "cm_targets": sc_cm_targets, "cm_mobile": sc_cm_mobile, "cm_words": sc_cm_words, "cm_closed": sc_cm_closed, "cm_tabs": sc_cm_tabs}


def main():
    ap = argparse.ArgumentParser(description="ABS-LAB 第 2 批 B · C-M 端到端测试")
    ap.add_argument("--only", default="", help="只跑这些场景，逗号分隔：" + ",".join(SCENARIOS))
    ap.add_argument("--headed", action="store_true")
    ap.add_argument("--port", type=int, default=8096)
    ap.add_argument("--no-server", action="store_true")
    args = ap.parse_args()
    only = [s.strip() for s in args.only.split(",") if s.strip()] or list(SCENARIOS)
    bad = [s for s in only if s not in SCENARIOS]
    if bad:
        ap.error("未知场景 %s" % bad)
    os.makedirs(OUT, exist_ok=True)
    base = "http://localhost:%d/abs-lab/" % args.port
    proc = log = None
    rows, t_all = [], time.time()
    try:
        if not args.no_server:
            proc, log = start_server(args.port, os.path.join(OUT, "e2e2b_cm_dev-server.log"))
        print("ABS-LAB 第 2 批 B · C-M 端到端测试：%s；场景 %s" % (base, ", ".join(only)), flush=True)
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=not args.headed)
            R = Runner(args, browser, base)
            for name in only:
                R.scen = name
                print("---- %s ----" % name, flush=True)
                n0 = len(R.rows)
                try:
                    SCENARIOS[name](R)
                except StepFail as e:
                    R.info("场景中止：%s" % short(e, 300))
                except Exception as e:
                    tb = traceback.format_exc().strip().splitlines()
                    R.check("exception", False, "%s: %s | %s" % (type(e).__name__, short(e, 300), " / ".join(l.strip() for l in tb[-4:])), R.last_page)
                finally:
                    for _, kind, u, msg in R.errors_of(name)[:8]:
                        R.info("页面报错 %s @ %s: %s" % (kind, u.replace(base, ""), short(msg, 200)))
                    R.close_contexts()
                if len(R.rows) == n0:
                    R.check("ran", False, "场景没有产生任何检查")
            rows = R.rows
            browser.close()
    except RuntimeError as e:
        rows.append(("setup", "dev-server", False, str(e)))
        print("FAIL  setup  %s" % e, flush=True)
    finally:
        stop_server(proc, log)
    print("\n==== 汇总（用时 %.0f s）====" % (time.time() - t_all))
    any_fail = False
    for s in only:
        rs = [r for r in rows if r[0] == s]
        npass = sum(1 for r in rs if r[2])
        nfail = sum(1 for r in rs if not r[2])
        if nfail or not rs:
            any_fail = True
        print("%-12s %4d 通过 %4d 失败  %s" % (s, npass, nfail, "未运行" if not rs else ("PASS" if nfail == 0 else "FAIL")))
    if any(r[0] == "setup" for r in rows):
        any_fail = True
    return 1 if any_fail else 0


if __name__ == "__main__":
    sys.exit(main())
