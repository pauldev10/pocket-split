import assert from "node:assert/strict";
import { summary, budget } from "./calc.js";
const b = (id, rule, value, type = "Spending", group = "Flexible") => ({
  id,
  name: id,
  rule,
  value,
  type,
  group,
});
const m = {
  ym: "x",
  max: 1000000,
  leave: 0,
  actual: null,
  other: 0,
  pg: true,
  rent: 100000,
  buckets: [
    b("dues", "pct", 10, "Spending", "Fixed"),
    b("rent", "none", 0, "Spending", "Fixed"),
    b("books", "pct", 10),
    b("savings", "pct", 20, "Saving", "Fixed"),
    b("travel", "pct", 15),
    b("eat", "fixed", 200000),
  ],
};
let s = summary(m, []);
assert.deepEqual(
  [s.total, s.fixed.plan, s.flex.plan, s.unalloc, s.left],
  [1000000, 400000, 450000, 150000, 1000000],
);
s = summary(m, [
  { ym: "x", dir: "out", amount: 262000, bucket: "eat" },
  { ym: "x", dir: "out", amount: 100, bucket: "savings" },
]);
assert.equal(s.rows[5].actual - s.rows[5].plan, 62000);
assert.equal(s.out - s.spent, 100);
assert.equal(summary({ ...m, actual: 0 }, []).total, 0);
assert.equal(budget(m, b("z", "none", 0)), null);
import { syncIncome, income } from "./calc.js";
const state = {
  months: ["a", "b"].map((ym) => ({ ...m, ym, other: 100 })),
  entries: [],
};
const [a, c] = state.months;
syncIncome(state);
const credit = { dir: "in", ym: "a", field: "other", amount: 500 };
state.entries.push(credit);
syncIncome(state);
assert.equal(a.other, 600);
credit.amount = 300;
syncIncome(state);
assert.equal(a.other, 400);
credit.ym = "b";
syncIncome(state);
assert.deepEqual([a.other, c.other], [100, 400]);
state.entries.push(
  { ...credit, field: "actual", amount: 900 },
  { ...credit, field: "actual", amount: 800 },
);
syncIncome(state);
assert.equal(income(c), 1200);
state.entries.pop();
syncIncome(state);
assert.equal(income(c), 1300);
state.entries = [];
syncIncome(state);
assert.equal(income(c), 1000100);
assert.equal(budget(m, { ...m.buckets[1], archived: true }), null);
console.log("ok");
assert.equal(budget(m, b("example", "none", 0)), null);

const plan = {
  ...m,
  max: 1000000,
  buckets: [
    b("bill", "fixed", 400000, "Spending", "Fixed"),
    { ...b("meals", "fixed", 50000), parent: "spending" },
    { ...b("other", "none", 0), parent: "spending" },
    { ...b("loan", "pct", 15), parent: "debt" },
  ],
  groups: [
    { id: "spending", rule: "rest" },
    { id: "debt", rule: "targets" },
  ],
};
const out = (bucket, amount) => ({ dir: "out", ym: plan.ym, bucket, amount });
const usage = [out("meals", 70000), out("other", 110000)];
assert.equal(summary(plan, usage).pools[0].plan, 450000);
assert.equal(summary(plan, usage).pools[0].used, 180000);
assert.equal(summary(plan, usage).available, 420000);
assert.equal(summary(plan, [...usage, out("bill", 400000)]).available, 420000);
assert.equal(
  summary(plan, [...usage, out("bill", 410000)]).pools[0].used,
  190000,
);
assert.equal(summary(plan, [out("loan", 160000)]).pools[0].used, 10000);
assert.equal(summary(plan, [out(null, 10000)]).pools[0].used, 10000);

const sample = { ...m, includeOther: true, ym: "2027-01" };
const payment = { ym: sample.ym, dir: "out", bucket: "dues", amount: 100000, shortcut: true };
const ledger = { months: [sample], entries: [payment] };
syncIncome(ledger);
assert.equal(summary(sample, ledger.entries).received, 0);
ledger.entries.push({ym:sample.ym, dir:"in", field:"other", amount:50000});
syncIncome(ledger);
const revised = summary(sample, ledger.entries);
assert.equal(revised.received, 50000);
assert.equal(revised.rows[0].plan, 105000);
assert.equal(revised.rows[0].actual, 100000);
assert.equal(revised.pending, 315000);
