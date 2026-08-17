const form = document.querySelector("#filters");
const rows = document.querySelector("#log-rows");
const empty = document.querySelector("#empty");
const count = document.querySelector("#count");
const updated = document.querySelector("#updated");
const more = document.querySelector("#more");
const refresh = document.querySelector("#refresh");
const clear = document.querySelector("#clear");
const autoRefresh = document.querySelector("#auto-refresh");
const status = document.querySelector("#status");
const statusDot = document.querySelector("#status-dot");

let nextCursor = null;
let displayed = 0;
let loading = false;

function queryString(cursor) {
  const params = new URLSearchParams();
  for (const [key, value] of new FormData(form)) {
    if (!value) continue;
    params.set(key, key === "since" ? new Date(value).toISOString() : value);
  }
  params.set("limit", "100");
  if (cursor) params.set("cursor", cursor);
  return params.toString();
}

function textCell(className, value) {
  const cell = document.createElement("td");
  cell.className = className;
  cell.textContent = value;
  return cell;
}

function renderLog(log) {
  const row = document.createElement("tr");
  row.append(textCell("time", new Date(log.timestamp).toLocaleString()));

  const level = document.createElement("td");
  const badge = document.createElement("span");
  badge.className = `badge ${log.level}`;
  badge.textContent = log.level;
  level.append(badge);
  row.append(level, textCell("service", log.service));

  const message = textCell("message", log.message);
  if (log.attributes && Object.keys(log.attributes).length) {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    const code = document.createElement("pre");
    summary.textContent = "Attributes";
    code.textContent = JSON.stringify(log.attributes, null, 2);
    details.append(summary, code);
    message.append(details);
  }
  row.append(message);
  rows.append(row);
}

function setConnection(kind, label) {
  status.textContent = label;
  statusDot.className = kind;
}

async function load({ append = false } = {}) {
  if (loading) return;
  loading = true;
  refresh.disabled = true;
  more.disabled = true;
  setConnection("", "Loading");
  try {
    const response = await fetch(`/logs?${queryString(append ? nextCursor : null)}`);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Could not load logs");
    if (!append) {
      rows.replaceChildren();
      displayed = 0;
    }
    payload.logs.forEach(renderLog);
    displayed += payload.logs.length;
    nextCursor = payload.next_cursor;
    count.textContent = `${displayed} log${displayed === 1 ? "" : "s"}`;
    updated.textContent = `Updated ${new Date().toLocaleTimeString()}`;
    empty.hidden = displayed !== 0;
    more.hidden = !nextCursor;
    setConnection("online", "Connected");
  } catch (error) {
    if (!append) rows.replaceChildren();
    empty.hidden = false;
    empty.textContent = error instanceof Error ? error.message : "Could not load logs";
    setConnection("error", "Connection error");
  } finally {
    loading = false;
    refresh.disabled = false;
    more.disabled = false;
  }
}

form.addEventListener("submit", (event) => { event.preventDefault(); load(); });
clear.addEventListener("click", () => { form.reset(); load(); });
refresh.addEventListener("click", () => load());
more.addEventListener("click", () => load({ append: true }));
setInterval(() => { if (autoRefresh.checked && !document.hidden) load(); }, 10_000);
load();
