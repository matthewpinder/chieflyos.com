// node --test --test-concurrency=1 test/site.test.cjs
// Requires playwright-core and Chromium. Set CHROMIUM_PATH to the browser binary.
// Every waitlist POST is mocked. These tests never call the live endpoint.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright-core");

const ROOT = path.join(__dirname, "..");
const WAITLIST = "https://lvypvstiaqwjtprhjmdo.supabase.co/rest/v1/waitlist";
const DIRS = [
  "private-ai-assistant",
  "on-your-computer",
  "ai-assistant-for-students",
  "asks-before-it-acts",
  "changelog",
  "privacy",
  "vision",
  "paper",
];
const PUBLIC_INDEXABLE = [
  "/",
  "/private-ai-assistant/",
  "/on-your-computer/",
  "/ai-assistant-for-students/",
  "/asks-before-it-acts/",
  "/changelog/",
  "/privacy/",
  "/vision/",
];

function mime(file) {
  if (file.endsWith(".html")) return "text/html; charset=utf-8";
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (file.endsWith(".svg")) return "image/svg+xml";
  if (file.endsWith(".png")) return "image/png";
  if (file.endsWith(".woff2")) return "font/woff2";
  if (file.endsWith(".txt")) return "text/plain; charset=utf-8";
  if (file.endsWith(".xml")) return "application/xml; charset=utf-8";
  return "application/octet-stream";
}

function startServer(overrides = {}) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith("/")) rel += "index.html";
    if (rel === "") rel = "/index.html";
    const file = path.normalize(path.join(ROOT, rel));
    if (!file.startsWith(ROOT)) {
      res.writeHead(403);
      res.end();
      return;
    }
    const key = rel.replace(/^\//, "");
    if (overrides[key]) {
      res.writeHead(200, { "content-type": mime(key) });
      res.end(overrides[key]);
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end("not found");
        return;
      }
      res.writeHead(200, { "content-type": mime(file) });
      res.end(data);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, origin: `http://127.0.0.1:${port}` });
    });
  });
}

async function withBrowser(t, fn) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || "/usr/bin/google-chrome",
  });
  t.after(() => browser.close());
  const { server, origin } = await startServer(t.serverOverrides || {});
  t.after(() => server.close());
  await fn(browser, origin);
}

async function mockWaitlist(page, handler) {
  const posts = [];
  await page.route(WAITLIST + "**", async (route) => {
    const req = route.request();
    if (req.method() !== "POST") return route.abort();
    const body = req.postDataJSON();
    posts.push(body);
    const result = await handler(body, posts.length);
    await route.fulfill({
      status: result.status,
      contentType: "application/json",
      body: JSON.stringify(result.body || {}),
    });
  });
  await page.route("https://lvypvstiaqwjtprhjmdo.supabase.co/**", (route) => {
    if (route.request().url().startsWith(WAITLIST)) return route.fallback();
    return route.abort();
  });
  return posts;
}

