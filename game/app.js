/* BotArena UI — vanilla JS, no network. */
(function () {
  "use strict";
  var E = window.BotArena;
  var customBots = [];
  function allBots() { return E.BOTS.concat(customBots); }
  function findBot(id) {
    var b = E.botById(id);
    if (b) return b;
    for (var i = 0; i < customBots.length; i++) if (customBots[i].id === id) return customBots[i];
    return null;
  }
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  /* tabs */
  document.querySelectorAll("#tabs button").forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.querySelectorAll("#tabs button").forEach(function (b) { b.classList.toggle("active", b === btn); });
      document.querySelectorAll("section.screen").forEach(function (s) {
        s.classList.toggle("active", s.id === "screen-" + btn.dataset.screen);
      });
    });
  });
  function showScreen(name) {
    document.querySelector('#tabs button[data-screen="' + name + '"]').click();
  }

  function fillSelect(sel, bots, selected) {
    sel.innerHTML = bots.map(function (b) {
      return '<option value="' + esc(b.id) + '"' + (b.id === selected ? " selected" : "") + ">" +
        esc(E.botLabel(b)) + "</option>";
    }).join("");
  }
  function refreshSelects() {
    var bots = allBots();
    fillSelect($("arena-a"), bots, $("arena-a").value || "taktik-v2");
    fillSelect($("arena-b"), bots, $("arena-b").value || "sprint");
    fillSelect($("replay-a"), bots, $("replay-a").value || "taktik-v2");
    fillSelect($("replay-b"), bots, $("replay-b").value || "sprint");
    var versions = bots.filter(function (b) { return b.id.indexOf("taktik") === 0; });
    fillSelect($("ver-x"), versions, $("ver-x").value || "taktik-v1");
    fillSelect($("ver-y"), versions, $("ver-y").value || "taktik-v2");
    $("bot-list").innerHTML = "<tr><th>Bot</th><th>Version</th><th>Strategy</th></tr>" + bots.map(function (b) {
      return "<tr><td><b>" + esc(b.name) + "</b></td><td>" + esc(b.version) + "</td><td>" + esc(b.blurb || "") + "</td></tr>";
    }).join("");
  }

  /* ---------- shared duel stage ---------- */
  function flatRounds(log) {
    var out = [];
    log.legs.forEach(function (leg) { leg.rounds.forEach(function (r) { out.push(r); }); });
    return out;
  }
  function stateAt(log, cursor) {
    // cursor = number of rounds revealed (0..60)
    var rounds = flatRounds(log);
    var totals = {}; log.bots.forEach(function (id) { totals[id] = 0; });
    var capacity = {}; log.bots.forEach(function (id) { capacity[id] = E.START_CAPACITY; });
    for (var i = 0; i < cursor; i++) {
      var r = rounds[i];
      if (i === E.ORDERS_PER_LEG) log.bots.forEach(function (id) { capacity[id] = E.START_CAPACITY; });
      capacity = Object.assign({}, r.capacityAfter);
      log.bots.forEach(function (id) {
        totals[id] = (i < E.ORDERS_PER_LEG ? 0 : log.legs[0].score[id]) + r.scoreAfter[id];
      });
    }
    return { totals: totals, capacity: capacity, round: cursor > 0 ? rounds[cursor - 1] : null, rounds: rounds };
  }
  function renderStage(el, log, cursor) {
    var st = stateAt(log, cursor);
    var A = log.bots[0], B = log.bots[1];
    var finished = cursor >= 60;
    var legLabel = cursor === 0 ? "Leg 1 of 2 — seats as listed"
      : cursor <= 30 ? "Leg 1 of 2 — " + esc(log.botLabels[log.legs[0].seats[0]]) + " holds tie priority"
      : "Leg 2 of 2 — seats swapped, " + esc(log.botLabels[log.legs[1].seats[0]]) + " holds tie priority";
    function botCard(id, cls) {
      var cap = st.capacity[id];
      return '<div class="botcard ' + cls + '"><div class="botname">' + esc(log.botLabels[id]) + "</div>" +
        '<div class="bigscore">' + st.totals[id] + '</div><div class="muted small">points</div>' +
        '<div class="bar"><i style="width:' + Math.round(cap / E.START_CAPACITY * 100) + '%"></i></div>' +
        '<div class="small">Capacity left: <b>' + cap + "</b> / " + E.START_CAPACITY + "</div></div>";
    }
    var orderHtml;
    if (!st.round) {
      orderHtml = '<div class="ord">Ready</div><div class="spec">Press Play or Step</div>' +
        '<div class="muted">30 orders, then the same 30 again with seats swapped.</div>';
    } else {
      var r = st.round;
      function chip(id) {
        var bid = r.bids[id];
        return '<div class="bidchip' + (r.winner === id ? " winner" : "") + '"><div class="muted small">' +
          esc(log.botLabels[id]) + (r.winner === id ? " 🏆" : "") + '</div><div class="amt">' +
          (bid === null ? "PASS" : bid) + '</div><div class="small muted">' +
          (r.valid[id] ? "valid bid" : "no valid bid") +
          (r.winner === id ? " · profit +" + r.profit : "") + "</div></div>";
      }
      orderHtml = '<div class="ord">Leg ' + (r.leg + 1) + " · Order " + (r.index + 1) + " / 30</div>" +
        '<div class="spec">📦 size ' + r.size + " · ceiling " + r.ceiling + " pts</div>" +
        '<div class="muted">cost ' + r.cost + " pts (3 × " + r.size + ") — a valid bid must beat cost and not exceed the ceiling</div>" +
        '<div class="bids">' + chip(A) + chip(B) + "</div>" +
        '<div class="why">' + esc(r.why) + "</div>";
    }
    var verdict = "";
    if (finished) {
      verdict = log.winner
        ? '<div class="why">🏆 <b>' + esc(log.botLabels[log.winner]) + " wins " + log.totals[A] + " – " + log.totals[B] + "</b></div>"
        : '<div class="why">🤝 <b>Draw ' + log.totals[A] + " – " + log.totals[B] + "</b></div>";
    }
    el.innerHTML =
      '<div class="muted small" style="margin-top:10px">' + legLabel +
      ' &nbsp;·&nbsp; seed <code>' + esc(log.seed) + '</code> &nbsp;·&nbsp; log hash <code>#' + esc(log.hash) + "</code></div>" +
      '<div class="versus">' + botCard(A, "a") + '<div class="vs">VS</div>' + botCard(B, "b") + "</div>" +
      '<div class="card orderbox">' + orderHtml + verdict + "</div>";
  }
  function renderLog(table, log, cursor) {
    var rounds = flatRounds(log), A = log.bots[0], B = log.bots[1];
    var html = "<tr><th>#</th><th>Leg</th><th>Size</th><th>Ceiling</th><th>" + esc(log.botLabels[A]) +
      " bid</th><th>" + esc(log.botLabels[B]) + " bid</th><th>Winner</th><th>Profit</th><th>Score</th></tr>";
    for (var i = 0; i < cursor; i++) {
      var r = rounds[i];
      var totA = (i < 30 ? 0 : log.legs[0].score[A]) + r.scoreAfter[A];
      var totB = (i < 30 ? 0 : log.legs[0].score[B]) + r.scoreAfter[B];
      html += '<tr class="' + (i === cursor - 1 ? "current " : "") + (r.winner === A ? "wina" : r.winner === B ? "winb" : "") + '">' +
        "<td>" + (i + 1) + "</td><td>" + (r.leg + 1) + "</td><td>" + r.size + "</td><td>" + r.ceiling + "</td>" +
        "<td>" + (r.bids[A] === null ? "pass" : r.bids[A]) + "</td><td>" + (r.bids[B] === null ? "pass" : r.bids[B]) + "</td>" +
        "<td>" + (r.winner ? esc(log.botLabels[r.winner]) : "—") + "</td><td>" + (r.winner ? "+" + r.profit : "0") + "</td>" +
        "<td>" + totA + " – " + totB + "</td></tr>";
    }
    table.innerHTML = html;
    var cur = table.querySelector("tr.current");
    if (cur) cur.scrollIntoView({ block: "nearest" });
  }

  /* ---------- playback controller (arena + replay) ---------- */
  function makePlayer(prefix) {
    var log = null, cursor = 0, timer = null;
    function draw() {
      if (!log) return;
      renderStage($(prefix + "-stage"), log, cursor);
      renderLog($(prefix + "-log"), log, cursor);
      $(prefix + "-scrub").value = cursor;
      $(prefix + "-pos").textContent = cursor + " / 60 orders";
      $(prefix + "-meta").textContent = "seed " + log.seed + " · hash #" + log.hash +
        " · final " + log.totals[log.bots[0]] + "–" + log.totals[log.bots[1]];
      $(prefix + "-play").textContent = timer ? "⏸ Pause" : "▶ Play";
    }
    function stop() { if (timer) { clearInterval(timer); timer = null; } }
    $(prefix + "-next").addEventListener("click", function () { stop(); cursor = Math.min(60, cursor + 1); draw(); });
    $(prefix + "-prev").addEventListener("click", function () { stop(); cursor = Math.max(0, cursor - 1); draw(); });
    $(prefix + "-scrub").addEventListener("input", function (e) { stop(); cursor = Number(e.target.value); draw(); });
    $(prefix + "-play").addEventListener("click", function () {
      if (timer) { stop(); draw(); return; }
      if (cursor >= 60) cursor = 0;
      timer = setInterval(function () {
        cursor++;
        if (cursor >= 60) { cursor = 60; stop(); }
        draw();
      }, 650);
      draw();
    });
    return {
      load: function (newLog, at) { stop(); log = newLog; cursor = at || 0; draw(); },
      getLog: function () { return log; }
    };
  }
  var arena = makePlayer("arena"), replay = makePlayer("replay");

  function startArena() {
    var a = findBot($("arena-a").value), b = findBot($("arena-b").value);
    arena.load(E.runDuel(a, b, $("arena-seed").value || "arena-1"), 0);
  }
  $("arena-start").addEventListener("click", startArena);
  $("replay-load").addEventListener("click", function () {
    var a = findBot($("replay-a").value), b = findBot($("replay-b").value);
    replay.load(E.runDuel(a, b, $("replay-seed").value || "arena-1"), 60);
  });

  /* ---------- leaderboard ---------- */
  function runLeague() {
    var res = E.runLeaderboard(allBots(), $("league-seed").value || "league-1");
    $("league-table").innerHTML =
      "<tr><th>#</th><th>Bot</th><th>W</th><th>D</th><th>L</th><th>League pts</th><th>Avg score / duel</th></tr>" +
      res.rows.map(function (r, i) {
        return "<tr><td>" + (i + 1) + "</td><td><b>" + esc(r.label) + "</b></td><td>" + r.w + "</td><td>" + r.d +
          "</td><td>" + r.l + "</td><td><b>" + r.points + "</b></td><td>" + r.avgScore + "</td></tr>";
      }).join("");
    $("league-duels").innerHTML = "<tr><th>Duel</th><th>Seed</th><th>Score</th><th>Winner</th><th>Hash</th></tr>" +
      res.duels.map(function (d) {
        return "<tr><td>" + esc(d.botLabels[d.bots[0]]) + " vs " + esc(d.botLabels[d.bots[1]]) + "</td><td><code>" +
          esc(d.seed) + "</code></td><td>" + d.totals[d.bots[0]] + " – " + d.totals[d.bots[1]] + "</td><td>" +
          (d.winner ? esc(d.botLabels[d.winner]) : "draw") + "</td><td><code>#" + d.hash + "</code></td></tr>";
      }).join("");
  }
  $("league-run").addEventListener("click", runLeague);

  /* ---------- version comparison ---------- */
  function runCompare() {
    var x = findBot($("ver-x").value), y = findBot($("ver-y").value);
    var opponents = ["sprint", "marge", "zufall-fix"].map(findBot);
    var count = Math.max(1, Math.min(50, Number($("ver-count").value) || 10));
    var c = E.compareVersions(x, y, opponents, $("ver-seed").value || "cmp-1", count);
    var deltaCls = c.delta > 0 ? "delta-pos" : c.delta < 0 ? "delta-neg" : "";
    var html = '<div class="card"><h3 style="margin-top:0">' + esc(c.xLabel) + " vs " + esc(c.yLabel) +
      ' <span class="muted small">— same ' + c.seedCount + " seeds × 3 opponents, both seat orders per duel</span></h3>" +
      "<p>Total score: <b>" + esc(c.xLabel) + " " + c.totalX + "</b> vs <b>" + esc(c.yLabel) + " " + c.totalY +
      '</b> · difference <span class="' + deltaCls + '">' + (c.delta >= 0 ? "+" : "") + c.delta + " for " + esc(c.yLabel) +
      "</span> · duel wins " + c.winsX + " vs " + c.winsY + " (" + c.draws + " draws)</p>" +
      "<table><tr><th>Opponent</th><th>" + esc(c.xLabel) + " score</th><th>" + esc(c.yLabel) +
      " score</th><th>Δ (Y − X)</th><th>Opponent vs X</th><th>Opponent vs Y</th><th>Wins X / Y</th></tr>" +
      c.perOpponent.map(function (r) {
        return "<tr><td><b>" + esc(r.opponentLabel) + "</b></td><td>" + r.xScore + "</td><td>" + r.yScore +
          '</td><td class="' + (r.delta > 0 ? "delta-pos" : r.delta < 0 ? "delta-neg" : "") + '">' +
          (r.delta >= 0 ? "+" : "") + r.delta + "</td><td>" + r.oppVsX + "</td><td>" + r.oppVsY +
          "</td><td>" + r.xWins + " / " + r.yWins + "</td></tr>";
      }).join("") + "</table></div>";
    html += '<div class="card"><h3 style="margin-top:0">Orders where the result changed (' + c.changedOrders.length + ")</h3>" +
      '<div class="scroll"><table><tr><th>Opponent</th><th>Seed</th><th>Leg</th><th>Order</th><th>Size</th><th>Ceiling</th><th>' +
      esc(c.xLabel) + "</th><th>" + esc(c.yLabel) + "</th></tr>" +
      c.changedOrders.slice(0, 300).map(function (o) {
        return "<tr><td>" + esc(o.opponent) + "</td><td><code>" + esc(o.seed) + "</code></td><td>" + o.leg +
          "</td><td>" + o.order + "</td><td>" + o.size + "</td><td>" + o.ceiling + "</td><td>" + esc(o.x) +
          "</td><td>" + esc(o.y) + "</td></tr>";
      }).join("") + "</table></div>" +
      (c.changedOrders.length > 300 ? '<p class="muted small">Showing first 300 changed orders.</p>' : "") + "</div>";
    $("ver-result").innerHTML = html;
  }
  $("ver-run").addEventListener("click", runCompare);

  /* ---------- developer: custom bot + log export/import ---------- */
  $("custom-add").addEventListener("click", function () {
    var name = $("custom-name").value.trim() || "MyBot";
    try {
      var fn = new Function("state", $("custom-code").value);
      var bot = {
        id: "custom-" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + customBots.length,
        name: name, version: "custom", blurb: "User-defined bot (local).",
        bid: function (s) { return fn(s); }
      };
      // smoke-test it once so syntax/runtime errors surface here, not mid-duel
      bot.bid({ order: { index: 0, size: 2, ceiling: 20, cost: 6 }, ownCapacity: 24, ordersLeft: 30, leg: 0, seat: 0, ownScore: 0, history: [], rng: E.makeRng("smoke"), selfId: bot.id });
      customBots.push(bot);
      refreshSelects();
      $("arena-a").value = bot.id;
      $("custom-msg").textContent = "Registered ✓ — selected as Bot A in the Arena.";
    } catch (e) {
      $("custom-msg").textContent = "Error: " + e.message;
    }
  });
  $("log-export").addEventListener("click", function () {
    var log = arena.getLog();
    if (!log) { $("log-msg").textContent = "Start an arena duel first."; return; }
    $("log-json").value = JSON.stringify(log, null, 2);
    $("log-msg").textContent = "Exported duel seed " + log.seed + " · hash #" + log.hash;
  });
  $("log-download").addEventListener("click", function () {
    if (!$("log-json").value) $("log-export").click();
    var blob = new Blob([$("log-json").value], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "botarena-duel.json"; a.click();
    URL.revokeObjectURL(a.href);
  });
  $("log-import").addEventListener("click", function () {
    try {
      var log = JSON.parse($("log-json").value);
      if (log.format !== "botarena-duel/1" || !log.legs || log.legs.length !== 2) throw new Error("not a botarena-duel/1 log");
      var recomputed = E.duelHash(log);
      replay.load(log, 60);
      showScreen("replay");
      $("log-msg").textContent = "Imported. Hash in file #" + log.hash + " · recomputed #" + recomputed +
        (log.hash === recomputed ? " ✓ match" : " ✗ MISMATCH — log was altered");
    } catch (e) { $("log-msg").textContent = "Import failed: " + e.message; }
  });

  /* init */
  refreshSelects();
  startArena();
  replay.load(E.runDuel(findBot("taktik-v2"), findBot("sprint"), "arena-1"), 17);
  runLeague();
  runCompare();
})();
