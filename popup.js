/* =========================================================
   Tally — popup logic (ported from Tally.dc.html)
   Local-only: all data lives in chrome.storage.local["tally:entries:v2"].
   No seed data, no network calls.
   ========================================================= */

const STORE_KEY = "tally:entries:v2";

/* Goal palette — matches the design's goalMeta() exactly. */
const GOALS = [
  { key: "revenue",    label: "Revenue",      color: "#5a9d6e", soft: "#eef3ee", ink: "#3f6b4e" },
  { key: "efficiency", label: "Efficiency",   color: "#4a7fc4", soft: "#edf1f7", ink: "#3a5a8a" },
  { key: "team",       label: "Team success", color: "#c46a8f", soft: "#f7edf1", ink: "#8a4665" },
  { key: "ai",         label: "AI dev",       color: "#8268c4", soft: "#f0edf9", ink: "#574689" },
  { key: "automation", label: "Automation",   color: "#3f9a96", soft: "#e8f3f2", ink: "#2f6b67" },
  { key: "other",      label: "Other",        color: "#9a8f7e", soft: "#f1ede4", ink: "#6e6552" },
];
const goalMeta = (key) => GOALS.find((g) => g.key === key) || GOALS[GOALS.length - 1];

const FILTERS = [
  ["all", "All"],
  ["praise", "Praise"],
  ["skills", "Skills"],
  ["training", "Training"],
];

/* ---------- storage helpers ---------- */
const loadEntries = () =>
  new Promise((res) =>
    chrome.storage.local.get([STORE_KEY], (r) =>
      res(Array.isArray(r[STORE_KEY]) ? r[STORE_KEY] : [])
    )
  );
const persist = (entries) =>
  new Promise((res) => chrome.storage.local.set({ [STORE_KEY]: entries }, res));

/* ---------- state ---------- */
let entries = [];
let tab = "log";
let extras = { praise: false, skills: false, training: false };
let filter = "all";
let search = "";
let form = blankForm();
let toastTimer = null;

const FIELDS = ["date", "project", "contribution", "stakeholders", "notes", "skills", "praiseWho", "praiseQuote", "training"];

function pad(n) { return String(n).padStart(2, "0"); }
function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function blankForm() {
  return {
    date: todayISO(), project: "", contribution: "", stakeholders: "",
    goal: "revenue", notes: "", skills: "", praiseWho: "", praiseQuote: "", training: "",
  };
}

/* ---------- element refs ---------- */
const $ = (s) => document.querySelector(s);

const tabLog = $("#tab-log");
const tabEntries = $("#tab-entries");
const tabCount = $("#tab-count");
const panelLog = $("#panel-log");
const panelEntries = $("#panel-entries");

const formEl = $("#entry-form");
const goalChips = $("#goal-chips");
const addBtns = {
  praise: $("#add-praise"),
  skills: $("#add-skills"),
  training: $("#add-training"),
};
const addBoxes = {
  praise: $("#box-praise"),
  skills: $("#box-skills"),
  training: $("#box-training"),
};
const addRowField = $(".add-field");
const emptyHints = {
  praise: $("#empty-praise"),
  skills: $("#empty-skills"),
  training: $("#empty-training"),
};
const saveBtn = $("#save-btn");
const saveHint = $("#save-hint");
const logScroll = $("#log-scroll");

const searchInput = $("#search");
const filterChips = $("#filter-chips");
const resultSummary = $("#result-summary");
const cardsEl = $("#cards");
const exportMdBtn = $("#export-md");
const exportJsonBtn = $("#export-json");
const importBtn = $("#import-json");
const importFile = $("#import-file");

const toastEl = $("#toast");
const toastText = $("#toast-text");

/* =========================================================
   Tabs
   ========================================================= */
function setTab(which) {
  tab = which;
  const onLog = which === "log";
  tabLog.classList.toggle("is-on", onLog);
  tabEntries.classList.toggle("is-on", !onLog);
  tabLog.setAttribute("aria-selected", String(onLog));
  tabEntries.setAttribute("aria-selected", String(!onLog));
  panelLog.classList.toggle("is-on", onLog);
  panelEntries.classList.toggle("is-on", !onLog);
  panelLog.hidden = !onLog;
  panelEntries.hidden = onLog;
  if (!onLog) renderEntries();
}
tabLog.addEventListener("click", () => setTab("log"));
tabEntries.addEventListener("click", () => setTab("entries"));

/* =========================================================
   Form
   ========================================================= */