test("static files keep launch off, trailing slashes, and no seo utm", () => {
  const launch = fs.readFileSync(path.join(ROOT, "launch.js"), "utf8");
  assert.match(launch, /var LAUNCH = false;/);
  assert.match(launch, /var GET_URL = "";/);
  const sitemap = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
  for (const loc of PUBLIC_INDEXABLE) {
    assert.match(sitemap, new RegExp(`<loc>https://chieflyos.com${loc === "/" ? "/" : loc}</loc>`));
  }
  assert.doesNotMatch(sitemap, /\/paper/);
  assert.doesNotMatch(sitemap, /download|welcome|terms|support|leave|404|proposals|rename|local-chatgpt|counter/);
  const llms = fs.readFileSync(path.join(ROOT, "llms.txt"), "utf8");
  for (const loc of ["/private-ai-assistant/", "/asks-before-it-acts/", "/ai-assistant-for-students/", "/changelog/"]) {
    assert.match(llms, new RegExp(`https://chieflyos.com${loc}`));
  }
  assert.doesNotMatch(llms, /\/paper/);
  const robots = fs.readFileSync(path.join(ROOT, "robots.txt"), "utf8");
  assert.match(robots, /Allow: \//);
  assert.match(robots, /Disallow: \/counter\//);
  assert.match(robots, /Sitemap: https:\/\/chieflyos.com\/sitemap.xml/);
  const htmlFiles = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) {
        if (name === "test" || name === "node_modules" || name === ".git") continue;
        walk(full);
      } else if (name.endsWith(".html") || name.endsWith(".xml") || name.endsWith(".txt")) {
        htmlFiles.push(full);
      }
    }
  };
  walk(ROOT);
  for (const file of htmlFiles) {
    const text = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(text, /utm_source=seo/, file);
    assert.doesNotMatch(text, /schema.org\/PreOrder/, file);
    assert.doesNotMatch(text, /Coming this December/, file);
    if (!file.endsWith(`${path.sep}counter${path.sep}index.html`)) {
      assert.doesNotMatch(text, /id="counter-total"/, file);
    }
  }
  const home = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.doesNotMatch(home, /"offers"/);
  assert.match(home, /private desktop AI assistant for Mac and Windows/);
  assert.match(home, /matthew-pinder/);
  assert.match(home, /https:\/\/github.com\/matthewpinder/);
  assert.match(home, /https:\/\/x.com\/chieflyos/);
  const redirect = fs.readFileSync(path.join(ROOT, "local-chatgpt-alternative/index.html"), "utf8");
  assert.match(redirect, /url=\/on-your-computer\//);
});

test("directory pages agree on trailing-slash canonicals and og:url", async (t) => {
  await withBrowser(t, async (browser, origin) => {
    const page = await browser.newPage();
    for (const dir of DIRS) {
      const res = await page.goto(`${origin}/${dir}/`);
      assert.equal(res.status(), 200, dir);
      const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
      const og = await page.locator('meta[property="og:url"]').getAttribute("content");
      assert.equal(canonical, `https://chieflyos.com/${dir}/`);
      assert.equal(og, `https://chieflyos.com/${dir}/`);
      const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")));
      for (const href of hrefs) {
        assert.doesNotMatch(href, /utm_source=seo/);
        for (const other of DIRS) {
          if (href === `/${other}` || href.startsWith(`/${other}?`) || href.startsWith(`/${other}#`)) {
            assert.fail(`${dir} links to unsashed ${href}`);
          }
        }
      }
    }
  });
});

test("homepage demo, forms, copy, and first-screen placement", async (t) => {
  await withBrowser(t, async (browser, origin) => {
    const page = await browser.newPage({ viewport: { width: 1363, height: 936 } });
    await mockWaitlist(page, async () => ({ status: 201 }));
    await page.goto(origin + "/");
    assert.equal(await page.locator("#boundary-title").innerText(), "It asks before it acts.");
    const demoTop = await page.locator("#boundary-title").evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    assert.ok(demoTop < 936 * 1.5, `desktop demo heading at ${demoTop}`);
    assert.ok(await page.locator("#email-hero").evaluate((el) => el.getBoundingClientRect().top < 936), "desktop form on first screen");
    assert.match(await page.locator(".hero").innerText(), /Mac and Windows/);
    assert.match(await page.locator(".hero").innerText(), /Private by default/);
    assert.match(await page.locator(".hero").innerText(), /asks first/);
    assert.match(await page.locator(".hero").innerText(), /Cloud only if you choose/);
    assert.match(await page.locator("body").innerText(), /Launching soon/);
    assert.match(await page.locator("body").innerText(), /does not lock in a price|doesn’t lock in a price/);
    assert.equal(await page.locator('label[for="email-hero"]').innerText(), "Email address");
    const heroForm = page.locator('form[data-source="hero"]');
    const emailBox = await heroForm.locator("#email-hero").boundingBox();
    const platformBox = await heroForm.locator(".platform").boundingBox();
    assert.ok(emailBox.y < platformBox.y, "email comes before optional platform");
    await page.locator("[data-approve]").click();
    assert.equal(await page.locator("#ask-result").innerText(), "Approved in this demo. No email was sent.");
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.hasAttribute("data-reset")), true);
    await page.locator("[data-reset]").click();
    assert.equal(await page.locator("#ask-result").innerText(), "");
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.hasAttribute("data-approve")), true);
    await page.locator("[data-refuse]").click();
    assert.match(await page.locator("#ask-result").innerText(), /Refused/);
    await page.locator("[data-reset]").click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin + "/");
    const mobileTop = await page.locator("#boundary-title").evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    assert.ok(mobileTop < 844 * 2, `mobile demo heading at ${mobileTop}`);
    const mobileForm = await page.locator("#email-hero").evaluate((el) => el.getBoundingClientRect().bottom);
    assert.ok(mobileForm < 844, `mobile form on first screen, bottom ${mobileForm}`);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(origin + "/");
    const smallTop = await page.locator("#boundary-title").evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    assert.ok(smallTop < 568 * 2, `small mobile demo heading at ${smallTop}`);
    const smallForm = await page.locator('form[data-source="hero"] button[type="submit"]').evaluate((el) => el.getBoundingClientRect().bottom);
    assert.ok(smallForm <= 568, `small mobile join button on first screen, bottom ${smallForm}`);
  });
});

