#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""ABS-LAB 第 2 批 A 端到端测试（任务书 2A 第 8.C 节）。

用法（在仓库根目录或任意目录）：
    python3 tests/e2e_batch2a.py                        # 全部场景
    python3 tests/e2e_batch2a.py --only gene_mobile,labexam
    python3 tests/e2e_batch2a.py --headed --keep --port 8094

场景：offline、gene_mobile、inquiry_mobile、labexam、closed_loop、check、maps、fixes、words。
每个检查打印一行 PASS / FAIL + 原因（带上实际读到的数字），最后打印每个场景的汇总表；有任何失败退出码为 1，
没装 Playwright 时打印「未运行」、退出码为 2。截图放 tests/__out__/e2e2a_*.png（不提交）。

和 tests/e2e_batch1b.py 同一套做法：自己启动 node tools/dev-server.js（默认端口 8094，经 /abs-lab/ 子路径访问）；
「跳天」靠 context.clock.set_fixed_time()（上海中午 12 点，巴黎是同一天的早上，清单按巴黎日期记）；
手机上下文用触屏点按。Runner、页面操作的小函数直接从 tests/e2e_batch1b.py 引入（那个文件的 main 有 __name__ 保护）。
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
sys.path.insert(0, HERE)
try:
    import e2e_batch1b as B  # noqa: E402（没装 Playwright 时它自己打印「未运行」并退出 2）
except SystemExit:
    raise

from e2e_batch1b import (  # noqa: E402
    PWError, PWTimeout, expect, sync_playwright, StepFail, OUT, CSV_HEAD,
    wait_js, tap, wait_ext, wait_card, predict_ext, finish_ext, wait_review_state, answer_card,
    no_errors_check, progress, scroll_w, close_guide, open_details, pill_info, start_server, stop_server,
    py_classify, load_json, jd, short, iso, fmt_md,
)

SCENARIOS = ["offline", "gene_mobile", "inquiry_mobile", "labexam", "closed_loop", "check", "maps", "fixes", "words"]

QID_BG, QID_BD = "b-bg-poe", "b-bd-poe"
EXPLAIN_BG = "每一粒种子都是一次新的组合机会每次都一样"
EXPLAIN_BD = "一和三除了水分空气也不一样分不清是谁的影响"
SIM_SEED_RECESSIVE_100 = 25      # biology/js/genetics.js 的固定种子下，生 100 个里矮茎的个数（tests/bio-models.test.js 也核对）
PRESET_BOYS = 93                 # 「已经生了两个女孩」预设 200 次里男孩的个数（同上）
HS_WORDS = ["基因型", "表现型", "纯合子", "杂合子", "配子", "测交", "分离定律", "自由组合", "伴性遗传", "基因频率"]

OFFLINE_PAGES = [
    "biology/genetics.html", "biology/inquiry.html", "physics/lab-exam.html", "chemistry/lab-exam.html",
    "biology/index.html", "physics/index.html", "chemistry/index.html",
    "check.html?m=bg&t=pre", "check.html?m=bd&t=pre",
]
TABS = {"biology/genetics.html": ("__gene", ["cross", "sim", "sex"]), "biology/inquiry.html": ("__inquiry", ["seed", "pillbug", "saliva"])}
PORTALS = {"biology/index.html": ["genetics.html", "inquiry.html"], "physics/index.html": ["lab-exam.html"], "chemistry/index.html": ["lab-exam.html"]}

# check.html?m=bd&t=pre 的作答（按题目 id）：(答案, 理由, 把握)
CHECK_BD = {
    "b-bd-tt-pillbug": ("a", "r1", "sure"), "b-bd-tt-sample": ("a", "r1", "sure"), "b-bd-tt-saliva": ("a", "r1", "unsure"),
    "b-bd-tt-control": ("b", "r1", "unsure"), "b-bd-tt-repeat": ("c", "r1", "sure"), "b-bd-tt-conclude": ("c", "r1", "sure"),
    "b-bd-tr-temp": ("a", "r2", "sure"), "b-bd-tr-warm": ("c", "r2", "unsure"), "b-bd-inv": ("b", "r2", "sure"),
}
# 手算（任务书 5.3、6.3 节的题目表 + 判定规则）：pass 3 道；有把握却答错 3 道（sample、conclude、temp）
CHECK_BD_HAND = {
    "cls": {"b-bd-tt-pillbug": ("pass", []), "b-bd-tt-sample": ("mc", ["smallsample"]), "b-bd-tt-saliva": ("mc", ["multivariable"]),
            "b-bd-tt-control": ("unsure", []), "b-bd-tt-repeat": ("pass", []), "b-bd-tt-conclude": ("mc", ["overgeneralize"]),
            "b-bd-tr-temp": ("mc", ["multivariable"]), "b-bd-tr-warm": ("gap", ["nocontrol"]), "b-bd-inv": ("pass", [])},
    "pass": 3, "sureWrong": 3, "tags": {"smallsample": 1, "multivariable": 2, "overgeneralize": 1, "nocontrol": 1},
}
CHECK_CODE = "E2A-07"

# 任务书 7.2 节新增的关联（知识点 → target）
NEW_LINKS = {
    "biology:u6-c2-k8": ["gene-sim"], "biology:u6-c2-k9": ["gene-cross"], "biology:u6-c2-k10": ["gene-cross", "gene-sim"],
    "biology:u6-c2-k11": ["gene-cross"], "biology:u6-c2-k14": ["gene-sex"], "biology:u6-c2-k15": ["gene-sex"],
    "biology:u1-c1-k4": ["inquiry-seed", "inquiry-pillbug", "inquiry-saliva"], "biology:u3-c1-k1": ["inquiry-seed"],
    "biology:u3-c1-k4": ["inquiry-seed"], "biology:u5-c1-k5": ["inquiry-pillbug"], "biology:u4-c2-k12": ["inquiry-saliva"],
    "physics:e1-1": ["lx-p-op-ruler", "lx-p-coin-diameter"], "physics:e4-2": ["lx-p-mirror"], "physics:e5-1": ["lx-p-lens-small"],
    "physics:e6-1": ["lx-p-op-balance"], "physics:e6-2": ["lx-p-stone-density", "lx-p-brine-density"], "physics:e7-1": ["lx-p-op-spring"],
    "physics:k7-5": ["lx-p-g-ratio"], "physics:e8-1": ["lx-p-friction-pressure"], "physics:e9-1": ["lx-p-pressure-depth"],
    "physics:e10-2": ["lx-p-buoyancy-displaced"], "physics:e12-1": ["lx-p-lever"], "physics:k12-5": ["lx-p-movable-pulley"],
    "physics:e2": ["lx-p-lamp-r"], "physics:toc-ch15-s4": ["lx-p-parallel-i"], "physics:toc-ch16-s1": ["lx-p-series-u"],
    "physics:toc-ch20-s2": ["lx-p-electromagnet"],
    "chemistry:u1-k4": ["lx-c-op-solid", "lx-c-op-liquid", "lx-c-cylinder-use"], "chemistry:u1-k5": ["lx-c-op-lamp"],
    "chemistry:u1-k6": ["lx-c-op-ph"], "chemistry:u1-k7": ["lx-c-airtight", "lx-c-heat-solid-setup"], "chemistry:u2-e1": ["lx-c-o2"],
    "chemistry:u6-e1": ["lx-c-co2"], "chemistry:u8-e1": ["lx-c-metal"], "chemistry:u9-e1": ["lx-c-solution-2pct"],
    "chemistry:u9-e2": ["lx-c-crude-salt", "lx-c-filter-make"], "chemistry:u10-k2": ["lx-c-ph-unknown"],
    "chemistry:u10-k6": ["lx-c-naoh-spoil"], "chemistry:u10-k7": ["lx-c-neutralize"], "chemistry:u10-k12": ["lx-c-remove-carbonate"],
}
BIO_QUIZ_KPS = ["biology:u1-c1-k4", "biology:u3-c1-k1", "biology:u5-c1-k5", "biology:u6-c2-k10", "biology:u6-c2-k11",
                "biology:u6-c2-k14", "biology:u6-c2-k15", "biology:u6-c2-k8", "biology:u6-c2-k9"]

