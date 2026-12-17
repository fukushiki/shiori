import http from "node:http";
import fs from "node:fs";
import { randomBytes, createCipheriv } from "node:crypto";
import { execFileSync } from "node:child_process";
const mock = process.argv.includes("--test");
const host = "127.0.0.1:" + (mock ? 4792 : 4791);
const repo = "fukushiki/shiori";
fs.mkdirSync(".vault", { recursive: true, mode: 0o700 });
const vault = mock ? fs.mkdtempSync(".vault/test-") : ".vault";
const site = mock
  ? "http://" + host + "/docs/"
  : "https://fukushiki.github.io/shiori/";
fs.mkdirSync(vault, { recursive: true, mode: 0o700 });
const rand = (n) => randomBytes(n).toString("base64url");
function write(file, data) {
  fs.writeFileSync(file + ".tmp", data, { mode: 0o600 });
  fs.renameSync(file + ".tmp", file);
}
function publish(id, bytes) {
  if (mock) {
    const f = vault + "/" + id + ".bin";
    if (bytes) write(f, bytes);
    else fs.unlinkSync(f);
    return;
  }
  const path = "repos/" + repo + "/contents/docs/data/" + id + ".bin";
  const api = (args, input) =>
    execFileSync("gh", ["api", path, ...args], {
      input,
      encoding: "utf8",
      timeout: 45000,
      stdio: ["pipe", "pipe", "pipe"],
    });
  let sha;
  try {
    sha = api(["--jq", ".sha"]).trim();
  } catch (error) {
    if (!error.stderr.includes("HTTP 404")) throw error;
  }
  if (!sha && !bytes) throw Error("Cannot verify removal");
  api(
    ["-X", bytes ? "PUT" : "DELETE", "--input", "-"],
    JSON.stringify({
      sha,
      branch: "main",
      message: bytes
        ? "Update encrypted document"
        : "Remove encrypted document",
      content: bytes?.toString("base64"),
    }),
  );
}
function view({ id, title, body, memo, date, share, updated }) {
  return {
    id,
    title,
    body,
    memo,
    date,
    url: share ? site + "#" + share.id + "." + share.key : null,
    changed: share && updated !== share.updated,
  };
}
function action({ op, id, title, body, memo }) {
  if (op === "list")
    return fs
      .readdirSync(vault)
      .filter((f) => f.endsWith(".json"))
      .map((f) => view(JSON.parse(fs.readFileSync(vault + "/" + f))))
      .sort((a, b) => b.date.localeCompare(a.date));
  if (id && !/^[\w-]{22}$/.test(id)) throw Error();
  const file = vault + "/" + (id || rand(16)) + ".json";
  let d = id
    ? JSON.parse(fs.readFileSync(file))
    : { id: file.split("/").pop().split(".")[0] };
  const save = () => write(file, JSON.stringify(d));
  if (op === "stop" && d.share) {
    publish(d.share.id, null);
    fs.rmSync(vault + "/" + d.id + ".pending", {force:true});
    delete d.share;
  } else if (
    ["save", "publish"].includes(op) &&
    title.trim() &&
    typeof body === "string"
  ) {
    d.memo = memo || "";
    if (d.body !== body || d.title !== title)
      Object.assign(d, {
        title,
        body,
        date: new Date().toISOString(),
        updated: rand(16),
      });
    save();
    if (op === "publish") {
      const pending = vault + "/" + d.id + ".pending";
      const s =
        d.share ||
        (fs.existsSync(pending)
          ? JSON.parse(fs.readFileSync(pending))
          : { id: rand(16), key: rand(32) });
      const iv = randomBytes(12);
      const cipher = createCipheriv(
        "aes-256-gcm",
        Buffer.from(s.key, "base64url"),
        iv,
      );
      cipher.setAAD(Buffer.from(s.id));
      const bytes = Buffer.concat([
        iv,
        cipher.update(JSON.stringify({ title, body, date: d.date })),
        cipher.final(),
        cipher.getAuthTag(),
      ]);
      // Persist recovery information before making a network request.
      write(vault + "/" + d.id + ".pending", JSON.stringify(s));
      try {
        publish(s.id, bytes);
      } catch {
        return { ...view(d), failed: true };
      }
      d.share = { ...s, updated: d.updated };
      save();
      fs.unlinkSync(vault + "/" + d.id + ".pending");
    }
  } else throw Error();
  save();
  return view(d);
}
const files = {
  "/": "local/index.html",
  "/editor.js": "local/editor.js",
  "/style.css": "docs/style.css",
  "/docs/": "docs/index.html",
  "/docs/reader.js": "docs/reader.js",
  "/docs/style.css": "docs/style.css",
};
http
  .createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Frame-Options", "DENY");
    try {
      if (req.headers.host !== host) throw Error();
      if (
        req.method === "POST" &&
        req.url === "/api" &&
        req.headers.origin === "http://" + host &&
        req.headers["content-type"] === "application/json"
      ) {
        let parts = [],
          size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 6000000) throw Error();
          parts.push(chunk);
        }
        res.setHeader("Content-Type", "application/json");
        return res.end(
          JSON.stringify(action(JSON.parse(Buffer.concat(parts)))),
        );
      }
      const path = req.url.split("?")[0];
      let f = Object.hasOwn(files, path) && files[path];
      if (mock && /^\/docs\/data\/[\w-]{22}\.bin$/.test(req.url))
        f = vault + "/" + req.url.split("/").pop();
      if (!f) throw Error();
      res.setHeader(
        "Content-Type",
        {
          html: "text/html; charset=utf-8",
          css: "text/css",
          js: "text/javascript",
        }[f.split(".").pop()] || "application/octet-stream",
      );
      res.end(fs.readFileSync(f));
    } catch {
      res.writeHead(400);
      res.end("Request failed");
    }
  })
  .listen(Number(host.split(":")[1]), "127.0.0.1", () =>
    console.log("http://" + host),
  );
