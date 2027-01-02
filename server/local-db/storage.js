/* Menu photos for the local database: Supabase Storage's upload, show and remove. The files are in data/local/photos. */
import { mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { LOCAL_DIR } from "./settings.js";

const PHOTOS = resolve(LOCAL_DIR, "photos");
const fail = (status, error, message) => Object.assign(new Error(message), { status, error });
const fileFor = (bucket, name) => {
  const file = resolve(PHOTOS, bucket, name);
  if (!file.startsWith(PHOTOS + sep)) throw fail(400, "InvalidKey", `Invalid key: ${name}`);
  return file;
};

export async function storage({ method, path, headers, body, run, pool, claims }) {
  const shown = /^object\/public\/([^/]+)\/(.+)$/.exec(path);
  if (shown && (method === "GET" || method === "HEAD")) {
    const { rows: [photo] } = await pool.query("select o.metadata from storage.objects o join storage.buckets b on b.id = o.bucket_id where b.public and b.id = $1 and o.name = $2", [shown[1], shown[2]]);
    if (!photo) throw fail(404, "not_found", "Object not found");
    return { status: 200, body: readFileSync(fileFor(shown[1], shown[2])), headers: { "Content-Type": photo.metadata.mimetype, "Cache-Control": "max-age=31536000" } };
  }
  const [, bucketId, name] = /^object\/([^/]+)(?:\/(.+))?$/.exec(path) || [];
  const { rows: [bucket] } = await pool.query("select * from storage.buckets where id = $1", [bucketId]);
  if (!bucket) throw fail(404, "Bucket not found", "Bucket not found");

  if (method === "POST" && name) {
    let bytes = body, type = headers["content-type"] || "";
    if (type.startsWith("multipart/form-data")) { // the browser sends the photo as a form
      const file = [...(await new Response(body, { headers: { "content-type": type } }).formData()).values()].find((v) => typeof v !== "string");
      if (!file) throw fail(400, "InvalidRequest", "No file was sent");
      bytes = Buffer.from(await file.arrayBuffer()); type = file.type;
    }
    if (bucket.allowed_mime_types && !bucket.allowed_mime_types.includes(type)) throw fail(415, "invalid_mime_type", `mime type ${type} is not supported`);
    if (bucket.file_size_limit && bytes.length > Number(bucket.file_size_limit)) throw fail(413, "Payload too large", "The object exceeded the maximum allowed size");
    const file = fileFor(bucketId, name);
    try {
      await run("insert into storage.objects (bucket_id, name, owner, metadata) values ($1, $2, $3, $4)", [bucketId, name, claims?.sub ?? null, { mimetype: type, size: bytes.length }]);
    } catch (e) {
      if (e.code === "42501") throw fail(403, "Unauthorized", "new row violates row-level security policy");
      if (e.code === "23505") throw fail(409, "Duplicate", "The resource already exists");
      throw e;
    }
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
    return { status: 200, json: { Key: `${bucketId}/${name}`, Id: name } };
  }
  if (method === "DELETE" && !name) {
    const { rows } = await run("delete from storage.objects where bucket_id = $1 and name = any($2) returning *", [bucketId, JSON.parse(body).prefixes || []]);
    for (const gone of rows) rmSync(fileFor(bucketId, gone.name), { force: true });
    return { status: 200, json: rows };
  }
  throw fail(400, "LOCAL", `The local test database doesn't support this photo request yet: ${method} ${path}`);
}
