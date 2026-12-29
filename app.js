"use strict";

// Sign-ups go to the waitlist table. This is the publishable key: it can only add an email.
// Nobody can read, change or delete the list with it (row-level security, insert only).
const WAITLIST_URL = "https://lvypvstiaqwjtprhjmdo.supabase.co/rest/v1/waitlist";
const WAITLIST_KEY = "sb_publishable_I2SqefcoVOu-qHRmzTexhw_2ClL2aTR";

const root = document.documentElement;
const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a, b, t) => a + (b - a) * t;
const ramp = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const rgb = (a, b, t) => `rgb(${Math.round(mix(a[0], b[0], t))},${Math.round(mix(a[1], b[1], t))},${Math.round(mix(a[2], b[2], t))})`;

const DIM = [110, 103, 92];
const LIT = [26, 26, 26];
const PAST = [92, 86, 76];
const DOT_DIM = [126, 154, 134];
const DOT_LIT = [45, 90, 61];

// Content is visible without a start-up overlay. Mark the page ready at once.
function startUp() {
  root.classList.remove("booting", "boot-out");
  root.classList.add("ready");
}

// ---------- the mark ----------
// Drawn on a 400×400 space. power 0 = a quiet ink C, 1 = near-black stroke and a deep green stop.
class Reactor {
  constructor(canvas, power) {
    this.canvas = canvas;
    this.g = canvas.getContext("2d");
    this.power = power;
    // The analog mark does not pulse. data-live used to breathe a glow.
    this.live = false;
    this.visible = false;
    this.raf = 0;
    this.last = 0;
    this.tick = this.tick.bind(this);
    new ResizeObserver(() => this.resize()).observe(canvas);
    new IntersectionObserver(([e]) => {
      this.visible = e.isIntersecting;
      this.run();
    }).observe(canvas);
    document.addEventListener("visibilitychange", () => this.run());
  }

  resize() {
    const w = this.canvas.getBoundingClientRect().width;
    const px = Math.round(w * Math.min(window.devicePixelRatio || 1, 2));
    if (!px) return;
    if (this.canvas.width !== px) this.canvas.width = this.canvas.height = px;
    this.draw(performance.now(), 0);
  }

  set(power) {
    if (Math.abs(power - this.power) < 0.0005) return;
    this.power = power;
    if (!this.raf) this.draw(performance.now(), 0);
  }