# 导图上知识点那一行（linker.js 的 findKp）
KP_EL_JS = """(subj, key) => subj === 'math' ? document.querySelector('li.ok[data-key="' + key + '"]')
  : subj === 'biology' ? document.querySelector('li.ok[data-kid="' + key + '"]') : document.getElementById(key)"""


class Runner(B.Runner):
    def shot(self, page, label, full=False):
        try:
            safe = re.sub(r"[^A-Za-z0-9_.-]+", "_", label)[:80]
            path = os.path.join(OUT, "e2e2a_%s_%s.png" % (self.scen, safe))
            page.screenshot(path=path, full_page=full, timeout=10000)
            self.shots += 1
            return path
        except Exception as e:
            self.info("截图失败 %s: %s" % (label, e))
            return None

    def new_user(self, letter):
        import random
        return "e2a%s%06d" % (letter, random.randint(0, 999999))


def tab_to(R, ctx, page, hook, key):
    tap(R, ctx, page, '[role=tab][data-tab="%s"]' % key)
    page.wait_for_timeout(300)
    return page.evaluate("""([h, k]) => {
      var all = Array.prototype.slice.call(document.querySelectorAll('section[data-task]'));
      var me = document.querySelector('section[data-task="' + k + '"]');
      return { tab: window[h].tab(), shown: window.__e2e.isShown(me),
               others: all.filter(function (s) { return s !== me && window.__e2e.isShown(s); }).map(function (s) { return s.getAttribute('data-task'); }) }; }""", [hook, key])


def shown_text(page, sel):
    return page.evaluate("(s) => { var e = document.querySelector(s); return e && window.__e2e.isShown(e) ? e.innerText.replace(/\\s+/g, ' ').trim() : null; }", sel)


# ------------------------------------------------------------------ 场景 ----

def sc_offline(R):
    """断网：主机不是 localhost 的请求记下并中止；390×844 触屏逐页打开，console.error、pageerror 都是 0，没有横向滚动。"""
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
                hook, keys = TABS[path]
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
                page.wait_for_timeout(500)
                n = page.evaluate("() => document.querySelectorAll('.bl-more .qz-card[data-qid]').length")
                notes.append("练一练 %d 题" % n)
                if n != 9:
                    nav_err = nav_err or "练一练应有 9 题，实际 %d" % n
                widths.append(("练一练", scroll_w(page)))
            elif path.endswith("lab-exam.html"):
                wait_js(page, "() => window.__labexam && window.__labexam.data()", None, 10000)
                first = "p-lens-small" if path.startswith("physics") else "c-solution-2pct"
                page.evaluate("(id) => window.__labexam.open(id)", first)
                page.wait_for_timeout(300)
                widths.append(("打开卡片", scroll_w(page)))
                tap(R, ctx, page, '[data-lx-tab="ops"]')
                widths.append(("基本操作", scroll_w(page)))
                notes.append("卡片 %d 张" % page.evaluate("() => document.querySelectorAll('.lx-card').length"))
            elif path in PORTALS:
                for href in PORTALS[path]:
                    b = page.evaluate("(h) => { var a = document.querySelector('a.portal-card[href=\"' + h + '\"]'); if (!a) return null; var g = a.querySelector('.badge'); return { badge: g ? g.textContent.trim() : '', shown: window.__e2e.isShown(a), foot: (a.querySelector('.portal-foot span') || {}).textContent || '' }; }", href)
                    notes.append("入口 %s：%s" % (href, jd(b)))
                    if not b or b["badge"] != "初中" or not b["shown"]:
                        nav_err = nav_err or ("入口卡片 %s 不对：%s" % (href, jd(b)))
                    if href == "lab-exam.html" and not re.match(r"^会了 \d+ / \d+$", (b or {}).get("foot", "")):
                        nav_err = nav_err or ("清单入口卡片应写「会了 x / N」：%r" % (b or {}).get("foot"))
            elif path.startswith("check.html"):
                mod = re.search(r"m=(\w+)", path).group(1)
                page.wait_for_selector("[data-ck-start]", timeout=15000)
                tap(R, ctx, page, "[data-ck-start]")
                try:
                    page.wait_for_selector(".ck-card[data-qid]", timeout=15000)
                    q1 = page.evaluate("() => document.querySelector('.ck-card').getAttribute('data-qid')")
                    notes.append("第 1 题 %s" % q1)
                    if not (q1 or "").startswith("b-%s-" % mod):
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
        page.close()
    cur["ext"] = None
    R.check("external_requests_total", total["ext"] == 0, "全部页面共发出请求 %d 个，其中外部请求 %d 个" % (total["all"], total["ext"]))


