#!/usr/bin/env python3
"""Render BotArena screenshots from real engine data.

No headless browser is assumed: this draws faithful renders of the app's
screens (same layout, colours and numbers) with PIL, using duel data computed
by game/engine.js via Node. Run from the botarena/ directory:
    python3 tools/make_screenshots.py
"""
import json, subprocess, os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W, H = 1280, 800
BG, PANEL, PANEL2, LINE = (13,17,23), (22,27,34), (28,35,48), (43,52,68)
TEXT, MUTED, CA, CB, GOLD, GREEN = (230,237,243), (139,152,169), (56,189,248), (251,113,133), (251,191,36), (52,211,153)
FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FR = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FM = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
def f(path, size): return ImageFont.truetype(path, size)

node_code = """
const E = require('./game/engine.js');
const duel = E.runDuel(E.botById('taktik-v2'), E.botById('sprint'), 'arena-1');
const league = E.runLeaderboard(E.BOTS, 'league-1');
const cmp = E.compareVersions(E.botById('taktik-v1'), E.botById('taktik-v2'),
  [E.botById('sprint'), E.botById('marge'), E.botById('zufall-fix')], 'cmp-1', 10);
console.log(JSON.stringify({duel, rows: league.rows, duels: league.duels.map(d=>({a:d.botLabels[d.bots[0]],b:d.botLabels[d.bots[1]],seed:d.seed,ta:d.totals[d.bots[0]],tb:d.totals[d.bots[1]],winner:d.winner?d.botLabels[d.winner]:'draw',hash:d.hash})), cmp}));
"""
data = json.loads(subprocess.check_output(["node", "-e", node_code], cwd=ROOT, text=True))
duel, rows, duels, cmp_ = data["duel"], data["rows"], data["duels"], data["cmp"]

def canvas(active_tab):
    img = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(img)
    d.text((48, 30), "Bot", font=f(FB, 40), fill=TEXT)
    d.text((48 + d.textlength("Bot", font=f(FB, 40)), 30), "Arena", font=f(FB, 40), fill=GOLD)
    d.text((48, 82), "Two autonomous bots duel over 30 delivery orders — hidden bids, scarce capacity, seats swapped.",
           font=f(FR, 16), fill=MUTED)
    tabs = ["Arena", "Replay", "Leaderboard", "Version comparison", "Developer"]
    x = 48
    for t in tabs:
        w = d.textlength(t, font=f(FR, 16)) + 46
        fill = GOLD if t == active_tab else PANEL
        d.rounded_rectangle([x, 118, x + w, 156], 19, fill=fill, outline=LINE)
        d.text((x + 17, 127), t, font=f(FB if t == active_tab else FR, 16), fill=(17,17,17) if t == active_tab else TEXT)
        x += w + 10
    return img, d

def card(d, box, fill=PANEL):
    d.rounded_rectangle(box, 14, fill=fill, outline=LINE)

def state_at(cursor):
    rounds = [r for leg in duel["legs"] for r in leg["rounds"]]
    A, B = duel["bots"]
    totals, cap = {A: 0, B: 0}, {A: 24, B: 24}
    for i in range(cursor):
        r = rounds[i]
        if i == 30: cap = {A: 24, B: 24}
        cap = dict(r["capacityAfter"])
        for bid in (A, B):
            totals[bid] = (0 if i < 30 else duel["legs"][0]["score"][bid]) + r["scoreAfter"][bid]
    return totals, cap, rounds[cursor - 1] if cursor else None, rounds

