#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""ABS-LAB 第 2 批 B · M3「最短路径与最值」端到端测试（任务书第 8.C 节和 M3 有关的条目）。

用法：
    python3 tests/e2e2b_m3.py                    # 全部场景，自己起 dev-server（默认端口 8098）
    python3 tests/e2e2b_m3.py --port 8098 --only m3_mobile
    python3 tests/e2e2b_m3.py --no-server --port 8095

场景（SCENARIOS，集成时并进 tests/e2e_batch2b.py；每个函数只用 R，端口在 R.base 里）：
  m3_offline    第 1 条：最值页、数学学科页、check.html?m=m3&t=pre 断网打开，外部请求 0、console.error / pageerror 0、390 px 无横向滚动；
  m3_targets    第 2 条：最值页六个小场景上所有可点控件（标签页、小场景按钮、「就是这里」等按钮、折叠标题、可拖动点看不见的触控圈）≥ 44 × 44 px；
  m3_mobile     第 5 条：mirror / perp / circle 的手机流程（390 × 844 触屏；用测试钩子 __extr.set 放点，circle 里 E 从 D 到 C 用真的触屏拖动）；
  m3_words      「隐圆」只以「隐藏的圆（解题时常叫『隐圆』）」出现；渲染文字里数学式不用「-」当减号；
  m3_poe        第 2 批 B 补丁：情境 circle 提交预测前（data-poe=before）看不到「圆」字和「显示隐藏的圆」「连 CO」，提交后出现，
                刷新后仍是 after，「重新预测」回到 before（新账号，390 × 844 触屏）。
Runner 和页面操作的小函数从 tests/e2e_batch1b.py 引入（那个文件的 main 有 __name__ 保护）。截图放 tests/__out__/e2e2b_m3_*.png。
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
if not os.environ.get("PLAYWRIGHT_BROWSERS_PATH") and os.path.isdir("/opt/pw-browsers"):
    os.environ["PLAYWRIGHT_BROWSERS_PATH"] = "/opt/pw-browsers"
import e2e_batch1b as B  # noqa: E402（没装 Playwright 时它自己打印「未运行」并退出 2）

from e2e_batch1b import (  # noqa: E402
    PWError, PWTimeout, sync_playwright, StepFail, OUT,
    wait_js, tap, wait_ext, wait_card, predict_ext, finish_ext, pointer_path, settle_scroll,
    no_errors_check, progress, scroll_w, tab_to, short, jd, start_server, stop_server,
)

PAGE = "math/extremum.html"
QID = "m-m3-poe"
EXPLAIN = "角APD一直是直角所以P在以AD为直径的圆上圆心是AD中点"
OFFLINE_PAGES = [PAGE, "math/index.html", "check.html?m=m3&t=pre"]
SCENE_OF = {"mirror": ["river", "square"], "perp": ["point", "rect"], "circle": ["right", "fold"]}


class Runner(B.Runner):
    def shot(self, page, label, full=False):
        try:
            safe = re.sub(r"[^A-Za-z0-9_.-]+", "_", label)[:80]
            path = os.path.join(OUT, "e2e2b_m3_%s_%s.png" % (self.scen, safe))
            page.screenshot(path=path, full_page=full, timeout=10000)
            self.shots += 1
            return path
        except Exception as e:
            self.info("截图失败 %s: %s" % (label, e))
            return None

    def new_user(self, letter):
        import random
        return "e2bm3%s%05d" % (letter, random.randint(0, 99999))


def open_page(R, ctx, page, query=""):
    page.goto(R.url(PAGE + query), wait_until="load")
    wait_js(page, "() => !!window.__extr", None, 10000)
    page.evaluate("async () => { await window.__extr.gate(); return 1; }")
    page.wait_for_timeout(300)


def shown_text(page, sel):
    return page.evaluate("(s) => { var e = document.querySelector(s); return e && window.__e2e.isShown(e) ? e.innerText.replace(/\\s+/g, ' ').trim() : null; }", sel)


def get(page, sk):
    return page.evaluate("(k) => window.__extr.get(k)", sk)


def put(page, sk, v):
    return page.evaluate("([k, v]) => window.__extr.set(k, v)", [sk, v])