def sc_gene_mobile(R):
    """B-G 手机流程（390×844 触屏）：cross 的比例、sim 的预测关卡（锁定 → 选 b + 有把握 → 解锁 → 生 100 个）、sex 的预设；三个任务都完成。"""
    ctx = R.new_context(mobile=True)
    page = R.new_page(ctx)
    page.goto(R.url("biology/genetics.html"), wait_until="load")
    wait_js(page, "() => !!window.__gene", None, 10000)
    page.evaluate("async () => { await window.__gene.gate(); return 1; }")
    p0 = progress(page, "bio_gene_tasks")
    R.check("progress.start", p0 == {"cross": False, "sim": False, "sex": False}, "新访客 bio_gene_tasks=%s" % jd(p0), page)

    # ---- cross ----
    def pick(p1, p2):
        tap(R, ctx, page, '[data-gene-pick="1"] [data-gene-g="%s"]' % p1)
        tap(R, ctx, page, '[data-gene-pick="2"] [data-gene-g="%s"]' % p2)
        return shown_text(page, "[data-gene-geno]"), shown_text(page, "[data-gene-trait]"), page.evaluate(
            "() => Array.prototype.map.call(document.querySelectorAll('#gene-chart [data-gene-cell]'), function (td) { return td.getAttribute('data-gene-cell'); })")
    g, t, cells = pick("Aa", "Aa")
    R.check("cross.AaxAa", g == "AA∶Aa∶aa = 1∶2∶1" and t.startswith("高茎∶矮茎 = 3∶1") and sorted(cells) == ["AA", "Aa", "Aa", "aa"],
            "Aa × Aa：基因组成「%s」，性状「%s」，四个格子 %s" % (g, t, cells), page)
    g, t, cells = pick("Aa", "aa")
    R.check("cross.Aaxaa", g == "Aa∶aa = 1∶1" and t.startswith("高茎∶矮茎 = 1∶1") and sorted(cells) == ["Aa", "Aa", "aa", "aa"],
            "Aa × aa：基因组成「%s」，性状「%s」，四个格子 %s" % (g, t, cells), page)
    g, t, _ = pick("AA", "aa")
    R.check("cross.AAxaa", g == "全部是 Aa" and t == "全部是高茎", "AA × aa：「%s」「%s」" % (g, t), page)
    R.check("cross.task", page.evaluate("() => window.__gene.tasks().cross") is True, "看过 3 种组合（含 Aa × Aa、Aa × aa）后 cross 完成", page)
    R.shot(page, "cross")

    # ---- sim：预测关卡 ----
    t = tab_to(R, ctx, page, "__gene", "sim")
    R.require("sim.tab", t["tab"] == "sim" and t["shown"], "切到 sim：%s" % jd(t), page)
    wait_card(R, page, "#qz-sim-ans", QID_BG)
    lk = page.evaluate("() => window.__e2e.lock('#gene-sim-stage')")
    dis = page.evaluate("() => Array.prototype.every.call(document.querySelectorAll('[data-gene-birth]'), function (b) { return b.disabled; })")
    R.check("sim.locked", lk["attr"] == "true" and lk["shown"] and dis and page.evaluate("() => window.__gene.sim().locked"),
            "第一次打开：data-qz-locked=%r，遮罩可见=%s，「生」按钮全禁用=%s" % (lk["attr"], lk["shown"], dis), page)
    R.shot(page, "sim_locked")
    predict_ext(R, ctx, page, "#qz-sim-ans", "b", "sure", "sim.")
    s = page.evaluate("() => window.__gene.sim()")
    R.check("sim.unlocked", s["locked"] is False and page.evaluate("() => document.querySelector('#gene-sim-stage').getAttribute('data-qz-locked')") != "true",
            "提交预测后解锁：%s" % jd(s), page)
    tap(R, ctx, page, '[data-gene-birth="100"]')
    page.wait_for_timeout(400)
    s = page.evaluate("() => window.__gene.sim()")
    rec_txt = shown_text(page, '[data-gene-val="rec"]')
    share = s["recessive"] / s["n"] if s["n"] else 0
    R.check("sim.100", s["n"] == 100 and 0.15 <= share <= 0.35 and s["recessive"] == SIM_SEED_RECESSIVE_100 and rec_txt == "%d 个 · %.1f%%" % (s["recessive"], share * 100),
            "生 100 个：累计 %d，矮茎 %d（固定种子下应为 %d），占 %.1f%%，屏幕上「%s」" % (s["n"], s["recessive"], SIM_SEED_RECESSIVE_100, share * 100, rec_txt), page)
    recent = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('#gene-recent .gn-group'), function (g) { return g.children.length; })")
    R.check("sim.recent_groups", recent == [4, 4, 4], "最近 12 个后代每 4 个一组：%s" % recent, page)
    rec = finish_ext(R, ctx, page, "#qz-sim-ans", EXPLAIN_BG, ("guest", "saved"), "sim.")
    R.check("sim.feedback", wait_ext(R, page, "#qz-sim-ans", ["feedback"]) and page.evaluate("() => window.__gene.tasks().sim"),
            "看对比 → 解释 → 反馈；记录 %r，sim 任务完成" % rec.get("state"), page)
    R.shot(page, "sim_feedback")

    # ---- sex ----
    tab_to(R, ctx, page, "__gene", "sex")
    for _ in range(3):
        tap(R, ctx, page, '[data-gene-sexbirth="20"]')
    tap(R, ctx, page, "[data-gene-preset]")
    page.wait_for_timeout(300)
    x = page.evaluate("() => window.__gene.sex()")
    sh = shown_text(page, "[data-gene-preset-share]")
    boys = shown_text(page, "[data-gene-preset-boy]")
    R.check("sex.preset", x["preset"] and x["presetBoy"] == PRESET_BOYS and 0.4 <= PRESET_BOYS / 200 <= 0.6 and boys == str(PRESET_BOYS) and sh == "%.1f%%" % (PRESET_BOYS / 2.0),
            "预设：200 次里男孩 %s（屏幕「%s」，占「%s」；固定种子下应为 %d）" % (x["presetBoy"], boys, sh, PRESET_BOYS), page)
    R.check("sex.task", x["n"] == 60 and page.evaluate("() => window.__gene.tasks().sex"), "累计 %d 个 + 用过预设后 sex 完成" % x["n"], page)
    p1 = progress(page, "bio_gene_tasks")
    R.check("progress.all", p1 == {"cross": True, "sim": True, "sex": True}, "bio_gene_tasks=%s" % jd(p1), page)
    done = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.bl-tab'), function (b) { return b.classList.contains('is-done'); })")
    R.check("tabs.done_marks", done == [True, True, True], "三个标签上的 ✓：%s" % done, page)
    R.check("no_hscroll", scroll_w(page) <= 390, "scrollWidth=%s" % scroll_w(page), page)
    R.shot(page, "sex", full=True)
    no_errors_check(R, "no_page_errors", page)


