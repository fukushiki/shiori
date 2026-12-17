import { $, render, share } from "./common";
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
  render(JSON.parse(new TextDecoder().decode(plain)));
  $("locked").hidden = true;
  $("paper").hidden = $("share").hidden = false;
  const canonical = location.origin + location.pathname + location.hash;
  $("share").onclick = () => share(canonical);
  const chapters = [...$("content").querySelectorAll(":scope > h1")];
  if (chapters.length > 1) {
    const menu = document.createElement("select");
    menu.setAttribute("aria-label", "章へ移動");
    menu.add(new Option("目次 ・ 全" + chapters.length + "章", ""));
    chapters.forEach((heading, index) =>
      menu.add(new Option(heading.textContent, String(index))),
    );
    menu.onchange = () => {
      const target =
        menu.value === "" ? $("heading") : chapters[Number(menu.value)];
      target.scrollIntoView();
    };
    menu.className = "chapters";
    $("content").prepend(menu);
    $("paper").classList.add("booklet");
    const sync = () => {
      const index = chapters.findLastIndex(
        (h) => h.getBoundingClientRect().top <= 90,
      );
      menu.selectedIndex = index + 1;
    };
    window.addEventListener("scroll", sync, { passive: true });
    sync();
  }
  if (new URLSearchParams(location.search).get("qr") === "1")
    await share(canonical);
}
open().catch(() => {
  $("message").textContent =
    "資料を開けません。URL 全体を確認し、公開直後は少し待って再読み込みしてください。";
});
