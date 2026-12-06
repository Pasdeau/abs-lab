#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""ABS-LAB 第 2 批 B 端到端测试（任务书 2B 第 8.C 节）。

用法（在仓库根目录或任意目录）：
    python3 tests/e2e_batch2b.py                         # 全部场景
    python3 tests/e2e_batch2b.py --only cm_mobile,maps
    python3 tests/e2e_batch2b.py --headed --keep --port 8095

场景：
  三个模块各自的场景（从 tests/e2e2b_cm.py、e2e2b_cg.py、e2e2b_m3.py 的 SCENARIOS 并入，也能单独运行那三个文件）：
    cm_offline cm_targets cm_mobile cm_words cm_closed      微观反应示意图（第 1、2、3、6、10 条）
    cg_offline cg_hit cg_mobile cg_words cg_links           气体制取装置（第 1、2、4、10 条，另加深链、反向知识点）
    m3_offline m3_targets m3_mobile m3_words                最短路径与最值（第 1、2、5 条）
    m3_poe cm_tabs cg_lime                                  第 2 批 B 补丁：最值页 circle 防剧透、微观页标签页、石灰水规则
  本文件补齐的场景：
    offline   第 1 条：三个新页面、化学和数学学科页、check.html?m=cm|cg|m3&t=pre 一起断网打开
    check     第 7 条：check.html?m=m3&t=pre 做完 9 题，小结和手算一致；CSV 列名、行数；全程没有写请求
    account   第 8 条：新账号在同一个手机上下文里走完三个页面的手机流程（cm_mobile、cg_mobile、m3_mobile 的真实操作），
              账号窗化学一行「微观 3/3 · 气体 3/3」、数学一行「最值 3/3」，学科页入口卡片、云端进度也对，390 px 无横向滚动
    maps      第 9 条：化学、数学导图上的动手标签（7.2 节）和新的测试标签；点过去打开对应页面和情境；清单页 c-co2 卡片的互链；
              补丁：extr-circle、rxn-count 动手标签上的新标题
    fixes     第 11 条：操作日志三行的 PR 号；生物学科页旧卡片的新描述和链接
  第 6 条（闭环）是 cm_closed，第 10 条（用词）是 cm_words、cg_words；第 12 条：截图都在 tests/__out__/e2e2b_*.png。