def sc_inquiry_mobile(R):
    """B-D 手机流程：seed（锁定 → 提交后解锁 → ①③ 查出空气也不同 → ①② 通过 → 三个问题都对）、pillbug、saliva；三个任务都完成。"""
    ctx = R.new_context(mobile=True)
    page = R.new_page(ctx)
    page.goto(R.url("biology/inquiry.html"), wait_until="load")
    wait_js(page, "() => !!window.__inquiry", None, 10000)
    page.evaluate("async () => { await window.__inquiry.gate(); return 1; }")
    wait_card(R, page, "#qz-seed-ans", QID_BD)
    lk = page.evaluate("() => window.__e2e.lock('#iq-seed-stage')")
    R.check("seed.locked", lk["attr"] == "true" and lk["shown"] and page.evaluate("() => window.__inquiry.seed().locked"),
            "第一次打开锁定：%s" % jd(lk), page)
    predict_ext(R, ctx, page, "#qz-seed-ans", "c", "sure", "seed.")
    R.check("seed.unlocked", page.evaluate("() => window.__inquiry.seed().locked") is False, "提交后解锁", page)

    def choose(q, pair):
        tap(R, ctx, page, '[data-iq-q="%s"]' % q)
        for i in page.evaluate("() => window.__inquiry.seed().picked"):
            tap(R, ctx, page, '[data-iq-bottle="%d"]' % i)
        for i in pair:
            tap(R, ctx, page, '[data-iq-bottle="%d"]' % i)
        tap(R, ctx, page, '[data-iq-check="seed"]')
        return page.evaluate("() => window.__inquiry.seed()"), shown_text(page, "#iq-seed-issues")
    s, txt = choose("水分", (1, 3))
    run_dis = page.evaluate("() => document.querySelector('[data-iq-run=\"seed\"]').disabled")
    R.check("seed.1_3", s["issues"] == ["multivariable"] and "空气" in (txt or "") and run_dis,
            "水分 + ①③：问题 %s，「%s」，「做实验」禁用=%s" % (s["issues"], txt, run_dis), page)
    s, txt = choose("水分", (1, 2))
    R.check("seed.1_2", s["issues"] == [] and "方案没问题" in (txt or ""), "水分 + ①②：%s「%s」" % (s["issues"], txt), page)
    tap(R, ctx, page, '[data-iq-run="seed"]')
    res = shown_text(page, "#iq-seed-result")
    R.check("seed.run", res and "① 萌发 0 粒" in res and "② 萌发 9 粒" in res and "示意数据" in res, "做实验：「%s」" % res, page)
    choose("空气", (2, 3))
    s, _ = choose("温度", (2, 4))
    R.check("seed.task", sorted(s["solved"]) == sorted(["水分", "空气", "温度"]) and page.evaluate("() => window.__inquiry.tasks().seed"),
            "三个问题都选对过对照：%s；seed 完成" % s["solved"], page)
    rec = finish_ext(R, ctx, page, "#qz-seed-ans", EXPLAIN_BD, ("guest", "saved"), "seed.")
    R.check("seed.feedback", wait_ext(R, page, "#qz-seed-ans", ["feedback"]), "看对比 → 解释 → 反馈（记录 %r）" % rec.get("state"), page)
    R.shot(page, "seed_feedback")

    # ---- pillbug ----
    tab_to(R, ctx, page, "__inquiry", "pillbug")
    tap(R, ctx, page, '[data-iq-check="pillbug"]')
    p = page.evaluate("() => window.__inquiry.pillbug()")
    txt = shown_text(page, "#iq-pillbug-issues")
    R.check("pillbug.default_fails", p["issues"] == ["nocontrol", "smallsample", "norepeat"] and "对照" in txt and "1 只" in txt and "1 次" in txt,
            "默认方案：%s「%s」" % (p["issues"], txt), page)
    tap(R, ctx, page, '[data-iq-side="L"][data-iq-cond="光照"]')
    tap(R, ctx, page, '[data-iq-nv="10"]')
    tap(R, ctx, page, '[data-iq-rv="10"]')
    tap(R, ctx, page, '[data-iq-check="pillbug"]')
    p = page.evaluate("() => window.__inquiry.pillbug()")
    R.check("pillbug.fixed_passes", p["issues"] == [] and p["L"]["光照"] == "阴暗" and p["R"]["光照"] == "明亮" and p["n"] == 10 and p["repeats"] == 10,
            "改成只有光不同、10 只、10 次：%s" % jd(p), page)
    tap(R, ctx, page, '[data-iq-run="pillbug"]')
    p = page.evaluate("() => window.__inquiry.pillbug()")
    avg = [shown_text(page, '[data-iq-avg="L"]'), shown_text(page, '[data-iq-avg="R"]')]
    R.check("pillbug.result", p["avgLeft"] > p["avgRight"] and avg[0] == "%.1f" % p["avgLeft"] and page.evaluate("() => document.querySelectorAll('#iq-pillbug-result tbody tr').length") == 10,
            "阴暗侧（左）平均 %s > 明亮侧 %s；屏幕上 %s" % (p["avgLeft"], p["avgRight"], avg), page)
    R.check("pillbug.task", page.evaluate("() => window.__inquiry.tasks().pillbug"), "pillbug 完成", page)

    # ---- saliva ----
    tab_to(R, ctx, page, "__inquiry", "saliva")
    tap(R, ctx, page, '[data-iq-check="saliva"]')
    s = page.evaluate("() => window.__inquiry.saliva()")
    txt = shown_text(page, "#iq-saliva-issues")
    R.check("saliva.default_fails", s["issues"] == ["multivariable"] and "液体的量" in txt, "默认（唾液 vs 不加）：%s「%s」" % (s["issues"], txt), page)
    tap(R, ctx, page, '[data-iq-tube="1"][data-iq-add="清水"]')
    tap(R, ctx, page, '[data-iq-check="saliva"]')
    tap(R, ctx, page, '[data-iq-run="saliva"]')
    s = page.evaluate("() => window.__inquiry.saliva()")
    blue = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('[data-iq-glass]'), function (g) { return g.getAttribute('data-blue'); })")
    R.check("saliva.q1", s["issues"] == [] and s["blue"] == [False, True] and blue == ["false", "true"],
            "唾液 37℃ vs 清水 37℃：变蓝 %s（屏幕 %s），应为 1 号不变蓝、2 号变蓝" % (s["blue"], blue), page)
    tap(R, ctx, page, '[data-iq-sq="温度"]')
    tap(R, ctx, page, '[data-iq-tube="1"][data-iq-add="唾液"]')
    tap(R, ctx, page, '[data-iq-tube="1"][data-iq-temp="0℃"]')
    tap(R, ctx, page, '[data-iq-check="saliva"]')
    tap(R, ctx, page, '[data-iq-run="saliva"]')
    s = page.evaluate("() => window.__inquiry.saliva()")
    res = shown_text(page, "#iq-saliva-result")
    R.check("saliva.q2", s["issues"] == [] and s["blue"] == [False, True] and "温度会影响" in (res or ""),
            "唾液 37℃ vs 唾液 0℃：变蓝 %s；「%s」" % (s["blue"], res), page)
    R.check("saliva.task", page.evaluate("() => window.__inquiry.tasks().saliva"), "两个问题各做过一次：%s" % s["solved"], page)
    p1 = progress(page, "bio_inquiry_tasks")
    R.check("progress.all", p1 == {"seed": True, "pillbug": True, "saliva": True}, "bio_inquiry_tasks=%s" % jd(p1), page)
    R.check("no_hscroll", scroll_w(page) <= 390, "scrollWidth=%s" % scroll_w(page), page)
    R.shot(page, "saliva", full=True)
    no_errors_check(R, "no_page_errors", page)