  // One soft light-up, then stop. No loop, so it does not keep painting.
  ignite(to, ms = 1500) {
    const from = this.power;
    const start = performance.now();
    const step = (now) => {
      const t = clamp((now - start) / ms);
      const e = t * t * (3 - 2 * t);
      this.power = mix(from, to, e);
      this.draw(now, 0);
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  run() {
    const go = this.live && this.visible && !document.hidden;
    if (go && !this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  tick(t) {
    const dt = Math.min(64, t - this.last);
    this.last = t;
    this.draw();
    this.raf = this.live && this.visible && !document.hidden ? requestAnimationFrame(this.tick) : 0;
  }

  draw() {
    const { g, canvas, power: p } = this;
    const s = canvas.width / 400;
    g.setTransform(s, 0, 0, s, 0, 0);
    g.clearRect(0, 0, 400, 400);

    const lit = ramp(0.04, 0.92, p);
    const k = 5.15;
    const ox = 200 - 32 * k;
    const oy = 200 - 32 * k;

    g.save();
    g.translate(ox, oy);
    g.scale(k, k);
    g.lineCap = "round";
    g.lineJoin = "round";
    g.lineWidth = 7;
    g.strokeStyle = rgb(DIM, LIT, lit);
    g.beginPath();
    g.moveTo(48, 16);
    g.lineTo(33, 16);
    g.bezierCurveTo(22, 16, 14, 23, 14, 34);
    g.lineTo(14, 38);
    g.bezierCurveTo(14, 49, 22, 56, 33, 56);
    g.lineTo(44, 56);
    g.stroke();
    g.fillStyle = rgb(DOT_DIM, DOT_LIT, lit);
    g.beginPath();
    g.arc(44, 56, 5.5, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
}

// ---------- scroll scenes ----------
const scenes = [];
let queued = false;
function frame() {
  queued = false;
  const vh = window.innerHeight;
  for (const scene of scenes) scene(vh);
}
function schedule() {
  if (!queued) {
    queued = true;
    requestAnimationFrame(frame);
  }
}

function powerScene(section, reactor) {
  const wrap = section.querySelector(".reactor-wrap");
  const bloom = section.querySelector(".bloom");
  return (vh) => {
    const r = section.getBoundingClientRect();
    const p = clamp(-r.top / Math.max(1, r.height - vh));
    const on = ramp(0.06, 0.8, p);
    const lift = ramp(0, 0.85, p);
    wrap.style.transform = `translateY(${mix(60, 0, lift).toFixed(1)}px) scale(${mix(0.86, 1, lift).toFixed(4)})`;
    bloom.style.opacity = ramp(0.62, 1, on).toFixed(3);
    reactor.set(on);
  };
}

// Each line brightens as it reaches the middle of the screen, then settles to grey above it.
function linesScene(lines) {
  return (vh) => {
    for (const li of lines) {
      const r = li.getBoundingClientRect();
      const d = (r.top + r.height / 2 - vh / 2) / (vh / 2);
      li.style.color = d >= 0 ? rgb(DIM, LIT, 1 - ramp(0.05, 0.7, d)) : rgb(LIT, PAST, ramp(0.1, 0.55, -d));
    }
  };
}

// The vision line lights up word by word as it scrolls through.
function wordsScene(el) {
  const words = el.textContent.trim().split(/\s+/);
  el.textContent = "";
  const spans = words.map((w, i) => {
    const s = document.createElement("span");
    s.className = "w";
    s.textContent = w;
    el.append(s, i < words.length - 1 ? " " : "");
    return s;
  });
  return (vh) => {
    const r = el.getBoundingClientRect();
    const p = clamp((vh * 0.82 - r.top) / (vh * 0.82 - vh * 0.28));
    const n = spans.length;
    spans.forEach((s, i) => {
      s.style.color = rgb(DIM, LIT, clamp(p * (n + 2) - i));
    });
  };
}

function reveals() {
  const els = document.querySelectorAll(".reveal");
  if (reduce) return;
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add("in");
        io.unobserve(e.target);
      }
    },
    { rootMargin: "0px 0px -12% 0px" }
  );
  els.forEach((el) => io.observe(el));
}

// ---------- waitlist ----------
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAY = {
  done: "You’re on the list. We’ll tell you when it opens.",
  dup: "You’re already on the list. We’ll be in touch.",
  empty: "Add your email to join.",
  bad: "That email doesn’t look right.",
  error: "Something went wrong. Please try again.",
};

const JOINED_KEY = "chiefly-joined";
const SHARE_URL = "https://chieflyos.com/?utm_source=referral";
const forms = [];
let busy = false;

function rememberJoined() {
  try { localStorage.setItem(JOINED_KEY, "1"); } catch (e) {}
}

function hasJoined() {
  try { return localStorage.getItem(JOINED_KEY) === "1"; } catch (e) { return false; }
}

// Columns added for the marketing start. Sign-ups still succeed if they
// are not in the table yet: a missing column comes back as PGRST204.
const OPTIONAL_COLUMNS = ["utm_medium", "utm_campaign", "referrer", "platform", "build_with_me", "twclid"];
const PLATFORMS = ["mac", "windows", "both"];
const ATTR_KEY = "chiefly-attr";
const ATTR_FIELDS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "twclid"];

function clipField(value, max) {
  if (!value) return "";
  return String(value).trim().slice(0, max);
}

function fieldLimit(name) {
  return name === "twclid" ? 500 : 200;
}

function paramsFromUrl() {
  const row = {};
  try {
    const params = new URLSearchParams(location.search);
    for (const name of ATTR_FIELDS) {
      const value = clipField(params.get(name), fieldLimit(name));
      if (value) row[name] = value;
    }
  } catch (e) {}
  return row;
}

function readStoredAttr() {
  try {
    const raw = sessionStorage.getItem(ATTR_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const row = {};
    for (const name of ATTR_FIELDS) {
      const value = clipField(parsed[name], fieldLimit(name));
      if (value) row[name] = value;
    }
    return row;
  } catch (e) {
    return {};
  }
}

function writeStoredAttr(row) {
  try {
    sessionStorage.setItem(ATTR_KEY, JSON.stringify(row));
  } catch (e) {}
}

// Keep campaign tags and the X click id for this visit, so a later page
// without the query string still attributes the signup. First-party
// session storage only. Nothing is sent until someone joins.
function captureLanding() {
  const fromUrl = paramsFromUrl();
  if (!Object.keys(fromUrl).length) return;
  writeStoredAttr({ ...readStoredAttr(), ...fromUrl });
}

function campaignField(name) {
  const fromUrl = paramsFromUrl()[name];
  if (fromUrl) return fromUrl;
  const stored = readStoredAttr()[name];
  return stored ? clipField(stored, fieldLimit(name)) : "";
}

function taggedField(form, name) {
  if (form && name === "utm_content" && form.dataset.utmContent) {
    return form.dataset.utmContent.trim().slice(0, 200);
  }
  return campaignField(name);
}

// Origin and path only. Query strings can carry tokens, so they are left off.
function referrerField() {
  try {
    const raw = document.referrer;
    if (!raw) return "";
    const url = new URL(raw);
    return (url.origin + url.pathname).slice(0, 500);
  } catch (e) {
    return "";
  }
}

function attribution(form) {
  const row = {};
  for (const name of ["utm_source", "utm_medium", "utm_campaign", "utm_content"]) {
    const value = taggedField(form, name);
    if (value) row[name] = value;
  }
  const clickId = campaignField("twclid");
  if (clickId) row.twclid = clickId;
  const referrer = referrerField();
  if (referrer) row.referrer = referrer;
  return row;
}

function platformField(form) {
  const picked = form.querySelector(".platform input:checked");
  if (!picked) return "";
  const value = picked.value;
  return PLATFORMS.includes(value) ? value : "";
}

function missingColumn(body) {
  if (!body) return "";
  const message = String(body.message || "");
  if (body.code === "PGRST204") {
    const found = message.match(/Could not find the '([^']+)' column/);
    return found ? found[1] : "*";
  }
  if (body.code === "42703") {
    const found = message.match(/column "([^"]+)"/);
    return found ? found[1] : "*";
  }
  return "";
}

async function postWaitlist(row) {
  const res = await fetch(WAITLIST_URL, {
    method: "POST",
    headers: { apikey: WAITLIST_KEY, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify(row),
    signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(15000) : undefined,
  });
  if (res.ok) return { status: "done" };
  const body = await res.json().catch(() => ({}));
  if (res.status === 409 || body.code === "23505") return { status: "dup" };
  if (body.code === "23514") return { status: "bad" };
  return { status: "error", body };
}

function dropMissing(row, missing) {
  if (missing === "*") {
    let dropped = false;
    for (const key of OPTIONAL_COLUMNS) {
      if (key in row) {
        delete row[key];
        dropped = true;
      }
    }
    return dropped;
  }
  if (!OPTIONAL_COLUMNS.includes(missing) || !(missing in row)) return false;
  delete row[missing];
  return true;
}

function buildWithMe(form) {
  const box = form && form.querySelector('input[name="build_with_me"]');
  return !!(box && box.checked);
}

async function join(email, source, form) {
  const row = { email, source, ...attribution(form) };
  const platform = platformField(form);
  if (platform) row.platform = platform;
  if (buildWithMe(form)) row.build_with_me = true;
  try {
    let result = await postWaitlist(row);
    for (let tries = 0; result.status === "error" && tries < OPTIONAL_COLUMNS.length; tries++) {
      if (!dropMissing(row, missingColumn(result.body))) break;
      result = await postWaitlist(row);
    }
    return result.status;
  } catch {
    return "error";
  }
}

function isLaunched() {
  try {
    if (typeof LAUNCH !== "undefined" && LAUNCH) return true;
  } catch (e) {}
  return document.documentElement.classList.contains("launched");
}

function setNavJoined() {
  if (isLaunched()) return;
  const link = document.querySelector(".nav .btn");
  if (!link) return;
  link.textContent = "You’re on the list";
}

function clearBusy() {
  busy = false;
  for (const f of forms) {
    f.button.disabled = false;
    f.button.textContent = f.label;
    f.form.removeAttribute("aria-busy");
  }
}

function showDone(text) {
  rememberJoined();
  setNavJoined();
  for (const f of forms) f.finish(text);
  clearBusy();
}

function waitlist(form) {
  const input = form.querySelector(".field");
  const trap = form.querySelector(".hp");
  const button = form.querySelector("button.btn");
  const row = form.querySelector(".wl-row");
  const msg = form.querySelector(".wl-msg");
  const fine = form.querySelector(".fine");
  const build = form.querySelector(".build");
  const platform = form.querySelector(".platform");
  const share = form.querySelector(".share");
  const shareBtn = form.querySelector(".share-btn");
  const shareNote = form.querySelector(".share-note");
  const label = button.textContent;

  const finish = (text) => {
    row.hidden = true;
    const emailLabel = form.querySelector(".wl-label");
    if (emailLabel) emailLabel.hidden = true;
    if (fine) fine.hidden = true;
    if (build) build.hidden = true;
    if (platform) platform.hidden = true;
    const fallback = form.querySelector(".wl-fallback");
    if (fallback) fallback.hidden = true;
    msg.className = "wl-msg ok";
    msg.tabIndex = -1;
    msg.textContent = text;
    if (share) share.hidden = false;
    form.removeAttribute("aria-busy");
  };
  const fail = (text, invalid) => {
    if (invalid) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
    msg.className = "wl-msg";
    msg.textContent = text;
  };

  forms.push({ form, button, label, finish });

  if (shareBtn) {
    shareBtn.addEventListener("click", async () => {
      let copied = false;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(SHARE_URL);
          copied = true;
        }
      } catch (e) {}
      if (!copied) {
        const area = document.createElement("textarea");
        area.value = SHARE_URL;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.left = "-9999px";
        form.append(area);
        area.select();
        try { copied = document.execCommand("copy"); } catch (e) {}
        area.remove();
      }
      if (shareNote) shareNote.textContent = copied ? "Link copied." : SHARE_URL;
    });
  }

