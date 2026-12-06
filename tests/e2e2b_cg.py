#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""ABS-LAB 第 2 批 B · C-G「气体制取装置」端到端测试（任务书第 8.C 节中与 C-G 有关的条目）。

用法：
    python3 tests/e2e2b_cg.py                     # 全部场景（自己启动 dev-server，默认端口 8097）
    python3 tests/e2e2b_cg.py --only cg_mobile --port 8097
    python3 tests/e2e2b_cg.py --no-server --port 8095

场景（模块级字典 SCENARIOS，集成时并进 tests/e2e_batch2b.py）：
    cg_offline   断网：气体页、化学学科页、check.html?m=cg&t=pre；外部请求 0、console.error / pageerror 0、390 px 无横向滚动
    cg_hit       本页全部可点控件（标签页、药品、装置卡、改法、气体、收集方法、验满、瓶里装什么、管口、练一练里的题目控件……）≥ 44 × 44
    cg_mobile    手机流程（8.C 第 4 条）：pick、collect、bottle 逐步照做，三个任务都完成
    cg_words     界面用词：渲染出来的文字里不出现高中化学的说法
    cg_links     #qz- 深链、linker lab 模式的反向知识点、页面信息、「减少动画」、820 / 1280 px 无横向滚动
    cg_lime      第 2 批 B 补丁：澄清石灰水只认 CO₂（O₂ 长管进不算做对）；NH₃ 通入石灰水被吸收