def lab_sort(R, ctx, page, cid, wrong):
    """排序自测：wrong=True 时先点第 2 步再点第 1 步（第 1 处顺序不对），否则按顺序点完。返回 (消息, 标红的位置)。"""
    n = page.evaluate("(id) => window.__labexam.data() && (function (d) { var all = d.ops.concat(d.items); for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i].steps.length; return 0; })(window.__labexam.data())", cid)
    seq = list(range(n))
    if wrong:
        seq[0], seq[1] = seq[1], seq[0]
    for k in seq:
        tap(R, ctx, page, '#%s [data-lx-step="%d"]' % (cid, k))
    msg = shown_text(page, '[data-lx-msg="%s"]' % cid)
    red = page.evaluate("(id) => Array.prototype.map.call(document.querySelectorAll('[data-lx-picked=\"' + id + '\"] li'), function (l) { return l.className; }).indexOf('is-wrong')", cid)
    return msg, red


def lab_status(page, cid):
    return page.evaluate("(id) => { var e = document.querySelector('[data-lx-st=\"' + id + '\"]'); return e ? [e.getAttribute('data-lv'), e.textContent] : null; }", cid)


def sc_labexam(R):
    """L-E（物理、化学各一次，390×844 触屏，登录账号以便看账号窗）：#卡片 深链自动展开 → 排序先错一处 → 再全对「排对过」→
    时钟拨到第二天再排对「会了」，入口卡片、账号窗的「会了 x / N」加 1 → 基本操作卡的判断题 → 打印样式。"""
    ctx = R.new_context(mobile=True)
    page = R.new_page(ctx)
    R.set_day(ctx, 0)
    page.goto(R.url("physics/lab-exam.html"), wait_until="load")
    R.register(page, R.new_user("x"))
    for sub, subj, cid, op, total, key in (("p", "physics", "p-lens-small", "p-op-ruler", 32, "labPDone"),
                                            ("c", "chemistry", "c-solution-2pct", "c-op-ph", 23, "labCDone")):
        pre = sub + "."
        R.set_day(ctx, 0)
        page.goto(R.url("%s/lab-exam.html#%s" % (subj, cid)), wait_until="load")
        wait_js(page, "() => window.__labexam && window.__labexam.data()", None, 10000)
        page.wait_for_timeout(500)
        st = page.evaluate("""(id) => { var a = document.getElementById(id), b = document.getElementById(id + '-body'), r = a.getBoundingClientRect();
          return { open: a.querySelector('.lx-row').getAttribute('aria-expanded'), body: window.__e2e.isShown(b), top: Math.round(r.top), vh: innerHeight, tab: window.__labexam.tab() }; }""", cid)
        R.check(pre + "deeplink", st["open"] == "true" and st["body"] and 0 <= st["top"] < st["vh"] and st["tab"] == "items",
                "#%s：自动展开=%s，详情可见=%s，卡片顶在视口里 %s/%s" % (cid, st["open"], st["body"], st["top"], st["vh"]), page)
        R.check(pre + "seen", lab_status(page, cid) == ["1", "看过"], "打开详情后状态 %s" % lab_status(page, cid), page)
        msg, red = lab_sort(R, ctx, page, cid, True)
        R.check(pre + "sort_wrong", "第 1 步的顺序不对" in (msg or "") and red == 0 and lab_status(page, cid)[0] == "1",
                "故意把前两步点反：「%s」，标红的位置 %s，状态 %s" % (msg, red, lab_status(page, cid)), page)
        tap(R, ctx, page, '[data-lx-redo="%s"]' % cid)
        msg, red = lab_sort(R, ctx, page, cid, False)
        R.check(pre + "sort_ok_day0", "全对" in (msg or "") and lab_status(page, cid) == ["2", "排对过"],
                "全部点对：「%s」，状态 %s" % (msg, lab_status(page, cid)), page)
        done = progress(page, "lab_exam_%s_done" % sub)
        R.check(pre + "done_key", isinstance(done, dict) and done.get(cid) is True, "lab_exam_%s_done=%s" % (sub, jd(done)), page)
        n0 = page.evaluate("() => window.ABSLabAuth.getSummary()")[key]
        R.shot(page, sub + "_day0")
        # ---- 第二天 ----
        R.set_day(ctx, 1)
        page.goto("about:blank")  # 同一个带 # 的地址直接 goto 只是页内跳转，不会重新加载
        page.goto(R.url("%s/lab-exam.html#%s" % (subj, cid)), wait_until="load")
        wait_js(page, "() => window.__labexam && window.__labexam.data()", None, 10000)
        page.wait_for_timeout(400)
        msg, _ = lab_sort(R, ctx, page, cid, False)
        lg = progress(page, "lab_exam_log")
        days = ((lg or {}).get(sub) or {}).get(cid, {}).get("okDays")
        R.check(pre + "mastered_day1", lab_status(page, cid) == ["3", "会了"] and days == [iso(R.day(0)), iso(R.day(1))],
                "第二天再排对：状态 %s，okDays=%s" % (lab_status(page, cid), days), page)
        cnt = shown_text(page, ".lx-count")
        page.goto(R.url("%s/index.html" % subj), wait_until="load")
        page.wait_for_timeout(500)
        hub = shown_text(page, "#hub-lx")
        page.evaluate("() => window.ABSLabOpenAuth()")
        page.wait_for_timeout(300)
        stats = page.evaluate("() => { var s = document.querySelector('.abs-shell-stats'); return s ? s.innerText.replace(/\\s+/g, ' ') : ''; }")
        n1 = page.evaluate("() => window.ABSLabAuth.getSummary()")[key]
        R.check(pre + "counts", n0 == 0 and n1 == 1 and hub == "会了 1 / %d" % total and cnt == "会了 1 / %d" % total and ("操作清单 1/%d" % total) in stats,
                "「会了」：之前 %s → 之后 %s；清单页「%s」，学科页入口「%s」，账号窗「%s」" % (n0, n1, cnt, hub, short(stats, 200)), page)
        # ---- 基本操作卡的判断题 ----
        page.goto(R.url("%s/lab-exam.html#%s" % (subj, op)), wait_until="load")
        wait_js(page, "() => window.__labexam && window.__labexam.data()", None, 10000)
        page.wait_for_timeout(400)
        R.check(pre + "op_tab", page.evaluate("() => window.__labexam.tab()") == "ops", "#%s 切到「基本操作」" % op, page)
        whys = []
        for k in (0, 1):
            tap(R, ctx, page, '[data-lx-judge="%s:%d"] [data-lx-ans="no"]' % (op, k))
            whys.append(shown_text(page, '[data-lx-judge="%s:%d"] .lx-why' % (op, k)))
        R.check(pre + "judge", all(w and ("对：" in w or "不对：" in w) and len(w) > 8 for w in whys), "两道判断题选完后的理由：%s" % whys, page)
        # ---- 打印 ----
        page.emulate_media(media="print")
        pr = page.evaluate("""() => {
          var vis = function (s) { return Array.prototype.filter.call(document.querySelectorAll(s), function (e) { return getComputedStyle(e).display !== 'none' && window.__e2e.isShown(e); }).length; };
          return { cards: document.querySelectorAll('.lx-card').length, steps: vis('.lx-steps'), faults: vis('.lx-faults'), titles: vis('.lx-title'),
                   test: vis('.lx-test'), concl: vis('.lx-concl'), intro: vis('.lx-intro'), tabs: vis('.lx-tabs'), tags: vis('.lx-tags'),
                   bar: vis('.abs-shell-bar'), links: vis('.lk-lab') + vis('.lk-row'), ops: vis('.lx-ops') }; }""")
        R.shot(page, sub + "_print", full=False)
        page.emulate_media(media="screen")
        R.check(pre + "print", pr["steps"] == pr["cards"] == total and pr["faults"] == total and pr["titles"] == total
                and pr["test"] == pr["concl"] == pr["intro"] == pr["tabs"] == pr["tags"] == pr["bar"] == pr["links"] == pr["ops"] == 0,
                "打印样式：%s（标题、步骤、扣分点各 %d 张，其余 0）" % (jd(pr), total), page)
    no_errors_check(R, "no_page_errors", page)