// wire each input to the form state
FIELDS.forEach((k) => {
  const id = "f-" + k;
  const node = document.getElementById(id);
  if (!node) return;
  if (k === "date") node.value = form.date;
  node.addEventListener("input", (e) => {
    form[k] = e.target.value;
    refreshSave();
    refreshEmptyHints();
  });
});

// "fill it out" hints on the required fields, shown once you leave them empty
["project", "contribution"].forEach((k) => {
  const node = document.getElementById("f-" + k);
  const hint = document.getElementById("req-" + k);
  node.addEventListener("blur", () => { hint.hidden = !!form[k].trim(); });
  node.addEventListener("input", () => { if (form[k].trim()) hint.hidden = true; });
});

// goal chips
function renderGoalChips() {
  goalChips.textContent = "";
  GOALS.forEach((g) => {
    const on = form.goal === g.key;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "goal-chip" + (on ? " is-on" : "");
    btn.setAttribute("aria-pressed", String(on));
    if (on) {
      btn.style.borderColor = g.color;
      btn.style.background = g.soft;
    }
    const dot = document.createElement("span");
    dot.className = "gdot";
    dot.style.background = g.color;
    btn.appendChild(dot);
    btn.appendChild(document.createTextNode(g.label));
    btn.addEventListener("click", () => { form.goal = g.key; renderGoalChips(); });
    goalChips.appendChild(btn);
  });
}

// per-section disclosure (Praise / Skills / Training buttons)
const sectionFilled = {
  praise: () => !!(form.praiseWho.trim() || form.praiseQuote.trim()),
  skills: () => !!form.skills.trim(),
  training: () => !!form.training.trim(),
};
function refreshEmptyHints() {
  Object.keys(emptyHints).forEach((k) => {
    emptyHints[k].hidden = !extras[k] || sectionFilled[k]();
  });
}
function setSection(key, open) {
  extras[key] = open;
  addBoxes[key].hidden = !open;
  addBtns[key].hidden = open;
  addBtns[key].setAttribute("aria-expanded", String(open));
  // hide the whole row (and its label) when every section is open
  addRowField.hidden = extras.praise && extras.skills && extras.training;
  refreshEmptyHints();
}
function closeAllSections() {
  Object.keys(extras).forEach((k) => setSection(k, false));
}
Object.keys(addBtns).forEach((k) => {
  addBtns[k].addEventListener("click", () => {
    setSection(k, true);
    const firstInput = addBoxes[k].querySelector("input, textarea");
    if (firstInput) firstInput.focus();
  });
});
document.querySelectorAll(".add-hide").forEach((btn) => {
  btn.addEventListener("click", () => setSection(btn.dataset.close, false));
});

// save enable/disable
function canSave() {
  return !!(form.project.trim() && form.contribution.trim());
}
function refreshSave() {
  const ok = canSave();
  saveBtn.disabled = !ok;
  saveHint.textContent = ok ? "Ctrl / ⌘ + Enter" : "Project + contribution";
}

// Ctrl/Cmd+Enter from within the form
logScroll.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
    e.preventDefault();
    if (canSave()) saveEntry();
  }
});

formEl.addEventListener("submit", (e) => {
  e.preventDefault();
  if (canSave()) saveEntry();
});

async function saveEntry() {
  const entry = { ...form, id: "u" + Date.now() };
  entries = [entry, ...entries];
  await persist(entries);
  form = blankForm();
  filter = "all";
  search = "";
  syncFormInputs();
  closeAllSections();
  refreshSave();
  setTab("entries");
  flash("Logged — nice work");
}

// push state back into DOM inputs after a reset
function syncFormInputs() {
  FIELDS.forEach((k) => {
    const node = document.getElementById("f-" + k);
    if (node) node.value = form[k];
  });
  renderGoalChips();
  if (searchInput) searchInput.value = search;
  document.querySelectorAll(".req-hint").forEach((h) => { h.hidden = true; });
}

/* =========================================================
   Entries
   ========================================================= */
searchInput.addEventListener("input", (e) => { search = e.target.value; renderEntries(); });