场景函数只用 R（Runner）：地址从 R.url() 取，不依赖端口常量。截图放 tests/__out__/e2e2b_cg_*.png（不提交）。
"""

import argparse
import os
import re
import sys
import time
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
import e2e_batch1b as B  # noqa: E402（没装 Playwright 时它自己打印「未运行」并退出 2）
from e2e_batch1b import (  # noqa: E402
    PWError, PWTimeout, StepFail, OUT,
    wait_js, tap, wait_ext, wait_card, predict_ext, finish_ext,
    no_errors_check, progress, scroll_w, short, jd, start_server, stop_server,
)
from urllib.parse import urlparse  # noqa: E402

PAGE = "chemistry/gas-lab.html"
QID = "c-cg-poe"
FORBIDDEN_CHEM = ["物质的量", "mol", "摩尔", "离子方程式", "电离", "氧化剂", "还原剂", "化合价升降"]
EXPLAIN = "氧气聚在瓶的上方把水从长管压出去"


def new_ctx(R, mobile=True):
    return R.new_context(mobile=mobile)


def shot(R, page, label, full=False):
    try:
        page.wait_for_timeout(1300)  # CSS 动画（约 1.1 s）走完再截图
        safe = re.sub(r"[^A-Za-z0-9_.-]+", "_", label)[:80]
        page.screenshot(path=os.path.join(OUT, "e2e2b_cg_%s_%s.png" % (R.scen, safe)), full_page=full, timeout=10000)
    except Exception as e:
        R.info("截图失败 %s: %s" % (label, e))


def shown_text(page, sel):
    return page.evaluate("(s) => { var e = document.querySelector(s); return e && window.__e2e.isShown(e) ? e.innerText.replace(/\\s+/g, ' ').trim() : null; }", sel)


def open_gas(R, ctx, path=PAGE):
    page = R.new_page(ctx)
    page.goto(R.url(path), wait_until="load")
    wait_js(page, "() => !!window.__gas", None, 10000)
    page.evaluate("async () => { await window.__gas.gate(); return 1; }")
    return page


def tab_to(R, ctx, page, key):
    tap(R, ctx, page, '[role=tab][data-tab="%s"]' % key)
    page.wait_for_timeout(250)
    return page.evaluate("""(k) => {
      var all = Array.prototype.slice.call(document.querySelectorAll('section[data-task]'));
      var me = document.querySelector('section[data-task="' + k + '"]');
      return { tab: window.__gas.tab(), shown: window.__e2e.isShown(me),
               others: all.filter(function (s) { return s !== me && window.__e2e.isShown(s); }).map(function (s) { return s.getAttribute('data-task'); }) }; }""", key)


# ------------------------------------------------------------------ 场景 ----

def sc_cg_offline(R):
    """断网：主机不是 localhost 的请求记下并中止；390×844 触屏逐页打开，console.error、pageerror 都是 0，没有横向滚动。"""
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
    for path in (PAGE, "chemistry/index.html", "check.html?m=cg&t=pre"):
        ext, cons, perr, bad, notes = [], [], [], [], []
        cur["ext"] = ext
        page = R.new_page(ctx, track_errors=False)
        page.on("console", lambda m, cons=cons: cons.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e, perr=perr: perr.append(str(e)))
        page.on("response", lambda r, bad=bad: bad.append("%d %s" % (r.status, r.url)) if r.status >= 400 else None)
        widths, err = [], ""
        try:
            page.goto(R.url(path), wait_until="load", timeout=30000)
            try:
                page.wait_for_load_state("networkidle", timeout=10000)
            except PWTimeout:
                pass
            page.wait_for_timeout(500)
            widths.append(("首屏", scroll_w(page)))
            if path == PAGE:
                wait_js(page, "() => !!window.__gas", None, 10000)
                page.evaluate("async () => { await window.__gas.gate(); return 1; }")
                for key in ("pick", "collect", "bottle"):
                    t = tab_to(R, ctx, page, key)
                    ok = t["tab"] == key and t["shown"] and not t["others"]
                    notes.append("%s:%s" % (key, "显示" if ok else "没显示"))
                    if not ok:
                        err = err or "标签页 %s 没切过去：%s" % (key, jd(t))
                    widths.append((key, scroll_w(page)))
                page.evaluate("async () => { await window.__gas.more(); return 1; }")
                page.wait_for_timeout(500)
                n = page.evaluate("() => document.querySelectorAll('#gas-more .qz-card[data-qid]').length")
                notes.append("练一练 %d 题" % n)
                if n != 9:
                    err = err or "练一练应有 9 题，实际 %d" % n
                widths.append(("练一练", scroll_w(page)))
            elif path == "chemistry/index.html":
                b = page.evaluate("() => { var a = document.querySelector('a.portal-card[href=\"gas-lab.html\"]'); if (!a) return null; var g = a.querySelector('.badge'); return { badge: g ? g.textContent.trim() : '', shown: window.__e2e.isShown(a) }; }")
                notes.append("入口 %s" % jd(b))
                if not b or b["badge"] != "初中" or not b["shown"]:
                    err = err or "入口卡片不对：%s" % jd(b)
            else:
                page.wait_for_selector("[data-ck-start]", timeout=15000)
                tap(R, ctx, page, "[data-ck-start]")
                try:
                    page.wait_for_selector(".ck-card[data-qid]", timeout=15000)
                    q1 = page.evaluate("() => document.querySelector('.ck-card').getAttribute('data-qid')")
                    notes.append("第 1 题 %s" % q1)
                    if q1 != "c-cg-tt-gen":
                        err = err or "第 1 题应是 c-cg-tt-gen，实际 %s" % q1
                except PWTimeout:
                    err = err or "开始以后没有看到第 1 题"
                widths.append(("第 1 题", scroll_w(page)))
        except (PWError, PWTimeout) as e:
            err = err or short(e, 200)
        ok = not ext and not cons and not perr and not bad and not err
        parts = ["外部请求 %d" % len(ext), "console.error %d" % len(cons), "pageerror %d" % len(perr), "本地 HTTP≥400 %d" % len(bad)]
        if notes:
            parts.append("，".join(notes))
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
    R.check("external_requests_total", total["ext"] == 0, "共发出请求 %d 个，其中外部请求 %d 个" % (total["all"], total["ext"]))


HIT_JS = r"""(label) => {
  var sel = 'button, a[href], [role="tab"], [role="button"], summary, input, select, textarea, [tabindex]:not([tabindex="-1"])';
  var out = [], seen = 0;
  Array.prototype.forEach.call(document.querySelectorAll('main ' + sel.split(', ').join(', main ')), function (el) {
    if (!window.__e2e.isShown(el)) return;
    if (el.closest('.lk-chip') || el.closest('.lk-pop')) return;          // 导图标签（linker.js，第 1 批 B 记下的问题，这次不做）
    if (el.tagName === 'INPUT' && (el.type === 'radio' || el.type === 'checkbox') && el.closest('label')) el = el.closest('label');
    var r = el.getBoundingClientRect();
    seen++;
    if (r.width < 43.5 || r.height < 43.5) {
      var id = el.getAttribute('data-gas-tube') || el.getAttribute('data-tab') || el.getAttribute('data-gas-reagent') || el.className || el.tagName;
      out.push(label + ':' + el.tagName + '[' + String(id).slice(0, 40) + '] ' + Math.round(r.width) + '×' + Math.round(r.height) + ' 「' + (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 16) + '」');
    }
  });
  return { bad: out, n: seen };
}"""


def sc_cg_hit(R):
    """点击区：每个状态下 main 里所有看得见的可点控件（含透明的管口按钮、练一练题目里的控件）宽高都不小于 44 px。"""
    ctx = new_ctx(R)
    page = open_gas(R, ctx)
    bad, count, total = [], 0, [0]

    def scan(label):
        nonlocal count
        r = page.evaluate(HIT_JS, label)
        bad.extend(r["bad"])
        total[0] += r["n"]
        count += 1

    scan("pick")
    page.evaluate("() => { document.getElementById('gas-pick-adv').open = true; }")
    page.wait_for_timeout(200)
    scan("pick_adv")
    tab_to(R, ctx, page, "collect")
    tap(R, ctx, page, '[data-gas-method="up"]')
    scan("collect")
    tab_to(R, ctx, page, "bottle")
    scan("bottle_locked")
    tubes = page.evaluate("""() => Array.prototype.map.call(document.querySelectorAll('[data-gas-tube]'), function (b) {
      var r = b.getBoundingClientRect(); return [b.getAttribute('data-gas-tube'), Math.round(r.width), Math.round(r.height)]; })""")
    R.check("hit.tubes", len(tubes) == 2 and all(w >= 44 and h >= 44 for _, w, h in tubes), "两个管口按钮 %s" % tubes, page)
    page.evaluate("async () => { await window.__gas.more(); return 1; }")
    page.wait_for_timeout(600)
    scan("practice")
    R.check("hit.all_44", not bad and total[0] > 60, "扫了 %d 个状态、%d 个控件；小于 44×44 的：%s" % (count, total[0], "；".join(bad[:12]) or "无"), page)
    shot(R, page, "hit", full=True)
    no_errors_check(R, "no_page_errors", page)


def sc_cg_mobile(R):
    """C-G 手机流程（390×844 触屏，任务书 8.C 第 4 条）。"""
    ctx = new_ctx(R)
    page = open_gas(R, ctx)
    p0 = progress(page, "chem_gas_tasks")
    R.check("progress.start", isinstance(p0, dict) and not any(p0.get(k) for k in ("pick", "collect", "bottle")), "新访客 chem_gas_tasks=%s" % jd(p0), page)

    # ---- pick ----
    def gen(reagent, g):
        tap(R, ctx, page, '[data-gas-reagent="%s"]' % reagent)
        tap(R, ctx, page, '[data-gas-gen="%s"]' % g)
        return page.evaluate("() => window.__gas.pick()"), shown_text(page, "#gas-pick-msg")
    s, msg = gen("h2o2", "heat")
    R.check("pick.h2o2_A", s["ok"] is False and "先看反应物的状态和要不要加热" in (msg or "") and
            page.evaluate("() => document.querySelector('[data-gas-gen=\"heat\"]').getAttribute('data-res')") == "bad",
            "过氧化氢选 A：「%s」" % msg, page)
    tap(R, ctx, page, '[data-gas-gen="liquid"]')
    s = page.evaluate("() => window.__gas.pick()")
    msg = shown_text(page, "#gas-pick-msg")
    R.check("pick.h2o2_B", s["ok"] is True and "常温" in (msg or "") and "h2o2" in s["solved"], "改选 B：「%s」" % msg, page)
    res = {}
    for r, g in (("kmno4", "heat"), ("nh4cl", "heat"), ("zn", "liquid")):
        s, msg = gen(r, g)
        res[r] = (s["ok"], msg)
    R.check("pick.others", all(v[0] is True for v in res.values()) and "反应物都是固体，需要加热" in res["nh4cl"][1],
            "高锰酸钾 A、氯化铵 A、锌粒 B：%s" % jd(res), page)
    tap(R, ctx, page, "#gas-pick-adv > summary")
    tap(R, ctx, page, '[data-gas-reagent="h2o2"]')
    tap(R, ctx, page, '[data-gas-variant="plate"]')
    vm = shown_text(page, "#gas-variant-msg")
    R.check("pick.plate_h2o2", "二氧化锰是粉末" in (vm or "") and page.evaluate("() => window.__gas.pick().variantOk") is False,
            "过氧化氢 + 多孔隔板：「%s」" % vm, page)
    tap(R, ctx, page, '[data-gas-variant="sep"]')
    vm2 = shown_text(page, "#gas-variant-msg")
    R.check("pick.sep", "控制液体滴加的速率" in (vm2 or ""), "分液漏斗：「%s」" % vm2, page)
    s = page.evaluate("() => window.__gas.pick()")
    R.check("pick.task", page.evaluate("() => window.__gas.tasks().pick") is True and sorted(s["solved"]) == ["h2o2", "kmno4", "nh4cl", "zn"],
            "选对过 %s；pick 完成" % s["solved"], page)
    shot(R, page, "pick", full=True)

    # ---- collect ----
    t = tab_to(R, ctx, page, "collect")
    R.require("collect.tab", t["tab"] == "collect" and t["shown"], "切到 collect：%s" % jd(t), page)

    def col(g, m):
        tap(R, ctx, page, '[data-gas-gas="%s"]' % g)
        tap(R, ctx, page, '[data-gas-method="%s"]' % m)
        page.wait_for_timeout(150)
        return page.evaluate("() => window.__gas.collect()"), shown_text(page, "#gas-collect-msg")
    c, msg = col("CO2", "down")
    R.check("collect.co2_down", c["ok"] is False and "二氧化碳比空气重，会从朝下的瓶口沉出去" in (msg or ""), "CO₂ 向下排空气法：「%s」" % msg, page)
    tap(R, ctx, page, '[data-gas-method="up"]')
    c = page.evaluate("() => window.__gas.collect()")
    R.check("collect.co2_up", c["ok"] is True and c["method"] == "up", "CO₂ 改选向上排空气法：%s" % jd(c), page)
    c, msg = col("O2", "up")
    vis = page.evaluate("() => window.__e2e.isShown(document.querySelector('[data-gas-verify]'))")
    R.check("collect.o2_up", c["ok"] is True and vis, "O₂ 向上排空气法：ok=%s，「验满」按钮可见=%s" % (c["ok"], vis), page)
    tap(R, ctx, page, "[data-gas-verify]")
    vm = shown_text(page, "#gas-verify-msg")
    glow = page.evaluate("() => !!document.querySelector('#gas-collect-scene .g-flame')")
    R.check("collect.o2_verify", "复燃" in (vm or "") and "瓶口" in (vm or "") and glow, "验满：「%s」，瓶口木条上有火焰=%s" % (vm, glow), page)
    shot(R, page, "collect_verify")
    c, msg = col("H2", "down")
    c2, msg2 = col("NH3", "down")
    R.check("collect.h2_nh3", c["ok"] is True and c2["ok"] is True, "H₂ 向下：%s；NH₃ 向下：%s" % (msg, msg2), page)
    c = page.evaluate("() => window.__gas.collect()")
    R.check("collect.task", page.evaluate("() => window.__gas.tasks().collect") is True and c["solved"] == ["O2", "CO2", "H2", "NH3"],
            "四种气体都选对过：%s；collect 完成" % c["solved"], page)

    # ---- bottle：预测关卡 ----
    t = tab_to(R, ctx, page, "bottle")
    R.require("bottle.tab", t["tab"] == "bottle" and t["shown"], "切到 bottle：%s" % jd(t), page)
    wait_card(R, page, "#qz-bottle-ans", QID)
    lk = page.evaluate("() => window.__e2e.lock('#gas-bottle-stage')")
    dis = page.evaluate("() => Array.prototype.every.call(document.querySelectorAll('[data-gas-tube], [data-gas-mode], [data-gas-bgas]'), function (b) { return b.disabled; })")
    R.check("bottle.locked", lk["attr"] == "true" and lk["shown"] and dis and page.evaluate("() => window.__gas.bottle().locked"),
            "第一次打开锁定：data-qz-locked=%r，遮罩可见=%s，按钮全禁用=%s" % (lk["attr"], lk["shown"], dis), page)
    shot(R, page, "bottle_locked")
    predict_ext(R, ctx, page, "#qz-bottle-ans", "b", "sure", "bottle.")
    b = page.evaluate("() => window.__gas.bottle()")
    R.check("bottle.unlocked", b["locked"] is False and b["mode"] == "water" and b["gas"] == "O2", "提交预测后解锁：%s" % jd(b), page)

    def push(mode, g, tube):
        tap(R, ctx, page, '[data-gas-mode="%s"]' % mode)
        tap(R, ctx, page, '[data-gas-bgas="%s"]' % g)
        tap(R, ctx, page, '[data-gas-tube="%s"]' % tube)
        page.wait_for_timeout(150)
        return page.evaluate("() => window.__gas.bottle()"), shown_text(page, "#gas-bottle-msg")
    b, msg = push("water", "O2", "long")
    R.check("bottle.water_long", b["ok"] is False and b["code"] == "escape" and "水排不出去" in (msg or "") and
            b["tried"] == {"long": True, "short": False} and b["gateDone"] is False,
            "装满水 + O₂ 点长管：「%s」；只试了长管，关卡未完成=%s" % (msg, not b["gateDone"]), page)
    b, msg = push("water", "O2", "short")
    out = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('#gas-bottle-svg .g-tx'), function (t) { return t.textContent; })")
    R.check("bottle.water_short", b["ok"] is True and "水从伸到瓶底的长管排出" in (msg or "") and "水出" in out and b["gateDone"],
            "点短管：「%s」，图上 %s，预测关卡完成条件=%s" % (msg, out, b["gateDone"]), page)
    shot(R, page, "bottle_water_short")
    cases = {}
    for mode, g, tube in (("air", "CO2", "long"), ("air", "H2", "short"), ("dry", "O2", "long"), ("lime", "CO2", "long")):
        b, msg = push(mode, g, tube)
        cases["%s+%s+%s" % (mode, g, tube)] = (b["ok"], b["turbid"], msg)
    R.check("bottle.four_ok", all(v[0] is True for v in cases.values()) and cases["lime+CO2+long"][1] is True and "变浑浊" in cases["lime+CO2+long"][2],
            "空气 + CO₂ 长管、空气 + H₂ 短管、浓硫酸 + O₂ 长管、石灰水 + CO₂ 长管：%s" % jd(cases), page)
    b, msg = push("dry", "O2", "short")
    out = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('#gas-bottle-svg .g-tx'), function (t) { return t.textContent; })")
    R.check("bottle.dry_short", b["code"] == "pushout" and "浓硫酸" in (msg or "") and "压出" in (msg or "") and "浓硫酸被压出" in out,
            "浓硫酸 + O₂ 点短管：「%s」，图上 %s" % (msg, out), page)
    b = page.evaluate("() => window.__gas.bottle()")
    R.check("bottle.task", page.evaluate("() => window.__gas.tasks().bottle") is True and all(b["checks"].values()),
            "完成清单 %s；bottle 完成" % jd(b["checks"]), page)
    rec = finish_ext(R, ctx, page, "#qz-bottle-ans", EXPLAIN, ("guest", "saved"), "bottle.")
    R.check("bottle.feedback", wait_ext(R, page, "#qz-bottle-ans", ["feedback"]), "看对比 → 解释 → 反馈（记录 %r）" % rec.get("state"), page)
    shot(R, page, "bottle_feedback")

    p1 = progress(page, "chem_gas_tasks")
    R.check("progress.all", p1 == {"pick": True, "collect": True, "bottle": True}, "chem_gas_tasks=%s" % jd(p1), page)
    summ = page.evaluate("() => { var s = window.ABSLabAuth.getSummary(); return [s.gasDone, s.gasTotal]; }")
    R.check("progress.summary", summ == [3, 3], "getSummary 的 gasDone/gasTotal=%s" % summ, page)
    done = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.gl-tab'), function (b) { return b.classList.contains('is-done'); })")
    R.check("tabs.done_marks", done == [True, True, True], "三个标签上的 ✓：%s" % done, page)
    R.check("no_hscroll", scroll_w(page) <= 390, "scrollWidth=%s" % scroll_w(page), page)
    # ?task= 深链
    page.goto(R.url(PAGE + "?task=collect"), wait_until="load")
    wait_js(page, "() => !!window.__gas", None, 10000)
    R.check("deeplink.task", page.evaluate("() => window.__gas.tab()") == "collect", "?task=collect 打开 collect", page)
    no_errors_check(R, "no_page_errors", page)


def sc_cg_lime(R):
    """第 2 批 B 补丁：澄清石灰水只认 CO₂。石灰水 + O₂ 长管进不算「石灰水做对」，石灰水 + CO₂ 长管进才算；
    石灰水 + NH₃（长管、短管）显示「被吸收」那句，不算做对。"""
    ctx = new_ctx(R)
    page = open_gas(R, ctx, PAGE + "?task=bottle")
    R.require("lime.tab", page.evaluate("() => window.__gas.tab()") == "bottle", "?task=bottle 打开 bottle", page)
    wait_card(R, page, "#qz-bottle-ans", QID)
    predict_ext(R, ctx, page, "#qz-bottle-ans", "b", "sure", "lime.")

    def push(mode, g, tube):
        tap(R, ctx, page, '[data-gas-mode="%s"]' % mode)
        tap(R, ctx, page, '[data-gas-bgas="%s"]' % g)
        tap(R, ctx, page, '[data-gas-tube="%s"]' % tube)
        page.wait_for_timeout(150)
        return page.evaluate("() => window.__gas.bottle()"), shown_text(page, "#gas-bottle-msg")

    def lime_on():
        return page.evaluate("() => document.querySelector('#gas-bottle-checks [data-chk=\"lime\"]').classList.contains('is-on')")

    b, msg = push("lime", "O2", "long")
    R.check("lime.O2_long", b["ok"] is True and b["turbid"] is False and b["checks"]["lime"] is False and not lime_on(),
            "石灰水 + O₂ 长管进：ok=%s，「%s」；清单「澄清石灰水」=%s" % (b["ok"], msg, b["checks"]["lime"]), page)
    for tube in ("long", "short"):
        b, msg = push("lime", "NH3", tube)
        R.check("lime.NH3_" + tube, b["ok"] is False and b["code"] == "dissolve" and msg == "氨气极易溶于水，通入石灰水会被吸收，石灰水也不会变浑浊。"
                and b["checks"]["lime"] is False,
                "石灰水 + NH₃ %s进：code=%s，「%s」" % ("长管" if tube == "long" else "短管", b["code"], msg), page)
    b, msg = push("lime", "CO2", "long")
    R.check("lime.CO2_long", b["ok"] is True and b["turbid"] is True and b["checks"]["lime"] is True and lime_on() and "变浑浊" in (msg or ""),
            "石灰水 + CO₂ 长管进：「%s」；清单「澄清石灰水」=%s" % (msg, b["checks"]["lime"]), page)
    shot(R, page, "lime_co2")
    no_errors_check(R, "no_page_errors", page)


def sc_cg_words(R):
    """界面用词：气体页在各个状态下渲染出来的文字（含 svg、题目卡片、练一练）里不出现高中化学的说法。"""
    ctx = new_ctx(R)
    page = open_gas(R, ctx)
    seen, hits = [], []

    def snap(label):
        texts = page.evaluate("() => window.__e2e.texts(null)")
        allt = "".join(texts)
        seen.append(len(allt))
        for w in FORBIDDEN_CHEM:
            if w in allt:
                hits.append("%s:%s" % (label, w))
    page.evaluate("() => { document.getElementById('gas-pick-adv').open = true; }")
    for r in ("kmno4", "h2o2", "caco3", "zn", "nh4cl"):
        tap(R, ctx, page, '[data-gas-reagent="%s"]' % r)
        tap(R, ctx, page, '[data-gas-gen="heat"]')
        tap(R, ctx, page, '[data-gas-variant="plate"]')
        snap("pick_" + r)
    tab_to(R, ctx, page, "collect")
    for g in ("O2", "CO2", "H2", "NH3"):
        tap(R, ctx, page, '[data-gas-gas="%s"]' % g)
        for m in ("water", "up", "down"):
            tap(R, ctx, page, '[data-gas-method="%s"]' % m)
            snap("collect_%s_%s" % (g, m))
    tab_to(R, ctx, page, "bottle")
    wait_card(R, page, "#qz-bottle-ans", QID)
    snap("bottle_locked")
    predict_ext(R, ctx, page, "#qz-bottle-ans", "a", "unsure", "words.")
    for mode in ("air", "water", "dry", "lime"):
        tap(R, ctx, page, '[data-gas-mode="%s"]' % mode)
        for g in ("O2", "CO2", "H2", "NH3"):
            tap(R, ctx, page, '[data-gas-bgas="%s"]' % g)
            for tube in ("long", "short"):
                tap(R, ctx, page, '[data-gas-tube="%s"]' % tube)
                snap("bottle_%s_%s_%s" % (mode, g, tube))
    page.evaluate("async () => { await window.__gas.more(); return 1; }")
    page.wait_for_timeout(800)
    snap("practice")
    R.check("words.gas_lab", not hits and min(seen) > 300, "%d 个状态，渲染文字 %d～%d 字，禁用词 %s" % (len(seen), min(seen), max(seen), hits[:8] or "无"), page)
    no_errors_check(R, "no_page_errors", page)


def sc_cg_links(R):
    """深链与互链：#qz-<题目 id>、linker lab 模式的反向知识点、小测入口；「减少动画」时直接显示结果；820 / 1280 px 无横向滚动。"""
    import json as _json
    links = _json.load(open(os.path.join(HERE, "..", "shared", "links.json"), encoding="utf-8"))
    want = {}
    for l in links.get("links", []):
        if str(l.get("to", "")).startswith("gas-"):
            want.setdefault(l["to"], set()).add(l["kp"])
    ctx = new_ctx(R)
    page = open_gas(R, ctx)
    page.wait_for_timeout(500)
    got = page.evaluate("""() => { var o = {}; ['gas-pick', 'gas-collect', 'gas-bottle'].forEach(function (t) {
      o[t] = Array.prototype.map.call(document.querySelectorAll('.lk-lab[data-lk-target="' + t + '"] .lk-chip[data-kind="kp"]'), function (c) { return c.getAttribute('data-lk-to'); }); });
      return o; }""")
    ok = all(set(got.get(t, [])) == want[t] for t in want) and len(want) == 3
    R.check("links.backlinks", ok, "反向知识点 %s；links.json 期望 %s" % (jd(got), jd({k: sorted(v) for k, v in want.items()})), page)
    info = page.evaluate("""() => { var s = document.querySelector('script[src$="linker.js"]'); var a = document.querySelector('a.qz-check-link');
      return { mode: s && s.getAttribute('data-mode'), lab: s && s.getAttribute('data-lab'), page: document.querySelector('script[data-page]') ? document.querySelector('script[data-page]').getAttribute('data-page') : null,
               title: document.title, check: a ? a.getAttribute('href') : null, n: document.querySelectorAll('#gas-practice').length }; }""")
    R.check("links.page_meta", info == {"mode": "lab", "lab": "gas", "page": "chemistry", "title": "气体制取装置 · ABS-LAB", "check": "../check.html?m=cg&t=pre", "n": 1},
            "页面信息 %s" % jd(info), page)
    # #qz-c-cg-poe → 多功能瓶情境；#qz-c-cg-tt-dry → 打开练一练并有这道题
    page.goto(R.url(PAGE + "?d=1#qz-c-cg-poe"), wait_until="load")  # 带查询串：整页加载（只改 hash 不会重新加载）
    wait_js(page, "() => !!window.__gas", None, 10000)
    R.check("deeplink.poe", page.evaluate("() => window.__gas.tab()") == "bottle", "#qz-c-cg-poe 打开 bottle", page)
    page.goto(R.url(PAGE + "?x=1#qz-c-cg-tt-dry"), wait_until="load")
    wait_js(page, "() => !!window.__gas", None, 10000)
    wait_js(page, "() => !!document.querySelector('#gas-more #qz-c-cg-tt-dry')", None, 15000)
    op = page.evaluate("() => document.getElementById('gas-practice').open")
    R.check("deeplink.practice", op is True, "#qz-c-cg-tt-dry 打开练一练并挂上这道题", page)
    no_errors_check(R, "no_page_errors", page)

    # 「减少动画」：气体占的地方、气泡、箭头没有动画，直接显示结果
    ctx2 = R.new_context(mobile=True, extra={"reduced_motion": "reduce"})
    p2 = open_gas(R, ctx2)
    tab_to(R, ctx2, p2, "bottle")
    wait_card(R, p2, "#qz-bottle-ans", QID)
    predict_ext(R, ctx2, p2, "#qz-bottle-ans", "b", "sure", "motion.")
    tap(R, ctx2, p2, '[data-gas-tube="short"]')
    m = p2.evaluate("""() => { var els = document.querySelectorAll('#gas-bottle-svg .gl-grow, #gas-bottle-svg .gl-fade, #gas-bottle-svg .gl-rise');
      var names = Array.prototype.map.call(els, function (e) { return getComputedStyle(e).animationName; });
      var g = document.querySelector('#gas-bottle-svg .g-gas'); var r = g ? g.getBoundingClientRect() : null;
      return { n: els.length, names: names.filter(function (x) { return x !== 'none'; }), h: r ? Math.round(r.height) : 0 }; }""")
    R.check("motion.reduce", m["n"] > 0 and not m["names"] and m["h"] > 40, "减少动画：%d 个动画元素，仍在动的 %s，气体区高 %s px" % (m["n"], m["names"], m["h"]), p2)
    # 820、1280 px 下没有横向滚动
    ws = {}
    for w in (820, 1280):
        p2.set_viewport_size({"width": w, "height": 900})
        p2.wait_for_timeout(300)
        ws[w] = scroll_w(p2)
    R.check("no_hscroll_820_1280", all(ws[w] <= w for w in ws), "scrollWidth %s" % jd(ws), p2)
    no_errors_check(R, "no_page_errors_motion", p2)