def sc_closed_loop(R):
    """闭环（新账号）：B-G 预测关卡选 c +「有把握」→ 生 100 个 → 看对比 → 解释 → 错题本里有 mc-gamblerheredity →
    时钟拨到第二天 → review.html 出的是 b-bg-tt-girls。"""
    tag = "gamblerheredity"
    ctx = R.new_context(mobile=False)
    page = R.new_page(ctx)
    R.set_day(ctx, 0)
    page.goto(R.url("biology/genetics.html?task=sim"), wait_until="load")
    R.register(page, R.new_user("l"))
    page.goto(R.url("biology/genetics.html?task=sim"), wait_until="load")
    wait_js(page, "() => !!window.__gene", None, 10000)
    page.evaluate("async () => { await window.__gene.gate(); return 1; }")
    wait_card(R, page, "#qz-sim-ans", QID_BG)
    predict_ext(R, ctx, page, "#qz-sim-ans", "c", "sure", "gate.")
    tap(R, ctx, page, '[data-gene-birth="100"]')
    rec = finish_ext(R, ctx, page, "#qz-sim-ans", EXPLAIN_BG, ("saved",), "gate.")
    R.require("gate.saved", rec.get("state") == "saved", "记录行 %r：%s" % (rec.get("state"), short(rec.get("text"), 120)), page)
    ms = R.mistakes(page)
    mk = ms.get("mc-" + tag)
    R.require("mistake.exists", mk is not None, "api/mistakes 里有 mc-%s；现有 %s" % (tag, list(ms)), page)
    rv = mk.get("review") or {}
    R.check("mistake.fields", mk.get("origin") == "quiz" and mk.get("subject") == "biology" and QID_BG in (mk.get("qids") or []) and rv.get("due") == iso(R.day(1)),
            "origin=%r subject=%r qids=%r due=%r" % (mk.get("origin"), mk.get("subject"), mk.get("qids"), rv.get("due")), page)
    R.set_day(ctx, 1)
    page.goto(R.url("review.html"), wait_until="load")
    st = wait_review_state(R, page, ("list", "empty", "guest", "run", "summary"))
    R.require("D1.list", st == "list", ".qz-review data-state=%r" % st, page)
    tap(R, ctx, page, "[data-qz-start]")
    try:
        page.wait_for_selector(".qz-review .qz-card[data-qid]", timeout=15000)
    except PWTimeout:
        R.require("D1.card", False, "重测里没有题目卡片", page)
    qid = page.evaluate("() => { var c = document.querySelectorAll('.qz-review .qz-card[data-qid]'); return c.length ? c[c.length - 1].getAttribute('data-qid') : null; }")
    R.check("D1.served", qid == "b-bg-tt-girls", "第二天重测出的题 %r（应为 b-bg-tt-girls）" % qid, page)
    R.shot(page, "review")
    no_errors_check(R, "no_page_errors", page)


def sc_check(R):
    """理解小测（游客，390×844）：check.html?m=bd&t=pre 做完 9 题，小结和手算一致；CSV 列名、行数正确；全程没有写请求。"""
    ctx = R.new_context(mobile=True, extra={"accept_downloads": True})
    reqs = []
    ctx.on("request", lambda r: reqs.append((r.method, r.url)))
    page = R.new_page(ctx)
    page.goto(R.url("check.html?m=bd&t=pre"), wait_until="load")
    page.wait_for_selector("[data-ck-start]", timeout=15000)
    page.fill("#ck-code", CHECK_CODE)
    tap(R, ctx, page, "[data-ck-start]")
    items = [it for it in load_json("shared/quiz/items/biology-bd.json")["items"] if it.get("retest") is True]
    py = {it["id"]: py_classify(it, *CHECK_BD[it["id"]]) for it in items}
    R.check("hand_vs_python", all(py[i]["cls"] == CHECK_BD_HAND["cls"][i][0] and py[i]["tags"] == CHECK_BD_HAND["cls"][i][1] for i in py),
            "手算判定与 Python 版判定逐题一致：%s" % {i.replace("b-bd-", ""): (py[i]["cls"], py[i]["tags"]) for i in py})
    order = []
    for k in range(9):
        page.wait_for_selector('[data-ck-num="%d"]' % (k + 1), timeout=10000)
        qid = page.evaluate("() => document.querySelector('.ck-card').getAttribute('data-qid')")
        order.append(qid)
        ch, rs, cf = CHECK_BD[qid]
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
    R.check("summary", sm["acc"] == str(CHECK_BD_HAND["pass"]) and sm["sw"] == str(CHECK_BD_HAND["sureWrong"]) and tags == CHECK_BD_HAND["tags"],
            "正确 %s（手算 %d）、有把握却答错 %s（手算 %d）、错误概念 %s（手算 %s）" % (sm["acc"], CHECK_BD_HAND["pass"], sm["sw"], CHECK_BD_HAND["sureWrong"], tags, CHECK_BD_HAND["tags"]), page)
    R.shot(page, "summary", full=True)
    with page.expect_download(timeout=15000) as di:
        tap(R, ctx, page, "[data-ck-csv]")
    path = os.path.join(OUT, "e2e2a_check_pre.csv")
    di.value.save_as(path)
    raw = open(path, "rb").read()
    txt = raw[3:].decode("utf-8") if raw.startswith(b"\xef\xbb\xbf") else raw.decode("utf-8", "replace")
    rows = [r for r in csv.reader(io.StringIO(txt)) if r]
    cls_ok = [r[7] for r in rows[1:]] == [CHECK_BD_HAND["cls"][i][0] for i in order]
    R.check("csv", raw.startswith(b"\xef\xbb\xbf") and rows[0] == CSV_HEAD and len(rows) == 10 and all(r[0] == "bd" and r[10] == CHECK_CODE for r in rows[1:]) and cls_ok,
            "CSV：BOM、列名 %s、数据行 %d、判定列与手算一致=%s" % (rows[0] == CSV_HEAD, len(rows) - 1, cls_ok), page)
    page.wait_for_timeout(600)
    writes = [r for r in reqs if r[0] not in ("GET", "HEAD")]
    apis = [r for r in reqs if "/api/quiz" in r[1] or "/api/mistakes" in r[1]]
    R.check("read_only", not writes and not apis, "写请求 %s；api/quiz、api/mistakes %s" % (writes[:3] or "无", apis[:3] or "无"))
    no_errors_check(R, "no_page_errors", page)