function fmtDate(iso) {
  const p = (iso || "").split("-");
  if (p.length !== 3) return iso || "";
  const d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  if (isNaN(d)) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

const has = (v) => !!(v && String(v).trim());

function matchesSearch(en, q) {
  if (!q) return true;
  const hay = [en.project, en.contribution, en.stakeholders, en.notes, en.skills, en.praiseWho, en.praiseQuote, goalMeta(en.goal).label]
    .join(" ").toLowerCase();
  return hay.includes(q);
}
function matchesFilter(en) {
  if (filter === "praise") return has(en.praiseQuote);
  if (filter === "skills") return has(en.skills);
  if (filter === "training") return has(en.training);
  return true;
}

/* small DOM builder */
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function renderFilterChips() {
  const counts = {
    all: entries.length,
    praise: entries.filter((e) => has(e.praiseQuote)).length,
    skills: entries.filter((e) => has(e.skills)).length,
    training: entries.filter((e) => has(e.training)).length,
  };
  filterChips.textContent = "";
  FILTERS.forEach(([key, label]) => {
    const on = filter === key;
    const btn = el("button", "filter-chip" + (on ? " is-on" : ""), label + " ");
    btn.type = "button";
    btn.setAttribute("aria-pressed", String(on));
    btn.appendChild(el("span", "fcount", counts[key]));
    btn.addEventListener("click", () => { filter = key; renderEntries(); });
    filterChips.appendChild(btn);
  });
}

function buildCard(en) {
  const m = goalMeta(en.goal);
  const card = el("article", "card");

  // delete
  const del = el("button", "card-delete", "✕");
  del.type = "button";
  del.setAttribute("aria-label", `Delete entry: ${en.project}`);
  del.addEventListener("click", () => deleteEntry(en.id, en.project));
  card.appendChild(del);

  // top row: date + goal badge
  const top = el("div", "card-top");
  top.appendChild(el("span", "card-date", fmtDate(en.date)));
  const badge = el("span", "goal-badge");
  badge.style.background = m.soft;
  badge.style.color = m.ink;
  const bdot = el("span", "gdot");
  bdot.style.background = m.color;
  badge.appendChild(bdot);
  badge.appendChild(document.createTextNode(m.label));
  top.appendChild(badge);
  card.appendChild(top);

  card.appendChild(el("div", "card-project", en.project));
  if (has(en.contribution)) card.appendChild(el("p", "card-contrib", en.contribution));

  if (has(en.stakeholders)) {
    const w = el("div", "card-with");
    w.appendChild(el("span", "with-key", "With"));
    w.appendChild(document.createTextNode(en.stakeholders));
    card.appendChild(w);
  }

  if (has(en.praiseQuote)) {
    const p = el("div", "praise");
    p.appendChild(el("p", "praise-q", `“${en.praiseQuote}”`));
    p.appendChild(el("div", "praise-who", `— ${en.praiseWho || "Anonymous"}`));
    card.appendChild(p);
  }

  if (has(en.skills) || has(en.training)) {
    const tags = el("div", "tags");
    if (has(en.skills)) {
      const t = el("span", "tag tag-skills");
      t.appendChild(el("span", "tag-key", "SKILLS"));
      t.appendChild(document.createTextNode(en.skills));
      tags.appendChild(t);
    }
    if (has(en.training)) {
      const t = el("span", "tag tag-training");
      t.appendChild(el("span", "tag-key", "TRAINING"));
      t.appendChild(document.createTextNode(en.training));
      tags.appendChild(t);
    }
    card.appendChild(tags);
  }

  if (has(en.notes)) card.appendChild(el("div", "card-notes", en.notes));

  return card;
}

function emptyState(title, body) {
  const wrap = el("div", "empty");
  const ic = el("div", "empty-ic");
  const bars = el("span", "logo-bars");
  bars.innerHTML = "<i></i><i></i><i></i>";
  ic.appendChild(bars);
  wrap.appendChild(ic);
  wrap.appendChild(el("div", "empty-title", title));
  wrap.appendChild(el("div", "empty-body", body));
  return wrap;
}

function renderEntries() {
  tabCount.textContent = entries.length;
  renderFilterChips();

  const q = search.trim().toLowerCase();
  const visible = entries.filter((e) => matchesFilter(e) && matchesSearch(e, q));

  // result summary
  const filterLabel = { all: "entries", praise: "with praise", skills: "with skills", training: "with training" }[filter];
  if (entries.length === 0) resultSummary.textContent = "No entries yet";
  else if (q) resultSummary.textContent = `${visible.length} result${visible.length === 1 ? "" : "s"} for "${search.trim()}"`;
  else resultSummary.textContent = `${visible.length} ${filterLabel}`;

  // export buttons reflect availability
  const none = entries.length === 0;
  exportMdBtn.disabled = none;

  cardsEl.textContent = "";
  if (visible.length === 0) {
    const allEmpty = entries.length === 0;
    cardsEl.appendChild(emptyState(
      allEmpty ? "Your record starts here" : "Nothing matches yet",
      allEmpty
        ? "Log your first win on the Log tab — it only takes a few seconds."
        : (q ? "Try a different search, or clear the filter." : `No entries tagged ${filterLabel.replace("with ", "")} so far.`)
    ));
    return;
  }
  const frag = document.createDocumentFragment();
  visible.forEach((e) => frag.appendChild(buildCard(e)));
  cardsEl.appendChild(frag);
}

async function deleteEntry(id, project) {
  const ok = window.confirm(`Delete this entry?\n\n“${project}”\n\nThis can't be undone.`);
  if (!ok) return;
  entries = entries.filter((e) => e.id !== id);
  await persist(entries);
  renderEntries();
  flash("Entry deleted");
}

/* =========================================================
   Toast
   ========================================================= */
function flash(msg) {
  toastText.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2600);
}