每个检查打印一行 PASS / FAIL + 原因，最后打印每个场景的汇总表；有任何失败退出码为 1，没装 Playwright 时打印「未运行」、退出码为 2。
和 tests/e2e_batch2a.py 同一套做法：自己启动 node tools/dev-server.js（默认端口 8095，经 /abs-lab/ 子路径访问）；
Runner、页面操作的小函数从 tests/e2e_batch1b.py 引入（那个文件的 main 有 __name__ 保护）。
"""

import argparse
import csv
import io
import os
import re
import sys
import time
import traceback
from urllib.parse import urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, HERE)
if not os.environ.get("PLAYWRIGHT_BROWSERS_PATH") and os.path.isdir("/opt/pw-browsers"):
    os.environ["PLAYWRIGHT_BROWSERS_PATH"] = "/opt/pw-browsers"
try:
    import e2e_batch1b as B  # noqa: E402（没装 Playwright 时它自己打印「未运行」并退出 2）
except SystemExit:
    raise

from e2e_batch1b import (  # noqa: E402
    PWError, PWTimeout, sync_playwright, StepFail, OUT, CSV_HEAD,
    wait_js, tap, no_errors_check, scroll_w, close_guide, pill_info, start_server, stop_server,
    py_classify, load_json, jd, short,
)
import e2e2b_cm  # noqa: E402
import e2e2b_cg  # noqa: E402
import e2e2b_m3  # noqa: E402

OFFLINE_PAGES = [
    "chemistry/reaction-micro.html", "chemistry/gas-lab.html", "math/extremum.html",
    "chemistry/index.html", "math/index.html",
    "check.html?m=cm&t=pre", "check.html?m=cg&t=pre", "check.html?m=m3&t=pre",
]
TABS = {
    "chemistry/reaction-micro.html": ("__rxn", ["read", "count", "type"], "#rxn-more"),
    "chemistry/gas-lab.html": ("__gas", ["pick", "collect", "bottle"], "#gas-more"),
    "math/extremum.html": ("__extr", ["mirror", "perp", "circle"], "#ex-more"),
}
PORTALS = {"chemistry/index.html": ["reaction-micro.html", "gas-lab.html"], "math/index.html": ["extremum.html"]}
CHECK_PREFIX = {"cm": "c-cm-", "cg": "c-cg-", "m3": "m-m3-"}

# check.html?m=m3&t=pre 的作答（按题目 id）：(答案, 理由, 把握)。故意混着来
CHECK_M3 = {
    "m-m3-tt-river": ("c", "r1", "sure"),       # 全对、有把握：pass
    "m-m3-tt-square": ("b", "r1", "sure"),      # 答错有把握：middleguess（答案、理由同一个标签，只记一次）
    "m-m3-tt-perp": ("c", "r2", "unsure"),      # 全对、没把握：unsure
    "m-m3-tt-rect": ("a", "r2", "sure"),        # 答案对、理由错：mc + middleguess
    "m-m3-tt-radius": ("a", "r1", "sure"),      # 答错有把握：forgetradius
    "m-m3-tt-diameter": ("c", "r1", "unsure"),  # 答错（选到没有标签的错项）没把握、理由对：gap，没有标签
    "m-m3-tr-rhombus": ("b", "r2", "sure"),     # 答错有把握：footalways
    "m-m3-tr-linecircle": ("b", "r2", "sure"),  # 全对、有把握：pass
    "m-m3-inv": ("a", "r1", "unsure"),          # 答错没把握、选到带标签的错项：gap + middleguess
}
# 手算（任务书 6.3 节的题目表 + 判定规则）：pass 2 道（river、linecircle）；答案错且有把握 3 道（square、radius、rhombus）；
# 标签：middleguess 3 次（square、rect、inv），forgetradius 1 次，footalways 1 次
CHECK_M3_HAND = {
    "cls": {"m-m3-tt-river": ("pass", []), "m-m3-tt-square": ("mc", ["middleguess"]), "m-m3-tt-perp": ("unsure", []),
            "m-m3-tt-rect": ("mc", ["middleguess"]), "m-m3-tt-radius": ("mc", ["forgetradius"]), "m-m3-tt-diameter": ("gap", []),
            "m-m3-tr-rhombus": ("mc", ["footalways"]), "m-m3-tr-linecircle": ("pass", []), "m-m3-inv": ("gap", ["middleguess"])},
    "pass": 2, "sureWrong": 3, "tags": {"footalways": 1, "middleguess": 3, "forgetradius": 1},
}
CHECK_CODE = "E2B-03"

# 任务书 7.2 节新增的关联（知识点 → target）：化学 21 条、数学 11 条
NEW_LINKS = {
    "chemistry:u5-k2": ["rxn-read", "rxn-count"], "chemistry:u5-k1": ["rxn-count"], "chemistry:u3-k2": ["rxn-count"],
    "chemistry:u5-k3": ["rxn-read"], "chemistry:u4-k9": ["rxn-read"], "chemistry:u8-k6": ["rxn-type"],
    "chemistry:u2-k6": ["rxn-type"], "chemistry:u2-k9": ["rxn-type"], "chemistry:u4-k6": ["rxn-type"],
    "chemistry:u2-k7": ["gas-pick", "gas-collect"], "chemistry:u6-k5": ["gas-pick", "gas-collect", "gas-bottle"],
    "chemistry:u4-k5": ["gas-collect"], "chemistry:u6-k2": ["gas-collect"], "chemistry:u2-k5": ["gas-collect"],
    "chemistry:u10-k3": ["gas-bottle"], "chemistry:u2-e1": ["gas-pick"], "chemistry:u6-e1": ["gas-pick"],
    "math:p5-1-1": ["extr-mirror"], "math:p5-1-2": ["extr-mirror"], "math:c6-2-3": ["extr-mirror"],
    "math:c15-1-2": ["extr-mirror", "extr-circle"], "math:c7-1-3": ["extr-perp"],
    "math:c21-3-6": ["extr-mirror", "extr-perp", "extr-circle"], "math:c29-1-3": ["extr-circle"], "math:c29-2-3": ["extr-circle"],
}
# 新的测试标签：题库 cm、cg、m3 引用的知识点 → 这个知识点在题库里的第一道题所在页面（题库文件按文件名排序）
QUIZ_KPS = {
    "chemistry:u10-k3": "chemistry/gas-lab.html", "chemistry:u2-k7": "chemistry/gas-lab.html",
    "chemistry:u4-k5": "chemistry/gas-lab.html", "chemistry:u6-k5": "chemistry/gas-lab.html",
    "chemistry:u3-k2": "chemistry/reaction-micro.html", "chemistry:u4-k9": "chemistry/reaction-micro.html",
    "chemistry:u5-k1": "chemistry/reaction-micro.html", "chemistry:u5-k2": "chemistry/reaction-micro.html",
    "chemistry:u5-k3": "chemistry/reaction-micro.html", "chemistry:u8-k6": "chemistry/reaction-micro.html",
    "math:c15-1-2": "math/extremum.html", "math:c21-3-6": "math/extremum.html", "math:c29-1-3": "math/extremum.html",
    "math:c6-2-3": "math/extremum.html", "math:c7-1-3": "math/extremum.html", "math:p5-1-1": "math/extremum.html",
}
# 导图上知识点那一行（linker.js 的 findKp）
KP_EL_JS = """(subj, key) => subj === 'math' ? document.querySelector('li.ok[data-key="' + key + '"]')
  : subj === 'biology' ? document.querySelector('li.ok[data-kid="' + key + '"]') : document.getElementById(key)"""

LOG_ROWS = [  # 操作日志里要补 PR 号的三行：标题开头 → PR
    ("**第 1 批 A 复核后的修改**", "PR #5"),
    ("**第 1 批 A：小灯泡 I-U 图像（P-A）+ 传感器模板（P-E）+ 动点与函数图象（M1）", "PR #5"),
    ("**第 2 批 A：理化实验操作考试清单（L-E）+ 遗传概率实验室（B-G）+ 实验设计工作台（B-D）+ 两项小修**", "PR #8"),
]
BIO_DESC = "高中内容：两对相对性状的杂交（9∶3∶3∶1）。初中的一对相对性状（3∶1）已经在『遗传概率实验室』里。"


class Runner(B.Runner):
    def shot(self, page, label, full=False):
        try:
            safe = re.sub(r"[^A-Za-z0-9_.-]+", "_", label)[:80]
            path = os.path.join(OUT, "e2e2b_%s_%s.png" % (self.scen, safe))
            page.screenshot(path=path, full_page=full, timeout=10000)
            self.shots += 1
            return path
        except Exception as e:
            self.info("截图失败 %s: %s" % (label, e))
            return None

    def new_user(self, letter):
        import random
        return "e2b%s%06d" % (letter, random.randint(0, 999999))


class SharedCtx(object):
    """把模块场景放进同一个（已登录的）上下文里跑：new_context 一律返回这个上下文，检查名前加前缀。其余照原来的 Runner。"""

    def __init__(self, R, ctx, prefix):
        self._R, self._ctx, self._p = R, ctx, prefix

    def __getattr__(self, k):
        return getattr(self._R, k)

    def new_context(self, mobile=False, extra=None):
        return self._ctx

    def check(self, name, ok, reason="", page=None):
        return self._R.check(self._p + name, ok, reason, page)

    def require(self, name, ok, reason="", page=None):
        if not self.check(name, ok, reason, page):
            raise StepFail("%s: %s" % (self._p + name, reason))


def tab_to(R, ctx, page, hook, key):
    tap(R, ctx, page, '[role=tab][data-tab="%s"]' % key)
    page.wait_for_timeout(300)
    return page.evaluate("""([h, k]) => {
      var all = Array.prototype.slice.call(document.querySelectorAll('section[data-task]'));
      var me = document.querySelector('section[data-task="' + k + '"]');
      return { tab: window[h].tab(), shown: !!me && window.__e2e.isShown(me),
               others: all.filter(function (s) { return s !== me && window.__e2e.isShown(s); }).map(function (s) { return s.getAttribute('data-task'); }) }; }""", [hook, key])


def shown_text(page, sel):
    return page.evaluate("(s) => { var e = document.querySelector(s); return e && window.__e2e.isShown(e) ? e.innerText.replace(/\\s+/g, ' ').trim() : null; }", sel)


# ------------------------------------------------------------------ 场景 ----

def sc_offline(R):
    """断网（第 1 条）：主机不是 localhost 的请求记下并中止；390×844 触屏逐页打开，console.error、pageerror 都是 0，没有横向滚动。"""
    ctx = R.new_context(mobile=True)
    cur = {"ext": None}
    total = {"ext": 0, "all": 0}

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
        ext, cons, perr, bad, notes = [], [], [], [], []
        cur["ext"] = ext
        page = R.new_page(ctx, track_errors=False)
        page.on("console", lambda m, cons=cons: cons.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e, perr=perr: perr.append(str(e)))
        page.on("response", lambda r, bad=bad: bad.append("%d %s" % (r.status, r.url)) if r.status >= 400 else None)
        nav_err = ""
        widths = []
        try:
            page.goto(R.url(path), wait_until="load", timeout=30000)
            try:
                page.wait_for_load_state("networkidle", timeout=10000)
            except PWTimeout:
                pass
            page.wait_for_timeout(600)
            widths.append(("首屏", scroll_w(page)))
            if path in TABS:
                hook, keys, more = TABS[path]
                wait_js(page, "(h) => !!window[h]", hook, 10000)
                page.evaluate("async (h) => { await window[h].gate(); return 1; }", hook)
                for key in keys:
                    t = tab_to(R, ctx, page, hook, key)
                    ok = t["tab"] == key and t["shown"] and not t["others"]
                    notes.append("%s:%s" % (key, "显示" if ok else "没显示"))
                    if not ok:
                        nav_err = nav_err or ("标签页 %s 没有切过去：%s" % (key, jd(t)))
                    widths.append((key, scroll_w(page)))
                page.evaluate("async (h) => { await window[h].more(); return 1; }", hook)
                page.wait_for_timeout(600)
                n = page.evaluate("(s) => document.querySelectorAll(s + ' .qz-card[data-qid]').length", more)
                notes.append("练一练 %d 题" % n)
                if n != 9:
                    nav_err = nav_err or "练一练应有 9 题，实际 %d" % n
                widths.append(("练一练", scroll_w(page)))
            elif path in PORTALS:
                for href in PORTALS[path]:
                    b = page.evaluate("(h) => { var a = document.querySelector('a.portal-card[href=\"' + h + '\"]'); if (!a) return null; var g = a.querySelector('.badge'); return { badge: g ? g.textContent.trim() : '', shown: window.__e2e.isShown(a), lab: !!a.querySelector('[data-lk-lab]') }; }", href)
                    notes.append("入口 %s：%s" % (href, jd(b)))
                    if not b or b["badge"] != "初中" or not b["shown"] or not b["lab"]:
                        nav_err = nav_err or ("入口卡片 %s 不对：%s" % (href, jd(b)))
            elif path.startswith("check.html"):
                mod = re.search(r"m=(\w+)", path).group(1)
                page.wait_for_selector("[data-ck-start]", timeout=15000)
                tap(R, ctx, page, "[data-ck-start]")
                try:
                    page.wait_for_selector(".ck-card[data-qid]", timeout=15000)
                    q1 = page.evaluate("() => document.querySelector('.ck-card').getAttribute('data-qid')")
                    notes.append("第 1 题 %s" % q1)
                    if not (q1 or "").startswith(CHECK_PREFIX[mod]):
                        nav_err = nav_err or "第 1 题 %s 不是 %s 模块的" % (q1, mod)
                except PWTimeout:
                    nav_err = nav_err or "开始以后没有看到第 1 题"
                widths.append(("第 1 题", scroll_w(page)))
        except (PWError, PWTimeout) as e:
            nav_err = nav_err or short(e, 200)
        ok = not ext and not cons and not perr and not nav_err and not bad
        parts = ["外部请求 %d" % len(ext), "console.error %d" % len(cons), "pageerror %d" % len(perr), "本地 HTTP≥400 %d" % len(bad)]
        if notes:
            parts.append("，".join(notes))
        if nav_err:
            parts.append("出错: " + nav_err)
        for lbl, lst in (("外部", ext), ("console", cons), ("pageerror", perr), ("HTTP≥400", bad)):
            if lst:
                parts.append(lbl + ": " + " | ".join(short(c, 120) for c in lst[:3]))
        R.check("page " + path, ok, "；".join(parts), page)
        wmax = max([w for _, w in widths if w is not None] or [0])
        R.check("no_hscroll_390 " + path, bool(widths) and wmax <= 390, "scrollWidth %s" % "、".join("%s %s" % (k, w) for k, w in widths), page)
        if path in TABS:
            R.shot(page, re.sub(r"\W+", "_", path))
        page.close()
    cur["ext"] = None
    R.check("external_requests_total", total["ext"] == 0, "全部页面共发出请求 %d 个，其中外部请求 %d 个" % (total["all"], total["ext"]))


def sc_check(R):
    """理解小测（第 7 条，游客，390×844）：check.html?m=m3&t=pre 做完 9 题，小结和手算一致；CSV 列名、行数正确；全程没有写请求。"""
    ctx = R.new_context(mobile=True, extra={"accept_downloads": True})
    reqs = []
    ctx.on("request", lambda r: reqs.append((r.method, r.url)))
    page = R.new_page(ctx)
    page.goto(R.url("check.html?m=m3&t=pre"), wait_until="load")
    page.wait_for_selector("[data-ck-start]", timeout=15000)
    page.fill("#ck-code", CHECK_CODE)
    tap(R, ctx, page, "[data-ck-start]")
    items = [it for it in load_json("shared/quiz/items/math-m3.json")["items"] if it.get("retest") is True]
    R.check("items", sorted(it["id"] for it in items) == sorted(CHECK_M3), "可重测的题 %d 道：%s" % (len(items), [it["id"] for it in items]))
    py = {it["id"]: py_classify(it, *CHECK_M3[it["id"]]) for it in items}
    R.check("hand_vs_python", all(py[i]["cls"] == CHECK_M3_HAND["cls"][i][0] and py[i]["tags"] == CHECK_M3_HAND["cls"][i][1] for i in py),
            "手算判定与 Python 版判定逐题一致：%s" % {i.replace("m-m3-", ""): (py[i]["cls"], py[i]["tags"]) for i in py})
    order = []
    for k in range(9):
        page.wait_for_selector('[data-ck-num="%d"]' % (k + 1), timeout=10000)
        qid = page.evaluate("() => document.querySelector('.ck-card').getAttribute('data-qid')")
        order.append(qid)
        ch, rs, cf = CHECK_M3[qid]
        card = page.locator(".ck-card").first
        tap(R, ctx, page, card.locator('[data-qz-ans="%s"]' % ch))
        if card.locator("[data-qz-rs]").count():
            tap(R, ctx, page, card.locator('[data-qz-rs="%s"]' % rs))
        tap(R, ctx, page, card.locator('[data-qz-cf="%s"]' % cf))
        tap(R, ctx, page, "[data-ck-finish]" if k == 8 else "[data-ck-next]")
    page.wait_for_selector("#ck-summary", timeout=10000)
    page.wait_for_timeout(300)
    R.check("order", order == [it["id"] for it in items], "出题顺序 %s" % order, page)
    sm = page.evaluate("""() => { var g = function (s) { var e = document.querySelector('#ck-summary ' + s); return e ? e.getAttribute('data-n') : null; };
      return { acc: g('[data-ck-acc]'), sw: g('[data-ck-surewrong]'),
               mc: Array.prototype.map.call(document.querySelectorAll('#ck-summary li[data-ck-mc]'), function (e) { return [e.getAttribute('data-ck-mc'), +e.getAttribute('data-n')]; }) }; }""")
    tags = dict((k, n) for k, n in sm["mc"])
    R.check("summary", sm["acc"] == str(CHECK_M3_HAND["pass"]) and sm["sw"] == str(CHECK_M3_HAND["sureWrong"]) and tags == CHECK_M3_HAND["tags"],
            "正确 %s（手算 %d）、有把握却答错 %s（手算 %d）、错误概念 %s（手算 %s）" % (sm["acc"], CHECK_M3_HAND["pass"], sm["sw"], CHECK_M3_HAND["sureWrong"], tags, CHECK_M3_HAND["tags"]), page)
    R.check("no_hscroll_390", (scroll_w(page) or 0) <= 390, "小结页 scrollWidth %s" % scroll_w(page), page)
    R.shot(page, "summary", full=True)
    with page.expect_download(timeout=15000) as di:
        tap(R, ctx, page, "[data-ck-csv]")
    path = os.path.join(OUT, "e2e2b_check_pre.csv")
    di.value.save_as(path)
    raw = open(path, "rb").read()
    txt = raw[3:].decode("utf-8") if raw.startswith(b"\xef\xbb\xbf") else raw.decode("utf-8", "replace")
    rows = [r for r in csv.reader(io.StringIO(txt)) if r]
    cls_ok = [r[7] for r in rows[1:]] == [CHECK_M3_HAND["cls"][i][0] for i in order]
    R.check("csv", raw.startswith(b"\xef\xbb\xbf") and rows[0] == CSV_HEAD and len(rows) == 10 and all(r[0] == "m3" and r[10] == CHECK_CODE for r in rows[1:]) and cls_ok,
            "CSV：BOM、列名 %s、数据行 %d、判定列与手算一致=%s" % (rows[0] == CSV_HEAD, len(rows) - 1, cls_ok), page)
    page.wait_for_timeout(600)
    writes = [r for r in reqs if r[0] not in ("GET", "HEAD")]
    apis = [r for r in reqs if "/api/quiz" in r[1] or "/api/mistakes" in r[1]]
    R.check("read_only", not writes and not apis, "写请求 %s；api/quiz、api/mistakes %s" % (writes[:3] or "无", apis[:3] or "无"))
    no_errors_check(R, "no_page_errors", page)


def sc_account(R):
    """账号窗（第 8 条）：新账号，在同一个 390×844 触屏上下文里依次走 cm_mobile、cg_mobile、m3_mobile 的真实流程，
    然后看账号窗（化学一行「微观 3/3 · 气体 3/3」、数学一行「最值 3/3」）、学科页入口卡片和云端进度。"""
    ctx = R.new_context(mobile=True)
    page = R.new_page(ctx)
    page.goto(R.url("chemistry/index.html"), wait_until="load")
    R.register(page, R.new_user("a"))
    s0 = page.evaluate("() => window.ABSLabAuth.getSummary()")
    R.check("summary.before", [s0.get(k) for k in ("rxnDone", "gasDone", "extrDone", "rxnTotal", "gasTotal", "extrTotal")] == [0, 0, 0, 3, 3, 3],
            "新账号的摘要 rxn %s/%s、gas %s/%s、extr %s/%s" % (s0.get("rxnDone"), s0.get("rxnTotal"), s0.get("gasDone"), s0.get("gasTotal"), s0.get("extrDone"), s0.get("extrTotal")), page)
    page.close()
    for prefix, fn in (("cm.", e2e2b_cm.sc_cm_mobile), ("cg.", e2e2b_cg.sc_cg_mobile), ("m3.", e2e2b_m3.sc_m3_mobile)):
        try:
            fn(SharedCtx(R, ctx, prefix))
        except StepFail as e:
            R.info("%s 流程中止：%s" % (prefix, short(e, 300)))
        for p in list(ctx.pages):
            try:
                p.close()
            except Exception:
                pass
    page = R.new_page(ctx)
    page.goto(R.url("chemistry/index.html"), wait_until="load")
    page.wait_for_timeout(800)
    s1 = page.evaluate("() => window.ABSLabAuth.getSummary()")
    R.check("summary.after", [s1.get(k) for k in ("rxnDone", "gasDone", "extrDone")] == [3, 3, 3],
            "做完以后摘要 rxn %s、gas %s、extr %s" % (s1.get("rxnDone"), s1.get("gasDone"), s1.get("extrDone")), page)
    hub = {"hub-rxn": shown_text(page, "#hub-rxn"), "hub-gas": shown_text(page, "#hub-gas")}
    page.evaluate("() => window.ABSLabOpenAuth()")
    page.wait_for_timeout(400)
    lines = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.abs-shell-stat'), function (e) { return e.innerText.replace(/\\s+/g, ' ').trim(); })")
    chem = [l for l in lines if "化学" in l]
    math = [l for l in lines if "数学" in l]
    R.check("modal.chemistry", chem and "微观 3/3 · 气体 3/3 · 操作清单" in chem[0] and "溶质 0/2 · 微观" in chem[0],
            "账号窗化学一行：%s" % (chem[0] if chem else "（没有）"), page)
    R.check("modal.math", math and math[0].endswith("最值 3/3"), "账号窗数学一行：%s" % (math[0] if math else "（没有）"), page)
    w = scroll_w(page)
    R.check("modal.no_hscroll_390", w is not None and w <= 390, "账号窗打开时 scrollWidth %s" % w, page)
    R.shot(page, "modal")
    page.goto(R.url("math/index.html"), wait_until="load")
    page.wait_for_timeout(800)
    hub["hub-extr"] = shown_text(page, "#hub-extr")
    R.check("hub_cards", hub == {"hub-rxn": "已完成 3 / 3", "hub-gas": "已完成 3 / 3", "hub-extr": "已完成 3 / 3"}, "入口卡片底部：%s" % jd(hub), page)
    page.wait_for_timeout(1500)
    r = R.api(page, "progress")
    data = ((r.get("json") or {}).get("data") or {})
    want = {"chem_micro_tasks": {"read": True, "count": True, "type": True},
            "chem_gas_tasks": {"pick": True, "collect": True, "bottle": True},
            "math_extr_tasks": {"mirror": True, "perp": True, "circle": True}}
    got = dict((k, dict((t, (data.get(k) or {}).get(t)) for t in v)) for k, v in want.items())
    R.check("cloud_progress", r.get("status") == 200 and got == want, "GET api/progress：%s" % jd(got), page)
    no_errors_check(R, "no_page_errors", page)


def chips_of(page, subj, key):
    return page.evaluate("""([subj, key, js]) => { var f = eval(js), el = f(subj, key); if (!el) return null;
      var row = el.querySelector('.lk-row[data-lk-for="' + key + '"]'); if (!row) return [];
      return Array.prototype.map.call(row.querySelectorAll('.lk-chip'), function (c) { return { kind: c.getAttribute('data-kind'), to: c.getAttribute('data-lk-to'), href: c.href, quiz: c.getAttribute('data-lk-quiz') }; }); }""",
                         [subj, key, KP_EL_JS])


def backlinks(page, target):
    return page.evaluate("(t) => Array.prototype.map.call(document.querySelectorAll('.lk-lab[data-lk-target=\"' + t + '\"] .lk-chip[data-kind=\"kp\"]'), function (c) { return c.getAttribute('data-lk-to'); })", target)


def sc_maps(R):
    """导图（第 9 条，1280×900 游客）：7.2 节的动手标签都在、新的测试标签都在；点标签打开对应页面和情境；清单页 c-co2 卡片的互链。"""
    ctx = R.new_context(mobile=False)
    page = R.new_page(ctx)
    for subj in ("chemistry", "math"):
        page.goto(R.url("%s/knowledge-map.html" % subj), wait_until="load")
        page.wait_for_timeout(2500)
        close_guide(page)
        bad, n = [], 0
        for ref, tos in NEW_LINKS.items():
            if not ref.startswith(subj + ":"):
                continue
            key = ref.split(":", 1)[1]
            have = [c["to"] for c in (chips_of(page, subj, key) or []) if c["kind"] == "lab"]
            for t in tos:
                n += 1
                if t not in have:
                    bad.append("%s → %s（这一行有 %s）" % (ref, t, have))
        R.check("chips.%s" % subj, not bad and n == (21 if subj == "chemistry" else 11), "新增的动手标签 %d 条都在%s" % (n, "；缺 %s" % bad[:4] if bad else ""), page)
        qbad = []
        for ref, pg in QUIZ_KPS.items():
            if not ref.startswith(subj + ":"):
                continue
            q = [c for c in (chips_of(page, subj, ref.split(":", 1)[1]) or []) if c["kind"] == "quiz"]
            if not q or pg not in q[0]["href"] or "#qz-" not in q[0]["href"]:
                qbad.append("%s：%s" % (ref, q[0]["href"] if q else "没有测试标签"))
        R.check("quiz_chips.%s" % subj, not qbad, "新的测试标签 %d 个%s" % (sum(1 for r in QUIZ_KPS if r.startswith(subj + ":")), "；不对的 %s" % qbad[:4] if qbad else "都在，链到新页面的 #qz-"), page)
        # 第 2 批 B 补丁：动手标签上的新标题（数学 extr-circle「动点的路线」，化学 rxn-count「数一数反应前后的分子和原子」）
        to, want = ("extr-circle", "动点的路线") if subj == "math" else ("rxn-count", "数一数反应前后的分子和原子")
        ts = page.evaluate("""(to) => Array.prototype.map.call(document.querySelectorAll('a.lk-chip[data-kind="lab"][data-lk-to="' + to + '"] .lk-t'), function (e) { return e.textContent.trim(); })""", to)
        R.check("chip_title.%s" % to, bool(ts) and all(t.endswith(" · " + want) for t in ts),
                "导图上 %s 的动手标签 %d 个，文字 %s（应以「 · %s」结尾）" % (to, len(ts), sorted(set(ts)), want), page)
        R.shot(page, "map_" + subj)

    def follow(subj, key, to, kind="lab"):
        page.goto(R.url("%s/knowledge-map.html" % subj), wait_until="load")
        page.wait_for_timeout(2000)
        close_guide(page)
        ch = chips_of(page, subj, key) or []
        href = [c["href"] for c in ch if (c["to"] == to if kind == "lab" else c["kind"] == "quiz")]
        if not href:
            return None
        sel = 'a.lk-chip[data-lk-to="%s"]' % to if kind == "lab" else 'a.lk-chip[data-kind="quiz"]'
        page.evaluate("""([subj, key, sel, js]) => { var f = eval(js), el = f(subj, key);
          for (var p = el; p; p = p.parentElement) if (p.tagName === 'DETAILS') p.open = true;
          var c = el.querySelector('.lk-row ' + sel); c.scrollIntoView({ block: 'center' }); }""", [subj, key, sel, KP_EL_JS])
        page.wait_for_timeout(200)
        loc = page.locator('.lk-row[data-lk-for="%s"] %s' % (key, sel)).first
        with page.expect_navigation(wait_until="load", timeout=20000):
            loc.click()
        page.wait_for_timeout(1500)
        return href[0]

    for subj, key, to, hook, task in (("chemistry", "u5-k2", "rxn-read", "__rxn", "read"), ("chemistry", "u8-k6", "rxn-type", "__rxn", "type"),
                                      ("chemistry", "u10-k3", "gas-bottle", "__gas", "bottle"), ("chemistry", "u4-k5", "gas-collect", "__gas", "collect"),
                                      ("math", "c29-2-3", "extr-circle", "__extr", "circle"), ("math", "c7-1-3", "extr-perp", "__extr", "perp")):
        h = follow(subj, key, to)
        info = page.evaluate("([h, t]) => ({ tab: window[h] && window[h].tab(), shown: window.__e2e.isShown(document.querySelector('section[data-task=\"' + t + '\"]')) })", [hook, task]) if h else None
        pill = pill_info(page) if h else None
        R.check("follow.%s" % to, h and ("?task=%s" % task) in h and info and info["tab"] == task and info["shown"] and pill,
                "%s:%s → %s：%s，情境 %s，返回胶囊 %s" % (subj, key, to, h, jd(info), jd(pill)), page)
        bl = backlinks(page, to)
        want = sorted(r for r, ts in NEW_LINKS.items() if to in ts)
        R.check("backlink.%s" % to, sorted(bl) == want, "实验页上的对应知识点 %s（应为 %s）" % (sorted(bl), want), page)
    # 测试标签点过去：题目卡片滚到视口里
    for subj, key in (("math", "p5-1-1"), ("chemistry", "u10-k3")):
        h = follow(subj, key, None, kind="quiz")
        m = re.search(r"#qz-([a-z0-9-]+)", h or "")
        vis = page.evaluate("(id) => { var e = document.getElementById('qz-' + id); return e ? window.__e2e.inView(e) : null; }", m.group(1)) if m else None
        R.check("quiz_chip.follow.%s" % key, h and QUIZ_KPS["%s:%s" % (subj, key)] in h and vis and vis["inView"],
                "测试标签 %s:%s → %s，题目卡片在视口里：%s" % (subj, key, h, jd(vis)), page)
    # 清单页 c-co2 卡片上的「→ 气体制取装置」
    page.goto(R.url("chemistry/lab-exam.html#c-co2"), wait_until="load")
    wait_js(page, "() => window.__labexam && window.__labexam.data()", None, 10000)
    page.wait_for_timeout(600)
    ex = page.evaluate("""() => { var a = document.querySelector('#c-co2 .lx-extra a'); var b = document.querySelector('#c-o2 .lx-extra a'), c = document.querySelector('#c-op-gas .lx-extra a');
      var f = function (x) { return x ? { text: x.textContent.trim(), href: x.getAttribute('href'), shown: window.__e2e.isShown(x) } : null; };
      return { co2: f(a), o2: f(b), opgas: f(c) }; }""")
    R.check("labexam.c-co2", ex["co2"] and ex["co2"]["text"] == "→ 气体制取装置" and ex["co2"]["href"] == "gas-lab.html?task=pick" and ex["co2"]["shown"],
            "c-co2 卡片：%s；c-o2：%s；c-op-gas：%s" % (jd(ex["co2"]), jd(ex["o2"]), jd(ex["opgas"])), page)
    R.check("labexam.others", ex["o2"] and ex["o2"]["href"] == "gas-lab.html?task=pick" and ex["opgas"] and ex["opgas"]["href"] == "gas-lab.html?task=collect",
            "c-o2 → %s，c-op-gas → %s" % ((ex["o2"] or {}).get("href"), (ex["opgas"] or {}).get("href")), page)
    if ex["co2"] and ex["co2"]["shown"]:
        loc = page.locator("#c-co2 .lx-extra a").first
        loc.scroll_into_view_if_needed()
        with page.expect_navigation(wait_until="load", timeout=20000):
            loc.click()
        wait_js(page, "() => !!window.__gas", None, 10000)
        page.wait_for_timeout(500)
        R.check("labexam.c-co2.follow", page.evaluate("() => window.__gas.tab()") == "pick", "点过去：%s，情境 %s" % (page.url.replace(R.base, ""), page.evaluate("() => window.__gas.tab()")), page)
    no_errors_check(R, "no_page_errors", page)


def sc_fixes(R):
    """两处小修（第 11 条）：操作日志三行的「提交」栏分别是 PR #5、#5、#8；生物学科页旧卡片的描述是新文字，链接指向 genetics.html。"""
    text = open(os.path.join(REPO, "docs", "操作日志.md"), encoding="utf-8").read()
    for title, pr in LOG_ROWS:
        rows = [l for l in text.splitlines() if l.startswith("| ") and title in l]
        last = rows[0].rstrip().rstrip("|").split("|")[-1].strip() if len(rows) == 1 else None
        R.check("log." + pr.replace(" ", "") + "." + title[2:12], last is not None and last.endswith(pr) and "PR 待开" not in last,
                "「%s…」的提交栏：%r（应以 %s 结尾）" % (title[2:30], last, pr))
    ctx = R.new_context(mobile=True)
    page = R.new_page(ctx)
    page.goto(R.url("biology/index.html"), wait_until="load")
    page.wait_for_timeout(600)
    card = page.evaluate("""() => { var hs = Array.prototype.filter.call(document.querySelectorAll('h3'), function (h) { return h.textContent.indexOf('孟德尔遗传定律模拟') >= 0; });
      if (!hs.length) return null; var c = hs[0].parentElement; while (c && !/portal-card/.test(c.className)) c = c.parentElement; c = c || hs[0].parentElement;
      var links = Array.prototype.map.call(c.querySelectorAll('a'), function (a) { var r = a.getBoundingClientRect(); return { text: a.textContent.trim(), href: a.getAttribute('href'), h: Math.round(r.height) }; });
      return { tag: c.tagName, text: c.innerText.replace(/\\s+/g, ' '), ps: Array.prototype.map.call(c.querySelectorAll('p'), function (p) { return p.textContent.trim(); }), links: links }; }""")
    R.check("bio.card_desc", card and BIO_DESC in card["ps"] and "3:1 / 9:3:3:1" not in card["text"] and "规划中" in card["text"] and card["tag"] == "DIV",
            "卡片：%s" % jd(card), page)
    R.check("bio.card_link", card and len(card["links"]) == 1 and card["links"][0]["href"] == "genetics.html" and card["links"][0]["text"] == "去遗传概率实验室 →",
            "卡片里的链接：%s" % jd(card and card["links"]), page)
    if card and card["links"]:
        loc = page.locator('a[href="genetics.html"]', has_text="去遗传概率实验室").first
        with page.expect_navigation(wait_until="load", timeout=20000):
            tap(R, ctx, page, loc)
        R.check("bio.card_follow", page.url.split("?")[0].endswith("biology/genetics.html"), "点过去：%s" % page.url.replace(R.base, ""), page)
    no_errors_check(R, "no_page_errors", page)