def scene_to(R, ctx, page, sk):
    tap(R, ctx, page, '.ex-scenes button[data-scene="%s"]' % sk)
    page.wait_for_timeout(200)
    return page.evaluate("""(k) => { var box = document.querySelector('[data-scene-box="' + k + '"]');
      var b = document.querySelector('.ex-scenes button[data-scene="' + k + '"]');
      return { shown: window.__e2e.isShown(box), pressed: b && b.getAttribute('aria-pressed') }; }""", sk)


# 情境 circle 的「先预测，再动手」防剧透（第 2 批 B 补丁）：页头介绍、circle 标签页、circle 面板里预测卡片以外看得见的文字（innerText），
# 以及开头那句、两个「显示隐藏的圆」、「连 CO」是否看得见。面板文字：先把题干和作答区（预测卡片）临时 display:none，读完恢复
POE_JS = r"""() => {
  var panel = document.getElementById('ex-circle'), tab = document.getElementById('ex-tab-circle');
  var hero = document.querySelector('.ex-hero p');
  var hosts = [document.getElementById('qz-circle-prompt'), document.getElementById('qz-circle-ans')];
  var old = hosts.map(function (h) { return h.style.display; });
  hosts.forEach(function (h) { h.style.display = 'none'; });
  var ptext = panel.innerText;
  hosts.forEach(function (h, i) { h.style.display = old[i]; });
  var lead = panel.querySelector('.ex-lead.ex-after-poe');
  var sh = function (sel) { var e = document.querySelector(sel); return !!(e && window.__e2e.isShown(e)); };
  return {
    poe: panel.getAttribute('data-poe'), tabB: tab.querySelector('b').textContent.trim(), tabSmall: tab.querySelector('small').textContent.trim(),
    tabText: tab.innerText, heroText: hero ? hero.textContent : '', panelText: ptext,
    lead: !!(lead && window.__e2e.isShown(lead)), rightBtn: sh('[data-ex-circle="right"]'), foldBtn: sh('[data-ex-circle="fold"]'), coBtn: sh('[data-ex-co]'),
    foldNote: sh('#ex-fold-note'),
    adv: (function () { var d = panel.querySelector('details.ex-adv'); return !!(d && window.__e2e.isShown(d)); })()
  };
}"""


def poe_view(page):
    return page.evaluate(POE_JS)


def poe_hidden(v):
    """before：标签页叫「动点的路线」，页头、标签页、面板（预测卡片以外）看得见的文字都没有「圆」，开头那句和三个按钮都看不见。"""
    return (v["poe"] == "before" and v["tabB"] == "动点的路线" and "圆" not in v["heroText"] and "圆" not in v["tabText"]
            and "圆" not in v["panelText"] and not v["lead"] and not v["rightBtn"] and not v["foldBtn"] and not v["coBtn"] and not v["adv"])


def poe_brief(v):
    return "data-poe=%s，标签「%s / %s」，开头那句=%s，按钮 right/fold/CO=%s/%s/%s，进阶=%s，面板里的「圆」%d 个，页头「%s」" % (
        v["poe"], v["tabB"], v["tabSmall"], v["lead"], v["rightBtn"], v["foldBtn"], v["coBtn"], v["adv"], v["panelText"].count("圆"), v["heroText"].strip())


# 世界坐标 → 视口坐标（board.toScreen 给 svg 内坐标，再用 getScreenCTM 换到视口）
CLIENT_JS = r"""([k, pts]) => {
  var b = window.__extr.board(k), svg = b.svg, m = svg.getScreenCTM();
  return pts.map(function (w) {
    var s = b.toScreen(w), p = svg.createSVGPoint(); p.x = s[0]; p.y = s[1]; p = p.matrixTransform(m); return [p.x, p.y];
  });
}"""


def board_client(page, sk, world):
    page.evaluate("(k) => window.__extr.board(k).svg.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })", sk)
    page.wait_for_timeout(200)
    settle_scroll(page)
    return page.evaluate(CLIENT_JS, [sk, [list(p) for p in world]])


def on_handle(page, sk, xy):
    return page.evaluate("""([k, xy]) => { var h = window.__extr.handle(k), e = document.elementFromPoint(xy[0], xy[1]);
      return !!(h && h.node && e && (e === h.node || h.node.contains(e))); }""", [sk, xy])


