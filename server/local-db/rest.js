/* The part of Supabase's Data API (PostgREST) that this project uses, for the local database: reading and saving tables with
   .select .eq .or .order .range …, and .rpc. It follows the same security rules, as the database itself checks them.
   Anything not covered answers with the error code LOCAL, and says so, rather than give a wrong answer. */
const MOST_ROWS = 1000; // as in Supabase
const id = (name) => `"${String(name).replaceAll('"', '""')}"`;

export class ApiError extends Error {
  constructor(status, code, message, { details = null, hint = null } = {}) { super(message); Object.assign(this, { status, code, details, hint }); }
}
const unsupported = (what) => new ApiError(400, "LOCAL", `The local test database doesn't support this yet: ${what} (server/local-db/rest.js)`);

/* a database error, with the status Supabase gives it */
export function fromDatabase(e, role) {
  if (e instanceof ApiError || !/^[0-9A-Z]{5}$/.test(e.code || "")) return e;
  const status = e.code === "42501" ? (role === "anon" ? 401 : 403) : ["23503", "23505"].includes(e.code) ? 409 : ["42P01", "42883"].includes(e.code) ? 404 : /^(08|53|54|57|58|XX)/.test(e.code) ? 500 : 400;
  return new ApiError(status, e.code, e.message, { details: e.detail ?? null, hint: e.hint ?? null });
}

/* ---------- what the database has ---------- */
export async function readSchema(pool) {
  const tables = new Map(), functions = new Map();
  const [columns, links, procs] = await Promise.all([
    pool.query(`select c.relname as t, a.attname as c from pg_class c join pg_attribute a on a.attrelid = c.oid
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','v','m','p') and a.attnum > 0 and not a.attisdropped order by a.attnum`),
    pool.query(`select f.conrelid::regclass::text as t, f.confrelid::regclass::text as ref, x.cols, x.refs,
        exists (select 1 from pg_constraint u where u.conrelid = f.conrelid and u.contype in ('p','u') and u.conkey <@ f.conkey) as single
      from pg_constraint f, lateral (select array_agg(a.attname::text order by k.i) as cols, array_agg(b.attname::text order by k.i) as refs
        from unnest(f.conkey, f.confkey) with ordinality k(c, r, i)
        join pg_attribute a on a.attrelid = f.conrelid and a.attnum = k.c join pg_attribute b on b.attrelid = f.confrelid and b.attnum = k.r) x
      where f.contype = 'f' and f.connamespace = 'public'::regnamespace and f.confrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace)`),
    pool.query(`select p.proname as name, p.proretset as many, t.typname as gives, t.typtype as kind, p.pronargdefaults as defaults,
        coalesce(p.proargnames, '{}') as names, p.proargmodes::text[] as modes,
        array(select format_type(x.t, null) from unnest(p.proargtypes::oid[]) with ordinality x(t, i) order by x.i) as types
      from pg_proc p join pg_type t on t.oid = p.prorettype where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'`),
  ]);
  for (const { t, c } of columns.rows) tables.set(t, (tables.get(t) || new Set()).add(c));
  for (const p of procs.rows) {
    const names = p.modes ? p.names.filter((_, i) => ["i", "b", "v"].includes(p.modes[i])) : p.names;
    const args = p.types.map((type, i) => ({ name: names[i], type, needed: i < p.types.length - p.defaults }));
    functions.set(p.name, [...(functions.get(p.name) || []), { ...p, args }]);
  }
  return { tables, functions, links: links.rows.map((l) => ({ ...l, t: l.t.replaceAll('"', ""), ref: l.ref.replaceAll('"', "") })) };
}

