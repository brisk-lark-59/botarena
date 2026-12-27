/* BotArena engine — deterministic duel logic.
   No Date, no Math.random: every random draw comes from a seeded RNG.
   Works in the browser (window.BotArena) and in Node (module.exports). */
(function (global) {
  "use strict";

  var ORDERS_PER_LEG = 30;
  var START_CAPACITY = 24;
  var COST_PER_UNIT = 3;

  /* ---------- seeded RNG (mulberry32 over a string/number seed) ---------- */
  function hashSeed(seed) {
    var s = String(seed);
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function makeRng(seed) {
    var a = hashSeed(seed) || 1;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shortHash(text) {
    var h1 = 0xdeadbeef ^ 0, h2 = 0x41c6ce57 ^ 0;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    var n = 4294967296 * (2097151 & h2) + (h1 >>> 0);
    return n.toString(16).padStart(12, "0").slice(0, 10);
  }

  /* ---------- orders ---------- */
  function generateOrders(seed) {
    var rng = makeRng("orders:" + seed);
    var orders = [];
    for (var i = 0; i < ORDERS_PER_LEG; i++) {
      orders.push({
        index: i,
        size: 1 + Math.floor(rng() * 5),          // 1..5 capacity
        ceiling: 8 + Math.floor(rng() * 21)       // 8..28 points
      });
    }
    return orders;
  }

  /* ---------- bots ----------
     Bot interface: bid(state) -> integer bid, or null / "pass" to pass.
     state = {
       order: { index, size, ceiling, cost },  // cost = 3 * size
       ownCapacity, ordersLeft (incl. current), leg (0|1), seat (0|1),
       ownScore, history: [past rounds of this leg], rng: seeded () => [0,1)
     }
     A bid is valid only if cost < bid <= ceiling and size <= ownCapacity. */
  function clampBid(state, bid) {
    if (bid === null || bid === undefined || bid === "pass") return null;
    bid = Math.round(bid);
    if (bid <= state.order.cost || bid > state.order.ceiling) return null;
    if (state.order.size > state.ownCapacity) return null;
    return bid;
  }
  function marginRoom(state) { return state.order.ceiling - state.order.cost; }

  var BOTS = [
    {
      id: "sprint", name: "Sprint", version: "1.0",
      blurb: "Bids the minimum valid price (cost + 1) on everything it can carry. Pure volume.",
      bid: function (s) { return clampBid(s, s.order.cost + 1); }
    },
    {
      id: "marge", name: "Marge", version: "1.0",
      blurb: "Holds out for margin: bids 75% of the way from cost to ceiling, passes thin orders.",
      bid: function (s) {
        if (marginRoom(s) < 4) return null;
        return clampBid(s, s.order.cost + Math.ceil(marginRoom(s) * 0.75));
      }
    },
    {
      id: "taktik-v1", name: "Taktik", version: "v1",
      blurb: "Adapts margin to capacity pressure: scarce capacity bids high, surplus capacity late bids low.",
      bid: function (s) {
        var room = marginRoom(s); if (room < 1) return null;
        // average capacity we can spend per remaining order
        var perOrder = s.ownCapacity / Math.max(1, s.ordersLeft);
        var frac;
        if (perOrder < 0.6) frac = 0.8;        // very scarce: only fat margins
        else if (perOrder < 1.0) frac = 0.55;
        else if (perOrder < 1.6) frac = 0.35;
        else frac = 0.15;                       // surplus: grab volume
        if (s.ordersLeft <= 3 && s.ownCapacity >= s.order.size) frac = Math.min(frac, 0.1);
        return clampBid(s, s.order.cost + Math.max(1, Math.round(room * frac)));
      }
    },
    {
      id: "taktik-v2", name: "Taktik", version: "v2",
      blurb: "v1 plus opponent modelling: undercuts the opponent's typical winning bid and dumps capacity at the end.",
      bid: function (s) {
        var room = marginRoom(s); if (room < 1) return null;
        var perOrder = s.ownCapacity / Math.max(1, s.ordersLeft);
        var frac = perOrder < 0.6 ? 0.8 : perOrder < 1.0 ? 0.55 : perOrder < 1.6 ? 0.35 : 0.15;
        var bid = s.order.cost + Math.max(1, Math.round(room * frac));
        // opponent model from revealed history
        var oppMargins = [], oppSilent = 0;
        for (var i = 0; i < s.history.length; i++) {
          var r = s.history[i];
          if (r.winner && r.winner !== s.selfId) oppMargins.push(r.winningBid - r.cost);
        }
        for (var j = s.history.length - 1; j >= 0 && j >= s.history.length - 3; j--) {
          var oppBid = null;
          for (var k in s.history[j].bids) if (k !== s.selfId) oppBid = s.history[j].bids[k];
          if (oppBid === null) oppSilent++; else break;
        }
        if (oppSilent >= 3) {
          // opponent looks exhausted or passing: harvest near the ceiling
          bid = s.order.ceiling - 1;
        } else if (oppMargins.length >= 3) {
          var avg = oppMargins.reduce(function (a, b) { return a + b; }, 0) / oppMargins.length;
          if (avg <= 2 && s.order.size >= 3 && s.ordersLeft > 8) return null; // don't burn capacity vs a +1 bidder
          if (avg > 2) bid = Math.min(bid, s.order.cost + Math.max(2, Math.floor(avg) - 1));
        }
        if (s.ordersLeft <= 2 && s.ownCapacity >= s.order.size) bid = Math.min(bid, s.order.cost + 1);
        return clampBid(s, bid);
      }
    },
    {
      id: "zufall-fix", name: "Zufall-fix", version: "1.0",
      blurb: "Seeded pseudo-random margin (same seed = same bids). Passes about 15% of orders.",
      bid: function (s) {
        var room = marginRoom(s); if (room < 1) return null;
        if (s.rng() < 0.15) return null;
        return clampBid(s, s.order.cost + 1 + Math.floor(s.rng() * room));
      }
    }
  ];
  function botById(id) {
    for (var i = 0; i < BOTS.length; i++) if (BOTS[i].id === id) return BOTS[i];
    return null;
  }
  function botLabel(bot) { return bot.name + " " + bot.version; }

  /* ---------- duel ---------- */
  function bidValidity(bid, order, capacity) {
    if (bid === null || bid === undefined || bid === "pass") return { valid: false, reason: "pass" };
    if (!Number.isInteger(bid)) return { valid: false, reason: "not an integer" };
    if (order.size > capacity) return { valid: false, reason: "not enough capacity" };
    if (bid <= order.cost) return { valid: false, reason: "bid must beat cost " + order.cost };
    if (bid > order.ceiling) return { valid: false, reason: "bid above ceiling " + order.ceiling };
    return { valid: true, reason: "valid" };
  }

  function runLeg(orders, seatBots, seed, leg) {
    // seatBots[0] holds tie-break priority this leg
    var capacity = {}, score = {}, rngs = {};
    seatBots.forEach(function (b) {
      capacity[b.id] = START_CAPACITY; score[b.id] = 0;
      rngs[b.id] = makeRng("bot:" + seed + ":" + leg + ":" + b.id);
    });
    var rounds = [];
    orders.forEach(function (order, idx) {
      var full = { index: order.index, size: order.size, ceiling: order.ceiling, cost: COST_PER_UNIT * order.size };
      var bids = {}, validity = {};
      seatBots.forEach(function (bot, seat) {
        var state = {
          selfId: bot.id, order: full, ownCapacity: capacity[bot.id],
          ordersLeft: ORDERS_PER_LEG - idx, leg: leg, seat: seat,
          ownScore: score[bot.id], history: rounds, rng: rngs[bot.id]
        };
        var raw;
        try { raw = bot.bid(state); } catch (e) { raw = null; }
        bids[bot.id] = (raw === "pass" || raw === undefined) ? null : raw;
        validity[bot.id] = bidValidity(bids[bot.id], full, capacity[bot.id]);
      });
      var a = seatBots[0], b = seatBots[1];
      var winner = null, why;
      if (validity[a.id].valid && validity[b.id].valid) {
        if (bids[a.id] < bids[b.id]) { winner = a.id; why = botLabel(a) + " bid lower (" + bids[a.id] + " < " + bids[b.id] + ")"; }
        else if (bids[b.id] < bids[a.id]) { winner = b.id; why = botLabel(b) + " bid lower (" + bids[b.id] + " < " + bids[a.id] + ")"; }
        else { winner = a.id; why = "Tie at " + bids[a.id] + " — seat priority gives it to " + botLabel(a); }
      } else if (validity[a.id].valid) { winner = a.id; why = "Only " + botLabel(a) + " bid validly (" + botLabel(b) + ": " + validity[b.id].reason + ")"; }
      else if (validity[b.id].valid) { winner = b.id; why = "Only " + botLabel(b) + " bid validly (" + botLabel(a) + ": " + validity[a.id].reason + ")"; }
      else why = "No valid bid (" + botLabel(a) + ": " + validity[a.id].reason + "; " + botLabel(b) + ": " + validity[b.id].reason + ") — order unfilled";
      var profit = 0;
      if (winner) {
        profit = bids[winner] - full.cost;
        capacity[winner] -= full.size;
        score[winner] += profit;
      }
      rounds.push({
        leg: leg, index: order.index, size: full.size, ceiling: full.ceiling, cost: full.cost,
        bids: bids, valid: { }, winner: winner, winningBid: winner ? bids[winner] : null,
        profit: profit, why: why,
        capacityAfter: Object.assign({}, capacity), scoreAfter: Object.assign({}, score)
      });
      rounds[rounds.length - 1].valid[a.id] = validity[a.id].valid;
      rounds[rounds.length - 1].valid[b.id] = validity[b.id].valid;
    });
    return { leg: leg, seats: seatBots.map(function (x) { return x.id; }), rounds: rounds, score: score, capacityLeft: capacity };
  }

  function runDuel(botA, botB, seed) {
    seed = String(seed);
    var orders = generateOrders(seed);
    var legs = [runLeg(orders, [botA, botB], seed, 0), runLeg(orders, [botB, botA], seed, 1)];
    var totals = {};
    [botA, botB].forEach(function (bot) { totals[bot.id] = legs[0].score[bot.id] + legs[1].score[bot.id]; });
    var winner = totals[botA.id] === totals[botB.id] ? null
      : (totals[botA.id] > totals[botB.id] ? botA.id : botB.id);
    var log = {
      format: "botarena-duel/1", seed: seed,
      bots: [botA.id, botB.id],
      botLabels: {}, orders: orders, legs: legs, totals: totals, winner: winner,
      rules: { ordersPerLeg: ORDERS_PER_LEG, startCapacity: START_CAPACITY, costPerUnit: COST_PER_UNIT }
    };
    log.botLabels[botA.id] = botLabel(botA); log.botLabels[botB.id] = botLabel(botB);
    log.hash = duelHash(log);
    return log;
  }
  function duelHash(log) {
    var copy = Object.assign({}, log); delete copy.hash;
    return shortHash(JSON.stringify(copy));
  }

  /* ---------- leaderboard: round-robin, each pair both seat orders ---------- */
  function runLeaderboard(bots, baseSeed) {
    var table = {};
    bots.forEach(function (b) { table[b.id] = { id: b.id, label: botLabel(b), w: 0, d: 0, l: 0, points: 0, scoreFor: 0, duels: 0 }; });
    var duels = [];
    for (var i = 0; i < bots.length; i++) for (var j = 0; j < bots.length; j++) {
      if (i === j) continue;
      // ordered pair (i as bot A, j as bot B); runDuel already swaps seats per leg,
      // and the reverse ordered pair is a separate duel on its own seed.
      var seed = String(baseSeed) + ":" + bots[i].id + "-vs-" + bots[j].id;
      var log = runDuel(bots[i], bots[j], seed);
      duels.push(log);
      [bots[i], bots[j]].forEach(function (b) { table[b.id].duels++; table[b.id].scoreFor += log.totals[b.id]; });
      if (!log.winner) { [bots[i], bots[j]].forEach(function (b) { table[b.id].d++; table[b.id].points += 1; }); }
      else {
        var loser = log.winner === bots[i].id ? bots[j].id : bots[i].id;
        table[log.winner].w++; table[log.winner].points += 3; table[loser].l++;
      }
    }
    var rows = Object.values(table).map(function (r) {
      r.avgScore = r.duels ? Math.round((r.scoreFor / r.duels) * 10) / 10 : 0; return r;
    }).sort(function (x, y) { return y.points - x.points || y.avgScore - x.avgScore || x.label.localeCompare(y.label); });
    return { rows: rows, duels: duels };
  }

  /* ---------- version comparison ---------- */
  function compareVersions(botX, botY, opponents, baseSeed, seedCount) {
    seedCount = seedCount || 10;
    var perOpponent = [], changedOrders = [];
    var totX = 0, totY = 0, winsX = 0, winsY = 0, draws = 0;
    opponents.forEach(function (opp) {
      var row = { opponent: opp.id, opponentLabel: botLabel(opp), xScore: 0, yScore: 0, oppVsX: 0, oppVsY: 0, xWins: 0, yWins: 0 };
      for (var k = 0; k < seedCount; k++) {
        var seed = String(baseSeed) + ":cmp:" + k;
        var dx = runDuel(botX, opp, seed), dy = runDuel(botY, opp, seed);
        row.xScore += dx.totals[botX.id]; row.yScore += dy.totals[botY.id];
        row.oppVsX += dx.totals[opp.id]; row.oppVsY += dy.totals[opp.id];
        if (dx.winner === botX.id) { row.xWins++; winsX++; } else if (!dx.winner) draws++;
        if (dy.winner === botY.id) { row.yWins++; winsY++; } else if (!dy.winner) draws++;
        for (var leg = 0; leg < 2; leg++) for (var r = 0; r < ORDERS_PER_LEG; r++) {
          var rx = dx.legs[leg].rounds[r], ry = dy.legs[leg].rounds[r];
          var outX = rx.winner === botX.id ? "won +" + rx.profit : rx.winner === opp.id ? "opp won" : "unfilled";
          var outY = ry.winner === botY.id ? "won +" + ry.profit : ry.winner === opp.id ? "opp won" : "unfilled";
          if (outX !== outY) changedOrders.push({
            opponent: botLabel(opp), seed: seed, leg: leg + 1, order: r + 1,
            size: rx.size, ceiling: rx.ceiling, x: outX, y: outY
          });
        }
      }
      row.delta = row.yScore - row.xScore;
      totX += row.xScore; totY += row.yScore;
      perOpponent.push(row);
    });
    return {
      x: botX.id, y: botY.id, xLabel: botLabel(botX), yLabel: botLabel(botY),
      perOpponent: perOpponent, totalX: totX, totalY: totY, delta: totY - totX,
      winsX: winsX, winsY: winsY, draws: draws, changedOrders: changedOrders, seedCount: seedCount
    };
  }

  var api = {
    ORDERS_PER_LEG: ORDERS_PER_LEG, START_CAPACITY: START_CAPACITY, COST_PER_UNIT: COST_PER_UNIT,
    makeRng: makeRng, shortHash: shortHash, generateOrders: generateOrders,
    BOTS: BOTS, botById: botById, botLabel: botLabel, bidValidity: bidValidity,
    runDuel: runDuel, duelHash: duelHash, runLeaderboard: runLeaderboard, compareVersions: compareVersions
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.BotArena = api;
})(typeof window !== "undefined" ? window : globalThis);
