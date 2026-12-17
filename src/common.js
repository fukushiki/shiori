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
export function render(d) {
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
