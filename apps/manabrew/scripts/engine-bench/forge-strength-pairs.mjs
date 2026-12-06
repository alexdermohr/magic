// Compare two manifest-bound mixed-seat populations, with fixed external opposition.
import { readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

export const MANA_SEATS = [[0, 2], [1, 3], [0, 3], [1, 2]];
export function manaSeatRotation(seatCount, forgeCount) {
  if (seatCount === 2 && forgeCount === 1) return [[0], [1]];
  if (seatCount === 4 && forgeCount === 2) return MANA_SEATS;
  if (seatCount === 4 && forgeCount === 1) {
    return [0, 1, 2, 3].map(forge => [0, 1, 2, 3].filter(seat => seat !== forge));
  }
  throw new Error("unsupported seat/Forge count");
}

const canonical = (v) => JSON.stringify(v, (_, x) =>
  x && typeof x === "object" && !Array.isArray(x)
    ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x);
function requireThat(ok, message) {
  if (!ok) throw new Error(message);
}
function splitManifest(m) {
  requireThat(m?.schemaVersion === 2, "schema 2 population manifest required");
  requireThat(m.seatCount === 4 && Number.isSafeInteger(m.games) && m.games > 0 &&
    m.games % 4 === 0 && Number.isSafeInteger(m.seedBase) && m.seedBase >= 0 &&
    Number.isSafeInteger(m.seedBase + m.games - 1), "four seats and a complete four-seed rotation required");
  requireThat(Array.isArray(m.wasms) && m.wasms.length <= 1 && Array.isArray(m.extra) &&
    m.extra.length === 0 && !m.learnedModel && !m.learnedModelContent,
    "fixed external ManaBot policy required; extra flags and learned policies are unsupported");
  requireThat(typeof m.engine === "string" && m.artifacts && typeof m.artifacts === "object",
    "engine and artifact hashes required");
  const { engine, artifacts, ...config } = m;
  const engineFiles = {}, fixedFiles = {};
  for (const [path, hash] of Object.entries(artifacts)) {
    requireThat(typeof hash === "string" && /^[a-f0-9]{64}$/.test(hash), "invalid artifact hash: " + path);
    if (dirname(path) === engine) engineFiles[basename(path)] = hash;
    else fixedFiles[path] = hash;
  }
  requireThat(engineFiles["forgeharness.js.wasm"] && engineFiles["forgeharness.js"],
    "Forge engine artifacts missing");
  for (const name of ["wasm.js", "wasm_bg.wasm", "manabot-pop.mjs", "manabot-game.mjs"]) {
    requireThat(Object.keys(fixedFiles).some(p => basename(p) === name), "fixed artifact missing: " + name);
  }
  return { config, engineFiles, fixedFiles };
}

function loadPopulation(dir) {
  const manifest = JSON.parse(readFileSync(join(dir, "population-plan.json"), "utf8"));
  const rows = new Map();
  for (const file of readdirSync(dir).filter(name => /^game-\d+\.json$/.test(name))) {
    const row = JSON.parse(readFileSync(join(dir, file), "utf8"));
    requireThat(Number.isSafeInteger(row.seed) && file === "game-" + row.seed + ".json" &&
      !rows.has(row.seed), "invalid or duplicate seed: " + file);
    rows.set(row.seed, row);
  }
  return { manifest, rows };
}

// Exact two-sided conditional sign/McNemar test, using log probabilities to avoid overflow.
export function pairedP(gains, losses) {
  const n = gains + losses, k = Math.min(gains, losses);
  if (!n || gains === losses) return 1;
  let logTerm = -n * Math.LN2;
  for (let i = 1; i <= k; i++) logTerm += Math.log(n - i + 1) - Math.log(i);
  let relative = 1, term = 1;
  for (let i = k; i > 0; i--) {
    term *= i / (n - i + 1);
    relative += term;
  }
  return Math.min(1, 2 * Math.exp(logTerm + Math.log(relative)));
}

function median(values) {
  const a = values.filter(Number.isFinite).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m-1] + a[m]) / 2;
}

function classify(row, seed, m, manaSeats, fixedFiles) {
  if (!row) return { result: null, reason: "missing" };
  requireThat(row.seed === seed, "seed mismatch: " + seed);
  const reason = row.outcome?.reason;
  if (reason !== "game:over" || !row.winnerId) {
    return { result: null, reason: reason === "game:over" ? "no_winner" : reason || "unknown" };
  }
  requireThat(row.format === "commander" && row.startingLife === 40 &&
    Array.isArray(row.decks) && row.decks.length === 4 &&
    Array.isArray(row.agents) && row.agents.length === 4, "unverified Commander result: " + seed);
  if (m.decks) requireThat(canonical(row.decks) === canonical(m.decks.split(",")), "deck mismatch: " + seed);
  for (let seat = 0; seat < 4; seat++) {
    const agent = row.agents[seat];
    if (manaSeats.includes(seat)) {
      requireThat(typeof agent === "string" && agent !== "forge-ai" &&
        fixedFiles[join(agent, "wasm.js")] && fixedFiles[join(agent, "wasm_bg.wasm")],
        "unbound external opponent: " + seed);
      if (m.wasms.length) requireThat(agent === m.wasms[0], "external opponent changed: " + seed);
    } else requireThat(agent === "forge-ai", "Forge seat mismatch: " + seed);
  }
  requireThat(manaSeats.every(seat => row.agents[seat] === row.agents[manaSeats[0]]), "mixed external opponents: " + seed);
  requireThat(/^player-[0-3]$/.test(row.winnerId), "invalid winner: " + seed);
  const seat = Number(row.winnerId.slice(7));
  return { result: manaSeats.includes(seat) ? "mana" : "forge", seat };
}