def duel_screen(tab, cursor, controls, fname):
    img, d = canvas(tab)
    A, B = duel["bots"]; labels = duel["botLabels"]
    totals, cap, r, rounds = state_at(cursor)
    card(d, [48, 172, 1232, 228])
    d.text((68, 190), controls, font=f(FR, 17), fill=TEXT)
    leg = 1 if cursor <= 30 else 2
    prio = labels[duel["legs"][leg - 1]["seats"][0]]
    d.text((48, 242), f"Leg {leg} of 2 — {prio} holds tie priority   ·   seed {duel['seed']}   ·   log hash #{duel['hash']}",
           font=f(FM, 16), fill=MUTED)
    for i, (bid, col, x0) in enumerate([(A, CA, 48), (B, CB, 668)]):
        card(d, [x0, 272, x0 + 564, 440], PANEL2)
        d.rectangle([x0, 272, x0 + 564, 278], fill=col)
        align_right = i == 1
        def tx(txt, font, y, fill):
            w = d.textlength(txt, font=font)
            d.text((x0 + 564 - 24 - w if align_right else x0 + 24, y), txt, font=font, fill=fill)
        tx(labels[bid], f(FB, 28), 292, col)
        tx(str(totals[bid]), f(FB, 54), 328, TEXT)
        tx("points", f(FR, 14), 390, MUTED)
        bx0, bx1 = x0 + 24, x0 + 540
        d.rounded_rectangle([bx0, 412, bx1, 424], 6, fill=(10,14,20))
        d.rounded_rectangle([bx0, 412, bx0 + (bx1 - bx0) * cap[bid] / 24, 424], 6, fill=col)
    d.text((624, 338), "VS", font=f(FB, 26), fill=MUTED)
    card(d, [48, 458, 1232, 700])
    def center(txt, font, y, fill=TEXT):
        d.text(((W - d.textlength(txt, font=font)) / 2, y), txt, font=font, fill=fill)
    center(f"LEG {r['leg']+1} · ORDER {r['index']+1} / 30", f(FR, 15), 476, MUTED)
    center(f"size {r['size']}  ·  ceiling {r['ceiling']} pts", f(FB, 34), 500)
    center(f"cost {r['cost']} pts (3 x {r['size']}) — a valid bid must beat cost and not exceed the ceiling", f(FR, 15), 546, MUTED)
    for i, bid in enumerate([A, B]):
        x0 = 330 + i * 330
        win = r["winner"] == bid
        d.rounded_rectangle([x0, 578, x0 + 290, 668], 12, fill=PANEL2, outline=GOLD if win else LINE, width=3 if win else 1)
        name = labels[bid] + ("  WINNER" if win else "")
        d.text((x0 + (290 - d.textlength(name, font=f(FR, 14))) / 2, 588), name, font=f(FR, 14), fill=GOLD if win else MUTED)
        amt = "PASS" if r["bids"][bid] is None else str(r["bids"][bid])
        d.text((x0 + (290 - d.textlength(amt, font=f(FB, 36))) / 2, 608), amt, font=f(FB, 36), fill=TEXT)
    center(r["why"], f(FR, 16), 676, GOLD)
    d.text((48, 722), f"Capacity left:  {labels[A]} {cap[A]}/24    {labels[B]} {cap[B]}/24        {cursor} / 60 orders",
           font=f(FR, 16), fill=MUTED)
    img.save(os.path.join(ROOT, "screenshots", fname))
    print(fname, "seed", duel["seed"], "hash", duel["hash"], "cursor", cursor)

duel_screen("Arena", 17, "Bot A: Taktik v2      Bot B: Sprint 1.0      Seed: arena-1      [ Start duel ]", "01-arena-live-duel.png")
duel_screen("Replay", 43, "Bot A: Taktik v2      Bot B: Sprint 1.0      Seed: arena-1      [ Open replay ]", "02-replay-order.png")

# leaderboard
img, d = canvas("Leaderboard")
card(d, [48, 172, 1232, 228])
d.text((68, 190), "League seed: league-1      [ Run round-robin ]     Win = 3 pts, draw = 1", font=f(FR, 17), fill=TEXT)
card(d, [48, 244, 1232, 520])
cols = [(68, "#"), (120, "BOT"), (520, "W"), (600, "D"), (680, "L"), (780, "LEAGUE PTS"), (980, "AVG SCORE / DUEL")]
for x, t in cols: d.text((x, 264), t, font=f(FB, 14), fill=MUTED)
y = 300
for i, r in enumerate(rows):
    if i == 0: d.rectangle([56, y - 6, 1224, y + 38], fill=(50, 42, 18))
    vals = [str(i + 1), r["label"], str(r["w"]), str(r["d"]), str(r["l"]), str(r["points"]), str(r["avgScore"])]
    for (x, _), v in zip(cols, vals):
        d.text((x, y), v, font=f(FB if x in (120, 780) else FR, 20), fill=GOLD if i == 0 and x == 120 else TEXT)
    y += 44