TARGETS_JS = r"""() => {
  var out = [], main = document.querySelector('main');
  var sel = 'button, a[href], select, summary, [role="tab"], [role="button"]';
  Array.prototype.forEach.call(main.querySelectorAll(sel), function (el) {
    if (!window.__e2e.isShown(el)) return;
    if (el.closest('.lk-chip, .lk-lab, .lk-row')) return;   // 关联表的标签（第 1 批 B 记下的问题，本批不修）
    var r = el.getBoundingClientRect();
    var name = el.getAttribute('data-tab') || el.getAttribute('data-scene') || (el.textContent || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 16);
    out.push({ name: name, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 });
  });
  // 可拖动的点：看不见的触控圈 .sk-hit
  Array.prototype.forEach.call(main.querySelectorAll('.sk-drag .sk-hit'), function (c) {
    if (!window.__e2e.isShown(c)) return;
    var r = c.getBoundingClientRect(), g = c.parentNode;
    out.push({ name: '拖动点:' + (g.getAttribute('aria-label') || ''), w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 });
  });
  return out;
}"""


# ------------------------------------------------------------------ 场景 ----

def sc_m3_offline(R):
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
                wait_js(page, "() => !!window.__extr", None, 10000)
                page.evaluate("async () => { await window.__extr.gate(); return 1; }")
                for key in ("mirror", "perp", "circle"):
                    t = tab_to(R, ctx, page, "__extr", key)
                    if not (t["tab"] == key and t["shown"] and not t["others"]):
                        err = err or "标签页 %s 没切过去：%s" % (key, jd(t))
                    widths.append((key, scroll_w(page)))
                    for sk in reversed(SCENE_OF[key]):
                        s = scene_to(R, ctx, page, sk)
                        if not (s["shown"] and s["pressed"] == "true"):
                            err = err or "小场景 %s 没切过去：%s" % (sk, jd(s))
                        widths.append((sk, scroll_w(page)))
                page.evaluate("async () => { await window.__extr.more(); return 1; }")
                page.wait_for_timeout(800)
                n = page.evaluate("() => document.querySelectorAll('#ex-more .qz-card[data-qid]').length")
                figs = page.evaluate("() => document.querySelectorAll('#ex-more .qz-card svg.sk-fig').length")
                notes.append("练一练 %d 题、题图 %d 张" % (n, figs))
                if n != 9 or figs < 9:
                    err = err or "练一练应有 9 题、9 张题图，实际 %d、%d" % (n, figs)
                widths.append(("练一练", scroll_w(page)))
            elif path == "math/index.html":
                b = page.evaluate("() => { var a = document.querySelector('a.portal-card[href=\"extremum.html\"]'); if (!a) return null; var g = a.querySelector('.badge'); return { badge: g ? g.textContent.trim() : '', shown: window.__e2e.isShown(a) }; }")
                notes.append("入口 %s" % jd(b))
                if not b or b["badge"] != "初中" or not b["shown"]:
                    err = err or "入口卡片不对：%s" % jd(b)
            else:
                page.wait_for_selector("[data-ck-start]", timeout=15000)
                tap(R, ctx, page, "[data-ck-start]")
                page.wait_for_selector(".ck-card[data-qid]", timeout=15000)
                q1 = page.evaluate("() => document.querySelector('.ck-card').getAttribute('data-qid')")
                notes.append("第 1 题 %s" % q1)
                if q1 != "m-m3-tt-river":
                    err = err or "第 1 题应为 m-m3-tt-river，实际 %s" % q1
                widths.append(("第 1 题", scroll_w(page)))
        except (PWError, PWTimeout) as e:
            err = err or short(e, 200)
        ok = not ext and not cons and not perr and not err and not bad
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
    R.check("external_requests_total", total["ext"] == 0, "全部页面共发出请求 %d 个，其中外部请求 %d 个" % (total["all"], total["ext"]))