  input.addEventListener("input", () => {
    if (!input.hasAttribute("aria-invalid")) return;
    input.removeAttribute("aria-invalid");
    msg.textContent = "";
  });

  input.addEventListener("blur", () => {
    const email = input.value.trim();
    if (!email || busy) return;
    if (email.length > 254 || !EMAIL.test(email)) fail(SAY.bad, true);
  });

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (busy) return;
    const email = input.value.trim().toLowerCase();
    if (!email) {
      fail(SAY.empty, true);
      input.focus();
      return;
    }
    if (email.length > 254 || !EMAIL.test(email)) {
      fail(SAY.bad, true);
      input.focus();
      return;
    }
    if (trap.value) {
      finish(SAY.done);
      msg.focus({ preventScroll: true });
      return;
    }
    busy = true;
    for (const f of forms) {
      f.button.disabled = true;
      f.form.setAttribute("aria-busy", "true");
    }
    button.textContent = "Joining…";
    msg.textContent = "";
    let result = "error";
    try {
      result = await join(email, form.dataset.source, form);
    } catch (e) {
      result = "error";
    }
    if (result === "done" || result === "dup") {
      showDone(SAY[result]);
      msg.focus({ preventScroll: true });
      return;
    }
    clearBusy();
    fail(SAY[result] || SAY.error, result === "bad");
    input.focus();
  });
}

