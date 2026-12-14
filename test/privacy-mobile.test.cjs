// node --test --test-concurrency=1 test/privacy-mobile.test.cjs
// Requires playwright-core and Chromium. Set CHROMIUM_PATH to your browser binary.
// PRIVACY_LIVE=1 measures the current public page instead of the checkout.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright-core");

test("privacy page keeps navigation, policy text and contact visible at mobile and desktop widths", async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  t.after(() => browser.close());
  const page = await browser.newPage({ isMobile: true, reducedMotion: "reduce" });
  const live = process.env.PRIVACY_LIVE === "1";
  const origin = live ? "https://chieflyos.com" : "http://127.0.0.1";
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || route.request().method() !== "GET") return route.abort();
    if (live) return route.continue();
    const file = url.pathname === "/privacy/" ? "privacy/index.html" : url.pathname.slice(1);
    if (!/^(privacy\/index\.html|styles\.css|(?:app|launch|boot)\.js|(?:fonts|img)\/[\w.-]+)$/.test(file)) return route.abort();
    return route.fulfill({ path: path.join(__dirname, "..", file) });
  });
  const response = await page.goto(origin + "/privacy/");
  assert.equal(response.status(), 200);
  const contact = page.locator('article a[href="mailto:matt@chieflyos.com"]');
  assert.equal(await contact.innerText(), "matt@chieflyos.com");
  const issues = [];
  for (const [width, height] of [[320, 568], [360, 800], [375, 812], [390, 844], [414, 896], [768, 1024], [844, 390], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    for (const scale of [1, 2]) {
      const result = await page.evaluate(async ([factor, width]) => {
        // Enlarge text only, preserving the available CSS width.
        const blocks = document.querySelectorAll("article h1, article h2, article p");
        for (const el of blocks) {
          el.style.removeProperty("font-size");
          if (factor > 1) el.style.fontSize = parseFloat(getComputedStyle(el).fontSize) * factor + "px";
        }
        await document.fonts.ready;
        const errors = [];
        if (innerWidth !== width) errors.push("wrong viewport");
        if (!document.fonts.size) errors.push("stylesheet missing");
        const box = selector => document.querySelector(selector).getBoundingClientRect();
        const button = box(".nav .btn-sm");
        const menu = box(".menu-btn");
        if (button.right > innerWidth || button.left < menu.right || box(".brand").right > menu.left) errors.push("header overlap");
        if (document.documentElement.scrollWidth > innerWidth) errors.push("page overflow");
        for (const el of blocks) {
          const rect = el.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(el);
          if (!rect.height || [...range.getClientRects()].some(r => r.left < rect.left - 1 || r.right > rect.right + 1)) {
            errors.push(el.tagName + " text outside column at " + el.textContent.slice(0, 24));
          }
        }
        return [...new Set(errors)];
      }, [scale, width]);
      if (result.length) issues.push({ width, scale, result });
      await contact.scrollIntoViewIfNeeded();
      assert.ok(await contact.isVisible());
    }
  }
  assert.deepEqual(issues, []);
});
