/* A small stand-in for Supabase in front of the local database, so the site and the admin work unchanged: the same
   addresses (/rest/v1, /auth/v1, /storage/v1) and the same answers. It listens on this computer only. */
import { createServer } from "node:http";
import pg from "pg";
import { AuthError, createAuth, readToken } from "./auth.js";
import { ApiError, fromDatabase, readSchema, rest } from "./rest.js";
import { API_PORT, DB } from "./settings.js";
import { storage } from "./storage.js";

const LARGEST = 20 * 1024 * 1024;

export async function startSupabase(keys) {
  const pool = new pg.Pool({ ...DB, max: 10 });
  pool.on("error", () => {}); // the database closing down
  const auth = createAuth(pool, keys.jwt);

  // tables and functions are read once, and again when a migration says "notify pgrst"
  let schema = null;
  const readAgain = () => { schema = null; };
  const ear = new pg.Client(DB);
  ear.on("error", () => {}); ear.on("notification", readAgain);
  await ear.connect();
  await ear.query("listen pgrst");

  /* the work of one request: one transaction, as the person asking, so the database's security rules apply to them */
  async function asPerson({ role, claims }, req, path, work) {
    const db = await pool.connect();
    try {
      await db.query("begin");
      await db.query("select set_config('role', $1, true), set_config('request.jwt.claims', $2, true), set_config('request.headers', $3, true), set_config('request.method', $4, true), set_config('request.path', $5, true), set_config('search_path', 'public, extensions', true)",
        [role, JSON.stringify(claims ?? { role }), JSON.stringify(req.headers), req.method, path]);
      const answer = await work((sql, values) => db.query(sql, values));
      await db.query("commit");
      return answer;
    } catch (e) { await db.query("rollback").catch(() => {}); throw e; } finally { db.release(); }
  }

  /* the keys and the login sent with a request */
  function whoIs(req) {
    const key = String(req.headers.apikey || ""), bearer = /^Bearer (.+)$/i.exec(req.headers.authorization || "")?.[1];
    if (key !== keys.secret && key !== keys.publishable) return null;
    if (bearer && bearer !== key) { const claims = readToken(bearer, keys.jwt); return claims ? { role: "authenticated", claims } : null; }
    return { role: key === keys.secret ? "service_role" : "anon", claims: null };
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://local"), [, area, rest1] = /^\/(rest|auth|storage)\/v1\/(.*)$/.exec(url.pathname) || [];
    const send = (status, body, headers = {}) => { res.writeHead(status, { ...(typeof body === "string" && { "Content-Type": "application/json; charset=utf-8" }), ...headers }); res.end(req.method === "HEAD" ? undefined : body); };
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Expose-Headers", "Content-Range, X-Total-Count");
    if (req.method === "OPTIONS") return send(204, undefined, { "Access-Control-Allow-Methods": "GET, HEAD, POST, PUT, PATCH, DELETE", "Access-Control-Allow-Headers": req.headers["access-control-request-headers"] || "*", "Access-Control-Max-Age": "600" });
    if (url.pathname === "/kaapi-local") return send(200, '{"kaapiLocal":true}');
    if (!area) return send(404, '{"message":"not found"}');
    const path = decodeURIComponent(rest1);
    let person = null;
    try {
      const chunks = []; let size = 0;
      for await (const chunk of req) { if ((size += chunk.length) > LARGEST) return send(413, '{"message":"too large"}'); chunks.push(chunk); }
      const body = Buffer.concat(chunks), ask = { method: req.method, path, query: url.searchParams, headers: req.headers, body };
      const isOpen = (area === "storage" && path.startsWith("object/public/")) || (area === "auth" && path === "verify"); // opened as plain links
      person = whoIs(req) || (isOpen ? { role: "anon", claims: null } : null);
      if (!person) throw area === "auth" ? new AuthError(403, "bad_jwt", "invalid JWT or API key") : new ApiError(401, "PGRST301", "JWT invalid or expired, or wrong API key");

      if (area === "auth") {
        const answer = await auth({ ...ask, claims: person.claims, isServer: person.role === "service_role" });
        return answer?.redirect ? send(303, undefined, { Location: answer.redirect }) : answer ? send(200, JSON.stringify(answer)) : send(204);
      }
      if (area === "storage") {
        const answer = await asPerson(person, req, url.pathname, (run) => storage({ ...ask, run, pool, claims: person.claims }));
        return send(answer.status, answer.body ?? JSON.stringify(answer.json), answer.headers);
      }
      schema ??= await readSchema(pool);
      const answer = await asPerson(person, req, url.pathname, (run) => rest({ ...ask, run, schema }));
      return send(answer.status, answer.text || undefined, answer.headers);
    } catch (problem) {
      const e = area === "rest" ? fromDatabase(problem, person?.role) : problem, status = e.status || 500;
      if (status === 500 || e.code === "LOCAL") console.error(`[local database] ${req.method} ${url.pathname}:`, e.message);
      if (area === "auth") return send(status, JSON.stringify({ code: status, error_code: e.status ? e.code : "unexpected_failure", msg: e.message }));
      if (area === "storage") return send(status, JSON.stringify({ statusCode: String(status), error: e.error || "Error", message: e.message }));
      return send(status, JSON.stringify({ code: e.code ?? null, message: e.message, details: e.details ?? null, hint: e.hint ?? null }));
    }
  });
  await new Promise((ok, no) => server.once("error", no).listen(API_PORT, "127.0.0.1", ok));
  return { pool, readAgain, stop: async () => { server.closeAllConnections(); server.close(); await ear.end().catch(() => {}); await pool.end().catch(() => {}); } };
}