// ---------- ask-before demo (no network) ----------
function askDemo() {
  const root = document.querySelector("[data-ask]");
  if (!root) return;
  const approve = root.querySelector("[data-approve]");
  const refuse = root.querySelector("[data-refuse]");
  const reset = root.querySelector("[data-reset]");
  const result = root.querySelector("[data-result]");
  const actions = root.querySelector(".ask-actions");
  if (!approve || !refuse || !reset || !result || !actions) return;

  const choose = (text, kind) => {
    result.textContent = text;
    result.classList.toggle("is-clear", kind === "clear");
    result.classList.toggle("is-sent", kind === "sent");
    root.classList.toggle("is-clear", kind === "clear");
    actions.hidden = true;
    reset.hidden = false;
    reset.focus();
  };

  approve.addEventListener("click", () => choose("Approved in this demo. No email was sent.", "sent"));
  refuse.addEventListener("click", () => choose("Refused. Nothing sent. All clear.", "clear"));
  reset.addEventListener("click", () => {
    result.textContent = "";
    result.classList.remove("is-clear", "is-sent");
    root.classList.remove("is-clear");
    actions.hidden = false;
    reset.hidden = true;
    approve.focus();
  });
}

// ---------- site menu (logo disclosure) ----------
function siteMenu() {
  const btn = document.querySelector(".menu-btn");
  const menu = document.getElementById("site-menu");
  if (!btn || !menu) return;

  const setOpen = (open, focusBtn) => {
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    if (!open && focusBtn) btn.focus();
  };

  btn.addEventListener("click", () => {
    setOpen(btn.getAttribute("aria-expanded") !== "true", false);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || menu.hidden) return;
    setOpen(false, true);
  });

  document.addEventListener("pointerdown", (e) => {
    if (menu.hidden) return;
    const t = e.target;
    if (!(t instanceof Node)) return;
    if (btn.contains(t) || menu.contains(t)) return;
    setOpen(false, false);
  });

  menu.addEventListener("click", (e) => {
    const t = e.target;
    if (t instanceof Element && t.closest("a")) setOpen(false, false);
  });
}