FUNCS = {}
FUNCS.update(e2e2b_cm.SCENARIOS)
FUNCS.update(e2e2b_cg.SCENARIOS)
FUNCS.update(e2e2b_m3.SCENARIOS)
FUNCS.update({"offline": sc_offline, "check": sc_check, "account": sc_account, "maps": sc_maps, "fixes": sc_fixes})
SCENARIOS = list(FUNCS)


def main():
    ap = argparse.ArgumentParser(description="ABS-LAB 第 2 批 B 端到端测试（任务书 2B 第 8.C 节）")
    ap.add_argument("--only", default="", help="只跑这些场景，逗号分隔：" + ",".join(SCENARIOS))
    ap.add_argument("--headed", action="store_true")
    ap.add_argument("--keep", action="store_true", help="不删除 tests/__out__/ 里上次留下的 e2e2b_* 文件")
    ap.add_argument("--port", type=int, default=8095)
    ap.add_argument("--no-server", action="store_true", help="直接连已经在 --port 上运行的 dev-server")
    args = ap.parse_args()
    only = [s.strip() for s in args.only.split(",") if s.strip()] or list(SCENARIOS)
    bad = [s for s in only if s not in FUNCS]
    if bad:
        ap.error("未知场景 %s；可选：%s" % (bad, ", ".join(SCENARIOS)))
    os.makedirs(OUT, exist_ok=True)
    if not args.keep:
        for f in os.listdir(OUT):
            if f.startswith("e2e2b_"):
                try:
                    os.remove(os.path.join(OUT, f))
                except OSError:
                    pass
    base = "http://localhost:%d/abs-lab/" % args.port
    proc = log = None
    rows, times = [], {}
    t_all = time.time()
    try:
        if not args.no_server:
            proc, log = start_server(args.port, os.path.join(OUT, "e2e2b_dev-server.log"))
        print("ABS-LAB 第 2 批 B 端到端测试：%s；场景 %s" % (base, ", ".join(only)), flush=True)
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=not args.headed)
            R = Runner(args, browser, base)
            for name in only:
                R.scen = name
                t0 = time.time()
                print("---- %s ----" % name, flush=True)
                n_before = len(R.rows)
                try:
                    FUNCS[name](R)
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
    print("\n截图、CSV 和 dev-server 日志：%s" % OUT)
    return 1 if any_fail else 0


if __name__ == "__main__":
    sys.exit(main())