/* =========================================================
   Export / Import
   ========================================================= */
function download(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

exportMdBtn.addEventListener("click", () => {
  if (!entries.length) return;
  download("my-work-log.md", buildMarkdown(entries), "text/markdown");
  flash("Exported my-work-log.md");
});

function buildMarkdown(list) {
  let md = "# My Work Log\n\nExported " +
    new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) +
    " · " + list.length + " entr" + (list.length === 1 ? "y" : "ies") + "\n";

  // group by date, newest first
  const byDate = {};
  list.forEach((e) => { (byDate[e.date] = byDate[e.date] || []).push(e); });
  Object.keys(byDate).sort((a, b) => b.localeCompare(a)).forEach((date) => {
    md += "\n---\n\n## " + fmtDate(date) + "\n";
    byDate[date].forEach((en) => {
      md += "\n### " + (en.project || "(untitled)") + "\n";
      md += "*" + goalMeta(en.goal).label + "*\n\n";
      if (has(en.contribution)) md += "**Contribution.** " + en.contribution + "\n";
      if (has(en.stakeholders)) md += "\n**Stakeholders.** " + en.stakeholders + "\n";
      if (has(en.praiseQuote))  md += '\n> "' + en.praiseQuote + '"\n>\n> — ' + (en.praiseWho || "Anonymous") + "\n";
      if (has(en.skills))       md += "\n**Skills.** " + en.skills + "\n";
      if (has(en.training))     md += "\n**Training.** " + en.training + "\n";
      if (has(en.notes))        md += "\n**Notes.** " + en.notes + "\n";
    });
  });
  return md;
}

exportJsonBtn.addEventListener("click", () => {
  if (!entries.length) { flash("Nothing to back up yet"); return; }
  const payload = { app: "Tally", version: 2, exportedAt: new Date().toISOString(), entries };
  download(`tally-backup-${todayISO()}.json`, JSON.stringify(payload, null, 2), "application/json");
  flash("Exported JSON backup");
});

importBtn.addEventListener("click", () => importFile.click());
importFile.addEventListener("change", () => {
  const file = importFile.files && importFile.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const data = JSON.parse(reader.result);
      const incoming = Array.isArray(data) ? data : data.entries;
      if (!Array.isArray(incoming)) throw new Error("Unrecognized file");
      const ids = new Set(entries.map((e) => e.id));
      let added = 0;
      incoming.forEach((e) => {
        if (e && e.id != null && !ids.has(e.id)) {
          entries.push(normalize(e));
          ids.add(e.id);
          added++;
        }
      });
      entries.sort((a, b) => String(b.id).localeCompare(String(a.id)));
      await persist(entries);
      renderEntries();
      flash(`Imported ${added} new entr${added === 1 ? "y" : "ies"}`);
    } catch (err) {
      flash("Couldn't read that file");
    } finally {
      importFile.value = "";
    }
  };
  reader.readAsText(file);
});

function normalize(e) {
  return {
    id: e.id,
    date: e.date || "",
    project: e.project || "",
    contribution: e.contribution || "",
    stakeholders: e.stakeholders || "",
    goal: goalMeta(e.goal).key,
    notes: e.notes || "",
    skills: e.skills || "",
    // accept both Tally (praiseWho/praiseQuote) and legacy (praiseFrom/praiseWords) shapes
    praiseWho: e.praiseWho || e.praiseFrom || "",
    praiseQuote: e.praiseQuote || e.praiseWords || "",
    training: e.training || "",
  };
}

/* =========================================================
   Init
   ========================================================= */
(async function init() {
  entries = await loadEntries();
  renderGoalChips();
  refreshSave();
  setTab("log");
  renderEntries();
})();