def sc_m3_targets(R):
    """最值页六个小场景（circle 的隐藏的圆、连 CO 都打开）和练一练里所有可点控件 ≥ 44 × 44 px（可拖动点量的是看不见的触控圈）。"""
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

    for key, scenes in SCENE_OF.items():
        tab_to(R, ctx, page, "__extr", key)
        for sk in scenes:
            scene_to(R, ctx, page, sk)
            page.evaluate("() => Array.prototype.forEach.call(document.querySelectorAll('details.ex-adv'), function (d) { d.open = true; })")
            scan(sk)
    page.evaluate("async () => { await window.__extr.more(); return 1; }")
    page.wait_for_timeout(600)
    scan("练一练")
    drags = [k for k in seen if k.startswith("拖动点:")]
    R.check("targets.44", not small and len(drags) >= 5 and len(seen) > 15,
            "检查了 %d 种控件（其中可拖动点 %d 个：%s）；小于 44 px 的：%s" % (len(seen), len(drags), "、".join(drags), "；".join(small[:8]) or "无"), page)
    R.shot(page, "targets")
    no_errors_check(R, "no_page_errors", page)


def here(R, ctx, page, sk):
    tap(R, ctx, page, '[data-ex-here="%s"]' % sk)
    page.wait_for_timeout(150)
    return get(page, sk), shown_text(page, "#ex-%s-msg" % sk)