def chips_of(page, subj, key):
    return page.evaluate("""([subj, key, js]) => { var f = eval(js), el = f(subj, key); if (!el) return null;
      var row = el.querySelector('.lk-row[data-lk-for="' + key + '"]'); if (!row) return [];
      return Array.prototype.map.call(row.querySelectorAll('.lk-chip'), function (c) { return { kind: c.getAttribute('data-kind'), to: c.getAttribute('data-lk-to'), href: c.href }; }); }""",
                         [subj, key, KP_EL_JS])


def sc_maps(R):
    """导图（1280×900 游客）：7.2 节的动手标签都在、生物的测试标签；点几个标签跳到对应情境或卡片；清单卡片、实验页上的反向链接。"""
    ctx = R.new_context(mobile=False)
    page = R.new_page(ctx)
    for subj in ("biology", "physics", "chemistry"):
        page.goto(R.url("%s/knowledge-map.html" % subj), wait_until="load")
        page.wait_for_timeout(2500)
        close_guide(page)
        bad = []
        for ref, tos in NEW_LINKS.items():
            if not ref.startswith(subj + ":"):
                continue
            key = ref.split(":", 1)[1]
            ch = chips_of(page, subj, key)
            have = [c["to"] for c in (ch or []) if c["kind"] == "lab"]
            for t in tos:
                if t not in have:
                    bad.append("%s → %s（这一行有 %s）" % (ref, t, have))
        R.check("chips.%s" % subj, not bad, "新增的动手标签都在%s" % ("；缺 %s" % bad[:4] if bad else ""), page)
        if subj == "biology":
            qz = sorted(ref for ref in BIO_QUIZ_KPS if any(c["kind"] == "quiz" for c in (chips_of(page, subj, ref.split(":")[1]) or [])))
            R.check("quiz_chips.biology", qz == sorted(BIO_QUIZ_KPS), "生物导图的测试标签 %s" % qz, page)

    def follow(subj, key, to):
        page.goto(R.url("%s/knowledge-map.html" % subj), wait_until="load")
        page.wait_for_timeout(2000)
        close_guide(page)
        sel = None
        ch = chips_of(page, subj, key) or []
        href = [c["href"] for c in ch if c["to"] == to]
        if not href:
            return None
        page.evaluate("""([subj, key, to, js]) => { var f = eval(js), el = f(subj, key);
          for (var p = el; p; p = p.parentElement) if (p.tagName === 'DETAILS') p.open = true;
          var c = el.querySelector('.lk-row a.lk-chip[data-lk-to="' + to + '"]'); c.scrollIntoView({ block: 'center' }); }""", [subj, key, to, KP_EL_JS])
        page.wait_for_timeout(200)
        loc = page.locator('.lk-row[data-lk-for="%s"] a.lk-chip[data-lk-to="%s"]' % (key, to)).first
        with page.expect_navigation(wait_until="load", timeout=20000):
            loc.click()
        page.wait_for_timeout(1500)
        return href[0]

    for subj, key, to, hook, task in (("biology", "u6-c2-k10", "gene-sim", "__gene", "sim"), ("biology", "u5-c1-k5", "inquiry-pillbug", "__inquiry", "pillbug")):
        h = follow(subj, key, to)
        info = page.evaluate("([h, t]) => ({ tab: window[h] && window[h].tab(), shown: window.__e2e.isShown(document.querySelector('section[data-task=\"' + t + '\"]')) })", [hook, task]) if h else None
        pill = pill_info(page) if h else None
        R.check("follow.%s" % to, h and info and info["tab"] == task and info["shown"] and pill,
                "%s:%s → %s：%s，情境 %s，返回胶囊 %s" % (subj, key, to, h, jd(info), jd(pill)), page)
        bl = page.evaluate("(t) => Array.prototype.map.call(document.querySelectorAll('.lk-lab[data-lk-target=\"' + t + '\"] .lk-chip[data-kind=\"kp\"]'), function (c) { return c.getAttribute('data-lk-to'); })", to)
        want = sorted(r for r, ts in NEW_LINKS.items() if to in ts)
        R.check("backlink.%s" % to, sorted(bl) == want, "实验页上的对应知识点 %s（应为 %s）" % (sorted(bl), want), page)
    for subj, key, to, cid in (("physics", "e5-1", "lx-p-lens-small", "p-lens-small"), ("chemistry", "u9-e1", "lx-c-solution-2pct", "c-solution-2pct")):
        h = follow(subj, key, to)
        st = page.evaluate("""(id) => { var a = document.getElementById(id); if (!a) return null; var r = a.getBoundingClientRect();
          return { open: a.querySelector('.lx-row').getAttribute('aria-expanded'), top: Math.round(r.top), vh: innerHeight }; }""", cid) if h else None
        R.check("follow.%s" % to, h and ("#" + cid) in h and st and st["open"] == "true" and 0 <= st["top"] < st["vh"],
                "%s:%s → %s：%s；卡片 %s" % (subj, key, to, h, jd(st)), page)
        bl = page.evaluate("(t) => Array.prototype.map.call(document.querySelectorAll('.lk-lab[data-lk-target=\"' + t + '\"] .lk-chip[data-kind=\"kp\"]'), function (c) { return c.getAttribute('data-lk-to'); })", to)
        R.check("backlink.%s" % to, bl == [subj + ":" + key], "卡片里的对应知识点 %s" % bl, page)
    # 生物测试标签点过去：预测关卡在 sim 标签页上
    page.goto(R.url("biology/knowledge-map.html"), wait_until="load")
    page.wait_for_timeout(2000)
    ch = [c for c in (chips_of(page, "biology", "u6-c2-k8") or []) if c["kind"] == "quiz"]
    if ch:
        page.goto(ch[0]["href"], wait_until="load")
        page.wait_for_timeout(2000)
        m = re.search(r"#qz-([a-z0-9-]+)", ch[0]["href"])
        vis = page.evaluate("(id) => { var e = document.getElementById('qz-' + id); return e ? window.__e2e.inView(e) : null; }", m.group(1)) if m else None
        R.check("quiz_chip.follow", m and vis and vis["inView"], "测试标签 %s → #qz-%s 在视口里：%s" % (ch[0]["href"], m.group(1) if m else None, jd(vis)), page)
    else:
        R.check("quiz_chip.follow", False, "biology:u6-c2-k8 没有测试标签", page)
    no_errors_check(R, "no_page_errors", page)


