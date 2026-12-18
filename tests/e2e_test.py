#!/usr/bin/env python3
"""
ViaLingo 端到端测试（Playwright + 本地 Mock OpenAI 接口）
运行：python3 tests/e2e_test.py
覆盖：
  1. 脚本注入与默认配置
  2. 通过 UI 添加「自定义 OpenAI 兼容」引擎 → 测试连接 → 保存并设为当前
  3. 网页双语对照翻译（跳过 code / notranslate / aria-hidden / button）
  4. 网页「替换原文」模式 + 还原原文
  5. 划词翻译气泡 → 结果抽屉 → 复制
  6. 刷新页面后 localStorage 配置持久化
  7. 设置页导出配置
并在 docs/screenshots/ 下生成 README 用的截图
"""
import json
import os
import pathlib
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / "dist" / "vialingo.user.js"
SHOTS = ROOT / "docs" / "screenshots"
PORT = int(os.environ.get("VL_TEST_PORT", "8765"))
BASE = f"http://127.0.0.1:{PORT}"
CHROMIUM = "/usr/local/bin/chromium"
USERSCRIPT = DIST.read_text(encoding="utf-8")
VERSION = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]


def wait_http(url, timeout=10):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            with urllib.request.urlopen(url, timeout=1) as r:
                if r.status == 200:
                    return True
        except Exception:
            time.sleep(0.15)
    raise RuntimeError("mock server not reachable: " + url)


def log(*a):
    print("[e2e]", *a, flush=True)