function armStats(rows) {
  const decided = rows.filter(x => x.classification.result);
  const undecided = rows.filter(x => !x.classification.result);
  const reasons = {};
  for (const {classification} of undecided) reasons[classification.reason] = (reasons[classification.reason] || 0) + 1;
  const latency = a => ({
    games: a.filter(x => x.row?.latency?.samples > 0).length,
    samples: a.reduce((s, x) => s + (x.row?.latency?.samples || 0), 0),
    medianGameP50Ms: median(a.filter(x => x.row?.latency?.samples > 0).map(x => x.row.latency.p50)),
    medianGameP90Ms: median(a.filter(x => x.row?.latency?.samples > 0).map(x => x.row.latency.p90)),
    medianGameP99Ms: median(a.filter(x => x.row?.latency?.samples > 0).map(x => x.row.latency.p99)),
  });
  return { forgeWins: decided.filter(x => x.classification.result === "forge").length,
    manaWins: decided.filter(x => x.classification.result === "mana").length,
    nonResults: undecided.length, nonResultReasons: reasons,
    medianDurationMs: median(decided.map(x => x.row.durationMs)),
    completedLatency: latency(decided), partialLatency: latency(undecided) };
}

export function comparePopulations(base, candidate) {
  const b = splitManifest(base.manifest), c = splitManifest(candidate.manifest);
  requireThat(canonical(b.config) === canonical(c.config), "population configuration differs");
  requireThat(canonical(b.fixedFiles) === canonical(c.fixedFiles), "fixed artifact hashes or paths differ");
  const {seedBase, games} = b.config;
  const rotation = manaSeatRotation(4, b.config.forgeCount ?? 2);
  for (const pop of [base, candidate]) {
    for (const seed of pop.rows.keys()) requireThat(seed >= seedBase && seed < seedBase + games, "unplanned seed: " + seed);
  }
  const arms = {base: [], candidate: []};
  const counts = {bothForge: 0, bothMana: 0, candidateOnly: 0, baseOnly: 0, incomplete: 0};
  const bySeed = [];
  for (let i = 0; i < games; i++) {
    const seed = seedBase + i, seats = rotation[i % 4];
    const br = base.rows.get(seed), cr = candidate.rows.get(seed);
    const bc = classify(br, seed, base.manifest, seats, b.fixedFiles);
    const cc = classify(cr, seed, candidate.manifest, seats, c.fixedFiles);
    // Compare actual deck and controller metadata, not merely requested input.
    if (bc.result && cc.result) {
      requireThat(canonical(br.decks) === canonical(cr.decks) && canonical(br.agents) === canonical(cr.agents),
        "actual decks or agents differ: " + seed);
      if (bc.result === cc.result) counts[bc.result === "forge" ? "bothForge" : "bothMana"]++;
      else counts[cc.result === "forge" ? "candidateOnly" : "baseOnly"]++;
    } else counts.incomplete++;
    arms.base.push({row: br, classification: bc});
    arms.candidate.push({row: cr, classification: cc});
    bySeed.push({seed, manaSeats: seats, base: bc, candidate: cc});
  }
  const complete = games - counts.incomplete;
  const delta = counts.candidateOnly - counts.baseOnly;
  return {schemaVersion: 1, plannedPairs: games, completePairs: complete, counts,
    sameEngine: canonical(b.engineFiles) === canonical(c.engineFiles),
    engineArtifacts: {base: b.engineFiles, candidate: c.engineFiles},
    base: armStats(arms.base), candidate: armStats(arms.candidate),
    pairedForgeWinRateDelta: complete ? delta / complete : null,
    // Bound the effect when each incomplete pair could favor either side.
    allPairsDeltaBounds: [(delta - counts.incomplete) / games, (delta + counts.incomplete) / games],
    exploratoryExactP: complete ? pairedP(counts.candidateOnly, counts.baseOnly) : null,
    bySeed, limitations: [
      "Comparative mixed-seat engine performance against one fixed external policy, not direct Forge-vs-Forge AI.",
      "Inference conditional on the selected pod and seeds; missing pairs and shared decks limit generalization.",
      "Latency is the observed mixed-controller response interval, not isolated Forge decision CPU time.",
      "Internal Forge action counts and strategic errors require separate decision instrumentation/probes.",
    ]};
}

export function compareDirectories(baseDir, candidateDir) {
  return comparePopulations(loadPopulation(resolve(baseDir)), loadPopulation(resolve(candidateDir)));
}