test("both homepage forms, paper, and vision mock submissions and keep campaign rules", async (t) => {
  await withBrowser(t, async (browser, origin) => {
    const page = await browser.newPage();
    const posts = await mockWaitlist(page, async () => ({ status: 201 }));
    await page.goto(origin + "/?utm_source=x&utm_medium=paid&utm_campaign=jan-test&utm_content=a1&twclid=click-a1");
    await page.fill("#email-hero", "Hero.User@Example.com");
    await page.locator('form[data-source="hero"] button[type="submit"]').click();
    await page.locator("#msg-hero").waitFor();
    assert.equal(await page.locator('form[data-source="hero"]').getAttribute("aria-busy"), null);
    assert.match(await page.locator("#msg-hero").innerText(), /on the list/);
    assert.equal(posts[0].email, "hero.user@example.com");
    assert.equal(posts[0].source, "hero");
    assert.equal(posts[0].utm_source, "x");
    assert.equal(posts[0].utm_medium, "paid");
    assert.equal(posts[0].utm_campaign, "jan-test");
    assert.equal(posts[0].utm_content, "a1");
    assert.equal(posts[0].twclid, "click-a1");

    await page.goto(origin + "/");
    await page.evaluate(() => localStorage.removeItem("chiefly-joined"));
    await page.reload();
    await page.fill("#email-join", "final@example.com");
    await page.locator('form[data-source="final"] button[type="submit"]').click();
    await page.locator("#msg-join").filter({ hasText: "on the list" }).waitFor();
    assert.equal(posts[1].source, "final");
    assert.equal(posts[1].utm_source, "x");
    assert.equal(posts[1].utm_content, "a1");
    assert.equal(posts[1].twclid, "click-a1");

    const fresh = await browser.newPage();
    const freshPosts = await mockWaitlist(fresh, async () => ({ status: 201 }));
    await fresh.goto(origin + "/");
    await fresh.fill("#email-hero", "plain@example.com");
    await fresh.locator('form[data-source="hero"] button[type="submit"]').click();
    await fresh.locator("#msg-hero").filter({ hasText: "on the list" }).waitFor();
    assert.equal(freshPosts[0].utm_source, undefined);
    assert.equal(freshPosts[0].twclid, undefined);
    await fresh.close();

    await page.goto(origin + "/paper/?utm_content=other");
    await page.evaluate(() => localStorage.removeItem("chiefly-joined"));
    await page.reload();
    await page.fill("#email-paper", "paper@example.com");
    await page.locator('form[data-source="paper"] button[type="submit"]').click();
    await page.locator("#msg-paper").filter({ hasText: "on the list" }).waitFor();
    assert.equal(posts[2].source, "paper");
    assert.equal(posts[2].utm_content, "paper");
    assert.equal(posts[2].utm_source, "x");
    assert.equal(posts[2].twclid, "click-a1");

    await page.goto(origin + "/vision/?utm_content=other");
    await page.evaluate(() => localStorage.removeItem("chiefly-joined"));
    await page.reload();
    await page.fill("#email-vision", "vision@example.com");
    await page.locator('form[data-source="vision"] button[type="submit"]').click();
    await page.locator("#msg-vision").filter({ hasText: "on the list" }).waitFor();
    assert.equal(posts[3].source, "vision");
    assert.equal(posts[3].utm_content, "vision");
    assert.equal(posts[3].utm_source, "x");
    assert.equal(posts[3].twclid, "click-a1");
  });
});

