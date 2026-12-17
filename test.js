import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import fs from "node:fs";
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM ||
    (fs.existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
});
const server = spawn(process.execPath, ["server.js", "--test"]);
try {
  await once(server.stdout, "data");
  const p = await browser.newPage();
  p.setDefaultTimeout(4000);
  p.on("dialog", (d) => d.accept());
  p.on("pageerror", console.error);
  await p.goto("http://127.0.0.1:4792/");
  await p.waitForSelector("#status:not(:empty)");
  async function publish(title, body) {
    await p.fill("#title", title);
    await p.fill("#body", body);
    await p.click("#publish");
    await p.waitForSelector("#popup[open]");
    const url = await p.inputValue("#link");
    const qr = PNG.sync.read(
      Buffer.from((await p.getAttribute("#qr", "src")).split(",")[1], "base64"),
    );
    assert.equal(jsQR(qr.data, qr.width, qr.height).data, url);
    await p.click("#close");
    return url;
  }
  await p.fill("#memo", "PRIVATE MEMO");
  const a = await publish("資料A", "## 生成AI\n<script>alert(1)</script>");
  await p.click("#new");
  const b = await publish("資料B", "旅行のしおり");
  const page = await browser.newPage({ viewport: { width: 375, height: 780 } });
  page.setDefaultTimeout(4000);
  page.on("request", (r) => assert(!r.url().includes("#")));
  async function read(url, expected) {
    await page.goto("about:blank");
    await page.goto(url);
    await page.waitForSelector(
      expected ? "#paper" : '#message:text("資料を開けません")',
    );
    const text = await page.innerText("body");
    if (expected) assert(text.includes(expected));
    else assert(!text.includes("資料B"));
  }
  await read(a, "生成AI");
  const [id, secret] = a.split("#")[1].split(".");
  const raw = Buffer.from(
    await (
      await fetch("http://127.0.0.1:4792/docs/data/" + id + ".bin")
    ).arrayBuffer(),
  );
  const key = await crypto.subtle.importKey(
    "raw",
    Buffer.from(secret, "base64url"),
    "AES-GCM",
    false,
    ["decrypt"],
  );
  const params = {
    name: "AES-GCM",
    iv: raw.subarray(0, 12),
    additionalData: Buffer.from(id),
  };
  const decoded = Buffer.from(
    await crypto.subtle.decrypt(params, key, raw.subarray(12)),
  ).toString();
  assert(!decoded.includes("PRIVATE MEMO"));
  raw[15] ^= 1;
  await assert.rejects(crypto.subtle.decrypt(params, key, raw.subarray(12)));
  assert(!(await page.innerText("body")).includes("旅行"));
  assert.equal(await page.locator("article script").count(), 0);
  await read(b, "旅行");
  await read(b.slice(0, -43) + a.slice(-43));
  await p.fill("#body", "未公開の変更");
  await p.click("#save");
  await p.waitForSelector('#status:text("この PC に保存")');
  await read(b, "旅行");
  assert.equal(await publish("資料B", "改訂版"), b);
  await read(b, "改訂版");
  await p.click("#stop");
  await p.waitForSelector('#status:text("取り下げ")');
  await read(b);
  await read(a, "生成AI");
  await p.click("#new");
  await p.fill("#body", "導入");
  await p.press("#body", "End");
  await p.click("#pagebreak");
  await p.keyboard.insertText("本文");
  await p.click("#preview");
  await p.click(".turn .primary");
  assert.equal(await p.innerText(".leaf:visible h1"), "本文");
  await p.click("#preview");
  const book = await publish(
    "冊子",
    "# 開始\n最初の文\n## 小見出し\n\n# 終了\n最後の文",
  );
  await read(book, "最初の文");
  assert.equal(await page.locator(".leaf:visible").count(), 1);
  assert(await page.isDisabled(".turn button:first-child"));
  await page.click(".turn .primary");
  assert(await page.isDisabled(".turn .primary"));
  const deep = book.replace("/#", "/?page=2#");
  assert.equal(page.url(), deep);
  await page.click("#share");
  await page.waitForSelector("#popup[open]");
  const png = PNG.sync.read(
    Buffer.from(
      (await page.getAttribute("#qr", "src")).split(",")[1],
      "base64",
    ),
  );
  assert.equal(jsQR(png.data, png.width, png.height).data, deep);
  await page.click("#close");
  await page.goBack();
  await page.waitForSelector('.leaf:visible:has-text("最初の文")');
  await read(deep, "最後の文");
  await page.selectOption(".chapters", "1");
  assert.equal(page.url(), book);
  await read(book.replace("/#", "/?page=999#"), "最初の文");
  console.log("PASS: pagination, preview, chapter QR, history, fallback");
  console.log(
    "PASS: QR, isolation, Markdown safety, draft, stable URL, removal",
  );
} finally {
  server.kill();
  await browser.close();
}