def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ, PORT=str(PORT))
    server = subprocess.Popen(["node", str(ROOT / "tests" / "mock-server.mjs")], cwd=str(ROOT), env=env,
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    try:
        wait_http(BASE + "/__ping")
        log("mock server ready on", BASE)

        with sync_playwright() as p:
            launch_kwargs = dict(headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
            try:
                browser = p.chromium.launch(executable_path=CHROMIUM, **launch_kwargs)
            except Exception as e:
                log("fallback to bundled chromium:", e)
                browser = p.chromium.launch(**launch_kwargs)
            context = browser.new_context(
                viewport={"width": 390, "height": 844}, device_scale_factor=2,
                is_mobile=True, has_touch=True, locale="zh-CN",
                permissions=["clipboard-read", "clipboard-write"],
            )
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda err: errors.append(str(err)))
            page.on("console", lambda msg: log("console." + msg.type + ":", msg.text) if ("ViaLingo" in msg.text or msg.type == "error") else None)

            def inject():
                page.add_script_tag(content=USERSCRIPT)
                page.wait_for_function("v => window.__ViaLingo__ && window.__ViaLingo__.version === v", arg=VERSION, timeout=10000)

            def cfg():
                return page.evaluate("JSON.parse(JSON.stringify(window.__ViaLingo__.getConfig()))")

            # ---------------------------------------------------------------
            log("1) load fixture page & inject userscript")
            page.goto(BASE + "/test.html", wait_until="load")
            inject()
            assert page.locator("#vialingo-root").count() == 1
            c0 = cfg()
            assert c0["activeProviderId"] == "builtin-mymemory", c0["activeProviderId"]
            assert len(c0["providers"]) == 2

            # ---- 悬浮球：缩小、贴右边缘只露出约 2/3 个圆 ----
            ball_info = page.evaluate("""() => {
                const root = document.getElementById('vialingo-root').shadowRoot;
                const b = root.querySelector('.vl-ball');
                const r = b.getBoundingClientRect();
                return { side: b.dataset.side, left: r.left, right: r.right, top: r.top, width: r.width, height: r.height, vw: innerWidth, vh: innerHeight };
            }""")
            log("ball layout:", ball_info)
            assert ball_info["side"] == "right"
            assert abs(ball_info["width"] - 42) < 0.6 and abs(ball_info["height"] - 42) < 0.6
            visible_w = ball_info["vw"] - ball_info["left"]
            assert abs(visible_w - 28) <= 1.0, f"should show ~2/3 of 42px ball (28px), got {visible_w}"
            assert ball_info["right"] > ball_info["vw"] + 8, "ball should be tucked partly off-screen"

            # click 兜底路径（模拟无 PointerEvent 环境下的纯 click 事件）能打开面板
            page.evaluate("document.getElementById('vialingo-root').shadowRoot.querySelector('.vl-ball').click()")
            page.wait_for_selector(".vl-panel.vl-open")
            page.evaluate("window.VL_UI.closePanel()")
            page.wait_for_timeout(320)
            assert page.locator(".vl-panel").evaluate("el => !el.classList.contains('vl-open')")

            # 真实触摸点按贴边悬浮球（可见区域中心）能打开面板
            tap_x = (ball_info["left"] + ball_info["vw"]) / 2
            tap_y = ball_info["top"] + ball_info["height"] / 2
            page.touchscreen.tap(tap_x, tap_y)
            page.wait_for_selector(".vl-panel.vl-open")
            page.wait_for_timeout(350)
            page.screenshot(path=str(SHOTS / "00-panel-page.png"))

            # ---------------------------------------------------------------
            log("1b) compact target-language select + cancel option")
            lang_info = page.evaluate("""() => {
                const root = document.getElementById('vialingo-root').shadowRoot;
                const s = root.querySelector('select.vl-select-sm');
                const r = s.getBoundingClientRect();
                return {
                    width: r.width, height: r.height, value: s.value,
                    options: Array.from(s.options).map(o => ({ v: o.value, t: o.textContent }))
                };
            }""")
            log("target language control:", {k: v for k, v in lang_info.items() if k != "options"}, "options =", len(lang_info["options"]))
            assert lang_info["value"] == "zh-CN"
            assert lang_info["width"] <= 175, f"compact select too wide: {lang_info['width']}"
            assert lang_info["height"] <= 36, f"compact select too tall: {lang_info['height']}"
            assert any(o["v"] == "" and "不选择" in o["t"] for o in lang_info["options"]), "missing cancel option"
            assert all("·" not in o["t"] for o in lang_info["options"]), "compact options should not contain duplicated native names"
            page.locator("select.vl-select-sm").select_option("")
            page.wait_for_timeout(250)
            assert cfg()["targetLang"] == "", "targetLang should be empty after cancel selection"
            assert page.locator(".vl-btn-primary.vl-btn-block").is_disabled(), "translate button should be disabled without target lang"
            assert "未选择目标语言" in page.locator(".vl-subtitle").inner_text()
            assert page.locator(".vl-panel .vl-note", has_text="已取消选择目标语言").count() >= 1
            tr_err = page.evaluate("window.__ViaLingo__.translateSingle('Hello').then(() => '').catch(e => e.message)")
            assert "尚未选择翻译目标语言" in tr_err, tr_err
            page.evaluate("window.__ViaLingo__.PageTranslator.start()")
            page.wait_for_timeout(150)
            st0 = page.evaluate("JSON.parse(JSON.stringify(window.__ViaLingo__.PageTranslator.getState()))")
            assert "尚未选择翻译目标语言" in st0["lastError"], st0
            page.screenshot(path=str(SHOTS / "10-target-lang-empty.png"))
            page.locator("select.vl-select-sm").select_option("zh-CN")
            page.wait_for_timeout(220)
            assert cfg()["targetLang"] == "zh-CN"
            assert not page.locator(".vl-btn-primary.vl-btn-block").is_disabled()
            assert page.locator(".vl-panel .vl-error").count() == 0, "old target-lang error should be cleared after re-selecting"
            log("target language compact UI & cancel option OK")

            # ---------------------------------------------------------------
            log("1c) MyMemory adapter: autodetect langpair + distinct-language response guard")
            mm_calls = []
            def handle_mm(route):
                qs = urllib.parse.parse_qs(urllib.parse.urlparse(route.request.url).query)
                q = qs.get("q", [""])[0]
                lp = qs.get("langpair", [""])[0]
                mm_calls.append((q, lp))
                if re.search(r"[\u4e00-\u9fff]", q) and lp.lower().endswith("|zh-cn"):
                    payload = {"responseData": {"translatedText": "PLEASE SELECT TWO DISTINCT LANGUAGES"},
                               "responseStatus": 403, "responseDetails": "PLEASE SELECT TWO DISTINCT LANGUAGES"}
                elif lp.lower().startswith("autodetect|en"):
                    payload = {"responseData": {"translatedText": "Hello, world! This is a ViaLingo connection test."},
                               "responseStatus": 200, "responseDetails": ""}
                else:
                    payload = {"responseData": {"translatedText": "【译】" + q},
                               "responseStatus": 200, "responseDetails": ""}
                route.fulfill(status=200, headers={"content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*"},
                              body=json.dumps(payload))
            mm_pattern = "https://api.mymemory.translated.net/**"
            page.route(mm_pattern, handle_mm)
            mm_provider = page.evaluate("window.__ViaLingo__.getConfig().providers.find(p => p.preset === 'mymemory')")
            # 目标语言为英语时，测速文本必须自动改用中文，且请求使用服务端 autodetect
            mm_en = page.evaluate("""async () => {
                const p = window.__ViaLingo__.getConfig().providers.find(x => x.preset === 'mymemory');
                return await window.__ViaLingo__.testProviderConnection(p, 'en');
            }""")
            log("MyMemory target=en speed test:", mm_en)
            assert mm_en["ok"] and mm_en["text"].startswith("Hello, world!"), mm_en
            assert mm_calls and mm_calls[-1][1] == "autodetect|en", mm_calls
            # 中文段落翻译为中文：服务端返回 distinct-language 时保留原文，不抛错、不把英文报错当译文
            mm_same = page.evaluate("""async () => {
                const p = window.__ViaLingo__.getConfig().providers.find(x => x.preset === 'mymemory');
                return await window.__ViaLingo__.translateTextsWithProvider(p, ['这是中文段落'], {sourceLang: 'auto', targetLang: 'zh-CN'});
            }""")
            log("MyMemory same-language passthrough:", mm_same)
            assert mm_same == ["这是中文段落"], mm_same
            assert mm_calls[-1][1] == "autodetect|zh-CN", mm_calls[-1]
            # 英文 -> 中文正常走 autodetect|zh-CN 并得到译文
            mm_ok = page.evaluate("""async () => {
                const p = window.__ViaLingo__.getConfig().providers.find(x => x.preset === 'mymemory');
                return await window.__ViaLingo__.translateTextsWithProvider(p, ['Hello'], {sourceLang: 'auto', targetLang: 'zh-CN'});
            }""")
            assert mm_ok == ["【译】Hello"], mm_ok
            # 明确指定源语言 == 目标语言：直接跳过，不请求接口
            n_before = len(mm_calls)
            mm_skip = page.evaluate("""async () => {
                const p = window.__ViaLingo__.getConfig().providers.find(x => x.preset === 'mymemory');
                return await window.__ViaLingo__.translateTextsWithProvider(p, ['Same language'], {sourceLang: 'zh-CN', targetLang: 'zh-CN'});
            }""")
            assert mm_skip == ["Same language"] and len(mm_calls) == n_before, (mm_skip, len(mm_calls), n_before)
            page.unroute(mm_pattern, handle_mm)
            log("MyMemory adapter checks OK")

            # ---------------------------------------------------------------
            log("2) add custom OpenAI-compatible provider via UI")
            page.locator(".vl-tab", has_text="引擎").click()
            page.wait_for_selector("text=已添加的引擎")
            page.locator(".vl-panel button", has_text="添加引擎").click()
            page.wait_for_selector(".vl-preset-item")
            page.wait_for_timeout(200)
            page.screenshot(path=str(SHOTS / "03-preset-picker.png"))
            picker = page.evaluate("""() => {
                const root = document.getElementById('vialingo-root').shadowRoot;
                const names = Array.from(root.querySelectorAll('.vl-preset-item .vl-preset-name')).map(el => el.innerText.trim());
                const fold = root.querySelector('.vl-preset-fold');
                return { names, foldText: fold ? fold.innerText : '', state: window.VL_UI.getState() };
            }""")
            log("preset picker collapsed:", len(picker["names"]), "items; fold =", picker["foldText"].replace("\n", " "))
            assert picker["state"]["overseasOpen"] is False
            assert "海外服务" in picker["foldText"] and "9 个" in picker["foldText"]
            assert len(picker["names"]) == 20, picker["names"]
            assert picker["names"][0].startswith("智谱 GLM"), picker["names"][0]
            assert any("魔搭社区" in n for n in picker["names"])
            assert any("LLM7" in n for n in picker["names"])
            assert any("DeepLX" in n for n in picker["names"])
            assert not any("Anthropic Claude" in n or n.startswith("OpenAI") or "Google 翻译（免费接口）" in n for n in picker["names"]), "overseas presets should be collapsed"
            page.locator(".vl-preset-fold").click()
            page.wait_for_selector("text=海外服务 · 已展开")
            page.wait_for_timeout(250)
            names_open = page.evaluate("Array.from(document.getElementById('vialingo-root').shadowRoot.querySelectorAll('.vl-preset-item .vl-preset-name')).map(el => el.innerText.trim())")
            log("preset picker expanded:", len(names_open), "items")
            assert len(names_open) == 29 and page.evaluate("window.VL_UI.getState().overseasOpen") is True
            assert any("Anthropic Claude" in n for n in names_open) and any("Google 翻译（免费接口）" in n for n in names_open)
            page.screenshot(path=str(SHOTS / "07-preset-overseas-open.png"))
            page.locator(".vl-preset-item", has_text="自定义 OpenAI 兼容接口").click()
            page.wait_for_selector("text=添加引擎 ·")
            inputs = page.locator(".vl-panel input.vl-input")
            assert inputs.count() == 4, f"expect 4 inputs (name,key,baseUrl,model), got {inputs.count()}"
            inputs.nth(0).fill("Mock 大模型")
            inputs.nth(1).fill("test-key")
            inputs.nth(2).fill(BASE + "/v1")
            inputs.nth(3).fill("mock-model")
            page.locator(".vl-panel button", has_text="测试连接").click()
            page.wait_for_selector(".vl-success", timeout=15000)
            ok_text = page.locator(".vl-success").inner_text()
            log("test connection ->", ok_text)
            assert "连接成功" in ok_text and "【译】" in ok_text
            page.screenshot(path=str(SHOTS / "03-provider-form.png"))
            page.locator(".vl-panel .vl-btn-row .vl-btn-primary").click()
            page.wait_for_selector(".vl-provider.vl-provider-active")
            page.wait_for_timeout(250)
            page.screenshot(path=str(SHOTS / "03-provider-settings.png"))

            c1 = cfg()
            mock = [x for x in c1["providers"] if x["preset"] == "custom-openai"][0]
            assert c1["activeProviderId"] == mock["id"]
            assert mock["baseUrl"] == BASE + "/v1" and mock["model"] == "mock-model"
            log("provider saved & active:", mock["id"])

            # ---------------------------------------------------------------
            log("2a) one-click speed test of all configured providers")
            page.locator(".vl-panel button", has_text="一键测速").click()
            page.wait_for_function("""() => {
                const root = document.getElementById('vialingo-root').shadowRoot;
                if (window.VL_UI.getState().testingAll) return false;
                const cards = Array.from(root.querySelectorAll('.vl-provider'));
                const mockCard = cards.find(c => c.innerText.includes('Mock 大模型'));
                if (!mockCard) return false;
                const ok = mockCard.querySelector('.vl-success');
                return !!(ok && ok.innerText.includes('可用'));
            }""", timeout=30000)
            speed_rows = page.evaluate("""() => Array.from(document.getElementById('vialingo-root').shadowRoot.querySelectorAll('.vl-provider')).map(c => ({
                name: (c.querySelector('.vl-provider-name') || {}).innerText || '',
                result: (c.querySelector('.vl-success, .vl-error') || {}).innerText || ''
            }))""")
            log("speed test results:", [r["name"].split("\n")[0] + " => " + r["result"][:70] for r in speed_rows])
            mock_row = [r for r in speed_rows if "Mock 大模型" in r["name"]][0]
            assert "✓ 可用" in mock_row["result"] and "【译】" in mock_row["result"], mock_row["result"]
            assert any("ms" in r["result"] or "s ·" in r["result"] for r in speed_rows), "speed results should include elapsed time"
            page.wait_for_timeout(250)
            page.screenshot(path=str(SHOTS / "08-speed-test.png"))

            # settings tab screenshot + export test
            log("2b) settings tab: export config to textarea")
            page.locator(".vl-tab", has_text="设置").click()
            page.wait_for_selector(".vl-textarea")
            page.wait_for_timeout(200)
            page.screenshot(path=str(SHOTS / "04-settings.png"))
            page.locator(".vl-panel button", has_text="导出到文本框").click()
            page.wait_for_timeout(150)
            exported = page.locator(".vl-textarea").input_value()
            assert "custom-openai" in exported and "mock-model" in exported
            log("export contains provider; length =", len(exported))

            # ---------------------------------------------------------------
            log("3) page translation: bilingual mode")
            page.locator(".vl-tab", has_text="网页").click()
            page.wait_for_selector(".vl-btn-primary.vl-btn-block")
            page.locator(".vl-btn-primary.vl-btn-block").click()
            page.wait_for_function("(() => { const s = window.__ViaLingo__.PageTranslator.getState(); return s.status === 'done' && s.done > 0; })()", timeout=30000)
            st = page.evaluate("JSON.parse(JSON.stringify(window.__ViaLingo__.PageTranslator.getState()))")
            log("page state:", st)
            assert st["done"] == st["total"] and st["total"] >= 10, st
            assert st["lastError"] == ""
            dom = page.evaluate("""() => ({
                bi: document.querySelectorAll('.vl-bi').length,
                p1bi: (document.querySelector('#p1 .vl-bi') || {}).textContent || '',
                titleBi: (document.querySelector('#title .vl-bi') || {}).textContent || '',
                code: document.querySelector('#code').textContent,
                codeBi: !!document.querySelector('#code .vl-bi'),
                nt: document.querySelector('#nt').textContent,
                hidden: document.querySelector('#hidden').textContent,
                button: document.querySelector('#btn1').textContent,
                liBi: (document.querySelector('#li1 .vl-bi') || {}).textContent || '',
                p4spanBi: Array.from(document.querySelectorAll('#p4 span .vl-bi')).map(x => x.textContent)
            })""")
            log("dom check:", {k: v for k, v in dom.items() if k != "hidden"})
            assert dom["bi"] > 0 and dom["p1bi"].startswith("【译】Open source software")
            assert dom["titleBi"].startswith("【译】The Future")
            assert "should not be translated" in dom["code"] and dom["codeBi"] is False
            assert dom["nt"] == "Brand Name Should Stay"
            assert dom["hidden"] == "hidden icon text"
            assert dom["button"] == "Should skip button"
            assert dom["liBi"].startswith("【译】Fast and lightweight")
            # 去重：同一句 "Repeated phrase" 出现两次，两处都应被替换，但只提交一次给 API
            assert len(dom["p4spanBi"]) == 2 and all(t.startswith("【译】Repeated phrase") for t in dom["p4spanBi"]), dom["p4spanBi"]
            stats = json.loads(urllib.request.urlopen(BASE + "/__stats").read().decode())
            log("mock stats: chatRequests =", stats["chatRequests"])
            assert "Repeated phrase" in stats["lastUserPrompt"]
            assert stats["lastUserPrompt"].count("Repeated phrase") == 1, "duplicate text should be deduplicated"
            page.screenshot(path=str(SHOTS / "05-panel-translating-done.png"))

            # page tab speed-test button on the active engine
            before_speed = json.loads(urllib.request.urlopen(BASE + "/__stats").read().decode())["chatRequests"]
            page.locator(".vl-panel button", has_text="测速连通性").click()
            page.wait_for_function("""() => {
                const root = document.getElementById('vialingo-root').shadowRoot;
                const ok = root.querySelector('.vl-card .vl-success');
                return !!(ok && ok.innerText.includes('可用') && !window.VL_UI.getState().testingAll);
            }""", timeout=20000)
            after_speed = json.loads(urllib.request.urlopen(BASE + "/__stats").read().decode())["chatRequests"]
            assert after_speed == before_speed + 1, (before_speed, after_speed)
            log("page tab current-engine speed test OK:", page.locator(".vl-card .vl-success").first.inner_text()[:80])
            page.screenshot(path=str(SHOTS / "09-page-speed-test.png"))

            # close panel & screenshot page
            page.locator(".vl-panel .vl-panel-head .vl-icon-btn").click()
            page.wait_for_timeout(400)
            page.screenshot(path=str(SHOTS / "01-page-bilingual.png"))
            assert page.locator(".vl-panel").evaluate("el => el.classList.contains('vl-open')") is False

            # ---------------------------------------------------------------
            log("4) replace mode + restore")
            page.locator(".vl-ball").click()
            page.wait_for_selector(".vl-panel.vl-open")
            page.locator(".vl-seg-item", has_text="替换原文").click()
            page.wait_for_selector(".vl-btn-primary.vl-btn-block")
            page.locator(".vl-btn-primary.vl-btn-block").click()
            page.wait_for_function("(() => { const s = window.__ViaLingo__.PageTranslator.getState(); return s.status === 'done' && s.mode === 'replace' && s.done > 0; })()", timeout=30000)
            r2 = page.evaluate("""() => ({ p1: document.querySelector('#p1').textContent, bi: document.querySelectorAll('.vl-bi').length })""")
            log("replace mode result:", r2)
            assert r2["p1"].startswith("【译】Open source software"), r2["p1"]
            assert r2["bi"] == 0
            page.locator(".vl-panel button", has_text="还原原文").click()
            page.wait_for_function("window.__ViaLingo__.PageTranslator.getState().status === 'idle'")
            restored = page.evaluate("document.querySelector('#p1').textContent")
            assert restored.strip().startswith("Open source software has changed"), restored
            log("restored original text OK")
            page.locator(".vl-seg-item", has_text="双语对照").click()
            page.wait_for_timeout(150)
            page.locator(".vl-panel .vl-panel-head .vl-icon-btn").click()
            page.wait_for_timeout(350)

            # ---------------------------------------------------------------
            log("5) selection translation bubble & result sheet")
            page.evaluate("""() => {
                const el = document.querySelector('#p1');
                const r = document.createRange();
                r.selectNodeContents(el);
                const s = window.getSelection();
                s.removeAllRanges();
                s.addRange(r);
            }""")
            page.wait_for_selector(".vl-bubble.vl-show", timeout=5000)
            page.wait_for_timeout(200)
            page.locator(".vl-bubble").click()
            page.wait_for_selector(".vl-sheet.vl-open")
            page.wait_for_selector(".vl-result-text", timeout=15000)
            tr = page.locator(".vl-result-text").inner_text()
            log("selection translation ->", tr[:80])
            assert tr.startswith("【译】Open source software has changed")
            page.wait_for_timeout(250)
            page.screenshot(path=str(SHOTS / "02-selection-translate.png"))

            # copy translation
            page.locator(".vl-sheet-actions button", has_text="复制").click()
            page.wait_for_timeout(250)
            clip = page.evaluate("navigator.clipboard.readText()")
            assert clip.startswith("【译】Open source software"), "clipboard: " + clip[:50]
            log("copy translation OK")

            # close sheet by close button
            page.locator(".vl-sheet .vl-icon-btn").click()
            page.wait_for_timeout(350)
            assert page.locator(".vl-sheet").evaluate("el => el.classList.contains('vl-open')") is False

            # ---------------------------------------------------------------
            log("6) reload -> localStorage persistence")
            page.reload(wait_until="load")
            inject()
            c2 = cfg()
            assert c2["activeProviderId"] == mock["id"], c2["activeProviderId"]
            assert any(x["preset"] == "custom-openai" for x in c2["providers"])
            # selection translation also still works after reload? quick check via API
            res = page.evaluate("window.__ViaLingo__.translateSingle('Hello after reload').then(r => r.text)")
            log("after reload translateSingle ->", res)
            assert res.startswith("【译】Hello after reload")

            # ---------------------------------------------------------------
            log("7) error path: wrong api key message via provider test")
            page.locator(".vl-ball").click()
            page.wait_for_selector(".vl-panel.vl-open")
            page.locator(".vl-tab", has_text="引擎").click()
            page.wait_for_selector(".vl-provider")
            # edit mock provider model -> mock-error to trigger HTTP 401
            card = page.locator(".vl-provider", has_text="Mock 大模型")
            card.locator("button", has_text="编辑").click()
            page.wait_for_selector("text=编辑引擎 ·")
            model_input = page.locator(".vl-panel input.vl-input").nth(3)
            model_input.fill("mock-error")
            page.locator(".vl-panel .vl-btn-row .vl-btn", has_text="测试连接").click()
            page.wait_for_selector(".vl-error", timeout=15000)
            err_text = page.locator(".vl-error").first.inner_text()
            log("expected error shown:", err_text[:90])
            assert "401" in err_text or "Invalid API key" in err_text
            # don't save; go back
            page.locator(".vl-panel button", has_text="← 返回").click()
            page.wait_for_selector(".vl-provider")
            page.locator(".vl-panel .vl-panel-head .vl-icon-btn").click()
            page.wait_for_timeout(350)

            # ---------------------------------------------------------------
            log("8) ball interactions: tiny finger jitter still counts as tap; drag snaps to left edge")
            info = page.evaluate("""() => {
                const b = document.getElementById('vialingo-root').shadowRoot.querySelector('.vl-ball');
                const r = b.getBoundingClientRect();
                return { left: r.left, top: r.top, width: r.width, height: r.height, vw: innerWidth, vh: innerHeight, side: b.dataset.side };
            }""")
            cx = (info["left"] + info["vw"]) / 2
            cy = info["top"] + info["height"] / 2
            # 按下后手指移动 8px（< 14px 阈值）→ 仍应判定为点按并打开面板
            page.mouse.move(cx, cy)
            page.mouse.down()
            page.mouse.move(cx - 5, cy + 6, steps=3)
            page.mouse.up()
            page.wait_for_selector(".vl-panel.vl-open")
            log("small-jitter tap opens panel OK")
            page.evaluate("window.VL_UI.closePanel()")
            page.wait_for_timeout(320)

            # 拖动悬浮球到左侧并松手 → 自动吸附左边缘、仍只露出 2/3 圆，保存 side=left
            page.mouse.move(cx, cy)
            page.mouse.down()
            page.mouse.move(120, 360, steps=8)
            page.mouse.move(50, 360, steps=6)
            page.mouse.up()
            page.wait_for_timeout(380)
            left_info = page.evaluate("""() => {
                const b = document.getElementById('vialingo-root').shadowRoot.querySelector('.vl-ball');
                const r = b.getBoundingClientRect();
                return { side: b.dataset.side, left: r.left, right: r.right, width: r.width, vw: innerWidth };
            }""")
            log("after drag left:", left_info)
            assert left_info["side"] == "left"
            assert abs((left_info["right"]) - 28) <= 1.2, f"left-docked ball should show ~28px, got {left_info['right']}"
            c3 = cfg()
            assert c3["ballPos"]["side"] == "left" and 0.3 < c3["ballPos"]["y"] < 0.8, c3["ballPos"]
            page.screenshot(path=str(SHOTS / "06-ball-docked-left.png"))

            # ---------------------------------------------------------------
            log("9) tap where native click never fires -> 280ms fallback opens panel")
            page.evaluate("""() => {
                const b = document.getElementById('vialingo-root').shadowRoot.querySelector('.vl-ball');
                const r = b.getBoundingClientRect();
                const x = Math.max(10, (Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2);
                const y = r.top + r.height / 2;
                const t = new Touch({ identifier: 7, target: b, clientX: x, clientY: y, pageX: x, pageY: y, screenX: x, screenY: y });
                const opts = { bubbles: true, cancelable: true, composed: true, touches: [t], targetTouches: [t], changedTouches: [t] };
                b.dispatchEvent(new TouchEvent('touchstart', opts));
                b.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, composed: true, touches: [], targetTouches: [], changedTouches: [t] }));
            }""")
            page.wait_for_selector(".vl-panel.vl-open", timeout=2000)
            log("touch-without-click fallback opened panel OK")
            page.evaluate("window.VL_UI.closePanel()")
            page.wait_for_timeout(300)

            # ---------------------------------------------------------------
            log("10) long-press (650ms) fallback opens panel and stays open after release")
            info2 = page.evaluate("""() => {
                const b = document.getElementById('vialingo-root').shadowRoot.querySelector('.vl-ball');
                const r = b.getBoundingClientRect();
                return { x: (Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2, y: r.top + r.height / 2 };
            }""")
            page.mouse.move(info2["x"], info2["y"])
            page.mouse.down()
            page.wait_for_selector(".vl-panel.vl-open", timeout=2500)
            page.mouse.up()
            page.wait_for_timeout(350)
            assert page.locator(".vl-panel").evaluate("el => el.classList.contains('vl-open')"), "panel should stay open after long-press release"
            log("long-press fallback opened panel OK")
            page.evaluate("window.VL_UI.closePanel()")
            page.wait_for_timeout(300)

            # ---------------------------------------------------------------
            if errors:
                log("PAGE ERRORS:", errors)
                raise AssertionError("pageerror occurred: " + "; ".join(errors))
            log("ALL E2E CHECKS PASSED ✔")
            browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=3)
        except Exception:
            server.kill()

    # quick sanity: screenshots exist
    for name in ["00-panel-page.png", "01-page-bilingual.png", "02-selection-translate.png", "03-provider-settings.png", "04-settings.png", "05-panel-translating-done.png", "07-preset-overseas-open.png", "08-speed-test.png", "09-page-speed-test.png", "10-target-lang-empty.png"]:
        f = SHOTS / name
        assert f.exists() and f.stat().st_size > 5000, f"screenshot missing/too small: {f}"
        log("screenshot:", name, f.stat().st_size, "bytes")


if __name__ == "__main__":
    main()