def sc_m3_mobile(R):
    """M3 手机流程（390 × 844 触屏）：mirror、perp、circle 逐步照任务书 8.C 第 5 条做；三个任务都完成。"""
    ctx = R.new_context(mobile=True)
    page = R.new_page(ctx)
    open_page(R, ctx, page)
    p0 = progress(page, "math_extr_tasks")
    R.check("progress.start", p0 == {"mirror": False, "perp": False, "circle": False}, "新访客 math_extr_tasks=%s" % jd(p0), page)

    # ---- mirror ----
    put(page, "river", 3)
    g, msg = here(R, ctx, page, "river")
    R.check("river.x3_more", g["msgState"] == "more" and msg == "还能更小，继续拖" and not g["found"],
            "P 放到 x = 3（读数「%s」）按「就是这里」：「%s」" % (shown_text(page, "#ex-river-read"), msg), page)
    put(page, "river", 4.5)
    rd = shown_text(page, "#ex-river-read")
    g, msg = here(R, ctx, page, "river")
    R.check("river.found", g["found"] and rd == "PA + PB ≈ 7.21" and msg and "2√13" in msg and "7.21" in msg,
            "x = 4.5：读数「%s」，按「就是这里」：「%s」" % (rd, msg), page)
    fnp = page.evaluate("() => { var b = window.__extr.fnBoard(); return window.__e2e.isShown(b.svg); }")
    R.check("river.fnboard", fnp, "联动函数板看得见", page)
    tap(R, ctx, page, '[data-ex-mirror="river"]')
    R.check("river.mirror", get(page, "river")["mirrorOn"] and shown_text(page, "#ex-river-note") == "PA = PA′，所以 PA + PB = A′P + PB",
            "作对称点：%s" % shown_text(page, "#ex-river-note"), page)
    R.shot(page, "river")
    s = scene_to(R, ctx, page, "square")
    R.require("square.scene", s["shown"], "切到正方形里的对称：%s" % jd(s), page)
    put(page, "square", 1.0 / 3)
    g, msg = here(R, ctx, page, "square")
    R.check("square.found", g["found"] and msg and "2√5" in msg and shown_text(page, "#ex-square-read") == "PE + PB ≈ 4.47",
            "P(4/3, 4/3)：读数「%s」，「%s」" % (shown_text(page, "#ex-square-read"), msg), page)
    R.check("mirror.task", page.evaluate("() => window.__extr.tasks().mirror") is True, "两个小场景都找到 → mirror 完成", page)

    # ---- perp ----
    t = tab_to(R, ctx, page, "__extr", "perp")
    R.require("perp.tab", t["tab"] == "perp" and t["shown"], "切到 perp：%s" % jd(t), page)
    put(page, "point", 3.4)
    g, msg = here(R, ctx, page, "point")
    R.check("point.more", not g["found"] and not g["rightAngle"], "x = 3.4：「%s」，直角符号 %s" % (msg, g["rightAngle"]), page)
    put(page, "point", 2)
    g, msg = here(R, ctx, page, "point")
    R.check("point.found", g["found"] and g["rightAngle"] and shown_text(page, "#ex-point-read") == "AP ≈ 3.00" and "最小值 = 3" in (msg or ""),
            "x = 2：读数「%s」，直角符号 %s，「%s」" % (shown_text(page, "#ex-point-read"), g["rightAngle"], msg), page)
    scene_to(R, ctx, page, "rect")
    same = []
    for s_ in (0.15, 0.5, 0.8):
        put(page, "rect", s_)
        same.append((shown_text(page, "#ex-rect-ef"), shown_text(page, "#ex-rect-cp")))
    put(page, "rect", 0.36)
    ef, cp = shown_text(page, "#ex-rect-ef"), shown_text(page, "#ex-rect-cp")
    g, msg = here(R, ctx, page, "rect")
    R.check("rect.same", all(a[5:] == b[5:] for a, b in same) and ef == "EF ≈ 4.80" and cp == "CP ≈ 4.80",
            "EF、CP 读数：%s；最优处 %s / %s" % (same, ef, cp), page)
    R.check("rect.found", g["found"] and "4.8" in (msg or ""), "「%s」" % msg, page)
    R.check("perp.task", page.evaluate("() => window.__extr.tasks().perp") is True, "两个小场景都找到 → perp 完成", page)
    R.shot(page, "rect")

    # ---- circle：预测关卡 ----
    t = tab_to(R, ctx, page, "__extr", "circle")
    R.require("circle.tab", t["tab"] == "circle" and t["shown"], "切到 circle：%s" % jd(t), page)
    wait_card(R, page, "#qz-circle-ans", QID)
    lk = page.evaluate("() => window.__e2e.lock('#ex-right-stage')")
    g = get(page, "right")
    R.check("circle.locked", lk["attr"] == "true" and lk["shown"] and g["locked"] and not g["circleBtn"],
            "第一次打开锁定：%s，钩子 locked=%s，「显示隐藏的圆」可点=%s" % (jd(lk), g["locked"], g["circleBtn"]), page)
    R.shot(page, "circle_locked")
    v = poe_view(page)
    R.check("circle.poe_before", poe_hidden(v), "提交预测前不出现「圆」：%s" % poe_brief(v), page)
    predict_ext(R, ctx, page, "#qz-circle-ans", "b", "sure", "circle.")
    v = poe_view(page)
    R.check("circle.poe_after", v["poe"] == "after" and v["lead"] and v["rightBtn"] and v["coBtn"], "提交预测后：%s" % poe_brief(v), page)
    g = get(page, "right")
    R.check("circle.unlocked", not g["locked"] and page.evaluate("() => document.querySelector('#ex-right-stage').getAttribute('data-qz-locked')") != "true",
            "选 b +「有把握」提交后解锁：stage=%s" % g["stage"], page)
    # 真的触屏拖动：手指按在 E（D 点）上，一步一步拖到 C
    world = [(4.0 * i / 40, 0.0) for i in range(41)]
    pts = board_client(page, "right", world)
    hit = on_handle(page, "right", pts[0])
    samples = pointer_path(R, ctx, page, pts, lambda k: page.evaluate("() => window.__extr.get('right').t"))
    g = get(page, "right")
    errs = [abs(((p[0]) ** 2 + (p[1] - 2) ** 2) ** 0.5 - 2) for p in g["trail"]]
    R.check("circle.drag", hit and g["t"] > 3.95 and g["cover"] >= 0.98 and len(samples) == 40 and samples[-1] > 3.9,
            "起点落在 E 上=%s；拖到 t=%.3f，覆盖 %.0f%%，拖动中 t 依次 %s…%s" % (hit, g["t"], g["cover"] * 100, samples[:3], samples[-2:]), page)
    R.check("circle.trail_on_circle", len(g["trail"]) >= 40 and max(errs) < 0.02,
            "轨迹小点 %d 个，到 (0,2) 的距离和 2 的最大误差 %.4f" % (len(g["trail"]), max(errs or [9])), page)
    R.check("circle.btn", g["circleBtn"], "拖过以后「显示隐藏的圆」可点", page)
    tap(R, ctx, page, '[data-ex-circle="right"]')
    tap(R, ctx, page, "[data-ex-co]")
    g = get(page, "right")
    R.check("circle.show", g["circleOn"] and g["coOn"] and shown_text(page, "#ex-right-note") == "∠APD = 90°，90° 的圆周角所对的弦是直径"
            and shown_text(page, "#ex-right-co") == "CP 最小 = CO − 半径", "显示隐藏的圆、连 CO：%s / %s" % (shown_text(page, "#ex-right-note"), shown_text(page, "#ex-right-co")), page)
    R.shot(page, "circle_dragged")
    rec = finish_ext(R, ctx, page, "#qz-circle-ans", EXPLAIN, ("guest", "saved"), "circle.")
    R.check("circle.feedback", wait_ext(R, page, "#qz-circle-ans", ["feedback"]) and get(page, "right")["gateDone"],
            "看对比 → 解释 → 反馈；记录 %r" % rec.get("state"), page)
    fig = page.evaluate("() => { var c = document.querySelector('#qz-circle-ans .qz-card'); return c ? c.querySelectorAll('svg.sk-fig ellipse, svg.sk-fig polyline').length : 0; }")
    R.check("circle.result_fig", fig >= 2, "实际结果图里有圆和轨迹折线（%d 个图元）" % fig, page)
    R.check("circle.not_yet", page.evaluate("() => window.__extr.tasks().circle") is False, "只做完预测关卡，折叠还没找到：circle 未完成", page)

    # ---- circle：折叠 ----
    s = scene_to(R, ctx, page, "fold")
    R.require("fold.scene", s["shown"], "切到折叠：%s" % jd(s), page)
    put(page, "fold", 4)
    g, msg = here(R, ctx, page, "fold")
    R.check("fold.more", not g["found"] and g["msgState"] == "more", "F 在 4：读数「%s」，「%s」" % (shown_text(page, "#ex-fold-read"), msg), page)
    put(page, "fold", 7.5)
    rd = shown_text(page, "#ex-fold-read")
    g, msg = here(R, ctx, page, "fold")
    R.check("fold.found", g["found"] and rd == "A′C ≈ 8.00" and abs(g["EA1"] - 5) < 1e-9 and "最小值 = 8" in (msg or ""),
            "F 放到 7.5：读数「%s」，EA′=%.4f，「%s」" % (rd, g["EA1"], msg), page)
    tap(R, ctx, page, '[data-ex-circle="fold"]')
    R.check("fold.circle", get(page, "fold")["circleOn"] and shown_text(page, "#ex-fold-note") is not None, "折叠里显示隐藏的圆", page)
    R.shot(page, "fold")

    p1 = progress(page, "math_extr_tasks")
    R.check("progress.all", p1 == {"mirror": True, "perp": True, "circle": True}, "math_extr_tasks=%s" % jd(p1), page)
    done = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.ex-tab'), function (b) { return b.classList.contains('is-done'); })")
    R.check("tabs.done_marks", done == [True, True, True], "三个标签上的 ✓：%s" % done, page)
    R.check("no_hscroll", scroll_w(page) <= 390, "scrollWidth=%s" % scroll_w(page), page)
    # 重新打开：预测关卡已做过（free），circle 任务保持完成
    open_page(R, ctx, page, "?task=circle")
    R.check("reload", page.evaluate("() => window.__extr.tab()") == "circle" and not get(page, "right")["locked"] and get(page, "right")["stage"] == "free",
            "?task=circle 打开 circle；预测关卡做过后不再锁定（stage=%s）" % get(page, "right")["stage"], page)
    no_errors_check(R, "no_page_errors", page)


