// Run from the downloaded source archive or a clean clone.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
const run = (bin, ...args) =>
  execFileSync(bin, args, {
    encoding: "utf8",
    stdio: ["inherit", "pipe", "inherit"],
  }).trim();
const repo = "fukushiki/shiori";
const target = "https://github.com/" + repo + ".git";
if (run("gh", "api", "user", "--jq", ".login") !== "fukushiki")
  throw Error("GitHub CLI で fukushiki にログインしてください。");
const empty = run(
  "gh",
  "repo",
  "view",
  repo,
  "--json",
  "isEmpty",
  "--jq",
  ".isEmpty",
);
if (empty === "true") {
  if (!fs.existsSync(".git")) run("git", "init", "-b", "main");
  if (!run("git", "remote").split("\n").includes("origin"))
    run("git", "remote", "add", "origin", target);
  if (run("git", "remote", "get-url", "--push", "origin") !== target)
    throw Error("origin を確認してください。");
  const files = [
    ".gitignore",
    "README.md",
    "package.json",
    "package-lock.json",
    "server.js",
    "setup.js",
    "test.js",
    "docs/.nojekyll",
    "docs/index.html",
    "docs/reader.js",
    "docs/style.css",
    "local/index.html",
    "local/editor.js",
    "src/common.js",
    "src/editor.js",
    "src/reader.js",
  ];
  run("git", "add", "--", ...files);
  if (run("git", "diff", "--cached", "--name-only"))
    run("git", "commit", "-m", "Set up Shiori", "--", ...files);
  run("git", "push", "-u", "origin", "main");
} else if (
  run(
    "gh",
    "api",
    "repos/" + repo + "/contents/docs/reader.js",
    "--jq",
    ".type",
  ) !== "file"
)
  throw Error("リポジトリの内容を確認してください。");
const endpoint = "repos/" + repo + "/pages";
if (run("gh", "api", "repos/" + repo, "--jq", ".has_pages") === "false") {
  run(
    "gh",
    "api",
    "-X",
    "POST",
    endpoint,
    "-f",
    "source[branch]=main",
    "-f",
    "source[path]=/docs",
  );
}
console.log(run("gh", "api", endpoint, "--jq", ".html_url"));
