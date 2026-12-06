#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const forge = resolve(process.argv[2] ?? join(root, "forge"));
const jar = resolve(process.argv[3] ?? join(root, "forge-harness", "target", "forge-harness-jar-with-dependencies.jar"));
const patch = join(root, "patches", "forge-ai-commander-block-threat.patch");
const probe = join(root, "forge-harness", "src", "test", "java", "forge", "harness", "common", "CommanderBlockThreatProbe.java");
const rels = ["ComputerUtilCombat.java", "AiBlockController.java"].map(name =>
  join("forge-ai", "src", "main", "java", "forge", "ai", name));
const pin = run("bash", [join(root, "scripts", "bootstrap-forge.sh"), "--print-pin"]);
const java = name => process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin", name) : name;

function run(binary, args, cwd = root) {
  const result = spawnSync(binary, args, { cwd, encoding: "utf8", timeout: 120000 });
  if (result.error || result.status !== 0) {
    throw new Error(`${binary} ${args.join(" ")}: ${result.stderr || result.stdout || result.error}`);
  }
  return result.stdout.trim();
}

if (!rels.every(rel => existsSync(join(forge, rel))) || !existsSync(jar)) {
  throw new Error("Pinned Forge source and built forge-harness jar required. Optional args: <forge-path> <harness-jar>.");
}
assert.equal(run("git", ["-C", forge, "rev-parse", "HEAD"]), pin);
assert.equal(run("git", ["-C", forge, "status", "--porcelain"]), "");

const scratch = mkdtempSync(join(tmpdir(), "forge-commander-block-"));
try {
  const patchedFiles = rels.map(rel => {
    const file = join(scratch, rel);
    mkdirSync(dirname(file), { recursive: true });
    copyFileSync(join(forge, rel), file);
    return file;
  });
  run("git", ["init", "-q"], scratch);
  run("git", ["apply", "--check", patch], scratch);
  run("git", ["apply", patch], scratch);
  const compiledProbe = join(scratch, "probe");
  const compiledOverlay = join(scratch, "overlay");
  mkdirSync(compiledProbe);
  mkdirSync(compiledOverlay);
  run(java("javac"), ["-cp", jar, "-d", compiledProbe, probe]);
  const className = "forge.harness.common.CommanderBlockThreatProbe";
  const pattern = /COMMANDER_BLOCK_THREAT unblocked=(\d+) assigned=(\d+) blocked=(\d+) danger=(\d+) serious=(\d+) trample=(\d+) shielded=(\d+) tallShield=(\d+) deathtouchTrample=(\d+) mandatoryAsUnblocked=(\d+) optionalAsUnblocked=(\d+)/;
  const measure = (extra, fixed) => {
    const output = run(java("java"), ["-Duser.home=" + scratch, "-Dforge.synchronous=true",
      "-cp", [...extra, compiledProbe, jar].join(":"), className, join(forge, "forge-gui"), String(fixed)], scratch);
    const match = output.match(pattern);
    if (!match) throw new Error("No threat measurement in " + output);
    const blocks = output.split(/\r?\n/).filter(line => line.startsWith("FULL_BLOCK "));
    assert.equal(blocks.length, 23);
    return { threat: match.slice(1).map(Number), blocks };
  };
  const baseline = measure([], false);
  assert.deepEqual(baseline.threat, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0], "Upstream handles blocked threats, but misses deathtouch trample and as-unblocked cases");
  run(java("javac"), ["-cp", jar, "-d", compiledOverlay, ...patchedFiles]);
  const patched = measure([compiledOverlay], true);
  assert.deepEqual(patched.threat, [1, 0, 0, 0, 0, 1, 0, 0, 1, 1, 1], "Patch must preserve unblocked/trample threats and clear blocked-only threat");
  const changes = baseline.blocks.flatMap((before, i) =>
    before === patched.blocks[i] ? [] : [[before, patched.blocks[i]]]);
  assert.equal(changes.length, 6);
  for (const [before, after] of changes) {
    assert.match(before, / later (solo|split|global-limit) cmd=0 other=0 threat=true legal=true$/);
    assert.equal(after, before.replace("cmd=0", "cmd=1").replace("threat=true", "threat=false"));
  }
  console.log("FORGE_COMMANDER_BLOCK RED=" + baseline.threat.join(",") +
    " GREEN=" + patched.threat.join(",") + " multiplayer=6 corrected/23 legal,17 unchanged pin=" + pin);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
