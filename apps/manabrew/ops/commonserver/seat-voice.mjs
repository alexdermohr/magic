import { once } from "node:events";
import {
  chmodSync,
  linkSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  rmdirSync,
  statSync,
  unlinkSync,
} from "node:fs";
import { createServer, validateHeaderValue } from "node:http";
import { createConnection, createServer as createSocketServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { request, SeatError } from "./seat-client.mjs";

const SUBJECT_HEADER = "x-manabrew-seat-user";
const BODY_LIMIT = 96 * 1024;
const SETUP_MS = 15_000;
const ATTACH_MS = 10_000;
const CALLS_URL = "https://api.openai.com/v1/realtime/calls";
const PAGE = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>ManaBrew Realtime seat</title>
<main>
  <h1>ManaBrew Realtime seat</h1>
  <form>
    <p><label>Game ID <input name="game" required autocomplete="off"></label></p>
    <p><label>Seat ID <input name="seat" required autocomplete="off" placeholder="player-0"></label></p>
    <button>Start voice</button>
    <button id="end" type="button" disabled>Return control to Dot</button>
  </form>
  <p id="status" role="status"></p>
  <audio autoplay controls playsinline></audio>
</main>
<script type="module" src="/voice.js"></script>
</html>`;

const denied = () =>
  new SeatError("grantUnavailable", "No verified grant-only Realtime session is available");
const invalid = () => new SeatError("invalidRequest", "Invalid voice request");
const alreadyServing = () => new SeatError("alreadyServing", "The voice socket path is in use");
const socketStat = (path) => lstatSync(path, { bigint: true, throwIfNoEntry: false });
const sameSocket = (first, current) =>
  current?.isSocket() &&
  current.dev === first.dev &&
  current.ino === first.ino &&
  current.birthtimeNs === first.birthtimeNs &&
  current.uid === first.uid &&
  current.mode === first.mode;

async function lockVoiceDirectory(directory) {
  const { dev, ino } = statSync(directory, { bigint: true });
  const lock = createSocketServer((connection) => connection.destroy());
  // Linux drops the abstract socket on exit, even if the published socket is left behind.
  lock.listen(`\0manabrew-seat-voice-${dev}-${ino}`);
  await once(lock, "listening");
  return lock;
}

async function removeStaleSocket(path) {
  const previous = socketStat(path);
  if (!previous) return;
  if (!previous.isSocket() || previous.uid !== BigInt(process.getuid())) throw alreadyServing();

  const probe = createConnection({ path, signal: AbortSignal.timeout(1_000) });
  try {
    await once(probe, "connect");
  } catch (error) {
    if (error.code !== "ECONNREFUSED") throw error;
    const current = socketStat(path);
    if (!sameSocket(previous, current) || current.ctimeNs !== previous.ctimeNs)
      throw alreadyServing();
    unlinkSync(path);
    return;
  } finally {
    probe.destroy();
  }
  throw alreadyServing();
}

const scopeOf = ({ game, seat }) => {
  if (typeof game !== "string" || !game || typeof seat !== "string" || !/^player-\d+$/.test(seat))
    throw invalid();
  return { game, seat };
};

async function jsonBody(incoming) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of incoming) {
    bytes += chunk.length;
    if (bytes > BODY_LIMIT) throw invalid();
    chunks.push(chunk);
  }
  let value;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw invalid();
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalid();
  return value;
}

async function exchange(admission, sdp, signal) {
  const body = new FormData();
  body.set("sdp", sdp);
  body.set(
    "session",
    JSON.stringify({
      type: "realtime",
      model: "gpt-realtime",
      audio: { input: { turn_detection: { type: "server_vad", create_response: false } } },
    }),
  );
  const response = await admission.request(CALLS_URL, {
    method: "POST",
    body,
    signal,
    redirect: "error",
  });
  if (!response.ok)
    throw new SeatError("providerUnavailable", "Realtime could not open a voice session");
  const answer = await response.text();
  if (!answer.startsWith("v=0") || Buffer.byteLength(answer) > BODY_LIMIT)
    throw new SeatError("providerUnavailable", "Realtime returned an invalid SDP answer");
  return answer;
}

export class SeatVoice {
  constructor({ socket, origin, subject, reserve }) {
    const parsed = new URL(origin);
    if (
      parsed.origin !== origin ||
      parsed.protocol !== "https:" ||
      typeof subject !== "string" ||
      !subject ||
      subject.trim() !== subject
    )
      throw new SeatError(
        "usage",
        "Voice requires an HTTPS origin and an authenticated seat subject",
      );
    validateHeaderValue(SUBJECT_HEADER, subject);
    Object.assign(this, { socket, origin, subject, reserve });
  }

  async seatCall(command, payload, signal) {
    const reply = await request(this.socket, { command, ...payload }, signal);
    if (!reply.ok) throw new SeatError(reply.error.code, reply.error.message);
    return reply.result;
  }

  async open(input, signal) {
    if (!this.reserve) throw denied();
    if (this.opening || this.active)
      throw new SeatError("controllerBusy", "Realtime already controls this seat");
    this.opening = true;
    let admission;
    let session;
    try {
      const scope = scopeOf(input);
      if (typeof input.sdp !== "string" || !input.sdp.startsWith("v=0")) throw invalid();
      const setup = AbortSignal.any([signal, AbortSignal.timeout(SETUP_MS)]);
      await this.seatCall("controllerCheck", scope, setup);
      admission = await this.reserve(scope, setup);
      setup.throwIfAborted();
      if (
        !Number.isSafeInteger(admission?.expiresAt) ||
        admission.expiresAt <= Date.now() ||
        typeof admission.request !== "function" ||
        typeof admission.close !== "function"
      )
        throw denied();
      const { id, expiresAt } = await this.seatCall("controllerClaim", {
        ...scope,
        expiresAt: admission.expiresAt,
      });
      session = { scope: { ...scope, controller: id }, admission, stop: new AbortController() };
      this.active = session;
      session.deadline = setTimeout(() => void this.end(session), expiresAt - Date.now()).unref();
      const answer = await exchange(
        admission,
        input.sdp,
        AbortSignal.any([setup, session.stop.signal]),
      );
      setup.throwIfAborted();
      session.stop.signal.throwIfAborted();
      session.attach = setTimeout(() => void this.end(session), ATTACH_MS).unref();
      return { controller: id, sdp: answer };
    } catch (error) {
      if (session) await this.end(session);
      else if (typeof admission?.close === "function")
        await Promise.resolve()
          .then(() => admission.close())
          .catch(() => {});
      throw error;
    } finally {
      this.opening = false;
    }
  }

  async end(session) {
    if (this.active !== session) return;
    this.active = null;
    clearTimeout(session.deadline);
    clearTimeout(session.attach);
    session.stop.abort();
    await Promise.allSettled([
      this.seatCall("controllerRelease", session.scope, AbortSignal.timeout(2_000)),
      Promise.resolve().then(() => session.admission.close()),
    ]);
  }

  async decisions(session, outgoing, signal) {
    if (session.streaming)
      throw new SeatError("controllerBusy", "A decision stream is already open for this seat");
    session.streaming = true;
    clearTimeout(session.attach);
    const live = AbortSignal.any([signal, session.stop.signal]);
    let after;
    outgoing.writeHead(200, {
      "content-type": "application/x-ndjson",
      "cache-control": "no-store",
    });
    outgoing.flushHeaders();
    try {
      while (!live.aborted) {
        const result = await this.seatCall("controllerDecision", { ...session.scope, after }, live);
        after = result.opening;
        if (!outgoing.write(`${JSON.stringify(result)}\n`))
          await once(outgoing, "drain", { signal: live });
      }
    } finally {
      outgoing.end();
      await this.end(session);
    }
  }

  async handle(incoming, outgoing) {
    const reply = (status, body, type = "application/json") => {
      outgoing.writeHead(status, {
        "cache-control": "no-store",
        "content-type": type,
        "x-content-type-options": "nosniff",
        "content-security-policy":
          "default-src 'none'; script-src 'self'; connect-src 'self'; media-src 'self' blob:; frame-ancestors 'none'",
      });
      outgoing.end(type === "application/json" ? JSON.stringify(body) : body);
    };
    if (incoming.headers[SUBJECT_HEADER] !== this.subject) return reply(403);
    if (incoming.method === "GET" && incoming.url === "/voice")
      return reply(200, PAGE, "text/html");
    if (incoming.method === "GET" && incoming.url === "/voice.js")
      return reply(
        200,
        readFileSync(new URL("./seat-voice-browser.mjs", import.meta.url)),
        "text/javascript",
      );
    if (incoming.url !== "/voice") return reply(404);
    if (incoming.method !== "POST") return reply(405);
    if (incoming.headers.origin !== this.origin) return reply(403);
    if (incoming.headers["content-type"] !== "application/json") return reply(415);
    if (Number(incoming.headers["content-length"]) > BODY_LIMIT) return reply(413);
    const gone = new AbortController();
    outgoing.on("close", () => gone.abort());
    try {
      const input = await jsonBody(incoming);
      if (input.op === "open") return reply(200, await this.open(input, gone.signal));
      if (input.op === "check") {
        if (!this.reserve) throw denied();
        await this.seatCall("controllerCheck", scopeOf(input), gone.signal);
        return reply(200, { ok: true });
      }
      const session = this.active;
      if (!session || input.controller !== session.scope.controller) {
        if (input.op === "end") return reply(200, { ok: true });
        throw new SeatError("staleController", "This controller no longer owns the seat");
      }
      if (input.op === "events") return await this.decisions(session, outgoing, gone.signal);
      if (input.op === "end") {
        await this.end(session);
        return reply(200, { ok: true });
      }
      const live = AbortSignal.any([gone.signal, session.stop.signal]);
      if (input.op === "context")
        return reply(
          200,
          await this.seatCall(
            "controllerContext",
            {
              ...session.scope,
              cursor: input.cursor,
              limit: input.limit,
              publicOnly: input.publicOnly === true,
            },
            live,
          ),
        );
      if (input.op === "answer" && typeof input.prompt === "string")
        return reply(
          200,
          await this.seatCall(
            "answer",
            {
              ...session.scope,
              prompt: input.prompt,
              output: input.answer,
              waitMs: 0,
              brief: true,
            },
            live,
          ),
        );
      throw invalid();
    } catch (error) {
      if (gone.signal.aborted || outgoing.headersSent) return;
      const code = error instanceof SeatError ? error.code : "voiceUnavailable";
      reply(code === "grantUnavailable" ? 503 : code === "invalidRequest" ? 400 : 409, {
        error: code,
      });
    }
  }

  async listen(path) {
    path = resolve(path);
    const directory = dirname(path);
    const server = createServer((incoming, outgoing) => {
      void this.handle(incoming, outgoing).catch(() => outgoing.destroy());
    });
    let lock;
    let staging;
    let published;
    server.once("close", () => {
      try {
        if (published && sameSocket(published, socketStat(path))) unlinkSync(path);
      } catch {
        // A later start can verify any socket left behind.
      } finally {
        lock?.close();
      }
    });
    try {
      lock = await lockVoiceDirectory(directory);
      // Node unlinks its bind path on close. Publish the listening inode at a separate path.
      staging = mkdtempSync(join(directory, ".v"));
      const local = join(staging, "s");
      const listening = once(server, "listening");
      server.listen(local);
      await listening;
      chmodSync(local, 0o600);
      await removeStaleSocket(path);
      const bound = socketStat(local);
      linkSync(local, path);
      published = bound;
      unlinkSync(local);
      rmdirSync(staging);
      return server;
    } catch (error) {
      await new Promise((done) => server.close(done));
      if (staging) {
        try {
          rmdirSync(staging);
        } catch {}
      }
      if (error.code === "EADDRINUSE" || error.code === "EEXIST") throw alreadyServing();
      throw error;
    }
  }
}