/* ---------- reading the address ---------- */
/* splits at the commas that aren't inside brackets, braces or quotes */
function split(text) {
  const parts = [];
  let depth = 0, quoted = false, part = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted && ch === "\\") { part += ch + (text[++i] ?? ""); continue; }
    if (ch === '"') quoted = !quoted;
    else if (!quoted && "({".includes(ch)) depth++;
    else if (!quoted && ")}".includes(ch)) depth--;
    if (ch === "," && !quoted && !depth) { parts.push(part); part = ""; } else part += ch;
  }
  return part || parts.length ? [...parts, part] : [];
}
const unquote = (v) => (/^".*"$/s.test(v) ? v.slice(1, -1).replace(/\\(.)/gs, "$1") : v);

/* a column, or a value inside a JSON one: prize->>id */
function column(path, from) {
  const [name, ...rest] = path.split(/(->>|->)/);
  if (!/^\w+$/.test(name) || rest.some((p, i) => i % 2 && !/^\w+$/.test(p))) throw unsupported(`the column "${path}"`);
  return `${from}.${id(name)}${rest.map((p, i) => (i % 2 ? (/^\d+$/.test(p) ? p : `'${p}'`) : p)).join("")}`;
}

const COMPARE = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=", like: "like", ilike: "ilike", cs: "@>", cd: "<@" };
function condition(path, text, from, values, inList = false) {
  const [, not, op, value] = /^(not\.)?(\w+)\.(.*)$/s.exec(text) || [];
  const col = column(path, from), put = (v) => `$${values.push(v)}`;
  let sql;
  if (op === "is") {
    if (!/^(null|not_null|true|false|unknown)$/i.test(value)) throw unsupported(`is.${value}`);
    sql = `${col} is ${value.toLowerCase().replace("_", " ")}`;
  } else if (op === "in") {
    const list = split(value.replace(/^\(|\)$/g, "")).map((v) => `"${unquote(v).replace(/[\\"]/g, "\\$&")}"`);
    sql = `${col} = any(${put(`{${list.join(",")}}`)})`;
  } else if (COMPARE[op]) {
    const v = inList ? unquote(value) : value;
    sql = `${col} ${COMPARE[op]} ${put(op.endsWith("like") ? v.replaceAll("*", "%") : v)}`;
  } else throw unsupported(`the filter "${path}=${text}"`);
  return not ? `not (${sql})` : sql;
}
function group(kind, text, from, values) {
  const inside = /^\((.*)\)$/s.exec(text)?.[1];
  if (inside === undefined) throw unsupported(`${kind}=${text}`);
  const parts = split(inside).map((part) => {
    const nested = /^(not\.)?(and|or)(\(.*\))$/s.exec(part);
    if (nested) return `${nested[1] ? "not " : ""}${group(nested[2], nested[3], from, values)}`;
    const dot = part.indexOf(".");
    return condition(part.slice(0, dot), part.slice(dot + 1), from, values, true);
  });
  return `(${parts.join(` ${kind} `)})`;
}
const NOT_FILTERS = new Set(["select", "order", "limit", "offset", "columns", "on_conflict"]);
function where(query, from, values) {
  const all = [];
  for (const [key, text] of query) {
    if (NOT_FILTERS.has(key)) continue;
    const logic = /^(not\.)?(and|or)$/.exec(key);
    all.push(logic ? `${logic[1] ? "not " : ""}${group(logic[2], text, from, values)}` : condition(key, text, from, values));
  }
  return all.length ? ` where ${all.join(" and ")}` : "";
}
function orderBy(text, from) {
  if (!text) return "";
  return ` order by ${split(text).map((part) => {
    const [path, ...how] = part.split(".");
    if (how.some((h) => !["asc", "desc", "nullsfirst", "nullslast"].includes(h))) throw unsupported(`order=${part}`);
    return [column(path, from), ...how.map((h) => h.replace("nulls", "nulls "))].join(" ");
  }).join(", ")}`;
}
const wholeNumber = (text) => { if (!/^\d+$/.test(text)) throw unsupported(`the number "${text}"`); return Number(text); };