def sc_fixes(R):
    """两项小修：①登录后连续打开同一页面 3 次，第 2、3 次没有 POST api/progress；真正改动一项进度后推送一次。
    ② items/chemistry-cb.json 第一次请求返回 500：这次读到的是其他题库（partial），再次打开练一练时重新请求、题数补齐。"""
    ctx = R.new_context(mobile=False)
    posts = []
    ctx.on("request", lambda r: posts.append(r.url) if r.method == "POST" and r.url.endswith("/api/progress") else None)
    page = R.new_page(ctx)
    page.goto(R.url("biology/genetics.html"), wait_until="load")
    R.register(page, R.new_user("f"))
    page.wait_for_timeout(1200)
    counts = []
    for _ in range(3):
        n0 = len(posts)
        page.goto(R.url("biology/genetics.html"), wait_until="load")
        page.wait_for_timeout(1800)
        counts.append(len(posts) - n0)
    R.check("push.no_extra", counts[1] == 0 and counts[2] == 0, "连续打开 3 次，每次的 POST api/progress：%s（第 2、3 次应为 0）" % counts, page)
    n0 = len(posts)
    page.evaluate("() => window.ABSLabAuth.setProgress('bio_gene_tasks', { cross: true, sim: false, sex: false })")
    page.wait_for_timeout(1500)
    R.check("push.on_change", len(posts) - n0 == 1, "改动一项进度后 POST %d 次（应为 1）" % (len(posts) - n0), page)
    n0 = len(posts)
    page.goto(R.url("biology/genetics.html"), wait_until="load")
    page.wait_for_timeout(1800)
    R.check("push.after_change", len(posts) - n0 == 0, "改动后再打开：POST %d 次" % (len(posts) - n0), page)

    # ---- 部分读取失败 ----
    ctx2 = R.new_context(mobile=False)
    hits = {"n": 0}

    def route(rt):
        hits["n"] += 1
        if hits["n"] == 1:
            rt.fulfill(status=500, body="boom")
        else:
            rt.continue_()
    ctx2.route("**/shared/quiz/items/chemistry-cb.json*", route)
    pg = R.new_page(ctx2, track_errors=False)
    pg.goto(R.url("chemistry/solubility.html"), wait_until="load")
    first = pg.evaluate("""async () => { var b = await window.ABSLabQuiz.load();
      return { partial: !!b.partial, cb: b.items.filter(function (i) { return i.module === 'cb'; }).length, other: b.items.filter(function (i) { return i.module === 'cc'; }).length }; }""")
    R.check("partial.first", first["partial"] and first["cb"] == 0 and first["other"] > 0 and hits["n"] == 1,
            "第一次读：partial=%s，cb 题 %d，其他题库（cc）%d 题，chemistry-cb.json 请求 %d 次" % (first["partial"], first["cb"], first["other"], hits["n"]), pg)
    pg.evaluate("async () => { await window.__solub.more(); return 1; }")
    pg.wait_for_timeout(800)
    n = pg.evaluate("() => document.querySelectorAll('#solub-more .qz-card[data-qid]').length")
    again = pg.evaluate("async () => { var b = await window.ABSLabQuiz.load(); return { partial: !!b.partial, cb: b.items.filter(function (i) { return i.module === 'cb'; }).length }; }")
    R.check("partial.retry", hits["n"] == 2 and n == 9 and not again["partial"] and again["cb"] == 10,
            "打开练一练时重新请求了 chemistry-cb.json（共 %d 次），练一练 %d 题，之后读到 cb %d 题、partial=%s" % (hits["n"], n, again["cb"], again["partial"]), pg)
    no_errors_check(R, "no_page_errors", page)


def sc_words(R):
    """界面用词：三个生物新页面（遗传、探究、生物学科页上的新卡片）渲染后的文字里，除了「高中」小框，不出现高中名词；小框默认收起。"""
    ctx = R.new_context(mobile=True)
    page = R.new_page(ctx)
    for path, hook in (("biology/genetics.html", "__gene"), ("biology/inquiry.html", "__inquiry")):
        page.goto(R.url(path), wait_until="load")
        wait_js(page, "(h) => !!window[h]", hook, 10000)
        page.evaluate("async (h) => { await window[h].gate(); await window[h].more(); return 1; }", hook)
        page.wait_for_timeout(1000)
        texts = page.evaluate("() => window.__e2e.texts('details.hs-box')")
        allt = "".join(texts)
        hit = [w for w in HS_WORDS if w in allt]
        R.check("words." + path, not hit and len(allt) > 500, "%s：渲染文字 %d 字，高中名词 %s" % (path, len(allt), hit or "无"), page)
    page.goto(R.url("biology/genetics.html?task=sim"), wait_until="load")
    page.wait_for_timeout(600)
    box = page.evaluate("() => { var d = document.querySelector('details.hs-box'); return d ? { open: d.open, tag: d.querySelector('summary').innerText, text: d.querySelector('p').textContent } : null; }")
    R.check("words.hs_box", box and box["open"] is False and "高中" in box["tag"] and "分离定律" in box["text"], "高中小框：%s" % jd(box), page)
    no_errors_check(R, "no_page_errors", page)


FUNCS = {"offline": sc_offline, "gene_mobile": sc_gene_mobile, "inquiry_mobile": sc_inquiry_mobile, "labexam": sc_labexam,
         "closed_loop": sc_closed_loop, "check": sc_check, "maps": sc_maps, "fixes": sc_fixes, "words": sc_words}


def main():
    ap = argparse.ArgumentParser(description="ABS-LAB 第 2 批 A 端到端测试（任务书 2A 第 8.C 节）")
    ap.add_argument("--only", default="", help="只跑这些场景，逗号分隔：" + ",".join(SCENARIOS))
    ap.add_argument("--headed", action="store_true")
    ap.add_argument("--keep", action="store_true", help="不删除 tests/__out__/ 里上次留下的 e2e2a_* 文件")
    ap.add_argument("--port", type=int, default=8094)
    ap.add_argument("--no-server", action="store_true", help="直接连已经在 --port 上运行的 dev-server")
    args = ap.parse_args()
    only = [s.strip() for s in args.only.split(",") if s.strip()] or list(SCENARIOS)
    bad = [s for s in only if s not in FUNCS]
    if bad:
        ap.error("未知场景 %s；可选：%s" % (bad, ", ".join(SCENARIOS)))
    os.makedirs(OUT, exist_ok=True)
    if not args.keep:
        for f in os.listdir(OUT):
            if f.startswith("e2e2a_"):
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
            proc, log = start_server(args.port, os.path.join(OUT, "e2e2a_dev-server.log"))
        print("ABS-LAB 第 2 批 A 端到端测试：%s；场景 %s" % (base, ", ".join(only)), flush=True)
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
