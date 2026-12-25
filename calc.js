const paise = (r) => Math.round(Number(r || 0) * 100);
const stipend = (m) => m.actual ?? Math.max(0, m.max - m.leave);
const income = (m) => stipend(m) + m.other;
// percentage budgets round to the nearest paisa, half up
const budget = (m, b) =>
  b.archived
    ? null
    : /^rent(-|$)/i.test(b.id)
      ? m.pg
        ? m.rent
        : 0
      : b.rule === "pct"
        ? Math.round(
            ((m.includeOther ? income(m) : stipend(m)) * b.value) / 100,
          )
        : b.rule === "fixed"
          ? b.value
          : null;
function summary(m, entries) {
  const es = entries.filter((e) => e.ym === m.ym && e.dir === "out"),
    sum = (a) => a.reduce((t, e) => t + e.amount, 0);
  const rows = m.buckets.map((b) => ({
    ...b,
    plan: budget(m, b),
    actual: sum(es.filter((e) => e.bucket === b.id)),
  }));
  const total = income(m),
    out = sum(es),
    saved = rows
      .filter((r) => r.type === "Saving")
      .reduce((t, r) => t + r.actual, 0);
  const loose = sum(es.filter((e) => !rows.some((r) => r.id === e.bucket)));
  const group = (g) => {
    const r = rows.filter((x) => x.group === g),
      p = r.reduce((t, x) => t + (x.plan || 0), 0),
      a = r.reduce((t, x) => t + x.actual, 0) + (g === "Flexible" ? loose : 0);
    return { plan: p, used: a, left: p - a };
  };
  const fixed = group("Fixed"),
    flex = group("Flexible");
  const pending = rows.reduce(
    (n, b) =>
      n + (b.group === "Fixed" ? Math.max(0, (b.plan || 0) - b.actual) : 0),
    0,
  );
  const available = total - out - pending;
  const pools = (m.groups || []).map((g) => {
    const children = rows.filter(
      (b) => b.group !== "Fixed" && b.parent === g.id,
    );
    const plan =
      g.rule === "fixed"
        ? g.value
        : g.rule === "pct"
          ? Math.round((total * g.value) / 100)
          : g.rule === "rest"
            ? 0
            : children.reduce((n, b) => n + (b.plan || 0), 0);
    return { ...g, plan, used: children.reduce((n, b) => n + b.actual, 0) };
  });
  const solo = rows.filter(
    (b) => b.group !== "Fixed" && !pools.some((g) => b.parent === g.id),
  );
  const soloPlan = solo.reduce((n, b) => n + (b.plan || 0), 0);
  let allocated = soloPlan + pools.reduce((n, g) => n + g.plan, 0);
  const rest = pools.find((g) => g.rule === "rest");
  if (rest) {
    rest.plan = Math.max(0, total - fixed.plan - allocated);
    allocated += rest.plan;
    rest.used +=
      loose +
      solo.reduce((n, b) => n + Math.max(0, b.actual - (b.plan || 0)), 0) +
      pools
        .filter((g) => g !== rest)
        .reduce((n, g) => n + Math.max(0, g.used - g.plan), 0) +
      fixed.used +
      pending -
      fixed.plan;
  }
  flex.plan = allocated;
  flex.left = allocated - flex.used;
  return {
    pools,
    available,
    pending,
    rows,
    total,
    received: (m.actual ?? 0) + m.other,
    out,
    saved,
    spent: out - saved,
    left: total - out,
    unalloc: total - fixed.plan - allocated,
    loose,
    fixed,
    flex,
  };
}
function fromV1(d) {
  const id = (n) => (n == null ? null : n.toLowerCase().replace(/\W+/g, "-"));
  return {
    version: 2,
    defaultApp: "Cash",
    apps: ["Cash", "Not specified"],
    months: d.months.map((m) => ({
      ym: m.ym,
      max: paise(m.maxStipend),
      leave: paise(m.leaveDeduction),
      actual: m.actualStipend == null ? null : paise(m.actualStipend),
      other: paise(m.otherIncome),
      pg: m.pg,
      rent: paise(m.rentAmount),
      buckets: m.buckets.map((b) => ({
        id: id(b.name),
        name: b.name,
        rule: b.pct ? "pct" : "none",
        value: +(b.pct * 100).toFixed(4),
        type: b.type,
        group: /^(rent)/i.test(b.name) ? "Fixed" : "Flexible",
        archived: false,
      })),
    })),
    entries: d.entries.map((e) => ({
      id: e.id,
      ym: e.ym,
      dir: "out",
      amount: paise(e.amount),
      bucket: id(e.bucket),
      date: e.date,
      note: e.note || "",
      app: "Not specified",
    })),
  };
}

// Keep imported income separate from the editable Activity records.
function syncIncome(state) {
  for (const m of state.months) {
    const records = state.entries.filter(
      (e) => e.ym === m.ym && e.dir === "in",
    );
    const stipends = records.filter((e) => e.field === "actual");
    const other = records
      .filter((e) => e.field === "other")
      .reduce((n, e) => n + e.amount, 0);
    if (!Object.hasOwn(m, "baseActual"))
      m.baseActual = stipends.length ? (stipends[0].prev ?? null) : m.actual;
    if (!Object.hasOwn(m, "baseOther"))
      m.baseOther = Math.max(0, m.other - other);
    m.actual = stipends.at(-1)?.amount ?? m.baseActual;
    m.other = m.baseOther + other;
  }
}

export { paise, stipend, income, budget, summary, fromV1, syncIncome };