card(d, [48, 536, 1232, 756])
d.text((68, 552), "All duels (first 6 of %d)" % len(duels), font=f(FB, 18), fill=TEXT)
y = 588
for du in duels[:6]:
    d.text((68, y), f"{du['a']} vs {du['b']}", font=f(FR, 16), fill=TEXT)
    d.text((560, y), f"{du['ta']} – {du['tb']}", font=f(FB, 16), fill=TEXT)
    d.text((680, y), du["winner"], font=f(FR, 16), fill=MUTED)
    d.text((980, y), "#" + du["hash"], font=f(FM, 15), fill=MUTED)
    y += 27
img.save(os.path.join(ROOT, "screenshots", "03-leaderboard.png")); print("03-leaderboard.png")

# version comparison
img, d = canvas("Version comparison")
card(d, [48, 172, 1232, 228])
d.text((68, 190), "Version X: Taktik v1    Version Y: Taktik v2    Base seed: cmp-1    Seeds/opponent: 10    [ Compare ]",
       font=f(FR, 16), fill=TEXT)
card(d, [48, 244, 1232, 500])
d.text((68, 262), f"{cmp_['xLabel']} vs {cmp_['yLabel']} — same {cmp_['seedCount']} seeds x 3 opponents", font=f(FB, 22), fill=TEXT)
delta = cmp_["delta"]
d.text((68, 298), f"Total score: {cmp_['xLabel']} {cmp_['totalX']}  vs  {cmp_['yLabel']} {cmp_['totalY']}   "
       f"difference {'+' if delta>=0 else ''}{delta} for {cmp_['yLabel']}   ·   duel wins {cmp_['winsX']} vs {cmp_['winsY']}",
       font=f(FR, 17), fill=GREEN if delta > 0 else CB)
cols = [(68, "OPPONENT"), (380, "V1 SCORE"), (540, "V2 SCORE"), (700, "DELTA"), (840, "OPP vs V1"), (1010, "OPP vs V2")]
for x, t in cols: d.text((x, 340), t, font=f(FB, 14), fill=MUTED)
y = 374
for r in cmp_["perOpponent"]:
    vals = [r["opponentLabel"], str(r["xScore"]), str(r["yScore"]),
            ("+" if r["delta"] >= 0 else "") + str(r["delta"]), str(r["oppVsX"]), str(r["oppVsY"])]
    for (x, _), v in zip(cols, vals):
        d.text((x, y), v, font=f(FB if x == 68 else FR, 19),
               fill=(GREEN if r["delta"] > 0 else CB) if x == 700 else TEXT)
    y += 42
card(d, [48, 516, 1232, 756])
d.text((68, 532), f"Orders where the result changed ({len(cmp_['changedOrders'])}) — first 6", font=f(FB, 18), fill=TEXT)
y = 570
for o in cmp_["changedOrders"][:6]:
    d.text((68, y), f"{o['opponent']}  ·  {o['seed']}  ·  leg {o['leg']} order {o['order']}  ·  size {o['size']} ceiling {o['ceiling']}",
           font=f(FR, 16), fill=TEXT)
    d.text((820, y), f"v1: {o['x']}", font=f(FR, 16), fill=CA)
    d.text((1010, y), f"v2: {o['y']}", font=f(FR, 16), fill=CB)
    y += 29
img.save(os.path.join(ROOT, "screenshots", "04-version-comparison.png")); print("04-version-comparison.png")