def sc_m3_poe(R):
    """情境 circle 的防剧透（第 2 批 B 补丁）：新账号第一次打开 ?task=circle 时（before）看不到「圆」和三个按钮；提交预测后（after）都出现，
    E 拖过一半以后「显示隐藏的圆」可点，原来的流程照常完成任务；刷新以后仍是 after；点「重新预测」回到 before。"""
    ctx = R.new_context(mobile=True)
    page = R.new_page(ctx)
    page.goto(R.url("math/index.html"), wait_until="load")
    R.register(page, R.new_user("p"))
    open_page(R, ctx, page, "?task=circle")
    R.require("poe.tab", page.evaluate("() => window.__extr.tab()") == "circle", "?task=circle 打开 circle", page)
    wait_card(R, page, "#qz-circle-ans", QID)
    v = poe_view(page)
    R.check("poe.before", poe_hidden(v), "新账号第一次打开：%s" % poe_brief(v), page)
    R.check("poe.adv_before", v["poe"] == "before" and not v["adv"], "提交预测前 circle 面板的「进阶」可见=%s" % v["adv"], page)
    pr = page.evaluate("() => { var p = document.getElementById('qz-circle-prompt'), a = document.getElementById('qz-circle-ans'); return [p.innerText, a.innerText]; }")
    R.check("poe.card_has_question", "路线是" in pr[0] and "一段圆弧" in pr[1], "预测卡片（除外）：题干「%s」，作答区有「一段圆弧」=%s" % (short(pr[0], 60), "一段圆弧" in pr[1]), page)
    s = scene_to(R, ctx, page, "fold")
    v = poe_view(page)
    R.check("poe.before_fold", s["shown"] and poe_hidden(v), "before 时切到折叠：%s" % poe_brief(v), page)
    scene_to(R, ctx, page, "right")
    R.shot(page, "before")
    predict_ext(R, ctx, page, "#qz-circle-ans", "b", "sure", "poe.")
    v = poe_view(page)
    adv0 = v["adv"]
    tap(R, ctx, page, "#ex-circle details.ex-adv > summary")
    adv1 = page.evaluate("""() => { var d = document.querySelector('#ex-circle details.ex-adv'), b = d.querySelector('.ex-adv-body');
      return { open: d.open, body: window.__e2e.isShown(b), text: b.innerText }; }""")
    R.check("poe.adv_after", adv0 and adv1["open"] and adv1["body"] and "90°" in adv1["text"],
            "提交预测后「进阶」可见=%s，点开后 open=%s、内容可见=%s" % (adv0, adv1["open"], adv1["body"]), page)
    page.evaluate("() => { document.querySelector('#ex-circle details.ex-adv').open = false; }")
    R.check("poe.after", v["poe"] == "after" and v["lead"] and v["rightBtn"] and v["coBtn"] and "隐藏的圆（解题时常叫『隐圆』）" in v["panelText"],
            "提交预测后：%s" % poe_brief(v), page)
    put(page, "right", 0)
    put(page, "right", 1.6)
    g = get(page, "right")
    R.check("poe.btn_before_half", not g["circleBtn"] and g["cover"] < 0.5, "E 拖过 %.0f%%：「显示隐藏的圆」可点=%s" % (g["cover"] * 100, g["circleBtn"]), page)
    put(page, "right", 2.2)
    g = get(page, "right")
    R.check("poe.btn_after_half", g["circleBtn"] and g["cover"] >= 0.5, "E 拖过 %.0f%%：「显示隐藏的圆」可点=%s" % (g["cover"] * 100, g["circleBtn"]), page)
    tap(R, ctx, page, '[data-ex-circle="right"]')
    tap(R, ctx, page, "[data-ex-co]")
    put(page, "right", 4)
    g = get(page, "right")
    R.check("poe.show", g["circleOn"] and g["coOn"] and shown_text(page, "#ex-right-note") == "∠APD = 90°，90° 的圆周角所对的弦是直径", "显示隐藏的圆、连 CO：%s" % shown_text(page, "#ex-right-note"), page)
    rec = finish_ext(R, ctx, page, "#qz-circle-ans", EXPLAIN, ("saved", "guest"), "poe.")
    R.check("poe.feedback", wait_ext(R, page, "#qz-circle-ans", ["feedback"]) and get(page, "right")["gateDone"] and poe_view(page)["poe"] == "after",
            "看对比 → 解释 → 反馈（记录 %r），data-poe=%s" % (rec.get("state"), poe_view(page)["poe"]), page)
    scene_to(R, ctx, page, "fold")
    put(page, "fold", 7.5)
    g, msg = here(R, ctx, page, "fold")
    tap(R, ctx, page, '[data-ex-circle="fold"]')
    R.check("poe.task", g["found"] and get(page, "fold")["circleOn"] and page.evaluate("() => window.__extr.tasks().circle") is True,
            "折叠找到最小值、显示隐藏的圆，circle 完成：%s" % jd(page.evaluate("() => window.__extr.tasks()")), page)
    # 刷新：仍是 after
    open_page(R, ctx, page, "?task=circle")
    wait_card(R, page, "#qz-circle-ans", QID)
    v = poe_view(page)
    R.check("poe.reload_after", v["poe"] == "after" and get(page, "right")["stage"] == "free" and v["lead"] and v["rightBtn"] and v["coBtn"],
            "刷新以后：stage=%s，%s" % (get(page, "right")["stage"], poe_brief(v)), page)
    # 折叠里先把隐藏的圆打开，再点「重新预测」：回到 before，折叠里的圆和说明也收起来
    scene_to(R, ctx, page, "fold")
    tap(R, ctx, page, '[data-ex-circle="fold"]')
    fold_on = get(page, "fold")["circleOn"]
    scene_to(R, ctx, page, "right")
    tap(R, ctx, page, "#qz-circle-ans [data-qz-repredict]")
    R.require("poe.repredict", wait_ext(R, page, "#qz-circle-ans", ["predict"]), "点「重新预测」后 data-stage=predict", page)
    page.wait_for_timeout(200)
    v = poe_view(page)
    R.check("poe.repredict_before", poe_hidden(v) and get(page, "right")["locked"], "重新预测：%s；E 锁定=%s" % (poe_brief(v), get(page, "right")["locked"]), page)
    scene_to(R, ctx, page, "fold")
    v = poe_view(page)
    R.check("poe.repredict_fold", fold_on and poe_hidden(v) and not get(page, "fold")["circleOn"] and not v["foldNote"],
            "重新预测前折叠里圆是开着的=%s；之后：%s，折叠里的圆=%s" % (fold_on, poe_brief(v), get(page, "fold")["circleOn"]), page)
    R.check("poe.task_kept", page.evaluate("() => window.__extr.tasks().circle") is True, "重新预测不影响已完成的 circle 任务", page)
    R.shot(page, "repredict")
    no_errors_check(R, "no_page_errors", page)


