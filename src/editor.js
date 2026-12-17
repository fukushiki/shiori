import { $, render, share } from "./common";
let docs = [],
  current = {},
  dirty = false,
  busy = false;
const draft = () => ({
  id: current.id,
  title: $("title").value.trim(),
  memo: $("memo").value,
  body: $("body").value,
});
const note = (text) => ($("status").textContent = text);
async function api(op, data = {}) {
  const r = await fetch("/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ op, ...data }),
  });
  if (!r.ok) throw Error();
  return r.json();
}
function list() {
  $("list").replaceChildren();
  for (const d of docs.filter((d) => d.title.includes($("search").value))) {
    const b = document.createElement("button"),
      s = document.createElement("small");
    b.textContent = d.title;
    s.textContent =
      (d.url
        ? d.changed
          ? "未反映の編集あり"
          : "リンク発行済み"
        : "自分のみ") +
      " · " +
      new Date(d.date).toLocaleDateString("ja-JP");
    b.append(s);
    b.classList.toggle("active", d.id === current.id);
    b.onclick = () => select(d);
    $("list").append(b);
  }
  if (!$("list").childElementCount)
    $("list").textContent = docs.length
      ? "該当する資料はありません"
      : "保存した資料がここに並びます。";
}
function select(d = {}) {
  if (busy || (dirty && !confirm("未保存の編集を破棄しますか？"))) return;
  current = d;
  dirty = false;
  $("title").value = d.title || "";
  $("body").value = d.body || "";
  $("memo").value = d.memo || "";
  $("share").hidden = $("stop").hidden = !d.url;
  $("state").textContent = d.url ? "リンク発行済み" : "自分のみ";
  $("publish").textContent = d.url ? "共有版を更新" : "共有する";
  $("save").textContent = d.url ? "手元に保存" : "下書き保存";
  note(
    d.url
      ? d.changed
        ? "編集内容はまだ共有されていません。"
        : "手元の変更は「共有版を更新」で反映されます。"
      : "下書きはこの PC にだけ保存されます。",
  );
  preview(false);
  list();
}
function preview(show) {
  $("paper").hidden = !show;
  $("editor").hidden = show;
  $("preview").textContent = show ? "編集に戻る" : "プレビュー";
  if (show) render(draft());
}
$("preview").onclick = () => preview($("paper").hidden);
$("new").onclick = () => select();
$("search").oninput = list;
$("share").onclick = () => share(current.url);
$("editor").oninput = () => {
  dirty = true;
  note("未保存の変更があります。");
};
window.onbeforeunload = (e) => {
  if (dirty || busy) {
    e.preventDefault();
    e.returnValue = true;
  }
};
for (const op of ["save", "publish", "stop"])
  $(op).onclick = async () => {
    const d = draft();
    if (!d.title && op !== "stop") return note("タイトルを入力してください。");
    if (op === "publish") {
      if (!d.body.trim()) return note("本文を入力してください。");
      if (
        !confirm(
          "「" +
            d.title +
            "」の本文・画像をすべて暗号化して GitHub に送ります。リンクを持つ人は全員閲覧でき、過去の版も履歴に残ります。続けますか？",
        )
      )
        return;
    }
    if (
      op === "stop" &&
      !confirm(
        "Pages から共有版を取り下げます。Git 履歴や保存済みのコピーは残ります。続けますか？",
      )
    )
      return;
    busy = true;
    document.querySelector("main").inert = true;
    note("処理中…");
    try {
      const result = await api(op, d);
      docs = [result, ...docs.filter((x) => x.id !== result.id)];
      busy = false;
      const keep = dirty && op === "stop";
      dirty = false;
      select(result);
      if (keep) {
        $("title").value = d.title;
        $("body").value = d.body;
        $("memo").value = d.memo;
        dirty = true;
      }
      if (result.failed)
        note(
          "手元に保存しました。GitHub への反映を確認できません。gh の認証・権限を確認してください。",
        );
      else if (op === "publish") {
        note("送信しました。Pages への反映には数分かかります。");
        await share(result.url);
      } else
        note(
          op === "save"
            ? "この PC に保存しました。"
            : "取り下げを送信しました。反映には数分かかります。",
        );
    } catch {
      note("処理に失敗しました。接続、権限、資料サイズを確認してください。");
    } finally {
      busy = false;
      document.querySelector("main").inert = false;
    }
  };
const area = $("body");
function insert(start, end = "", fallback = "") {
  const { selectionStart: a, selectionEnd: b } = area;
  area.setRangeText(
    start + (area.value.slice(a, b) || fallback) + end,
    a,
    b,
    "end",
  );
  area.focus();
  area.dispatchEvent(new Event("input", { bubbles: true }));
}
$("pagebreak").onclick = () => {
  const start = area.selectionStart;
  const prefix = start === 0 ? "# " : "\n\n# ";
  const title =
    area.value.slice(start, area.selectionEnd).trim().replace(/\s+/g, " ") ||
    "ページタイトル";
  area.setRangeText(prefix + title + "\n\n", start, area.selectionEnd);
  area.focus();
  area.setSelectionRange(
    start + prefix.length,
    start + prefix.length + title.length,
  );
  area.dispatchEvent(new Event("input", { bubbles: true }));
};
$("h").onclick = () => insert("\n## ", "\n", "見出し");
$("bold").onclick = () => insert("**", "**", "強調");
$("bullet").onclick = () => insert("\n- ", "", "項目");
$("load").onclick = () => $("file").click();
$("file").onchange = async (e) => {
  const f = e.target.files[0];
  if (!f || f.size > 4000000)
    return note("4 MB 以下のファイルを選んでください。");
  insert(await f.text());
  if (!$("title").value) $("title").value = f.name.replace(/\.[^.]+$/, "");
  e.target.value = "";
};
$("picture").onclick = () => $("image").click();
$("image").onchange = (e) => {
  const f = e.target.files[0];
  if (!f || f.size > 2000000 || !/^image\/(jpeg|gif|png|webp)$/.test(f.type))
    return note("2 MB 以下の PNG、JPEG、GIF、WebP を選んでください。");
  const reader = new FileReader();
  reader.onload = () => insert("\n![画像](" + reader.result + ")\n");
  reader.readAsDataURL(f);
  e.target.value = "";
};
api("list")
  .then((data) => {
    docs = data;
    select(docs[0]);
  })
  .catch(() => note("資料一覧の読み込みに失敗しました。"));
