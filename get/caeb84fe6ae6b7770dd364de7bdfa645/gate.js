"use strict";

// One SHA-256 per friend. Hash the code with capital letters, spaces, and
// hyphens removed, as UTF-8, with no extra newline. Add a line to invite
// someone. Delete that one line and redeploy to revoke them. Leave the others.
// Do not put the code itself in this repo.
// SAMPLE HASHES ONLY. These three hashes are samples so the page can be tried.
// The matching sample codes are not in this repository. Replace every sample
// hash before inviting anyone. See the README.
const CODE_HASHES = [
  "42689a728141a3a45a939e2f983fe39940c7adc821edb623760f7656b28a1db9",
  "2a7d594db63767c27e57e89e910728d27d78c8922cc21faebf7f6fde08a89bc6",
  "8f68a1b0d366d7d95e0a675c009db2ce41c1a12c9990b118a6dc85e3dce0844b",
];

// PLACEHOLDER. No installer file or download URL exists in this repo or its releases.
// Upload the friend-testing build to object storage at an unguessable address,
// then replace this whole string. This file is the only place that should link to it.
const DOWNLOAD_URL = "https://pub-REPLACE.r2.dev/chiefly-friend/REPLACE-WITH-A-LONG-RANDOM-KEY/Chiefly-Setup";

const FAIL_MESSAGE = "That code didn't work.";

const form = document.getElementById("gate-form");
const input = document.getElementById("code");
const button = document.getElementById("continue");
const message = document.getElementById("gate-msg");
const download = document.getElementById("download");
const fileNote = document.getElementById("file-note");
const ready = document.getElementById("ready");

let attempts = 0;
let busy = false;

function canonical(code) {
  return code.trim().toLowerCase().replace(/[\s-]+/g, "");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function downloadReady() {
  return Boolean(DOWNLOAD_URL) && !/REPLACE/i.test(DOWNLOAD_URL);
}

function unlock() {
  form.hidden = true;
  ready.hidden = false;
  if (downloadReady()) {
    download.href = DOWNLOAD_URL;
    download.hidden = false;
    fileNote.hidden = true;
    download.focus();
    return;
  }
  download.hidden = true;
  download.removeAttribute("href");
  fileNote.hidden = false;
  ready.querySelector("h2").focus();
}

async function reject() {
  attempts += 1;
  message.textContent = FAIL_MESSAGE;
  input.setAttribute("aria-invalid", "true");
  // Slows repeat tries in the form. Reloading the page starts the count over.
  await sleep(Math.min(700 * attempts, 4000));
  busy = false;
  button.disabled = false;
  input.disabled = false;
  input.focus();
  input.select();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  const code = canonical(input.value);
  busy = true;
  button.disabled = true;
  input.disabled = true;
  if (!code) {
    await reject();
    return;
  }

  let hash = "";
  try {
    hash = await sha256Hex(code);
  } catch (err) {
    await reject();
    return;
  }

  const ok = CODE_HASHES.some((item) => item.toLowerCase() === hash);
  if (ok) {
    input.value = "";
    unlock();
    return;
  }
  await reject();
});
