/* Staff logins for the local database, with the same answers as Supabase Auth. No email is ever sent: the invite and
   "set a new password" links are printed in the terminal instead. */
import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { API_URL, SITE_URL } from "./settings.js";

const HOUR = 3600;
export class AuthError extends Error { constructor(status, code, message) { super(message); Object.assign(this, { status, code }); } }

const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const sign = (text, secret) => createHmac("sha256", secret).update(text).digest("base64url");
/* who a login token is for; null when it isn't one of ours, or has run out */
export function readToken(token, secret) {
  const [head, claims, seal] = String(token).split(".");
  if (!seal) return null;
  const right = Buffer.from(sign(`${head}.${claims}`, secret)), given = Buffer.from(seal);
  if (right.length !== given.length || !timingSafeEqual(right, given)) return null;
  const who = JSON.parse(Buffer.from(claims, "base64url"));
  return who.exp > Date.now() / 1000 ? who : null;
}

export const hashPassword = (password, salt = randomBytes(16).toString("hex")) => `${salt}:${scryptSync(password, salt, 32).toString("hex")}`;
const isPassword = (password, saved) => Boolean(saved) && hashPassword(password, saved.split(":")[0]) === saved;

const userOut = (u) => ({
  id: u.id, aud: "authenticated", role: "authenticated", email: u.email, phone: "", email_confirmed_at: u.email_confirmed_at ?? undefined, confirmed_at: u.email_confirmed_at ?? undefined,
  invited_at: u.invited_at ?? undefined, last_sign_in_at: u.last_sign_in_at ?? undefined, app_metadata: u.raw_app_meta_data, user_metadata: u.raw_user_meta_data, identities: [], created_at: u.created_at, updated_at: u.updated_at,
});

