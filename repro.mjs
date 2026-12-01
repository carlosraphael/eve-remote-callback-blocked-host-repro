// Runs `parent` and `child` under `eve start` on 127.0.0.1. `parent` calls `child` as a remote agent
// (agents/parent/agent/subagents/child.ts). The parent's callback origin is WORKFLOW_LOCAL_BASE_URL:
//   1. a hostname that resolves to 127.0.0.1 (CALLBACK_HOST, default 127.0.0.1.nip.io)
//   2. the literal 127.0.0.1
// Neither callback can be delivered outside `eve dev`; the difference is how the parent's call ends.
import { spawn } from "node:child_process";
import { lookup } from "node:dns/promises";
import { rmSync } from "node:fs";
import { Client } from "eve/client";

// eve start can keep running (and spinning) after SIGTERM once it has served a run: escalate to
// SIGKILL, and kill every server group this script started when it exits, even on error or Ctrl-C.
const groups = new Set();
const track = (p) => (groups.add(p.pid), p);
const stopGroup = (pid) => {
  try { process.kill(-pid, "SIGTERM"); } catch {}
  setTimeout(() => { try { process.kill(-pid, "SIGKILL"); } catch {} }, 3000).unref();
};
process.on("exit", () => { for (const g of groups) try { process.kill(-g, "SIGKILL"); } catch {} });
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => process.exit(130));

const WAIT_MS = Number(process.env.WAIT_MS ?? 30000);
const host = process.env.CALLBACK_HOST ?? "127.0.0.1.nip.io";
const eve = new URL("node_modules/.bin/eve", import.meta.url).pathname;

const resolved = await lookup(host, { all: true }).catch((error) => error);
if (!Array.isArray(resolved) || !resolved.some(({ address }) => address === "127.0.0.1")) {
  console.error(`${host} must resolve to 127.0.0.1 (got ${JSON.stringify(resolved)}).`);
  console.error("Set CALLBACK_HOST to any hostname that does, other than localhost or *.localhost,");
  console.error("for example after adding `127.0.0.1 callback.test` to /etc/hosts.");
  process.exit(1);
}

function start(name, port, env) {
  const cwd = new URL(`agents/${name}/`, import.meta.url).pathname;
  rmSync(`${cwd}.eve/.workflow-data`, { recursive: true, force: true });
  const child = track(spawn(eve, ["start", "--port", String(port), "--host", "127.0.0.1"], {
    cwd,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, EVE_DEV: "", VERCEL: "", VERCEL_ENV: "", ...env },
  }));
  child.log = "";
  child.stdout.on("data", (chunk) => (child.log += chunk));
  child.stderr.on("data", (chunk) => (child.log += chunk));
  return child;
}

async function ready(origin) {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${origin}/eve/v1/health`)).ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`not ready: ${origin}`);
}

async function run(callbackHost) {
  const child = start("child", 3521, {});
  const parent = start("parent", 3520, {
    CHILD_URL: "http://127.0.0.1:3521",
    WORKFLOW_LOCAL_BASE_URL: `http://${callbackHost}:3520`,
  });
  try {
    await ready("http://127.0.0.1:3521");
    await ready("http://127.0.0.1:3520");
    const client = new Client({ baseUrl: "http://127.0.0.1:3520" });
    const { delivery } = await client.sessions.create({ message: "go" });
    const started = Date.now();
    const events = [];
    const drain = (async () => {
      for await (const event of delivery.stream()) events.push(event);
    })();
    const ended = await Promise.race([
      drain.then(() => true),
      new Promise((resolve) => setTimeout(() => resolve(false), WAIT_MS)),
    ]);
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    const settled = events.find((event) => event.type === "call.settled")?.data;
    const refused = child.log.match(/Callback delivery refused: [^\n]*/)?.[0];
    return { ended, seconds, settled, refused, types: events.map((event) => event.type).filter((type) => /^(task|call|child|turn)\./.test(type)) };
  } finally {
    for (const p of [parent, child]) {
      try {
        stopGroup(p.pid);
      } catch {}
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

function report(label, result) {
  console.log(`\n${label}`);
  console.log(`  parent events: ${result.types.join(" ")}`);
  if (result.settled) {
    const error = result.settled.error?.message ?? result.settled.error;
    console.log(`  call.settled: ${result.settled.outcome}${error ? ` (${String(error).slice(0, 260)})` : ""}`);
  }
  console.log(`  child log: ${result.refused ?? "no refused callback"}`);
  console.log(
    result.ended
      ? `  parent turn ended after ${result.seconds}s`
      : `  parent turn still open after ${result.seconds}s (no call.settled)`,
  );
}

const named = await run(host);
report(`1. callback host ${host} (resolves to 127.0.0.1)`, named);
const literal = await run("127.0.0.1");
report("2. callback host 127.0.0.1 (literal)", literal);

console.log("\nexpected: 1 fails at session start, like 2.");
console.log(
  named.ended && named.settled?.outcome === "failed"
    ? "current:  as expected."
    : "current:  1 waits forever. The child accepted the session, then refused the callback.",
);
process.exit(0);