/* the columns of a select, with the rows of linked tables: *, order_items(id, item_name) */
function pick(text, table, from, schema, depth = 0) {
  return split(text || "*").map((raw) => {
    const part = raw.trim(), nested = /^(?:(\w+):)?(\w+)\((.*)\)$/s.exec(part);
    if (part === "*") return `${from}.*`;
    if (!nested) {
      const [, alias, path] = /^(?:(\w+):)?(\w+(?:->>?\w+)*)$/.exec(part) || [];
      if (!path) throw unsupported(`select=${part}`);
      return `${column(path, from)} as ${id(alias || path.split(/->>?/).at(-1))}`;
    }
    const [, alias, other, inside] = nested, to = `t${depth + 1}`;
    const links = schema.links.filter((l) => (l.t === table && l.ref === other) || (l.t === other && l.ref === table));
    if (!links.length) throw new ApiError(400, "PGRST200", `Could not find a relationship between '${table}' and '${other}' in the schema cache`);
    if (links.length > 1) throw new ApiError(300, "PGRST201", `Could not embed because more than one relationship was found for '${table}' and '${other}'`);
    const [link] = links, isParent = link.t === table; // the row this one points to, or the rows that point to it
    const match = link.cols.map((c, i) => (isParent ? `${to}.${id(link.refs[i])} = ${from}.${id(c)}` : `${to}.${id(c)} = ${from}.${id(link.refs[i])}`)).join(" and ");
    const rows = `select ${pick(inside, other, to, schema, depth + 1)} from public.${id(other)} ${to} where ${match}`;
    return `(select ${isParent || link.single ? "row_to_json(x)" : "coalesce(json_agg(x), '[]')"} from (${rows}) x) as ${id(alias || other)}`;
  }).join(", ");
}

/* ---------- the requests ---------- */
/* run(sql, values) is a query inside the request's own transaction, as the right role */
export async function rest({ method, path, query, headers, body, run, schema }) {
  const prefer = headers.prefer || "", oneRow = /vnd\.pgrst\.object/.test(headers.accept || "");
  const answer = (rows, status = 200, extra = {}) => {
    if (!oneRow) return { status, text: rows.text, headers: extra };
    if (rows.n !== 1) throw new ApiError(406, "PGRST116", "Cannot coerce the result to a single JSON object", { details: `The result contains ${rows.n} rows` });
    return { status, text: JSON.stringify(JSON.parse(rows.text)[0]), headers: extra };
  };
  const collect = async (sql, values, withQuery = "") => (await run(`${withQuery}select coalesce(json_agg(r), '[]')::text as text, count(*)::int as n from (${sql}) r`, values)).rows[0];
  const json = () => { try { return body.length ? JSON.parse(body) : {}; } catch { throw new ApiError(400, "PGRST102", "Empty or invalid json"); } };

  if (path.startsWith("rpc/")) return callFunction(path.slice(4), { method, query, json, run, collect, answer, schema });
  const columns = schema.tables.get(path), table = `public.${id(path)}`;
  if (!columns) throw new ApiError(404, "PGRST205", `Could not find the table 'public.${path}' in the schema cache`);

  if (method === "GET" || method === "HEAD") {
    const values = [], filter = where(query, "t0", values);
    const limit = Math.min(query.has("limit") ? wholeNumber(query.get("limit")) : MOST_ROWS, MOST_ROWS), offset = query.has("offset") ? wholeNumber(query.get("offset")) : 0;
    const rows = await collect(`select ${pick(query.get("select"), path, "t0", schema)} from ${table} t0${filter}${orderBy(query.get("order"), "t0")} limit ${limit} offset ${offset}`, values);
    const total = /count=(exact|planned|estimated)/.test(prefer) ? (await run(`select count(*)::int as n from ${table} t0${filter}`, values)).rows[0].n : "*";
    return answer(rows, 200, { "Content-Range": `${rows.n ? `${offset}-${offset + rows.n - 1}` : "*"}/${total}` });
  }

  const values = [], wantsRows = prefer.includes("return=representation"), select = query.get("select") || "*";
  let change;
  if (method === "DELETE") change = `delete from ${table} t0${where(query, "t0", values)}`;
  else {
    const data = json(), list = Array.isArray(data) ? data : [data];
    const given = query.has("columns") ? split(query.get("columns")).map(unquote) : Object.keys(list[0] || {});
    const unknown = given.find((c) => !columns.has(c));
    if (unknown) throw new ApiError(400, "PGRST204", `Could not find the '${unknown}' column of '${path}' in the schema cache`);
    if (!list.length || (method === "PATCH" && !given.length)) return { status: wantsRows ? 200 : 204, text: wantsRows ? "[]" : "" };
    const cols = given.map(id).join(", ");
    values.push(JSON.stringify(method === "PATCH" ? data : list));
    if (method === "PATCH") change = `update ${table} t0 set ${given.map((c) => `${id(c)} = d.${id(c)}`).join(", ")} from (select * from json_populate_record(null::${table}, $1)) d${where(query, "t0", values)}`;
    else if (method === "POST") {
      change = given.length ? `insert into ${table} as t0 (${cols}) select ${cols} from json_populate_recordset(null::${table}, $1)` : `insert into ${table} as t0 default values`;
      if (!given.length) values.pop();
      if (prefer.includes("resolution=")) {
        const on = query.get("on_conflict") || (await run(`select string_agg(quote_ident(a.attname), ',') as pk from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey) where i.indrelid = '${table}'::regclass and i.indisprimary`)).rows[0].pk;
        change += ` on conflict (${split(on).map((c) => id(unquote(c))).join(", ")}) do ${prefer.includes("ignore-duplicates") ? "nothing" : `update set ${given.map((c) => `${id(c)} = excluded.${id(c)}`).join(", ")}`}`;
      }
    } else throw new ApiError(405, "PGRST117", `Unsupported HTTP method: ${method}`);
  }
  if (!wantsRows) { await run(change, values); return { status: method === "POST" ? 201 : 204, text: "" }; }
  // only the columns asked for are read back, as the security rules may hide others; linked tables need the whole row
  const back = select.includes("(") || split(select).some((c) => c.trim() === "*") ? "t0.*" : pick(select, path, "t0", schema);
  const rows = await collect(back === "t0.*" ? `select ${pick(select, path, "t0", schema)} from t0` : "select * from t0", values, `with t0 as (${change} returning ${back}) `);
  return answer(rows, method === "POST" ? 201 : 200);
}

