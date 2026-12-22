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
  return {
    rows,
    total,
    out,
    saved,
    spent: out - saved,
    left: total - out,
    unalloc: total - rows.reduce((t, r) => t + (r.plan || 0), 0),
    loose,
    fixed: group("Fixed"),
    flex: group("Flexible"),
  };
}
function fromV1(d) {
  const id = (n) => (n == null ? null : n.toLowerCase().replace(/\W+/g, "-"));
  return {
    version: 2,
    defaultApp: "super.money · SBI",
    apps: [
      "GPay · HDFC",
      "super.money · SBI",
      "Cash",
      "PhonePe",
      "Slice",
      "Not specified",
    ],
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
        group: /^(church|rent|long-term)/i.test(b.name) ? "Fixed" : "Flexible",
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