test("aria-busy clears on 201, 409, and 503, with retry after failure", async (t) => {
  await withBrowser(t, async (browser, origin) => {
    const page = await browser.newPage();
    let mode = 201;
    await mockWaitlist(page, async () => {
      if (mode === 201) return { status: 201 };
      if (mode === 409) return { status: 409, body: { code: "23505" } };
      return { status: 503, body: { message: "unavailable" } };
    });

    await page.goto(origin + "/");
    await page.fill("#email-hero", "busy201@example.com");
    await page.locator('form[data-source="hero"] button[type="submit"]').click();
    await page.locator("#msg-hero").filter({ hasText: "on the list" }).waitFor();
    assert.equal(await page.locator('form[data-source="hero"]').getAttribute("aria-busy"), null);
    assert.equal(await page.locator('form[data-source="final"]').getAttribute("aria-busy"), null);

    mode = 409;
    await page.goto(origin + "/");
    await page.evaluate(() => localStorage.removeItem("chiefly-joined"));
    await page.reload();
    await page.fill("#email-hero", "busy409@example.com");
    await page.locator('form[data-source="hero"] button[type="submit"]').click();
    await page.locator("#msg-hero").filter({ hasText: "already" }).waitFor();
    assert.equal(await page.locator('form[data-source="hero"]').getAttribute("aria-busy"), null);

    mode = 503;
    await page.goto(origin + "/");
    await page.evaluate(() => localStorage.removeItem("chiefly-joined"));
    await page.reload();
    await page.fill("#email-hero", "busy503@example.com");
    await page.locator('form[data-source="hero"] button[type="submit"]').click();
    await page.locator("#msg-hero").filter({ hasText: "try again" }).waitFor();
    assert.equal(await page.locator('form[data-source="hero"]').getAttribute("aria-busy"), null);
    assert.equal(await page.locator('form[data-source="hero"] button[type="submit"]').isDisabled(), false);
    mode = 201;
    await page.locator('form[data-source="hero"] button[type="submit"]').click();
    await page.locator("#msg-hero").filter({ hasText: "on the list" }).waitFor();
    assert.equal(await page.locator('form[data-source="hero"]').getAttribute("aria-busy"), null);
  });
});

test("returning buyer launch state keeps the purchase CTA", async (t) => {
  const launch = fs.readFileSync(path.join(ROOT, "launch.js"), "utf8")
    .replace("var LAUNCH = false;", "var LAUNCH = true;")
    .replace('var GET_URL = "";', 'var GET_URL = "https://checkout.example/buy";');
  t.serverOverrides = { "launch.js": launch };
  await withBrowser(t, async (browser, origin) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await mockWaitlist(page, async () => ({ status: 201 }));
    await page.goto(origin + "/");
    await page.evaluate(() => localStorage.setItem("chiefly-joined", "1"));
    await page.reload();
    const nav = page.locator(".nav .btn");
    assert.equal(await nav.innerText(), "Get Chiefly");
    assert.equal(await nav.getAttribute("href"), "https://checkout.example/buy");
    await context.close();

    const denied = await browser.newContext();
    const deniedPage = await denied.newPage();
    await deniedPage.addInitScript(() => {
      const fail = () => { throw new Error("denied"); };
      Object.defineProperty(window, "localStorage", { get: fail });
    });
    await mockWaitlist(deniedPage, async () => ({ status: 201 }));
    await deniedPage.goto(origin + "/");
    assert.equal(await deniedPage.locator(".nav .btn").innerText(), "Get Chiefly");
    assert.equal(await deniedPage.locator(".nav .btn").getAttribute("href"), "https://checkout.example/buy");
    await denied.close();
  });
});