SCENARIOS = {"cg_offline": sc_cg_offline, "cg_hit": sc_cg_hit, "cg_mobile": sc_cg_mobile, "cg_words": sc_cg_words, "cg_links": sc_cg_links, "cg_lime": sc_cg_lime}


class Runner(B.Runner):
    def shot(self, page, label, full=False):
        shot(self, page, label, full)


def main():
    ap = argparse.ArgumentParser(description="ABS-LAB 第 2 批 B · C-G 端到端测试")
    ap.add_argument("--only", default="", help="只跑这些场景，逗号分隔：" + ",".join(SCENARIOS))
    ap.add_argument("--headed", action="store_true")
    ap.add_argument("--port", type=int, default=8097)
    ap.add_argument("--no-server", action="store_true", help="直接连已经在 --port 上运行的 dev-server")
    args = ap.parse_args()
    only = [s.strip() for s in args.only.split(",") if s.strip()] or list(SCENARIOS)
    bad = [s for s in only if s not in SCENARIOS]
    if bad:
        ap.error("未知场景 %s；可选：%s" % (bad, ", ".join(SCENARIOS)))
    os.makedirs(OUT, exist_ok=True)
    base = "http://localhost:%d/abs-lab/" % args.port
    proc = log = None
    rows, times = [], {}
    t_all = time.time()
    try:
        if not args.no_server:
            proc, log = start_server(args.port, os.path.join(OUT, "e2e2b_cg_dev-server.log"))
        print("ABS-LAB C-G 端到端测试：%s；场景 %s" % (base, ", ".join(only)), flush=True)
        with B.sync_playwright() as p:
            browser = p.chromium.launch(headless=not args.headed)
            R = Runner(args, browser, base)
            for name in only:
                R.scen = name
                t0 = time.time()
                print("---- %s ----" % name, flush=True)
                n_before = len(R.rows)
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
                if len(R.rows) == n_before:
                    R.check("ran", False, "场景没有产生任何检查")
                times[name] = time.time() - t0
            rows = R.rows
            browser.close()
    except RuntimeError as e:
        print("FAIL  setup        dev-server                          %s" % e, flush=True)
        rows.append(("setup", "dev-server", False, str(e)))
    finally:
        stop_server(proc, log)
    print("\n==== 汇总（用时 %.0f s）====" % (time.time() - t_all))
    print("%-14s %5s %5s %7s  %s" % ("场景", "通过", "失败", "用时", "结果"))
    any_fail = False
    for s in only + (["setup"] if any(r[0] == "setup" for r in rows) else []):
        rs = [r for r in rows if r[0] == s]
        npass = sum(1 for r in rs if r[2])
        nfail = sum(1 for r in rs if not r[2])
        if nfail or not rs:
            any_fail = True
        print("%-14s %5d %5d %6.1fs  %s" % (s, npass, nfail, times.get(s, 0.0), "未运行" if not rs else ("PASS" if nfail == 0 else "FAIL")))
    fails = [r for r in rows if not r[2]]
    if fails:
        print("\n失败明细：")
        for s, n, _, reason in fails:
            print("  FAIL %-14s %-34s %s" % (s, n, short(reason, 300)))
    return 1 if any_fail else 0


if __name__ == "__main__":
    sys.exit(main())
