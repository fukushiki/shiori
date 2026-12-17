import { $, render, share, pageUrl } from "./common";
window.onhashchange = () => location.reload();
async function open() {
  const match = location.hash.match(/^#([\w-]{22})\.([\w-]{43})$/);
  if (!match) return;
  const [, id, secret] = match;
  const key = await crypto.subtle.importKey(
    "raw",
    Uint8Array.from(
      atob(secret.replaceAll("-", "+").replaceAll("_", "/")),
      (c) => c.charCodeAt(0),
    ),
    "AES-GCM",
    false,
    ["decrypt"],
  );
  const r = await fetch("data/" + id + ".bin", {
    cache: "no-store",
    redirect: "error",
  });
  if (!r.ok) throw Error();
  const data = new Uint8Array(await r.arrayBuffer());
  const plain = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: data.slice(0, 12),
      additionalData: new TextEncoder().encode(id),
    },
    key,
    data.slice(12),
  );
  render(JSON.parse(new TextDecoder().decode(plain)), true);
  $("locked").hidden = true;
  $("paper").hidden = $("share").hidden = false;
  $("share").onclick = () =>
    share(pageUrl(Number(document.querySelector(".chapters")?.value || 1)));
  if (new URLSearchParams(location.search).get("qr") === "1")
    $("share").click();
}
open().catch(() => {
  $("message").textContent =
    "資料を開けません。URL 全体を確認し、公開直後は少し待って再読み込みしてください。";
});
