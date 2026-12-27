[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/brisk-lark-59/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/brisk-lark-59/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Built for the [make.fun BotArena bounty](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b).

# BotArena — a replayable duel arena for autonomous bots

Two autonomous bots duel over **30 delivery orders**. Each order needs 1–5 capacity and has a
price ceiling of 8–28 points. Each bot starts a leg with **24 capacity**. Both bots see the order
size, the ceiling and their own remaining capacity, then submit a **hidden integer bid** or pass.
A bid is valid only if it beats the cost (3 points per unit), does not exceed the ceiling, and the
bot has enough capacity. **Lowest valid bid wins**; ties go to the seat-priority bot. The winner
spends the capacity and earns `bid − cost`. The same 30-order sequence is then played again with
**seats swapped** (so tie priority flips), and the higher total over both legs wins. Equal totals
are a draw.

Everything is **deterministic**: the seed generates the orders and every bot's randomness, so the
same seed + same bots always produce the identical duel log, fingerprinted by a short hash shown
on the Arena and Replay screens.

## How to open

No build step, no server, no network. Open `game/index.html` in desktop Chrome (double-click it,
or `File → Open`). It runs entirely from its own files (`index.html`, `style.css`, `engine.js`,
`app.js`).

## Screens

- **Arena** — pick Bot A, Bot B and a seed; play / pause / step forward / step back / scrub through
  all 60 orders, seeing both bids, the winner and why, capacity left and the running score.
- **Replay** — reopen any finished duel from its seed and bot pair, step through it order by order,
  with the seed and log hash readable at all times.
- **Leaderboard** — round-robin over all built-in bots (every ordered pair duels; each duel swaps
  seats between legs), with W/D/L, league points (3 for a win, 1 for a draw) and average score.
- **Version comparison** — Taktik v1 vs Taktik v2 (selectable) against the same 3 opponents on the
  same seeds: score difference per opponent and every order where the result changed.
- **Developer** — bot interface docs, register your own bot from pasted `bid(state)` code, and
  JSON export / import of the full duel log (import verifies the hash).

## Built-in bots

| Bot | Strategy |
| --- | --- |
| **Sprint 1.0** | Bids the minimum valid price (cost + 1) on everything it can carry — pure volume. |
| **Marge 1.0** | Holds out for margin: bids 75% of the way from cost to ceiling, passes thin orders. |
| **Taktik v1** | Adapts margin to capacity pressure: scarce capacity bids high, late surplus bids low. |
| **Taktik v2** | v1 plus opponent modelling: harvests near the ceiling when the opponent goes silent, refuses to burn capacity against +1 bidders. |
| **Zufall-fix 1.0** | Seeded pseudo-random margin; same seed = same bids. Passes ~15% of orders. |

## Bot interface

A bot is a plain JavaScript object with a `bid(state)` function returning an integer bid, or
`null` / `"pass"`:

```js
const myBot = {
  id: "my-bot", name: "MyBot", version: "1.0",
  blurb: "What it does, in one line.",
  bid(state) {
    // state.order = { index, size, ceiling, cost }   cost = 3 * size
    // state.ownCapacity   your remaining capacity this leg
    // state.ordersLeft    orders remaining in this leg, including current
    // state.leg           0 or 1      state.seat  0 = tie priority, 1 = other
    // state.ownScore      your points this leg
    // state.history       revealed rounds of this leg so far
    // state.rng()         seeded RNG in [0,1) — use this, never Math.random
    if (state.order.size > state.ownCapacity) return null; // pass
    return state.order.cost + 2;
  }
};
```

Determinism rule: never use `Date` or `Math.random` inside a bot — use `state.rng()` so replays
stay identical.

## How to add a bot

- **In the app:** Developer screen → name it, paste the body of a `bid(state)` function, click
  *Register bot*. It appears in the Arena/Replay selectors immediately (local to your browser).
- **In code:** add an entry to the `BOTS` array in `game/engine.js` following the interface above.
  It then joins the leaderboard and every selector automatically.

## Tests

```sh
node test.mjs
```

Verifies determinism (same seed twice = identical log and hash), 30 orders × 2 seat-swapped legs,
bid validity / lowest-bid / tie rules, capacity and scoring on every round of every pairing, and
leaderboard / version-comparison totals.

## Packaging (make.fun kit)

`main.ts` (Node 22) copies `game/` and `screenshots/` into `/output` and writes
`/output/dossier.json`. For a local dry run: `OUTPUT_DIR=./out node main.ts` (Node ≥ 22.6 with
type stripping, or any TypeScript runner).

## License

MIT — see `LICENSE`.
