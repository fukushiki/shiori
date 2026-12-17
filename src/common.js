import MarkdownIt from "markdown-it";
import QRCode from "qrcode";
export const $ = (id) => document.getElementById(id);
const md = new MarkdownIt({ breaks: true });
md.renderer.rules.image = (tokens, i) => {
  const url = tokens[i].attrGet("src");
  return /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(url)
    ? '<img alt="挿入画像" src="' + url + '">'
    : "[外部画像は非表示]";
};
export function render(d, reader = false) {
  $("heading").textContent = d.title;
  $("date").textContent = d.date
    ? new Date(d.date).toLocaleDateString("ja-JP", { dateStyle: "long" }) +
      " 更新"
    : "プレビュー";
  $("content").innerHTML = md.render(d.body);
  for (const link of $("content").querySelectorAll("a")) {
    if (!/^https?:\/\//i.test(link.getAttribute("href")))
      link.removeAttribute("href");
    else {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    }
  }
  paginate(reader);
}
export async function share(url) {
  $("link").value = url;
  $("copy").textContent = "URL をコピー";
  $("qr").src = $("download").href = await QRCode.toDataURL(url, {
    width: 600,
    margin: 4,
  });
  $("popup").showModal();
}
$("close").onclick = () => $("popup").close();
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("link").value);
    $("copy").textContent = "コピーしました";
  } catch {
    $("link").select();
  }
};
$("theme").onclick = () => document.body.classList.toggle("dark");

// Split rendered top-level headings so code examples and quotes stay intact.
function paginate(reader) {
  const root = $("content");
  const pages = [];
  for (const node of [...root.children]) {
    if (!pages.length || node.tagName === "H1") {
      const section = document.createElement("section");
      section.className = "leaf";
      section.tabIndex = -1;
      section.setAttribute(
        "aria-label",
        node.tagName === "H1" ? node.textContent : "はじめに",
      );
      pages.push(section);
    }
    pages.at(-1).append(node);
  }
  root.replaceChildren(...pages);
  $("paper").classList.toggle("booklet", pages.length > 1);
  if (pages.length < 2) return 1;

  const top = document.createElement("div");
  top.className = "pagebar";
  const menu = document.createElement("select");
  menu.className = "chapters";
  menu.setAttribute("aria-label", "ページを選択");
  pages.forEach((section, i) =>
    menu.add(new Option(section.getAttribute("aria-label"), String(i + 1))),
  );
  const count = document.createElement("span");
  count.setAttribute("aria-live", "polite");
  top.append(count, menu);
  const bottom = document.createElement("div");
  bottom.className = "turn";
  const prev = document.createElement("button"),
    next = document.createElement("button");
  prev.textContent = "← 前へ";
  next.textContent = "次へ →";
  next.className = "primary";
  const jump = document.createElement("button");
  jump.textContent = "目次 ↑";
  jump.onclick = () => {
    root.scrollIntoView({ block: "start", behavior: "instant" });
    menu.focus({ preventScroll: true });
  };
  bottom.append(prev, jump, next);
  root.prepend(top);
  root.append(bottom);
  let current;
  function show(n, scroll = true) {
    const previous = current;
    current = Number.isInteger(n) && n >= 1 && n <= pages.length ? n : 1;
    pages.forEach((el, i) => (el.hidden = i + 1 !== current));
    count.textContent = current + " / " + pages.length;
    menu.value = String(current);
    prev.disabled = current === 1;
    next.disabled = current === pages.length;
    if (scroll) {
      const page = pages[current - 1];
      page.focus({ preventScroll: true });
      root.scrollIntoView({ block: "start", behavior: "instant" });
      if (
        previous !== current &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        const offset = current > previous ? "14vh" : "-14vh";
        page.animate(
          [
            { transform: "translateY(" + offset + ")", opacity: 0 },
            { transform: "translateY(0)", opacity: 1 },
          ],
          { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
        );
      }
    }
  }
  function move(n) {
    if (reader) history.pushState(null, "", pageUrl(n));
    show(n);
  }
  menu.onchange = () => move(Number(menu.value));
  prev.onclick = () => move(current - 1);
  next.onclick = () => move(current + 1);
  const selected = () =>
    Number(new URLSearchParams(location.search).get("page"));
  if (reader) {
    history.scrollRestoration = "manual";
    window.onpopstate = () => {
      $("popup").close();
      show(selected());
    };
    $("popup").querySelector("p").textContent =
      "このページから開きます。リンクを知る人は資料の全ページを読めます。";
  }
  show(reader ? selected() : 1, false);
  return pages.length;
}
export function pageUrl(n) {
  return (
    location.origin +
    location.pathname +
    (n > 1 ? "?page=" + n : "") +
    location.hash
  );
}