def sc_m3_words(R):
    """「隐圆」只以「隐藏的圆（解题时常叫『隐圆』）」出现；数学式里的减号不写成「-」。"""
    ctx = R.new_context(mobile=True)
    page = R.new_page(ctx)
    open_page(R, ctx, page)
    texts = []
    for key, scenes in SCENE_OF.items():
        tab_to(R, ctx, page, "__extr", key)
        for sk in scenes:
            scene_to(R, ctx, page, sk)
            page.evaluate("() => Array.prototype.forEach.call(document.querySelectorAll('details.ex-adv'), function (d) { d.open = true; })")
            texts += page.evaluate("() => window.__e2e.texts()")
    page.evaluate("async () => { await window.__extr.more(); return 1; }")
    page.wait_for_timeout(800)
    texts += page.evaluate("() => window.__e2e.texts()")
    allt = "".join(texts)
    n, ok = allt.count("隐圆"), allt.count("隐藏的圆（解题时常叫『隐圆』）")
    R.check("words.yinyuan", n >= 1 and n == ok, "「隐圆」出现 %d 次，规范写法 %d 次" % (n, ok), page)
    bad = [short(t, 40) for t in texts if re.search(r"\d\s-\s\d|√\d+\s-\s", t)]
    R.check("words.minus", not bad, "数学式里用「-」当减号的：%s" % ("；".join(bad[:5]) or "无"), page)
    no_errors_check(R, "no_page_errors", page)


SCENARIOS = {"m3_offline": sc_m3_offline, "m3_targets": sc_m3_targets, "m3_mobile": sc_m3_mobile, "m3_words": sc_m3_words, "m3_poe": sc_m3_poe}


def main():
    ap = argparse.ArgumentParser(description="ABS-LAB 第 2 批 B · M3 端到端测试")
    ap.add_argument("--only", default="", help="只跑这些场景，逗号分隔：" + ",".join(SCENARIOS))
    ap.add_argument("--headed", action="store_true")
    ap.add_argument("--port", type=int, default=8098)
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
            proc, log = start_server(args.port, os.path.join(OUT, "e2e2b_m3_dev-server.log"))
        print("ABS-LAB 第 2 批 B · M3 端到端测试：%s；场景 %s" % (base, ", ".join(only)), flush=True)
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