// Timing copy is "Launching soon. Waitlist first.", in the HTML.
// Any countdown node is left blank. There is no date to count toward.
function launchWhen() {
  document.querySelectorAll("[data-launch-left]").forEach((n) => {
    n.textContent = "";
  });
}

// ---------- quotes: nothing until testimonials.js has real ones ----------
function quotes() {
  const root = document.getElementById("quotes");
  const list = window.TESTIMONIALS;
  if (!root || !Array.isArray(list)) return;
  const items = list.filter((item) => {
    if (!item) return false;
    const quote = typeof item.quote === "string" ? item.quote.trim() : "";
    const name = typeof item.name === "string" ? item.name.trim() : "";
    return quote && name;
  });
  if (!items.length) return;
  const title = document.createElement("h2");
  title.className = "headline";
  title.id = "quotes-title";
  title.textContent = "What people have said";
  const ol = document.createElement("ol");
  ol.className = "quote-list";
  items.forEach((item) => {
    const li = document.createElement("li");
    const q = document.createElement("blockquote");
    q.textContent = item.quote.trim();
    const by = document.createElement("p");
    by.className = "quote-by";
    by.textContent = item.name.trim();
    li.append(q, by);
    ol.append(li);
  });
  root.append(title, ol);
  root.setAttribute("aria-labelledby", "quotes-title");
  root.hidden = false;
}

// ---------- go ----------
startUp();
captureLanding();
askDemo();
siteMenu();
launchWhen();
quotes();
document.querySelectorAll("form.wl").forEach(waitlist);
if (hasJoined()) {
  if (isLaunched()) {
    rememberJoined();
    for (const f of forms) f.finish(SAY.done);
  } else {
    showDone(SAY.done);
  }
}
reveals();

const reactors = new Map();
document.querySelectorAll("canvas[data-power]").forEach((c) => {
  const target = Number(c.dataset.power);
  const warm = !!c.closest(".peek");
  const reactor = new Reactor(c, reduce ? 1 : warm ? 0 : target);
  reactors.set(c, reactor);
  if (warm && !reduce) reactor.ignite(target, 1500);
});

if (!reduce) {
  const power = document.querySelector(".power");
  const powerCanvas = power && power.querySelector("canvas");
  if (powerCanvas && reactors.has(powerCanvas)) scenes.push(powerScene(power, reactors.get(powerCanvas)));
  const lineItems = [...document.querySelectorAll(".lines li")];
  if (lineItems.length) scenes.push(linesScene(lineItems));
  const big = document.querySelector(".big");
  if (big) scenes.push(wordsScene(big));
  if (scenes.length) {
    addEventListener("scroll", schedule, { passive: true });
    addEventListener("resize", schedule);
    frame();
  }
}