test("student, paper, vision, menu escape, reduced motion, and layouts", async (t) => {
  await withBrowser(t, async (browser, origin) => {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    await mockWaitlist(page, async () => ({ status: 201 }));
    await page.goto(origin + "/ai-assistant-for-students/");
    assert.match(await page.locator("body").innerText(), /history paper is due Wednesday/);
    assert.match(await page.locator("body").innerText(), /chemistry lab report is due Thursday/);
    assert.match(await page.locator("body").innerText(), /Student \$69/);
    assert.match(await page.locator("body").innerText(), /Student \$99/);

    await page.goto(origin + "/paper/");
    assert.match(await page.locator("h1").innerText(), /paper/i);
    assert.equal(await page.locator('form[data-source="paper"]').count(), 1);

    await page.goto(origin + "/vision/");
    assert.match(await page.locator("body").innerText(), /Available today/);
    assert.match(await page.locator("body").innerText(), /Planned/);
    assert.match(await page.locator("body").innerText(), /volunteering/);

    await page.goto(origin + "/");
    await page.locator(".menu-btn").click();
    assert.equal(await page.locator("#site-menu").isVisible(), true);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#site-menu").isHidden(), true);
    await page.locator("[data-approve]").click();
    assert.equal(await page.locator("#ask-result").innerText(), "Approved in this demo. No email was sent.");

    for (const [width, height] of [[320, 568], [360, 800], [375, 812], [390, 844], [414, 896], [768, 1024], [1363, 936]]) {
      await page.setViewportSize({ width, height });
      await page.goto(origin + "/");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      assert.equal(overflow, false, `overflow at ${width}`);
      assert.equal(await page.locator("#email-hero").isVisible(), true);
    }

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(origin + "/");
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    assert.equal(await page.locator("#boundary-title").isVisible(), true);
    assert.equal(await page.locator("#email-hero").isVisible(), true);
  });
});

test("blocked scripts and no-js keep content visible with a contact fallback", async (t) => {
  await withBrowser(t, async (browser, origin) => {
    const blocked = await browser.newPage();
    await blocked.route("**/app.js", (route) => route.abort());
    await blocked.route("**/boot.js", (route) => route.abort());
    await blocked.goto(origin + "/");
    assert.equal(await blocked.locator("#hero-title").isVisible(), true);
    assert.equal(await blocked.locator("#boundary-title").isVisible(), true);
    assert.equal(await blocked.locator("#email-hero").isVisible(), true);
    assert.match(await blocked.locator("body").innerText(), /matt@chieflyos.com/);
    await blocked.close();

    const noscript = await browser.newPage({ javaScriptEnabled: false });
    await noscript.goto(origin + "/");
    assert.equal(await noscript.locator("#hero-title").isVisible(), true);
    assert.match(await noscript.locator("body").innerText(), /JavaScript is off/);
    await noscript.fill("#email-hero", "nojs@example.com");
    await noscript.locator('form[data-source="hero"] button[type="submit"]').click({ force: true, timeout: 2000 }).catch(() => {});
    await noscript.waitForTimeout(300);
    assert.doesNotMatch(noscript.url(), /nojs@example.com/);
    assert.doesNotMatch(noscript.url(), /email=/);
    await noscript.close();
  });
});