export function createAuth(pool, secret) {
  const one = async (sql, values) => (await pool.query(sql, values)).rows[0];
  const findEmail = (email) => one("select * from auth.users where email = $1", [String(email || "").trim().toLowerCase()]);

  async function session(user, sessionId = randomUUID()) {
    const now = Math.floor(Date.now() / 1000), refresh = randomBytes(16).toString("hex");
    await pool.query("insert into auth.refresh_tokens (token, user_id, session_id) values ($1, $2, $3)", [refresh, user.id, sessionId]);
    const text = `${part({ alg: "HS256", typ: "JWT" })}.${part({ iss: `${API_URL}/auth/v1`, sub: user.id, aud: "authenticated", role: "authenticated", email: user.email, session_id: sessionId, aal: "aal1", iat: now, exp: now + HOUR })}`;
    return { access_token: `${text}.${sign(text, secret)}`, token_type: "bearer", expires_in: HOUR, expires_at: now + HOUR, refresh_token: refresh, user: userOut(user) };
  }
  const signedIn = (userId) => one("update auth.users set last_sign_in_at = now(), email_confirmed_at = coalesce(email_confirmed_at, now()) where id = $1 returning *", [userId]);
  async function printLink(user, type, redirectTo) {
    const token = randomBytes(20).toString("hex");
    await pool.query("insert into auth.email_links (token, user_id, type) values ($1, $2, $3)", [token, user.id, type]);
    const link = `${API_URL}/auth/v1/verify?${new URLSearchParams({ token, type, redirect_to: redirectTo || `${SITE_URL}/admin.html` })}`;
    console.log(`\n  ✉ Not sent, as this is the local test site. ${type === "invite" ? "Invite" : "New password"} link for ${user.email}:\n    ${link}\n`);
  }

  /* claims: who is asking; isServer: with the secret key */
  return async function auth({ method, path, query, body, claims, isServer }) {
    const data = body.length ? JSON.parse(body) : {}, route = `${method} ${path}`;
    const needUser = async () => (claims?.sub && await one("select * from auth.users where id = $1", [claims.sub])) || Promise.reject(new AuthError(403, "user_not_found", "User from sub claim in JWT does not exist"));

    if (route === "POST token" && query.get("grant_type") === "password") {
      const user = await findEmail(data.email);
      if (!user || !isPassword(String(data.password), user.encrypted_password)) throw new AuthError(400, "invalid_credentials", "Invalid login credentials");
      return session(await signedIn(user.id));
    }
    if (route === "POST token" && query.get("grant_type") === "refresh_token") {
      const old = await one("select r.session_id, u.* from auth.refresh_tokens r join auth.users u on u.id = r.user_id where r.token = $1", [String(data.refresh_token)]);
      if (!old) throw new AuthError(400, "refresh_token_not_found", "Invalid Refresh Token: Refresh Token Not Found");
      return session(old, old.session_id); // the old one still works, so two tabs refreshing at once both stay logged in
    }
    if (route === "GET user") return userOut(await needUser());
    if (route === "PUT user") {
      const user = await needUser(), password = String(data.password ?? "");
      if (Object.keys(data).some((k) => data[k] != null && !["password", "code_challenge", "code_challenge_method"].includes(k))) throw new AuthError(400, "validation_failed", "Only the password can be changed on the local test site");
      if (password.length < 6) throw new AuthError(422, "weak_password", "Password should be at least 6 characters.");
      if (isPassword(password, user.encrypted_password)) throw new AuthError(422, "same_password", "New password should be different from the old password.");
      return userOut(await one("update auth.users set encrypted_password = $2, updated_at = now() where id = $1 returning *", [user.id, hashPassword(password)]));
    }
    if (route === "POST logout") {
      if (claims?.session_id) await pool.query("delete from auth.refresh_tokens where session_id = $1", [claims.session_id]);
      return null;
    }
    if (route === "POST recover") {
      const user = await findEmail(data.email);
      if (user) await printLink(user, "recovery", query.get("redirect_to"));
      return {};
    }
    if (route === "GET verify") {
      const link = await one("delete from auth.email_links where token = $1 returning *", [query.get("token")]);
      let to = query.get("redirect_to") || "";
      if (!/^http:\/\/(localhost|127\.0\.0\.1|10\.[\d.]+|192\.168\.[\d.]+|172\.[\d.]+)(:\d+)?\//.test(to)) to = `${SITE_URL}/admin.html`; // never send a login to another website
      if (!link || link.expires_at < new Date()) return { redirect: `${to}#${new URLSearchParams({ error: "access_denied", error_code: "otp_expired", error_description: "Email link is invalid or has expired" })}` };
      const { user: _, ...login } = await session(await signedIn(link.user_id));
      return { redirect: `${to}#${new URLSearchParams({ ...login, type: link.type })}` };
    }

    if (!isServer) throw new AuthError(403, "not_admin", "User not allowed");
    if (route === "GET admin/users") {
      const size = Number(query.get("per_page")) || 50, page = Number(query.get("page")) || 1;
      return { users: (await pool.query("select * from auth.users order by created_at desc limit $1 offset $2", [size, (page - 1) * size])).rows.map(userOut), aud: "authenticated" };
    }
    if (route === "POST invite") {
      if (await findEmail(data.email)) throw new AuthError(422, "email_exists", "A user with this email address has already been registered");
      const user = await one("insert into auth.users (email, invited_at, raw_user_meta_data) values ($1, now(), $2) returning *", [String(data.email).trim().toLowerCase(), data.data || {}]);
      await printLink(user, "invite", query.get("redirect_to"));
      return userOut(user);
    }
    const asked = /^GET admin\/users\/([0-9a-f-]{36})$/.exec(route)?.[1];
    if (asked) return userOut(await one("select * from auth.users where id = $1", [asked]) || (() => { throw new AuthError(404, "user_not_found", "User not found"); })());
    const userId = /^DELETE admin\/users\/([0-9a-f-]{36})$/.exec(route)?.[1];
    if (userId) {
      const gone = await one("delete from auth.users where id = $1 returning *", [userId]);
      if (!gone) throw new AuthError(404, "user_not_found", "User not found");
      return userOut(gone);
    }
    throw new AuthError(404, "not_found", `The local test database doesn't support this login request yet: ${route}`);
  };
}