async function callFunction(name, { method, query, json, run, collect, answer, schema }) {
  if (method !== "POST" || [...query.keys()].length) throw unsupported(`${method} rpc/${name} with filters`);
  const given = json(), names = Object.keys(given);
  const fn = (schema.functions.get(name) || []).find((f) => names.every((n) => f.args.some((a) => a.name === n)) && f.args.every((a) => !a.needed || names.includes(a.name)));
  if (!fn) throw new ApiError(404, "PGRST202", `Could not find the function public.${name}(${names.sort().join(", ")}) in the schema cache`);
  const args = fn.args.filter((a) => names.includes(a.name));
  const call = `public.${id(name)}(${args.map((a) => `${id(a.name)} := a.${id(a.name)}`).join(", ")})`;
  const from = args.length ? `(select * from json_to_record($1) as _(${args.map((a) => `${id(a.name)} ${a.type}`).join(", ")})) a, ` : "";
  const values = args.length ? [JSON.stringify(given)] : [];
  if (fn.gives === "void") { await run(from ? `select ${call} from ${from.slice(0, -2)}` : `select ${call}`, values); return { status: 204, text: "" }; }
  const isRow = fn.kind === "c" || fn.gives === "record";
  const rows = await collect(`select ${isRow ? "f.*" : "f.v"} from ${from}lateral ${call} ${isRow ? "f" : "f(v)"}`, values);
  if (isRow) return fn.many ? answer(rows) : { status: 200, text: JSON.stringify(JSON.parse(rows.text)[0] ?? null) };
  const list = JSON.parse(rows.text).map((r) => r.v);
  return { status: 200, text: JSON.stringify(fn.many ? list : list[0] ?? null) };
}
