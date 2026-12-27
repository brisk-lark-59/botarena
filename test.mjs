// Headless tests for the BotArena engine. Run: node test.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const E = require("./game/engine.js");

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log("ok   " + name); }
  else { failed++; console.log("FAIL " + name); }
}
const byId = (id) => E.botById(id);

// determinism
const d1 = E.runDuel(byId("taktik-v2"), byId("zufall-fix"), "arena-1");
const d2 = E.runDuel(byId("taktik-v2"), byId("zufall-fix"), "arena-1");
check("same seed + bots = identical log", JSON.stringify(d1) === JSON.stringify(d2));
check("same seed = same hash", d1.hash === d2.hash && d1.hash.length === 10);
const d3 = E.runDuel(byId("taktik-v2"), byId("zufall-fix"), "arena-2");
check("different seed = different hash", d3.hash !== d1.hash);
check("hash recomputes from log", E.duelHash(d1) === d1.hash);

// structure: 30 orders, played twice, seats swapped, same order sequence
check("30 orders", d1.orders.length === 30);
check("orders size 1-5, ceiling 8-28", d1.orders.every(o => o.size >= 1 && o.size <= 5 && o.ceiling >= 8 && o.ceiling <= 28));
check("two legs of 30 rounds", d1.legs.length === 2 && d1.legs.every(l => l.rounds.length === 30));
check("seats swapped in leg 2", d1.legs[0].seats[0] === d1.bots[0] && d1.legs[1].seats[0] === d1.bots[1]);
check("same order sequence both legs", d1.legs[0].rounds.every((r, i) =>
  r.size === d1.legs[1].rounds[i].size && r.ceiling === d1.legs[1].rounds[i].ceiling));

// rules on every round of every pairing
let rulesOk = true, capacityOk = true, scoreOk = true;
for (const a of E.BOTS) for (const b of E.BOTS) {
  if (a.id === b.id) continue;
  const log = E.runDuel(a, b, "rules-" + a.id + "-" + b.id);
  for (const leg of log.legs) {
    const cap = { [a.id]: 24, [b.id]: 24 }, score = { [a.id]: 0, [b.id]: 0 };
    for (const r of leg.rounds) {
      for (const id of [a.id, b.id]) {
        const v = E.bidValidity(r.bids[id], r, cap[id]);
        if (v.valid !== r.valid[id]) rulesOk = false;
      }
      const va = r.valid[leg.seats[0]], vb = r.valid[leg.seats[1]];
      let expect = null;
      if (va && vb) expect = r.bids[leg.seats[0]] <= r.bids[leg.seats[1]] ? leg.seats[0] : leg.seats[1];
      else if (va) expect = leg.seats[0];
      else if (vb) expect = leg.seats[1];
      if (expect !== r.winner) rulesOk = false; // lowest valid bid, tie = seat priority
      if (r.winner) {
        if (r.profit !== r.bids[r.winner] - 3 * r.size) scoreOk = false;
        cap[r.winner] -= r.size; score[r.winner] += r.profit;
        if (cap[r.winner] < 0) capacityOk = false;
      }
      if (r.capacityAfter[a.id] !== cap[a.id] || r.capacityAfter[b.id] !== cap[b.id]) capacityOk = false;
      if (r.scoreAfter[a.id] !== score[a.id] || r.scoreAfter[b.id] !== score[b.id]) scoreOk = false;
    }
    if (leg.score[a.id] !== score[a.id] || leg.score[b.id] !== score[b.id]) scoreOk = false;
  }
  if (log.totals[a.id] !== log.legs[0].score[a.id] + log.legs[1].score[a.id]) scoreOk = false;
  const expectWinner = log.totals[a.id] === log.totals[b.id] ? null
    : log.totals[a.id] > log.totals[b.id] ? a.id : b.id;
  if (log.winner !== expectWinner) scoreOk = false;
}
check("bid validity + lowest-bid/tie rules hold in all pairings", rulesOk);
check("capacity spent correctly, never negative, resets per leg", capacityOk);
check("profit = bid - 3*size, totals and winner correct", scoreOk);

// bid validity edge cases
const ord = { size: 2, ceiling: 20, cost: 6 };
check("bid == cost invalid", !E.bidValidity(6, ord, 24).valid);
check("bid == ceiling valid", E.bidValidity(20, ord, 24).valid);
check("bid > ceiling invalid", !E.bidValidity(21, ord, 24).valid);
check("insufficient capacity invalid", !E.bidValidity(10, ord, 1).valid);
check("pass invalid (no win)", !E.bidValidity(null, ord, 24).valid);
check("non-integer invalid", !E.bidValidity(10.5, ord, 24).valid);

// bots: at least 4, deterministic, Zufall-fix seeded
check("at least 4 built-in bots", E.BOTS.length >= 4);
check("two Taktik versions exist", !!byId("taktik-v1") && !!byId("taktik-v2"));

// leaderboard totals
const league = E.runLeaderboard(E.BOTS, "league-1");
const n = E.BOTS.length;
check("leaderboard duels = ordered pairs", league.duels.length === n * (n - 1));
check("each bot plays 2*(n-1) duels", league.rows.every(r => r.duels === 2 * (n - 1)));
check("W+D+L = duels per bot", league.rows.every(r => r.w + r.d + r.l === r.duels));
check("league points = 3W + D", league.rows.every(r => r.points === 3 * r.w + r.d));
const totalW = league.rows.reduce((s, r) => s + r.w, 0);
const totalL = league.rows.reduce((s, r) => s + r.l, 0);
const totalD = league.rows.reduce((s, r) => s + r.d, 0);
check("total wins = total losses, draws even", totalW === totalL && totalD % 2 === 0);
check("leaderboard deterministic", JSON.stringify(E.runLeaderboard(E.BOTS, "league-1").rows) === JSON.stringify(league.rows));

// version comparison
const cmp = E.compareVersions(byId("taktik-v1"), byId("taktik-v2"),
  [byId("sprint"), byId("marge"), byId("zufall-fix")], "cmp-1", 10);
check("comparison covers 3 opponents", cmp.perOpponent.length === 3);
check("comparison delta = totalY - totalX", cmp.delta === cmp.totalY - cmp.totalX);
check("comparison finds changed orders", cmp.changedOrders.length > 0);
check("comparison deterministic",
  E.compareVersions(byId("taktik-v1"), byId("taktik-v2"),
    [byId("sprint"), byId("marge"), byId("zufall-fix")], "cmp-1", 10).delta === cmp.delta);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