test("denied storage still allows a mocked signup", async (t) => {
  await withBrowser(t, async (browser, origin) => {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      const fail = () => { throw new Error("denied"); };
      Object.defineProperty(window, "localStorage", { get: fail });
      Object.defineProperty(window, "sessionStorage", { get: fail });
    });
    const posts = await mockWaitlist(page, async () => ({ status: 201 }));
    await page.goto(origin + "/");
    await page.fill("#email-hero", "denied@example.com");
    await page.locator('form[data-source="hero"] button[type="submit"]').click();
    await page.locator("#msg-hero").filter({ hasText: "on the list" }).waitFor();
    assert.equal(posts.length, 1);
    assert.equal(posts[0].utm_source, undefined);
    assert.equal(await page.locator('form[data-source="hero"]').getAttribute("aria-busy"), null);
  });
});

test("missing twclid column still saves the signup", async (t) => {
  await withBrowser(t, async (browser, origin) => {
    const page = await browser.newPage();
    const posts = await mockWaitlist(page, async (body) => {
      if (body.twclid) {
        return {
          status: 400,
          body: { code: "PGRST204", message: "Could not find the 'twclid' column of 'waitlist' in the schema cache" },
        };
      }
      return { status: 201 };
    });
    await page.goto(origin + "/?utm_source=x&utm_medium=paid&utm_campaign=jan-test&utm_content=a2&twclid=click-a2");
    await page.fill("#email-hero", "retry@example.com");
    await page.locator('form[data-source="hero"] button[type="submit"]').click();
    await page.locator("#msg-hero").filter({ hasText: "on the list" }).waitFor();
    assert.equal(posts.length, 2);
    assert.equal(posts[0].twclid, "click-a2");
    assert.equal(posts[1].twclid, undefined);
    assert.equal(posts[1].utm_content, "a2");
  });
});

test("private counter stays off public pages and needs the passphrase", async (t) => {
  await withBrowser(t, async (browser, origin) => {
    const page = await browser.newPage();
    await page.goto(origin + "/");
    assert.equal(await page.locator("#counter-total").count(), 0);
    assert.doesNotMatch(await page.locator("body").innerText(), /\d+\s+signups/);
    const homeLinks = await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")));
    assert.equal(homeLinks.some((href) => href && href.includes("/counter")), false);

    await page.goto(origin + "/privacy/");
    assert.match(await page.locator("body").innerText(), /twclid/);
    assert.match(await page.locator("body").innerText(), /utm_source/);
    assert.doesNotMatch(await page.locator("body").innerText(), /\d+\s+signups/);

    const counter = await browser.newPage();
    await counter.goto(origin + "/counter/");
    assert.equal(await counter.locator('meta[name="robots"]').getAttribute("content"), "noindex, nofollow");
    assert.equal(await counter.locator("#counter-board").isHidden(), true);
    await counter.route("https://lvypvstiaqwjtprhjmdo.supabase.co/**", async (route) => {
      const req = route.request();
      if (!req.url().includes("/rpc/waitlist_counter")) return route.abort();
      const body = req.postDataJSON();
      if (body.pass !== "correct-horse-battery") {
        return route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({ message: "not allowed", code: "42501" }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          total: 3,
          by_day: [{ day: "2026-12-29", count: 3 }],
          by_source: [{
            utm_source: "x",
            utm_medium: "paid",
            utm_campaign: "jan-test",
            utm_content: "a1",
            twclid_present: 1,
            count: 3,
          }],
        }),
      });
    });
    await counter.fill("#counter-pass", "wrong-passphrase");
    await counter.locator("#counter-gate button[type='submit']").click();
    await counter.locator("#counter-msg").filter({ hasText: "did not open" }).waitFor();
    assert.equal(await counter.locator("#counter-board").isHidden(), true);
    await counter.fill("#counter-pass", "correct-horse-battery");
    await counter.locator("#counter-gate button[type='submit']").click();
    await counter.locator("#counter-board").waitFor({ state: "visible" });
    assert.equal(await counter.locator("#counter-total").innerText(), "3");
    assert.match(await counter.locator("#counter-sources").innerText(), /jan-test/);
    assert.match(await counter.locator("#counter-sources").innerText(), /a1/);
    await counter.close();
  });
});
