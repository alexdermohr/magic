import test from "node:test";
import assert from "node:assert/strict";
import { comparePopulations, pairedP, MANA_SEATS, manaSeatRotation } from "./forge-strength-pairs.mjs";

const hash = n => n.toString(16).padStart(64, "0");
const decks = ["personal:a", "personal:b", "personal:c", "personal:d"];
function fixture(engine, version, wins) {
  const manifest = {schemaVersion: 2, seedBase: 10, games: 4, seatCount: 4,
    engine, nodeVersion: "v24", jobs: 1, wasms: ["/mana"], decks: decks.join(","),
    personalDecks: "/decks.json", timeout: "420", extra: [], learnedModel: null,
    learnedModelContent: null, tracePrompts: null, forgeTeacherTrace: false,
    artifacts: {
      [engine + "/forgeharness.js"]: hash(1),
      [engine + "/forgeharness.js.wasm"]: hash(version),
      "/mana/wasm.js": hash(3), "/mana/wasm_bg.wasm": hash(4),
      "/decks.json": hash(5), "/bench/manabot-pop.mjs": hash(6), "/bench/manabot-game.mjs": hash(7),
    }};
  const rows = new Map(wins.flatMap((winner, i) => {
    if (winner === "missing") return [];
    const seed = i + 10, seats = MANA_SEATS[i];
    const agents = [0,1,2,3].map(s => seats.includes(s) ? "/mana" : "forge-ai");
    return [[seed, {seed, format: "commander", startingLife: 40, decks: [...decks], agents,
      outcome: {reason: winner === "timeout" ? "timeout" : "game:over"},
      winnerId: winner === "timeout" ? "player-0" : winner === "draw" ? null :
        "player-" + agents.findIndex(a => winner === "forge" ? a === "forge-ai" : a === "/mana"),
      durationMs: 1000, latency: {samples: 3, p50: 10, p90: 30, p99: 40}}]];
  }));
  return {manifest, rows};
}

test("complete pairs count gains and losses and unchanged wins", () => {
  const r = comparePopulations(fixture("/base", 10, ["forge","mana","mana","forge"]),
    fixture("/candidate", 11, ["forge","forge","mana","mana"]));
  assert.deepEqual(r.counts, {bothForge:1,bothMana:1,candidateOnly:1,baseOnly:1,incomplete:0});
  assert.equal(r.pairedForgeWinRateDelta, 0);
  assert.deepEqual(r.allPairsDeltaBounds, [0,0]);
  assert.equal(r.exploratoryExactP, 1);
  assert.equal(r.sameEngine, false);
});
test("non-results never count as wins, including misleading winnerId", () => {
  const r = comparePopulations(fixture("/base",10,["mana","forge","forge","missing"]),
    fixture("/candidate",11,["forge","timeout","draw","forge"]));
  assert.equal(r.completePairs, 1);
  assert.equal(r.candidate.forgeWins, 2);
  assert.deepEqual(r.candidate.nonResultReasons, {timeout:1,no_winner:1});
  assert.deepEqual(r.base.nonResultReasons,{missing:1});
  assert.equal(r.candidate.partialLatency.samples,6);
  assert.deepEqual(r.allPairsDeltaBounds, [-0.5,1]);
  assert.equal(r.pairedForgeWinRateDelta, 1);
});
test("A/A identifies identical engine and no discordance", () => {
  const r = comparePopulations(fixture("/base",10,["forge","forge","mana","mana"]),
    fixture("/other",10,["forge","forge","mana","mana"]));
  assert.equal(r.sameEngine,true);
  assert.equal(r.pairedForgeWinRateDelta,0);
});
test("missing entire pairs produce no effect estimate or p-value", () => {
  const a = fixture("/base",10,[]), b = fixture("/candidate",11,[]);
  const r = comparePopulations(a,b);
  assert.equal(r.exploratoryExactP,null);
  assert.equal(r.pairedForgeWinRateDelta,null);
  assert.deepEqual(r.allPairsDeltaBounds,[-1,1]);
});
test("reject changed opponent, deck, runner and configuration hashes", () => {
  for (const path of ["/mana/wasm_bg.wasm","/decks.json","/bench/manabot-game.mjs"]) {
    const a=fixture("/base",10,[]), b=fixture("/candidate",11,[]);
    b.manifest.artifacts[path]=hash(99);
    assert.throws(()=>comparePopulations(a,b),/fixed artifact/);
  }
  const a=fixture("/base",10,[]), b=fixture("/candidate",11,[]);
  b.manifest.jobs=2;
  assert.throws(()=>comparePopulations(a,b),/configuration/);
});
test("reject seat, deck, winner, unplanned seed and policy drift", () => {
  const cases = [
    p=>p.rows.get(10).agents[0]="forge-ai",
    p=>p.rows.get(10).decks[0]="personal:other",
    p=>p.rows.get(10).winnerId="player-4",
    p=>p.rows.set(99,{seed:99}),
    p=>p.manifest.extra=["--forge-ai-seats","0,1"],
    p=>p.manifest.wasms=["/mana","/other"],
  ];
  for (const change of cases) {
    const a=fixture("/base",10,["forge"]), b=fixture("/candidate",11,["forge"]);
    change(b);
    assert.throws(()=>comparePopulations(a,b));
  }
});
test("exact discordance p-value remains stable for large samples", () => {
  assert.ok(Math.abs(pairedP(4,0)-0.125)<1e-12);
  assert.ok(Math.abs(pairedP(3,1)-0.625)<1e-12);
  assert.equal(pairedP(500,500),1);
  assert.ok(Number.isFinite(pairedP(501,499)));
  assert.ok(pairedP(501,499)>0.9);
});
test("single Forge mode rotates exactly one Forge across all four seats", () => {
  const rotation = manaSeatRotation(4, 1);
  assert.deepEqual(rotation, [[1,2,3],[0,2,3],[0,1,3],[0,1,2]]);
  const a = fixture("/base",10,["forge","forge","forge","forge"]);
  const b = fixture("/candidate",11,["forge","forge","forge","forge"]);
  for (const p of [a,b]) {
    p.manifest.forgeCount=1;
    for (const [seed,row] of p.rows) {
      row.agents=[0,1,2,3].map(seat=>rotation[seed-10].includes(seat)?"/mana":"forge-ai");
      row.winnerId="player-"+(seed-10);
    }
  }
  const r=comparePopulations(a,b);
  assert.equal(r.counts.bothForge,4);
  assert.equal(r.base.forgeWins,4);
  b.rows.get(10).agents[3]="/other";
  assert.throws(()=>comparePopulations(a,b),/unbound external opponent/);
});

test("runaway guard draw is a nonresult even with a reported winner", () => {
  const a = fixture("/base", 10, ["forge","mana","forge","forge"]);
  const b = fixture("/candidate", 11, ["forge","mana","forge","forge"]);
  for (const p of [a,b]) {
    const row = p.rows.get(12);
    row.outcome = {reason: "runaway_guard", error: "Runaway game: 132 copies of one token from one effect"};
  }
  const r = comparePopulations(a,b);
  assert.equal(r.completePairs, 3);
  assert.equal(r.base.forgeWins, 2);
  assert.equal(r.candidate.forgeWins, 2);
  assert.deepEqual(r.base.nonResultReasons, {runaway_guard:1});
  assert.deepEqual(r.candidate.nonResultReasons, {runaway_guard:1});
  assert.equal(r.counts.incomplete, 1);
});
