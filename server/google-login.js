/* Logging in with Google: the customer picks their Google account on the page (orders.js), Google gives the page a signed
   note saying who they are, and we check that note here. It needs only GOOGLE_CLIENT_ID, which is public; there is no
   secret. The note is an "ID token": https://developers.google.com/identity/gsi/web/guides/verify-google-id-token */
import { createPublicKey, verify } from "node:crypto";

const KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const CLOCK_SLACK = 60; // seconds our clock may differ from Google's
const readPart = (part) => JSON.parse(Buffer.from(part, "base64url").toString());

export function createGoogleLogin(clientId) {
  let keys = new Map(), goodUntil = 0, readAt = 0, reading = null;

  // Google's public keys, which it changes every few days. Kept for as long as Google says
  async function readKeys() {
    const r = await fetch(KEYS_URL, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error(`Google's keys: ${r.status}`);
    const seconds = Number(/max-age=(\d+)/.exec(r.headers.get("cache-control") || "")?.[1]) || 3600;
    keys = new Map((await r.json()).keys.map((k) => [k.kid, createPublicKey({ key: k, format: "jwk" })]));
    readAt = Date.now(); goodUntil = readAt + seconds * 1000;
  }
  async function keyFor(kid) {
    // a key we don't know may be a new one; made-up ones can't make us ask Google more than once a minute
    if (Date.now() > goodUntil || (!keys.has(kid) && Date.now() - readAt > 60_000)) await (reading ||= readKeys().finally(() => { reading = null; }));
    return keys.get(kid);
  }

  return {
    isOn: Boolean(clientId),
    /* who the note is about: { id, email }. null: not a good note. Throws only if Google's keys can't be read */
    async check(credential) {
      const parts = String(credential || "").split(".");
      if (parts.length !== 3) return null;
      let head, who;
      try { head = readPart(parts[0]); who = readPart(parts[1]); } catch { return null; }
      if (head?.alg !== "RS256" || !who) return null;
      const key = await keyFor(head.kid);
      if (!key || !verify("RSA-SHA256", Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2], "base64url"))) return null;
      // signed by Google, but it must also be for this website, still in time, and with an email Google has checked
      const now = Date.now() / 1000;
      if (!ISSUERS.includes(who.iss) || who.aud !== clientId || !(who.exp > now - CLOCK_SLACK) || !who.sub || !who.email || who.email_verified !== true) return null;
      return { id: String(who.sub), email: String(who.email).toLowerCase() };
    },
  };
}
