const buildCommit = "LOCAL_BUILD";
import {
  syncIncome,
  paise,
  income,
  summary,
  fromV1,
  budget,
  stipend,
} from "./calc.js";
const $ = (s) => document.querySelector(s),
  esc = (s) =>
    String(s ?? "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt()};`);
const inr = (p) =>
  (p < 0 ? "−" : "") +
  "₹" +
  (Math.abs(p) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const local = (d = new Date()) =>
  new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
const db = await new Promise((ok, no) => {
  const r = indexedDB.open("pocket", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("s");
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
const req = (r) =>
  new Promise((ok, no) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
const B = (
  name,
  value,
  rule = "none",
  type = "Spending",
  group = "Flexible",
) => ({
  id: name.toLowerCase().replace(/\W+/g, "-"),
  name,
  value,
  rule,
  type,
  group,
  archived: false,
});
const blank = (y) => ({
  ym: y,
  max: 0,
  actual: null,
  leave: 0,
  other: 0,
  rent: 0,
  pg: false,
  includeOther: true,
  buckets: [],
});
const original = {
  version: 2,
  apps: ["Cash", "Not specified"],
  defaultApp: "Cash",
  months: [],
  entries: [],
  templates: { 2026: blank("2026"), 2027: blank("2027") },
};
const storageKey = "main-blank-v1:" + new URL("./", location.href).pathname;
const previous = await req(db.transaction("s").objectStore("s").get("state"));
let S =
  (await req(db.transaction("s").objectStore("s").get(storageKey))) ||
  structuredClone(original);
S.templates ??= structuredClone(original.templates);
syncIncome(S);
// A future plan can start before the calendar reaches its first month.
function openingMonth(state) {
  const current = local().slice(0, 7);
  const currentPlan = state.months.find(m => m.ym === current);
  const template = planFor(state,current);
  if ((currentPlan ?? template)?.buckets.length || currentPlan?.custom ||
      currentPlan?.recorded || currentPlan?.actual != null || currentPlan?.max ||
      currentPlan?.other || state.entries.some(e => e.ym === current)) return current;
  return Object.keys(state.plans||{}).filter(k=>k>current).sort()[0] ?? state.months.filter(m => m.ym > current && m.buckets.some(b => !b.archived))
    .map(m => m.ym).sort()[0] ?? current;
}
let tab = "quick",
  ym = openingMonth(S),
  amt = "",
  app = S.defaultApp || "Not specified",
  undo;
function month(k = ym) {
  let m = S.months.find((x) => x.ym === k);
  if (!m) {
    m = fresh(k);
    S.months.push(m);
  }
  return m;
}
const save = () => {
  syncIncome(S);
  for (const e of S.entries.filter((e) => e.shortcut)) {
    const mm = month(e.ym),
      b = mm.buckets.find((b) => b.id === e.bucket),
      v = b && budget(mm, b);
    if (v > 0) e.amount = v;
    else e.shortcut = false;
  }
  const tx = db.transaction("s", "readwrite");
  tx.onabort = () =>
    alert("Local storage failed. Export a backup before closing.");
  tx.objectStore("s").put(S, storageKey);
  $("#t").hidden = true;
  draw();
};
const name = (m, id) =>
  m.buckets.find((b) => b.id === id)?.name || "Uncategorised";
function change(msg, fn) {
  undo = JSON.stringify(S);
  fn();
  save();
  $("#t").innerHTML =
    `<span>${esc(msg)}</span><button data-a="undo">Undo</button>`;
  $("#t").hidden = false;
  $("#t")
    .getAnimations()
    .forEach((a) => a.cancel());
  $("#t").animate(
    [
      { opacity: 0, transform: "translateY(8px)" },
      { opacity: 1, transform: "none", offset: 0.09 },
      { opacity: 1, transform: "none", offset: 0.77 },
      { opacity: 0, transform: "translateY(-20px)" },
    ],
    { duration: 2000, fill: "forwards" },
  );
  clearTimeout(change.t);
  change.t = setTimeout(() => ($("#t").hidden = true), 2000);
}
const bar = (r) =>
  r.plan == null
    ? "<small>No budget set</small>"
    : `<div class="r"><small>of ${inr(r.plan)}</small><span class="${r.actual > r.plan ? "over" : ""}">${inr(Math.abs(r.plan - r.actual))} ${r.actual > r.plan ? "over budget" : "left"}</span></div>` +
      (r.plan
        ? `<progress max="${r.plan}" value="${Math.min(r.actual, r.plan)}"></progress><small>${Math.round((r.actual / r.plan) * 100)}% used, ${Math.round(((r.plan - r.actual) / r.plan) * 100)}% left</small>`
        : "");
const row = (l, v) => `<div class="r"><span>${l}</span><b>${v}</b></div>`;
function stamp(value) {
  if (!value) return "Undated";
  const d = new Date(value.length === 10 ? value + "T00:00" : value);
  if (isNaN(d)) return "Undated";
  return (
    d.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }) +
    (value.length === 10
      ? ""
      : " · " +
        d
          .toLocaleTimeString("en-US", {
            hour: "numeric",
            minute: "2-digit",
            hour12: true,
          })
          .toUpperCase())
  );
}
const entry = (m, e) =>
  `<button class="txn" data-a="edit:${esc(e.id)}"><span>${esc(e.dir === "in" ? e.source : name(m, e.bucket))}</span><b class="${e.dir === "in" ? "credit" : ""}">${e.dir === "in" ? "+" : "−"}${inr(e.amount)}</b><small>${e.date ? stamp(e.date) : label(e.ym) + (e.row ? " · Row " + e.row : "")}</small><small>${esc(e.app)}</small>${e.note ? "<small>" + esc(e.note) + "</small>" : ""}</button>`;
const base = (m) => (m.includeOther ? income(m) : stipend(m));
const basis = (m) => (m.includeOther ? "total income" : "salary");
const rentBucket = (b) => /^rent(-|$)/.test(b.id);
function planFor(state,k) {
  const key=Object.keys(state.plans||{}).filter(x=>x<=k).sort().at(-1);
  return state.plans?.[key] ?? state.templates[k<"2027-01"?"2026":"2027"];
}
function planFrom(m) {
  return {...blank(m.ym),max:m.max,pg:m.pg,rent:m.rent,includeOther:m.includeOther,buckets:structuredClone(m.buckets)};
}
function logPlan(action,key=ym) {
  (S.planLog??=[]).push({ym:key,at:local(),action});
}
function planHistory(all=false) {
  const items=(S.planLog||[]).filter(e=>all||e.ym===ym).reverse();
  if(!items.length)return "";
  return `<details id="changes"><summary>Plan changes (${items.length}) ${icon("arrow")}</summary>
  <div class="fields">${items.map(e=>`<div class="changeLine">${esc(e.action)}<small>For ${label(e.ym)} · Logged ${esc(stamp(e.at))}</small></div>`).join("")}</div></details>`;
}
function checkPlans(plans) {
  return Array.isArray(plans) && plans.length>0 && new Set(plans.map(t=>t.ym)).size===plans.length &&
    plans.every(t=>/^\d{4}-(0[1-9]|1[012])$/.test(t.ym) &&
      [t.max,t.rent].every(v=>Number.isSafeInteger(v)&&v>=0) &&
      typeof t.pg==="boolean" && typeof t.includeOther==="boolean" &&
      Array.isArray(t.buckets) && new Set(t.buckets.map(b=>b.id)).size===t.buckets.length &&
      t.buckets.every(b=>typeof b.id==="string" && /^[a-z0-9_-]+$/i.test(b.id) &&
        typeof b.name==="string" && b.name.trim() && ["Fixed","Flexible"].includes(b.group) &&
        ["Spending","Saving"].includes(b.type) && ["none","fixed","pct"].includes(b.rule) &&
        Number.isFinite(b.value) && b.value>=0 && (b.rule!=="pct"||b.value<=100) &&
        (b.rule!=="fixed"||Number.isSafeInteger(b.value))));
}
function importPlans(d) {
  if(d.version!==1 || !checkPlans(d.plans) || !Array.isArray(d.apps) ||
      !d.apps.every(a=>typeof a==="string") || !d.apps.includes(d.defaultApp)) throw Error();
  const plans=d.plans.sort((a,b)=>a.ym.localeCompare(b.ym));
  const start=plans[0].ym;
  const keep=t=>t.ym<start || t.custom || present(t) || t.leave;
  const kept=S.months.filter(t=>t.ym>=start && keep(t));
  const description=plans.map(t=>label(t.ym)+" · "+inr(t.max)+" · "+t.buckets.filter(b=>!b.archived).length+" buckets").join("\n");
  if(!confirm("Replace recurring plans from "+label(start)+"?\n"+description+
    "\nAll payments stay. Months with activity or manual changes keep their budgets ("+kept.length+")."))return;
  change("Plans imported",()=>{
    const clean=!S.entries.length && !S.months.some(m=>m.custom) && S.apps.length<=2;
    S.plans=Object.fromEntries(Object.entries(S.plans||{}).filter(([k])=>k<start));
    for(const t of plans) {
      S.plans[t.ym]=planFrom(t);
      logPlan("Imported recurring plan · "+inr(t.max),t.ym);
    }
    S.months=S.months.filter(keep);
    if(!clean) S.main ??= S.apps[0];
    S.apps=[...new Set([...d.apps,...S.apps])];
    if(clean) app=S.defaultApp=d.defaultApp;
    ym=local().slice(0,7)<start?start:local().slice(0,7);
    tab="home";
    yearStart=ym.slice(0,4)+"-01";
    window.scrollTo(0,0);
  });
}
function addBucket(m,b,repeat) {
  m.custom=true;
  if(!repeat)b.once=true;
  m.buckets.push(b);
  if(!repeat)return;
  const add=t=>{
    if(!t.buckets.some(z=>z.id===b.id||!z.removed && z.name.toLowerCase()===b.name.toLowerCase()))
      t.buckets.push(structuredClone(b));
  };
  S.plans ??= {};
  S.plans[m.ym] ??= fresh(m.ym);
  for(const [k,t] of Object.entries(S.plans))if(k>=m.ym)add(t);
  for(const t of S.months)if(t.ym>m.ym)add(t);
}
function removeBucket(m, item) {
  // Keep a historical category only where an entry still references it.
  const paid = new Set(S.entries.filter(e=>e.dir==="out" && e.bucket===item.id).map(e=>e.ym));
  const without = b => b.id !== item.id;
  S.plans ??= {};
  // Start a new plan here so earlier months still use the original defaults.
  S.plans[m.ym] ??= fresh(m.ym);
  for (const [key,plan] of Object.entries(S.plans)) {
    if (key>=m.ym) plan.buckets=plan.buckets.filter(without);
  }
  for (const t of S.months) {
    if(t.ym<m.ym) continue;
    t.buckets=t.buckets.flatMap(b=>without(b) ? [b] :
      paid.has(t.ym) ? [{...b, archived:true, removed:true}] : []);
  }
  logPlan("Removed "+item.name+" · This and future months");
}
function hiddenBuckets(m){
 const hidden=m.buckets.map((b,i)=>b.archived&&!b.removed?`<button class="budgetLine" data-a="restore:${i}">${esc(b.name)}<b>Restore</b></button><button class="removeBucket" data-a="remove:${i}">Remove ${esc(b.name)}</button>`:"").filter(Boolean);
 return hidden.length?`<details><summary>Skipped this month (${hidden.length}) ${icon("arrow")}</summary><div class="fields">${hidden.join("")}</div></details>`:"";
}
function adjust(m, index) {
  const fresh = index === "new",
    b = fresh ? B("", 0, "none") : m.buckets[index],
    rent = rentBucket(b),
    rule = rent ? "fixed" : b.rule;
  const d = $("#d");
  d.innerHTML = `<div class="r"><b>${fresh ? "New bucket" : "Edit bucket"}</b><button aria-label="Close" data-a="close">${icon("close")}</button></div>
 <label>Bucket name<input id="bn" maxlength="45" value="${esc(b.name)}"></label>
 ${rent ? "<small>Also updates rent in Settings.</small>" : ""}
 <details class="options" ${fresh?"":"open"}><summary>Monthly limit & purpose ${icon("arrow")}</summary><div class="fields">
 <div class="switch" id="rules">${[
   ["none", "No limit"],
   ["fixed", "₹ Limit"],
   ["pct", "% Share"],
 ]
   .filter(([k]) => !rent || k === "fixed")
   .map(
     ([k, l]) =>
       `<button data-a="rule:${k}" class="${rule === k ? "on" : ""}">${l}</button>`,
   )
   .join("")}</div>
 <label id="valLabel"><span></span><input inputmode="decimal" id="bv" value="${fresh ? "" : rent ? m.rent / 100 : rule === "fixed" ? b.value / 100 : b.value}"></label>
 <div class="calcResult" id="result"></div>
 <label>Purpose<select id="purpose">${opts(["Spending", "Saving"], b.type)}</select></label>
 <label style="display:flex;align-items:center;gap:8px"><input style="min-height:18px;width:18px" type="checkbox" id="pin" ${b.group === "Fixed" ? "checked" : ""}> Fixed payment · show first on Home</label></div></details>
 ${fresh ? '<label>Use in<select id="repeat"><option value="future">This and future months</option><option value="once">This month only</option></select></label>' : '<small>Changes apply to '+label(ym)+' only.</small>'}<small id="error" role="alert"></small><button class="primary" data-a="commit:${index}">${fresh ? "Create bucket" : "Save changes"}</button>
 ${fresh ? "" : `<details><summary>Skip this month ${icon("arrow")}</summary><div class="fields hide-action"><p>Remove the budget and shortcut for ${label(ym)}. Past payments stay in Activity.</p><button data-a="hide:${index}">Skip ${label(ym)}</button></div></details><button class="removeBucket" data-a="remove:${index}">Remove bucket</button>`}`;
  if (!d.open) d.showModal();
  d.scrollTop = 0;
  $("#bv").oninput = calcResult;
  calcResult();
}
function calcResult() {
  const m = month(),
    rule = $("#rules .on").dataset.a.split(":")[1],
    value = $("#bv").value.trim(),
    n = Number(value);
  const amount = rule === "pct" ? Math.round((base(m) * n) / 100) : paise(n);
  $("#valLabel").hidden = rule === "none";
  $("#valLabel span").textContent =
    rule === "pct" ? "Percentage of " + basis(m) : "Amount in rupees";
  const valid =
    rule === "none" ||
    (/^\d+(\.\d{0,2})?$/.test(value) &&
      n > 0 &&
      (rule === "pct" || amount > 0) &&
      Number.isSafeInteger(amount) &&
      (rule !== "pct" || n <= 100));
  $("#result").hidden = rule === "none";
  $("#result").textContent =
    rule === "none"
      ? "Track payments without a limit."
      : !valid
        ? rule === "pct"
          ? "Enter a percentage up to 100."
          : "Enter a positive amount."
        : rule === "pct"
          ? n + "% of " + inr(base(m)) + " = " + inr(amount)
          : inr(amount) + " this month";
  $("#pin").closest("label").hidden = rule === "none";
  if (rule === "none") $("#pin").checked = false;
  $("#pin").disabled = rule === "none";
  return valid
    ? { rule, value: rule === "none" ? 0 : rule === "pct" ? n : amount }
    : null;
}
function amountLabel() {
  return "₹" + (amt || 0);
}
function ring(b) {
  const has = b.plan > 0,
    pct = has ? (100 * b.actual) / b.plan : 0,
    over = has && b.actual > b.plan;
  return `<button class="tile ${over ? "excess" : ""}" data-a="bucket:${esc(b.id)}"><span>${esc(b.name)}</span><div class="dial" style="--pct:${Math.min(100, Math.max(0, pct))}%"><div><b>${inr(has ? Math.abs(b.plan - b.actual) : b.actual)}</b><small>${has ? (over ? "Over budget" : pct === 100 ? "Fully used" : "Remaining") : b.type === "Saving" ? "Saved" : "Spent"}</small></div></div><small>${has ? Math.round(pct) + "% used" : b.archived ? "Hidden" : "No budget"}</small></button>`;
}
function splitPanel(m, s) {
  const plan = s.total - s.unalloc;
  return `<section class="splitBox"><div class="r"><b>Monthly plan</b><small>${!plan && !s.total ? "0%" : asPct(plan, s.total)} allocated</small></div>
 <div class="splitTrack"><i style="width:${(100 * s.fixed.plan) / Math.max(1, s.total, plan)}%"></i><i style="width:${(100 * s.flex.plan) / Math.max(1, s.total, plan)}%"></i></div>
 ${detailLine("Group", "Budget", "Used")}${detailLine("Fixed", inr(s.fixed.plan), inr(s.fixed.used))}${detailLine("Flexible", inr(s.flex.plan), inr(s.flex.used))}
 <div class="r ${s.unalloc < 0 ? "over" : ""}"><span>${s.unalloc < 0 ? "Over budget by" : "Unallocated"}</span><b>${inr(Math.abs(s.unalloc))}</b></div></section>`;
}
function breakdown(m, s) {
  return (
    `<h2>Budget by bucket</h2><small>Target is your planned share of income. Actual is the share of money out.</small>` +
    s.rows
      .filter((r) => !r.archived || r.actual)
      .map((r) => {
        const target =
          r.plan != null && (r.rule === "pct" || rentBucket(r)) && s.total
            ? r.plan / s.total
            : null;
        const delta =
          target != null && s.out ? (r.actual / s.out - target) * 100 : null;
        const status =
          r.plan == null
            ? "No budget set"
            : r.actual > r.plan
              ? "Over budget"
              : r.actual
                ? "Within budget"
                : "No activity";
        return `<button class="bucketRow" data-a="bucket:${esc(r.id)}">${row(esc(r.name), r.plan == null ? inr(r.actual) : inr(r.actual) + " / " + inr(r.plan))}<small>${status} · ${r.type}${r.plan != null ? " · " + inr(Math.abs(r.plan - r.actual)) + (r.plan < r.actual ? " over" : " left") : ""}</small><small>Target ${target == null ? "—" : asPct(r.plan, s.total)} · Actual ${asPct(r.actual, s.out)} · Δ ${delta == null ? "—" : (delta > 0 ? "+" : "") + delta.toFixed(1) + " pp"}</small></button>`;
      })
      .join("")
  );
}
function buckets(m, s) {
  const rows = s.rows.filter((b) => !b.archived);
  const group = (title, items) =>
    items.length
      ? `<h2>${title}</h2><div class="tiles">${items.map(ring).join("")}</div>`
      : "";
  const limited=rows.filter(b=>b.plan!=null);
  const loose=s.loose?`<button class="review" data-a="review">${inr(s.loose)} without a bucket · Review</button>`:"";
  const add='<button class="editMain" data-a="adjust:new">+ New bucket</button>';
  if(!rows.length)return `<section class="empty"><h2>${m.buckets.some(b=>!b.removed)?"No active buckets":"Create your first bucket"}</h2><p>Group related payments under a name you choose. A monthly limit is optional.</p>${add}</section>${loose}${hiddenBuckets(m)}`;
  return `${add}${loose}${hiddenBuckets(m)}${limited.length?splitPanel(m,s):""}
  ${group("Fixed",limited.filter(b=>b.group==="Fixed"))}
  ${group("Flexible",limited.filter(b=>b.group!=="Fixed"))}
  ${group(limited.length?"No limit":"My buckets",rows.filter(b=>b.plan==null))}
  `;
}
function decorate(m) {
  const root = $("#v");
  if (tab === "set") {
    const old = root.innerHTML;
    const panels = [
      [
        "salary",
        m.buckets.some(b=>!b.removed && rentBucket(b)) ? "Salary & rent" : "Income",
        inr(stipend(m)),
        "quick",
        "<h2>Income</h2>",
      ],
      ["pay", "Payment apps", app, "savings", "<h2>Payment apps</h2>"],
      [
        "fixed",
        "Monthly payments",
        S.main || S.apps[0],
        "log",
        '<div id="routes">',
      ],
      [
        "backup",
        "Backup & restore",
        "JSON and CSV",
        "export",
        "<h2>Backup</h2>",
      ],
    ];

    root.innerHTML =
      old.slice(0, old.indexOf('<button class="p"')) +
      `<button class="manage" data-a="tab:home">${icon("home")}Manage buckets ${icon("arrow")}</button>` +
      panels
        .map(([id, title, sub, ico, marker], i) => {
          const content = old
            .slice(
              old.indexOf(marker) + marker.length,
              old.indexOf(panels[i + 1]?.[4] || "<h2>Preview</h2>"),
            )
            .replace("<h2>Monthly payments</h2>", "");
          return `<details id="panel-${id}"><summary>${icon(ico)}<span>${title}<small>${esc(sub)}</small></span>${icon("arrow")}</summary><div class="fields">${id === "fixed" ? marker : ""}${content}</div></details>`;
        })
        .join("") +
      (m.buckets.length?`<details><summary>Monthly defaults ${icon("arrow")}</summary><div class="fields">Use this month’s settings for future months, or restore your saved plan.<button data-a="templateSave">Save as default</button> <button data-a="template">Restore defaults</button></div></details>`:"")+
      `<footer>Saved on this device only<span class="commit-id">${buildCommit === "LOCAL_BUILD" ? "Local build" : "Commit " + buildCommit.slice(0, 7)}</span></footer>`;
  }
}
let period = "month",
  filter = "all",
  query = "",
  span = "one",
  yearStart = ym.slice(0, 4) + "-01";
const label = (k) =>
  new Date(k + "-01T12:00:00").toLocaleDateString("en-GB", {
    month: "short",
    year: "numeric",
  });
const asPct = (a, b) =>
  b ? ((100 * a) / b).toFixed(1).replace(/\.0$/, "") + "%" : "—";
const totalOf = (arr, k) => arr.reduce((n, a) => n + a[k], 0);
function fresh(k) {
  return {...structuredClone(planFor(S,k)),ym:k,recorded:false};
}
function present(m) {
  return (
    m.recorded ||
    m.actual != null ||
    m.other !== 0 ||
    S.entries.some((e) => e.ym === m.ym)
  );
}
function missing(e) {
  return (
    e.dir === "out" &&
    !S.months.find((m) => m.ym === e.ym)?.buckets.some((b) => b.id === e.bucket)
  );
}
const segment = (key, items, val) =>
  `<div class="switch">${items.map(([k, title]) => `<button data-a="${key}:${k}" class="${val === k ? "on" : ""}">${title}</button>`).join("")}</div>`;
function activity() {
  return (
    segment(
      "span",
      [
        ["one", "This month"],
        ["all", "All months"],
        ...(span === "annual" ? [["annual", "Plan year"]] : []),
      ],
      span,
    ) +
    `<div class="filters"><input type="search" id="query" placeholder="Search amount, note or app" value="${esc(query)}"><select id="filter" aria-label="Filter activity">${[["all", "All entries"], ["review", "Needs a bucket"], ["out", "Money out"], ["in", "Money in"], ["saved", "Savings"], ...S.apps.map((a) => ["app-" + a, a])].map(([k, l]) => `<option value="${esc(k)}" ${filter === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div><div id="matches">${matches()}</div>`
  );
}
function matches() {
  const list = S.entries
    .filter((e) => {
      const m = month(e.ym),
        b = m.buckets.find((b) => b.id === e.bucket);
      return (
        (span === "all" ||
          (span === "annual"
            ? e.ym >= yearStart &&
              e.ym < String(+yearStart.slice(0, 4) + 1) + yearStart.slice(4)
            : ym === e.ym)) &&
        (filter === "all" ||
          filter === e.dir ||
          (filter === "review" && missing(e)) ||
          (filter === "saved" && b?.type === "Saving") ||
          filter === "app-" + e.app) &&
        [
          b?.name || e.source || "Uncategorised",
          e.note,
          e.app,
          e.amount / 100,
          label(e.ym),
        ]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase())
      );
    })
    .reverse()
    .sort((a, b) => b.ym.localeCompare(a.ym));
  return (
    `<small>${list.length} ${list.length===1?"entry":"entries"} · ${inr(
      totalOf(
        list.filter((e) => e.dir === "out"),
        "amount",
      ),
    )} out</small>` +
    list.map((e) => entry(month(e.ym), e)).join("") +
    (list.length ? "" : "<p>No transactions found.</p>")
  );
}
function detailLine(n, a, b) {
  return `<div class="metric"><span>${esc(n)}</span><b>${a}</b><span>${b}</span></div>`;
}
function rollup(months) {
  const all = months.map((m) => summary(m, S.entries)),
    sum = (k) => totalOf(all, k);
  const s = Object.fromEntries(
    ["total", "spent", "saved", "out", "left", "loose", "unalloc"].map((k) => [
      k,
      sum(k),
    ]),
  );
  const rows = new Map(),
    apps = new Map();
  for (const x of all)
    for (const r of x.rows) {
      const b = rows.get(r.id) || {
        name: r.name,
        plan: 0,
        actual: 0,
        has: false,
      };
      b.plan += r.plan || 0;
      b.actual += r.actual;
      b.has ||= r.plan != null;
      rows.set(r.id, b);
    }
  const es = S.entries.filter(
    (e) => e.dir === "out" && months.some((m) => m.ym === e.ym),
  );
  for (const e of es) apps.set(e.app, (apps.get(e.app) || 0) + e.amount);
  const bs = [...rows.values()]
    .filter((r) => r.plan || r.actual)
    .sort((a, b) => b.actual - a.actual);
  const over = bs
    .filter((b) => b.has && b.actual > b.plan)
    .sort((a, b) => b.actual - b.plan - (a.actual - a.plan));
  const stats = (k, title) =>
    detailLine(
      title,
      inr(
        totalOf(
          all.map((z) => z[k]),
          "plan",
        ),
      ),
      inr(
        totalOf(
          all.map((z) => z[k]),
          "used",
        ),
      ),
    );
  return `<div class="summary"><small>Savings rate · ${months.length} ${months.length === 1 ? "month" : "months"}</small><strong>${asPct(s.saved, s.total)}</strong><div class="stats"><span>Income<b>${inr(s.total)}</b></span><span>Saved<b>${inr(s.saved)}</b></span><span>Left<b>${inr(s.left)}</b></span></div></div>
 ${s.loose ? `<button class="review" data-a="review">${es.filter(missing).length} need a bucket · ${inr(s.loose)} ›</button>` : ""}
 ${over.length ? `<h2>Over budget</h2><div class="c">${over.map((b) => row(esc(b.name), inr(b.actual - b.plan) + " over")).join("")}</div>` : ""}
 <h2>Where it went</h2><div class="c">${row("Spending", inr(s.spent))}${row("Savings", inr(s.saved))}${row("Money out", inr(s.out))}<hr>${detailLine("Group", "Planned", "Actual")}${stats("fixed", "Fixed")}${stats("flex", "Flexible")}</div>
 ${
   period === "month"
     ? ""
     : `<h2>Allocation</h2><small>Target is a share of income. Actual is a share of money out. Δ shows the difference in percentage points.</small>
 <div class="c">${bs
   .map((b) => {
     const delta =
       s.out && s.total && b.has
         ? 100 * (b.actual / s.out - b.plan / s.total)
         : null;
     return `<div class="alloc">${row(esc(b.name), inr(b.actual))}<div class="track"><i style="width:${s.out ? Math.min(100, (100 * b.actual) / s.out) : 0}%"></i></div><small>Target ${b.has ? asPct(b.plan, s.total) : "—"} · Actual ${asPct(b.actual, s.out)} · Δ ${delta == null ? "—" : (delta > 0 ? "+" : "") + delta.toFixed(1) + " pp"}</small></div>`;
   })
   .join("")}${s.loose ? row("Uncategorised", asPct(s.loose, s.out)) : ""}</div>
 `
 }<h2>Payment apps</h2><div class="c">${
   [...apps]
     .sort((a, b) => b[1] - a[1])
     .map(([k, v]) => detailLine(k, inr(v), asPct(v, s.out)))
     .join("") || "No payments yet."
 }</div>
 <details><summary>Check totals ${icon("arrow")}</summary><div class="fields">${months
   .map((m, i) => {
     const z = all[i],
       ok =
         z.out === totalOf(z.rows, "actual") + z.loose &&
         z.total === z.left + z.spent + z.saved;
     return `<p>${label(m.ym)} · ${ok ? "Balanced" : "Check totals"}<small>${m.excel ? (["out", "saved", "left"].every((k) => z[k] === m.excel[k]) ? "Matches Excel totals" : "Changed since Excel import") : "App entries"} · ${inr(z.loose)} uncategorised</small></p>`;
   })
   .join("")}</div></details>`;
}
function trend(months) {
  const data = months.map((m) => m && summary(m, S.entries)),
    max = Math.max(1, ...data.filter(Boolean).flatMap((s) => [s.total, s.out]));
  return `<div class="c chart"><div class="legend"><span>Income</span><span>Spending</span><span>Savings</span></div>${months
    .map((m, i) => {
      const s = data[i];
      return m
        ? `<button data-a="jump:${m.ym}"><span>${label(m.ym)}</span><div><i style="width:${(100 * s.total) / max}%"></i><div><i style="width:${(100 * s.spent) / max}%"></i><i style="width:${(100 * s.saved) / max}%"></i></div></div><b>${inr(s.left)}<small>left</small></b></button>`
        : "";
    })
    .join("")}<small></small></div>`;
}
function insights(m) {
  const all = S.months.filter(present).sort((a, b) => a.ym.localeCompare(b.ym));
  const k = yearStart,
    keys = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(k + "-01T12:00:00");
      d.setMonth(d.getMonth() + i);
      return local(d).slice(0, 7);
    });
  const recorded = all.filter((t) => keys.includes(t.ym)),
    planned = keys.map((k) => {
      const t = S.months.find((m) => m.ym === k);
      return t ?? fresh(k);
    });
  const header = segment(
    "period",
    [
      ["month", "Month"],
      ["history", "History"],
      ["annual", "12-month plan"],
    ],
    period,
  );
  if (period === "month") {
    const z = summary(m, S.entries);
    return (
      header +
      (z.rows.some(b=>b.plan!=null)?splitPanel(m,z):"") +
      (present(m)
        ? rollup([m])
        : "<small>No transactions this month.</small>") +
      (z.rows.length?breakdown(m,z):"")
    );
  }
  if (period === "history")
    return (
      header +
      (all.length
        ? trend(all) + rollup(all)
        : "<p>Your monthly totals will appear here after your first entry.</p>")
    );
  const result = planned.map((t) => summary(t, [])),
    inc = totalOf(result, "total"),
    free = totalOf(result, "unalloc"),
    groups = new Map();
  result.forEach((s) =>
    s.rows.forEach((r) =>
      groups.set(
        r.name,
        (groups.get(r.name) ||
          groups.get(r.name) ||
          0) + (r.plan || 0),
      ),
    ),
  );
  return (
    header +
    `<div class="r">Start month${monthControl(yearStart,"yearStart")}</div><div class="summary"><small>${label(k)} – ${label(keys.at(-1))} · Planned income</small><strong>${inr(inc)}</strong>${row("Allocated", inr(inc - free))}${row(free < 0 ? "Over budget by" : "Unallocated", inr(Math.abs(free)))}</div>
 <p><small>Includes your monthly budget changes.</small></p>
 <div class="c">${[...groups]
   .filter(([, v]) => v)
   .map(([n, v]) => row(esc(n), inr(v)))
   .join("")}</div>
 <details><summary>Monthly plan · tap to edit</summary>${planned.map((t, i) => `<button class="budgetLine" data-a="monthplan:${t.ym}">${label(t.ym)} <b>${inr(result[i].unalloc)} free</b> ›</button>`).join("")}</details>
 <h2>Recorded · ${recorded.length} of 12 months</h2><small>Missing months are excluded from totals.</small>${recorded.length ? trend(recorded) + rollup(recorded) : ""}`
  );
}

function monthControl(value, id = "ym") {
  const picker = `<label class="monthpick"><span aria-hidden="true">${label(value)} ⌄</span><input id="${id}" type="month" value="${value}" aria-label="${id==="ym"?"Month":"Start month"}"></label>`;
  return id!=="ym"?picker:`<div class="monthNav"><button data-a="step:-1" aria-label="Previous month">‹</button>${picker}<button data-a="step:1" aria-label="Next month">›</button></div>`;
}
function draw() {
  document
    .querySelectorAll("nav button")
    .forEach((b) =>
      b.classList.toggle(
        "active",
        b.dataset.a === "tab:" + tab,
      ),
    );
  const m = month(),
    s = summary(m, S.entries);
  const showMonth = !(tab === "insights" && period !== "month" || tab === "log" && span !== "one");
  let h = `<div class="r page"><strong>${{ insights: "Insights", set: "Settings", log: "Activity", home: "Buckets" }[tab]}</strong>${showMonth ? monthControl(ym) : ""}</div>`;
  if (tab === "quick") h = quick(m, s);
  if (tab === "home") h += buckets(m, s) + planHistory();

  if (tab === "log") h += activity() + planHistory(span === "all");
  if (tab === "insights") h += insights(m);
  if (tab === "set")
    h += `<button class="p" data-a="tab:home">Buckets</button><h2>Income</h2>${[
      ["max", "Monthly salary"],
      ["leave", "Leave deduction"],
      ["actual", "Salary received (optional)"],
    ]
      .map(
        ([k, l]) =>
          `<label>${l}<br><input inputmode="decimal" data-m="${k}" value="${m[k] == null ? "" : m[k] / 100}"></label>`,
      )
      .join("")}<small>Pay for this month · ${inr(stipend(m))}</small>
<label>Percentage budgets use<select id="basis"><option value="salary">Salary only</option><option value="all" ${m.includeOther ? "selected" : ""}>Salary + other income</option></select></label>${m.buckets.some(b=>!b.removed && rentBucket(b)) ? `<label><input type="checkbox" data-m="pg" ${m.pg ? "checked" : ""}> PG this month?</label><label>Monthly rent<br><input inputmode="decimal" data-m="rent" value="${m.rent / 100}"></label>` : ""}
<h2>Payment apps</h2><label>Show first <select id="def">${opts(S.apps, app)}</select></label><button data-a="newapp">Add app</button>
<div id="routes">${routes(m)}</div><h2>Backup</h2><label>Import monthly plans<input id="plansFile" type="file" accept=".json,application/json"></label><small>Keeps payments and months you edited.</small>${previous?'<button data-a="previous">Export previous version’s data</button>':""}<button data-a="json">Export backup</button> <button data-a="csv">Download CSV</button><label>Restore from JSON<br><input type="file" id="file" accept=".json"></label>
<h2>Preview</h2>Data is stored on this device.`;
  const expanded = [...document.querySelectorAll("#v details[open]")].map(
    (el) => el.id,
  );
  $("#v").innerHTML = h;
  decorate(m);
  expanded.forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.open = true;
  });
}
const opts = (a, v) =>
  a
    .map((x) => `<option ${x === v ? "selected" : ""}>${esc(x)}</option>`)
    .join("");
const sel = (i, k, v, o) =>
  `<select data-f="${i}:${k}" aria-label="${k}">${o.map(([a, b]) => `<option value="${a}" ${a === v ? "selected" : ""}>${b || a}</option>`).join("")}</select>`;
const open = (h) => {
  $("#d").innerHTML = h + '<button data-a="close">Close</button>';
  $("#d").open || $("#d").showModal();
};
let chosen = "",
  more = false;
const paths = {
  insights: "M3 20H21M5 16V10M12 16V4M19 16V7",
  done: "M5 12L10 17L20 6",
  export: "M12 3V15M7 10L12 15L17 10M4 16V21H20V16",
  erase: "M9 5H21Q22 5 22 6V18Q22 19 21 19H9L2 12ZM12 9L18 15M18 9L12 15",
  "eating-out": "M4 3V9Q7 13 10 9V3M7 3V21M19 21V3Q14 5 15 13H19",
  personal: "M16 7a4 4 0 1 1-8 0a4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0",
  groceries: "M2 5H5L8 16H19L22 8H6M10 20h.5M18 20h.5",
  petrol: "M3 21H15M5 21V3H13V21M5 10H13M13 12Q17 11 17 16T21 16V8L17 4",
  phone: "M6 3H18V21H6ZM11 18H13",
  rent: "M3 10 12 3 21 10V21H15V14H9V21H3Z",

  quick: "M3 10 12 3 21 10V21H15V14H9V21H3Z",
  home: "M3 4H10V11H3ZM14 4H21V11H14ZM3 15H10V21H3ZM14 15H21V21H14Z",
  log: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3V8H8M12 7V12L16 14",
  set: "M3 7H7M11 7H21M3 17H13M17 17H21M11 7a2 2 0 1 0 0 .01M17 17a2 2 0 1 0 0 .01",
  savings: "M3 6H19V20H3ZM3 6L16 2V6M21 11H15V15H21Z",
  plus: "M5 12H19M12 5V19",
  close: "M6 6L18 18M6 18L18 6",
  arrow: "M5 12H19M13 6L19 12L13 18",
};
function icon(k) {
  return `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k] || paths.savings}"/></svg>`;
}
document
  .querySelectorAll("nav button")
  .forEach(
    (b, i) =>
      (b.innerHTML =
        icon(b.dataset.a.split(":")[1]) + (i ? b.textContent : "Home")),
  );
const fixed = (m) =>
  summary(m, S.entries).rows.filter((b) => b.group === "Fixed" && b.plan > 0);
const method = (b) => S.routes?.[b.id] || S.main || S.apps[0];
const used = (b) =>
  S.entries.some((e) => e.ym === ym && e.dir === "out" && e.bucket === b.id);
function routes(m) {
  const select = (id, current, inherit) =>
    `<select data-route="${esc(id)}">${inherit ? '<option value="">Use main app</option>' : ""}${opts(S.apps, current)}</select>`;
  return `<h2>Monthly payments</h2><small>One tap logs the budgeted amount. It changes with your budget. No money moves.</small><label>Main app ${select("_", S.main || S.apps[0])}</label>${fixed(
    m,
  )
    .map(
      (b) =>
        `<label>${esc(b.name)} · ${inr(b.plan)} ${select(b.id, S.routes?.[b.id], true)}</label>`,
    )
    .join("")}`;
}
function homeBuckets(s) {
  const active = s.rows.filter(b => !b.archived);
  const priority = b => b.plan > b.actual ? 0 : b.plan > 0 ? 1 : 2;
  const bills = active.filter(b => b.group === "Fixed")
    .sort((a,b) => priority(a) - priority(b));
  const flexible = active.filter(b => b.group !== "Fixed");
  const bill = b => {
    const due = b.plan - b.actual;
    const fresh = due > 0 && !b.actual;
    const action = fresh ? "fixed" : due > 0 && !conflict(ym,b.id) ? "into" : "bucket";
    const status = fresh ? "Log · " + esc(method(b)) : due > 0 ? "Remaining" :
      !b.plan && !b.actual ? "No amount set" : b.actual > b.plan ? "Logged" : "Paid";
    return `<button class="shortcut ${due > 0 ? "pending" : "settled"}" data-a="${action}:${esc(b.id)}">
      <div class="r">${icon(b.id)}${icon(action === "bucket" ? b.actual && due <= 0 ? "done" : "arrow" : "plus")}</div>
      <span>${esc(b.name)}</span><b>${inr(due > 0 ? due : b.actual)}</b><small>${status}</small></button>`;
  };
  const glance = b => {
    const left = b.plan - b.actual;
    const capped = b.plan != null;
    const caption = capped ? left < 0 ? "over" : "left" : b.type === "Saving" ? "saved" : "spent";
    return `<button class="glance" data-a="into:${esc(b.id)}">
      <span class="r">${esc(b.name)}${icon("plus")}</span>
      <span><b>${inr(capped ? Math.abs(left) : b.actual)}</b> <small>${caption}</small></span>
      ${capped ? `<span class="track"><i style="width:${b.plan ? Math.min(100,100*b.actual/b.plan) : b.actual ? 100 : 0}%;${left < 0 ? "background:#b34c34" : ""}"></i></span>` : ""}
    </button>`;
  };
  return `${bills.length ? `<div class="r heading"><h2>Fixed payments</h2><button data-a="routes">Defaults</button></div>
    <section class="rows bills">${bills.map(bill).join("")}</section>` : ""}
    ${flexible.length ? `<div class="r heading"><h2>Flexible</h2></div>
    <section class="glances">${flexible.map(glance).join("")}</section>` : ""}`;
}
function quick(m, s) {
  const recent = S.entries
    .filter((e) => e.ym === ym)
    .reverse()
    .slice(0, 3);
  return `<header class="r"><strong><i></i>Pocket Split</strong>${monthControl(ym)}</header>
<section class="hero"><button data-a="tab:home" class="balance"><span>${s.total === 0 || s.left < 0 ? "Balance" : m.actual == null ? "Estimated balance" : "Left this month"}</span><strong>${inr(s.left)}</strong></button>
<div class="stats"><span>${m.max === 0 && m.actual == null ? "Income" : m.actual == null ? "Expected pay" : "Salary"}<b>${inr(stipend(m))}</b></span><span>Other income<b>${inr(m.other)}</b></span><span>Money out<b>${inr(s.out)}</b></span></div>
<div class="actions"><button class="primary" data-a="start">+ Add entry</button><button data-a="tab:home">Buckets</button></div></section>
${homeBuckets(s)}
${recent.length ? `<div class="r heading"><h2>Recent activity</h2><button data-a="tab:log">View all</button></div>${recent.map((e) => entry(m, e)).join("")}` : ""}`;
}
let dir = "out",
  stage = "amount";
function start(type = "out", id = "") {
  $("#t").hidden = true;
  dir = type;
  chosen = id;
  amt = "";
  stage = "amount";
  sheet();
}
function outcome(m, out) {
  const amount = paise(amt),
    s = summary(m, S.entries);
  if (!out) {
    if (chosen === "actual")
      return "Salary changes from " + inr(stipend(m)) + " to " + inr(amount);
    return "Other income rises to " + inr(m.other + amount);
  }
  const r = s.rows.find((b) => b.id === chosen);
  if (conflict(ym, chosen))
    return "Already logged. Open the entry to change it.";
  if (r?.plan == null) return "Balance after entry · " + inr(s.left - amount);
  const delta = r.plan - r.actual - amount;
  return delta < 0
    ? inr(-delta) + " over budget"
    : delta === 0
      ? "Uses the rest of this budget"
      : inr(delta) + " left in this bucket";
}
function sheet() {
  const d = $("#d"),
    m = month(),
    out = dir === "out";
  const recent = [
    ...new Set(
      [...S.entries]
        .reverse()
        .filter((e) => e.dir === "out")
        .map((e) => e.bucket),
    ),
  ];
  const list = m.buckets
    .filter((b) => !b.archived)
    .sort(
      (a, b) =>
        (recent.indexOf(a.id) + 1 || 999) - (recent.indexOf(b.id) + 1 || 999),
    );
  const chip = (b) =>
    `<button title="${esc(b.name)}" data-a="pick:${esc(b.id)}">${icon(b.id)}<span>${esc(b.name)}</span></button>`;
  const methods = [...new Set([app, ...S.apps])];
  let body = `<div class="r"><b>${stage === "all" ? "Pick a bucket" : "Add entry"}</b><button aria-label="Close" data-a="close">${icon("close")}</button></div>`;
  if (stage === "all")
    body += `<input type="search" id="search" placeholder="Search buckets"><div class="list">${list.map(chip).join("")}</div><button data-a="pick:">Skip bucket</button> <button data-a="inline">+ New bucket</button> <button data-a="back">Back</button>`;
  else {
    body += `<div class="switch"><button data-a="dir:out" class="${out ? "on" : ""}">Spent</button><button data-a="dir:in" class="${!out ? "on" : ""}">Received</button></div>
 <div class="amountLine"><button id="amount" data-a="amount">${amountLabel()}</button></div>`;
    if (stage === "amount")
      body += `<div class="g keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9, ".", 0, "⌫"].map((k) => `<button data-a="key:${k}" ${k === "⌫" ? 'aria-label="Backspace"' : ""}>${k === "⌫" ? icon("erase") : k}</button>`).join("")}</div>`;
    if (stage === "pay")
      body += `<div class="r"><b>${esc(out ? name(m, chosen) : chosen === "actual" ? "Salary" : "Other income")}</b><button data-a="back">Change</button></div><div class="impact">${outcome(m, out)}</div>${out && conflict(ym, chosen) ? `<button class="primary" data-a="edit:${esc(conflict(ym, chosen).id)}">Edit entry</button>` : `<h3>${out ? "Paid with" : "Received via"}</h3><div class="g pay">${methods.map((a) => `<button data-a="pay:${esc(encodeURIComponent(a))}">${esc(a === "Not specified" ? "Other" : a)}</button>`).join("")}</div>`}`;
    else
      body += out
        ? chosen
          ? `<button class="primary" data-a="pick:${esc(chosen)}">Continue · ${esc(name(m, chosen))}</button>`
          : !list.length ? '<div class="firstSpend"><button class="primary" data-a="pick:">Continue without a bucket</button><button data-a="inline">+ New bucket</button></div>'
          : `<div class="heading r"><h3>What was it for?</h3><button data-a="all">See all ›</button></div><div class="g chips">${list.slice(0, 8).map(chip).join("")}</div>`
        : `<div class="switch"><button data-a="pick:actual">Salary</button><button data-a="pick:other">Other income</button></div><small>Salary replaces ${inr(stipend(m))}. Other income adds to it.</small>`;
  }
  d.innerHTML = body + '<small id="hint" role="status"></small>';
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}
document.addEventListener("input", (ev) => {
  if (ev.target.id === "query") {
    query = ev.target.value;
    $("#matches").innerHTML = matches();
    return;
  }
  if (ev.target.id === "search")
    document
      .querySelectorAll(".list button")
      .forEach(
        (b) =>
          (b.hidden = !b.textContent
            .toLowerCase()
            .includes(ev.target.value.toLowerCase())),
      );
});
function conflict(k, id, except) {
  return S.entries.find(
    (e) =>
      e !== except &&
      e.ym === k &&
      e.dir === "out" &&
      e.bucket === id &&
      (e.shortcut || except?.shortcut),
  );
}
function record(amount, bucket, method, kind, shortcut = false) {
  if (kind === "out" && !shortcut && conflict(ym, bucket)) {
    editor(conflict(ym, bucket));
    $("#d").insertAdjacentHTML(
      "afterbegin",
      "<p>Already recorded by shortcut. Edit that payment here to avoid counting it twice.</p>",
    );
    return;
  }
  const incoming = kind === "in",
    m = month(),
    source = incoming
      ? bucket === "actual"
        ? "Salary"
        : "Other income"
      : name(m, bucket);
  $("#d").close();
  change(
    (incoming ? "Received " : "Logged ") + inr(amount) + " · " + source,
    () =>
      S.entries.push({
        id: Math.random().toString(36).slice(2),
        shortcut,
        ym,
        amount,
        dir: kind,
        app: method,
        note: "",
        date: ym === local().slice(0, 7) ? local() : null,
        ...(incoming ? { field: bucket, source, prev: m.actual } : { bucket }),
      }),
  );
}
function editor(e) {
  const m = month(e.ym);
  open(
    `<label>Amount ₹<br><input id="ea" inputmode="decimal" value="${e.amount / 100}"></label><label>Date and time<br><input id="ed" type="datetime-local" value="${esc(e.date?.length === 10 ? e.date + "T00:00" : e.date || "")}"></label>${e.dir === "out" ? `<label>Bucket<br><select id="eb"><option value="">Uncategorised</option>${m.buckets.filter(b=>!b.removed || b.id===e.bucket).map((b) => `<option value="${esc(b.id)}" ${b.id === e.bucket ? "selected" : ""}>${esc(b.name)}</option>`).join("")}</select></label>` : ""}<label>App used<br><select id="ep">${opts(S.apps, e.app)}</select></label><label>Note<br><input id="en" value="${esc(e.note)}"></label><button class="p" data-a="keep:${esc(e.id)}">Save changes</button> <button data-a="del:${esc(e.id)}">Delete</button> `,
  );
}
function file(n, text, type) {
  const f = new File([text], n, { type });
  if (navigator.canShare?.({ files: [f] }))
    return navigator.share({ files: [f] }).catch(() => {});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(f);
  a.download = n;
  a.click();
}
document.addEventListener("click", (ev) => {
  const el = ev.target.closest("[data-a]");
  if (!el) return;
  const [a, x, y] = el.dataset.a.split(":"),
    m = month(),
    e = S.entries.find((z) => z.id === x);
  if(a==="step"){
    const d=new Date(ym+"-01T12:00:00");
    d.setMonth(d.getMonth()+Number(x));
    ym=local(d).slice(0,7);
    save();
    return;
  }
  if (a === "period" || a === "span") {
    if (a === "period") period = x;
    else span = x;
    draw();
    return;
  }
  if (a === "review") {
    filter = "review";
    query = "";
    span =
      tab === "insights" && period === "annual"
        ? "annual"
        : tab === "insights" && period === "history"
          ? "all"
          : "one";
    tab = "log";
    draw();
    window.scrollTo(0, 0);
    return;
  }
  if (a === "monthplan" || a === "jump") {
    ym = x;
    period = "month";
    tab = a === "jump" ? "insights" : "home";
    draw();
    window.scrollTo(0, 0);
    return;
  }
  if (a === "template") {

    open(
      `<h2>Restore monthly defaults?</h2><p>This resets the selected month’s limits. Income and logged transactions stay unchanged.</p><button data-a="use" class="p">Restore defaults</button>`,
    );
    return;
  }
  if (a === "use") {
    const t = fresh(ym);
    $("#d").close();
    change("Template applied", () => {
      logPlan("Restored monthly defaults");
      for (const b of m.buckets)
        if (
          !t.buckets.some((z) => z.id === b.id) &&
          S.entries.some((e) => e.ym === ym && e.bucket === b.id)
        )
          t.buckets.push(b.removed ? {...b} : { ...b, rule: "none", value: 0, group: "Flexible" });
      Object.assign(m, {
        buckets: t.buckets,
        rent: t.rent,
        pg: t.pg,
        includeOther: t.includeOther,
        custom: true,
      });
    });
    return;
  }
  if (a === "templateSave") {
    const next = new Date(ym+"-01T12:00:00");
    next.setMonth(next.getMonth()+1);
    const start=local(next).slice(0,7);
    const stop=Object.keys(S.plans||{}).sort().find(k=>k>=start);
    if(stop===start) return alert("A different plan starts in "+label(start)+". Edit that month instead.");
    if(confirm("Use this salary and these budgets from "+label(start)+(stop?" until "+label(stop):" onward")+"? Skipped buckets return. Months with entries or edits stay unchanged."))
      change("Defaults saved",()=>{
        const t=planFrom(m);
        t.ym=start;
        const basePlan=planFor(S,ym);
        t.buckets=t.buckets.flatMap(b=>{
          if(b.once || b.removed)return [];
          if(!b.archived)return [b];
          const original=basePlan.buckets.find(x=>x.id===b.id);
          return original?[structuredClone(original)]:[];
        });
        (S.plans??={})[start]=t;
        S.months=S.months.filter(t=>t.ym<start || (stop && t.ym>=stop) || t.custom || present(t) || t.leave);
        logPlan("Saved defaults from "+label(start));
      });
    return;
  }
  if (a === "tab") {
    if (x === "log") {
      span = "one";
      filter = "all";
      query = "";
    }
    tab = x;
    amt = chosen = "";
    more = false;
    draw();
    window.scrollTo(0, 0);
  }
  if (a === "pickMonth") return;
  if (a === "close") $("#d").close();

  if (a === "routes") {
    tab = "set";
    draw();
    $("#panel-fixed").open = true;
    $("#panel-fixed").scrollIntoView();
    return;
  }
  if (a === "fixed") {
    const b = fixed(m).find((b) => b.id === x);
    if (b && !used(b)) record(b.plan, x, method(b), "out", true);
    return;
  }
  if (a === "start" || a === "into" || a === "income")
    return start(a === "income" ? "in" : "out", a === "into" ? x : "");
  if (a === "dir") {
    if (dir !== x) {
      dir = x;
      chosen = "";
      stage = "amount";
      sheet();
    }
    return;
  }
  if (a === "amount" || a === "back") {
    stage = "amount";
    chosen = "";
    sheet();
    return;
  }
  if(a==="inline"){adjust(m,"new");$("#bn").dataset.entry="yes";return}
  if (a === "adjust") {
    adjust(m, x);
    return;
  }
  if (a === "rule") {
    const old = $("#rules .on");
    if (el === old) return;
    old.classList.remove("on");
    el.classList.add("on");
    $("#bv").value = "";
    calcResult();
    if (x !== "none") $("#bv").focus();
    return;
  }
  if (a === "commit") {
    const n = $("#bn").value.trim(),
      cfg = calcResult();
    if (
      !n ||
      !cfg ||
      m.buckets.some(
        (b, i) => !b.removed && String(i) !== x && b.name.toLowerCase() === n.toLowerCase(),
      )
    ) {
      $("#error").textContent = "Choose a different name or check your limit.";
      return;
    }
    const b =
      x === "new"
        ? { ...B(n, 0), id: Math.random().toString(36).slice(2) }
        : m.buckets[x];
    const before = x==="new" ? "" : b.name+" · "+(budget(m,b)==null?"No limit":inr(budget(m,b)));
    Object.assign(b, cfg, {
      name: n,
      type: $("#purpose").value,
      group: cfg.rule !== "none" && $("#pin").checked ? "Fixed" : "Flexible",
    });
    if (rentBucket(b)) {
      m.pg = true;
      m.rent = cfg.value;
    }
    m.custom = true;
    const repeat=x==="new" && $("#repeat").value==="future";
    if(x==="new")addBucket(m,b,repeat);
    const ruleText=cfg.rule==="pct"?cfg.value+"%":cfg.rule==="fixed"?inr(cfg.value):"No limit";
    logPlan((before?"Edited "+before+" → ":"Added ")+b.name+" · "+ruleText+(repeat?" · Recurring":" · This month only"));
    if($("#bn").dataset.entry){save();chosen=b.id;stage=paise(amt)>0?"pay":"amount";sheet();return}
    $("#d").close();
    save();
    return;
  }
  if (a==="remove" || a==="confirmRemove") {
    const item=m.buckets[x];
    if(!item || item.removed)return;
    if(a==="remove"){
      open(`<h2>Remove ${esc(item.name)}?</h2>
        <p>This removes the bucket and its budget from ${label(ym)} onward. Earlier months and recorded payments stay in place.</p>
        <button class="removeBucket confirmRemove" data-a="confirmRemove:${x}">Remove bucket</button>`);
      $("#d").scrollTop=0;
      $("#d [data-a=close]").textContent="Cancel";
      $("#d [data-a=close]").focus();
      return;
    }
    $("#d").close();
    tab="home";
    change("Bucket removed",()=>removeBucket(m,item));
    return;
  }
  if (a === "hide" || a === "restore") {
    if (a === "hide") tab = "home";
    change(a === "hide" ? "Skipped this month" : "Bucket restored", () => {
      m.custom = true;
      const item=m.buckets[x];
      const limit=budget(m,{...item,archived:false});
      logPlan((a==="hide"?"Skipped ":"Restored ")+item.name+" · "+(limit==null?"No limit":inr(limit)));
      item.archived = a === "hide";
    });
    $("#d").close();
    return;
  }
  if (a === "key") {
    const n = x === "⌫" ? amt.slice(0, -1) : amt + x;
    if (/^\d{0,7}(\.\d{0,2})?$/.test(n)) amt = n === "." ? "0." : n;
    $("#amount").textContent = amountLabel();
    $("#hint").textContent = "";
    return;
  }
  if (a === "all") {
    stage = "all";
    sheet();
    return;
  }
  if (a === "pick") {
    if (!(paise(amt) > 0)) {
      stage = "amount";
      chosen = dir === "out" ? x : "";
      sheet();
      $("#hint").textContent = "Enter an amount first";
      return;
    }
    chosen = x;
    stage = "pay";
    sheet();
    return;
  }
  if (a === "pay" && stage === "pay") {
    stage = "amount";
    record(paise(amt), chosen || null, decodeURIComponent(x), dir);
    return;
  }
  if (a === "bucket")
    open(
      `<h2>${esc(name(m, x))}</h2>${m.buckets.find(b=>b.id===x)?.removed ? "<small>Removed bucket</small>" : `<div class="r"><button data-a="adjust:${m.buckets.findIndex(b=>b.id===x)}">Edit bucket</button><button class="removeBucket" data-a="remove:${m.buckets.findIndex(b=>b.id===x)}">Remove</button></div>`}${
        S.entries
          .filter((z) => z.ym === ym && z.bucket === x)
          .map((z) => entry(m, z))
          .join("") || "<p>No transactions yet.</p>"
      }${!m.buckets.find((b) => b.id === x)?.archived ? '<button class="p" data-a="into:' + esc(x) + '">Add to this bucket</button>' : ""} `,
    );
  if (a === "edit") editor(e);
  if (a === "keep") {
    const v = paise($("#ea").value),
      d = $("#ed").value;
    if (!Number.isSafeInteger(v) || v <= 0)
      return alert("Enter a positive amount.");
    if (
      e.dir === "out" &&
      conflict(d ? d.slice(0, 7) : e.ym, $("#eb").value || null, e)
    ) {
      alert(
        "A shortcut and a manual entry cannot both be used for this bucket.",
      );
      return;
    }
    change("Changes saved", () => {
      if (
        e.shortcut &&
        ($("#eb").value !== e.bucket ||
          v !== e.amount ||
          (d && d.slice(0, 7) !== e.ym))
      )
        e.shortcut = false;
      Object.assign(e, {
        amount: v,
        date: d || null,
        ym: d ? d.slice(0, 7) : e.ym,
        app: $("#ep").value,
        note: $("#en").value,
      });
      if ($("#eb")) e.bucket = $("#eb").value || null;
      month(e.ym);
    });
    $("#d").close();
  }
  if (a === "del") {
    change("Transaction deleted", () => {
      S.entries = S.entries.filter((z) => z !== e);
    });
    $("#d").close();
  }
  if (a === "undo") {
    S = JSON.parse(undo);
    $("#t").hidden = true;
    save();
  }
  if (a === "newapp") {
    const n = prompt("App name");
    if (n && !S.apps.includes(n)) {
      S.apps.push(n);
      save();
    }
  }
  if(a==="previous" && previous) return file("previous-budget.json",JSON.stringify(previous),"application/json");
  if (a === "json")
    file("pocket-split-backup.json", JSON.stringify(S), "application/json");
  if (a === "csv")
    file(
      "pocket-split.csv",
      [
        [
          "Month",
          "Date",
          "Direction",
          "Amount",
          "Bucket or source",
          "Type",
          "App used",
          "Note",
        ],
        ...S.entries.map((z) => {
          const b = month(z.ym).buckets.find((q) => q.id === z.bucket);
          return [
            z.ym,
            z.date,
            z.dir,
            z.amount / 100,
            z.dir === "in" ? z.source : name(month(z.ym), z.bucket),
            b?.type,
            z.app,
            z.note,
          ];
        }),
      ]
        .map((r) =>
          r
            .map(
              (c) =>
                `"${String(c ?? "")
                  .replace(/^[=+@-]/, "'$&")
                  .replace(/"/g, '""')}"`,
            )
            .join(","),
        )
        .join("\n"),
      "text/csv",
    );
});
document.addEventListener("change", async (ev) => {
  const t = ev.target,
    m = month();
  if (t.id === "filter") {
    filter = t.value;
    $("#matches").innerHTML = matches();
    return;
  }
  if (t.id === "yearStart" && t.value) {
    yearStart = t.value;
    draw();
    return;
  }
  if (t.dataset.m || t.id === "basis") m.custom = true;
  if (t.id === "basis") {
    logPlan("Percentage basis · "+(t.value==="all"?"Total income":"Salary"));
    m.includeOther = t.value === "all";
    save();
    return;
  }
  if (t.dataset.route) {
    if (t.dataset.route === "_") S.main = t.value;
    else (S.routes ??= {})[t.dataset.route] = t.value;
    save();
    return;
  }
  if (t.id === "ym" && t.value) {
    ym = t.value;
    save();
  }
  if (t.id === "app") app = t.value;
  if (t.id === "def") {
    app = S.defaultApp = t.value;
    save();
  }
  if (t.dataset.m) {
    const k = t.dataset.m;
    if (
      k !== "pg" &&
      (!Number.isSafeInteger(paise(t.value)) || paise(t.value) < 0)
    ) {
      draw();
      return;
    }
    if (k === "actual") {
      const latest = S.entries
        .filter((e) => e.ym === ym && e.field === "actual")
        .at(-1);
      const value = t.value.trim() === "" ? null : paise(t.value);
      if (latest) {
        if (value === null) {
          alert("Delete the salary entry in Activity first.");
          draw();
          return;
        }
        latest.amount = value;
      } else m.baseActual = value;
    }
    logPlan(({max:"Monthly salary",actual:"Salary received",rent:"Rent",leave:"Leave deduction",pg:"PG"})[k]+" · "+(k==="pg"?(t.checked?"On":"Off"):t.value===""?"Reset":inr(paise(t.value))));
    m[k] =
      k === "pg"
        ? t.checked
        : k === "actual" && t.value === ""
          ? null
          : paise(t.value) || 0;
    save();
  }
  if (["file","plansFile"].includes(t.id) && t.files[0])
    try {
      let d = JSON.parse(await t.files[0].text());
      t.value="";
      if (d.format==="pocket-split-plans") return importPlans(d);
      if(t.id==="plansFile")return alert("Choose a monthly plan file. For a full backup, use Restore from JSON.");
      if (d.version === 1) d = fromV1(d);
      if(d.plans && Object.keys(d.plans).length && (!checkPlans(Object.values(d.plans)) || Object.entries(d.plans).some(([k,t])=>k!==t.ym)))throw 0;
      if(d.planLog && (!Array.isArray(d.planLog)||d.planLog.some(e=>typeof e.action!=="string"||typeof e.at!=="string"||typeof e.ym!=="string")))throw 0;
      if (d.months) d.months.forEach((m) => (m.includeOther ??= true));
      if (
        d.version !== 2 ||
        !Array.isArray(d.months) ||
        !Array.isArray(d.entries) ||
        !d.months.length ||
        !Array.isArray(d.apps) ||
        !d.apps.every((a) => typeof a === "string") ||
        !d.months.every(
          (m) =>
            /^\d{4}-\d{2}$/.test(m.ym) &&
            Array.isArray(m.buckets) &&
            m.buckets.every(
              (b) => typeof b.name === "string" && typeof b.id === "string",
            ) &&
            [m.max, m.leave, m.other, m.rent].every(Number.isSafeInteger),
        ) ||
        !d.entries.every(
          (e) =>
            Number.isSafeInteger(e.amount) &&
            ["in", "out"].includes(e.dir) &&
            d.months.some((m) => m.ym === e.ym),
        )
      )
        throw 0;
      if (
        confirm(
          `Replace ${S.entries.length} transactions with ${d.entries.length} across ${d.months.length} months?`,
        )
      ) {
        if (
          new Set(d.months.map((m) => m.ym)).size !== d.months.length ||
          new Set(d.entries.map((e) => e.id)).size !== d.entries.length
        )
          throw 0;
        d.templates ??= structuredClone(original.templates);
        if (
          !["2026", "2027"].every((k) => Array.isArray(d.templates[k]?.buckets))
        )
          throw 0;
        syncIncome(d);
        S = d;
        ym = openingMonth(S);
        yearStart = ym.slice(0, 4) + "-01";
        tab = "quick";
        window.scrollTo(0, 0);
        undo = null;
        app = S.defaultApp || "Not specified";
        save();
      }
    } catch {
      alert("That file is not a valid backup. Nothing was changed.");
    }
});
let calendarMonth=local().slice(0,7);
document.addEventListener("visibilitychange", () => {
  const now=local().slice(0,7);
  if (!document.hidden && now!==calendarMonth) {
    if(ym===calendarMonth && !$("#d").open) { ym=now;yearStart=ym.slice(0,4)+"-01"; }
    calendarMonth=now;
    chosen = "";
    draw();
  }
});

draw();
navigator.serviceWorker?.register("./sw.js");
navigator.storage?.persist?.().catch(() => {});

// Safari can ignore viewport scale limits. Leave single-finger scrolling alone.
const preventScale = (event) => {
  if (event.cancelable) event.preventDefault();
};
for (const gesture of ["gesturestart", "gesturechange"]) {
  document.addEventListener(gesture, preventScale, { passive: false, capture: true });
}
