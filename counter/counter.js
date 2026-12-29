"use strict";

const COUNTER_URL = "https://lvypvstiaqwjtprhjmdo.supabase.co/rest/v1/rpc/waitlist_counter";
const COUNTER_KEY = "sb_publishable_I2SqefcoVOu-qHRmzTexhw_2ClL2aTR";

const gate = document.getElementById("counter-gate");
const pass = document.getElementById("counter-pass");
const msg = document.getElementById("counter-msg");
const board = document.getElementById("counter-board");
const totalEl = document.getElementById("counter-total");
const totalLabel = document.getElementById("counter-total-label");
const daysEl = document.getElementById("counter-days");
const sourcesEl = document.getElementById("counter-sources");

function setMsg(text) {
  msg.textContent = text || "";
}

function cell(text) {
  const td = document.createElement("td");
  td.textContent = text;
  return td;
}

function fillDays(rows) {
  daysEl.replaceChildren();
  if (!rows.length) {
    const tr = document.createElement("tr");
    const td = cell("No signups yet.");
    td.colSpan = 2;
    tr.append(td);
    daysEl.append(tr);
    return;
  }
  for (const row of rows) {
    const tr = document.createElement("tr");
    tr.append(cell(String(row.day || "")), cell(String(row.count ?? "")));
    daysEl.append(tr);
  }
}

function fillSources(rows) {
  sourcesEl.replaceChildren();
  if (!rows.length) {
    const tr = document.createElement("tr");
    const td = cell("No signups yet.");
    td.colSpan = 6;
    tr.append(td);
    sourcesEl.append(tr);
    return;
  }
  for (const row of rows) {
    const tr = document.createElement("tr");
    tr.append(
      cell(String(row.utm_source || "")),
      cell(String(row.utm_medium || "")),
      cell(String(row.utm_campaign || "")),
      cell(String(row.utm_content || "")),
      cell(String(row.twclid_present ?? 0)),
      cell(String(row.count ?? ""))
    );
    sourcesEl.append(tr);
  }
}

function showBoard(data) {
  const total = Number(data.total ?? 0);
  totalEl.textContent = String(total);
  if (totalLabel) totalLabel.textContent = total === 1 ? "signup" : "signups";
  fillDays(Array.isArray(data.by_day) ? data.by_day : []);
  fillSources(Array.isArray(data.by_source) ? data.by_source : []);
  gate.hidden = true;
  board.hidden = false;
}

gate.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const passphrase = pass.value;
  if (!passphrase || passphrase.length < 12) {
    setMsg("Enter the counter passphrase.");
    pass.focus();
    return;
  }
  const button = gate.querySelector("button");
  button.disabled = true;
  setMsg("");
  try {
    const res = await fetch(COUNTER_URL, {
      method: "POST",
      headers: {
        apikey: COUNTER_KEY,
        Authorization: "Bearer " + COUNTER_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ pass: passphrase }),
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(15000) : undefined,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const message = String(body.message || "");
      if (/counter is not set up/i.test(message) || body.code === "PGRST202") {
        setMsg("The counter is not set up yet. Run the SQL in the README, then set the passphrase.");
      } else {
        setMsg("That passphrase did not open the counter.");
      }
      button.disabled = false;
      pass.focus();
      return;
    }
    showBoard(body);
  } catch (e) {
    setMsg("Something went wrong. Please try again.");
    button.disabled = false;
  }
});
