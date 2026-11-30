/**
 * Xuất bộ sưu tập "Địa hình" ra thư mục art/dia-hinh/:
 *   - <số>-<slug>.svg          : file tranh
 *   - metadata/<tokenIndex>.json: metadata đúng như khi mint (image là data URI)
 *   - gallery.html             : trang xem trước, kèm kích thước từng file
 *
 * Chạy: node scripts/art/render-gallery.js
 */
const fs = require("fs");
const path = require("path");
const { COLLECTION, svgFor, metadataFor, tokenUriFor } = require("./dia-hinh");

const outDir = path.join(__dirname, "..", "..", "art", "dia-hinh");
fs.mkdirSync(path.join(outDir, "metadata"), { recursive: true });

const rows = [];
COLLECTION.forEach((item, i) => {
  const num = String(i + 1).padStart(2, "0");
  const svg = svgFor(i);
  const meta = metadataFor(i);
  const uri = tokenUriFor(i);
  fs.writeFileSync(path.join(outDir, `${num}-${item.slug}.svg`), svg);
  fs.writeFileSync(path.join(outDir, "metadata", `${i}.json`), JSON.stringify(meta, null, 2));
  rows.push({ num, item, svg, meta, svgBytes: Buffer.byteLength(svg), uriBytes: Buffer.byteLength(uri) });
});

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const cards = rows
  .map(
    (r) => `<figure>
  <div class="art">${r.svg}</div>
  <figcaption>
    <strong>${esc(r.meta.name)}</strong>
    <span>${esc(r.item.region)} · seed ${r.item.seed}</span>
    <span class="num">SVG ${r.svgBytes} B · tokenURI ${r.uriBytes} B${r.item.list ? ` · ${r.item.price} ETH` : " · giữ lại"}</span>
    <p>${esc(r.item.desc)}</p>
  </figcaption>
</figure>`,
  )
  .join("\n");

const html = `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Địa hình — bộ sưu tập</title>
<style>
  :root { --bg:#0D0F12; --panel:#14181D; --line:#272E36; --text:#ECEFF4; --muted:#94A0B0; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--text); font:14px/1.5 system-ui, sans-serif; padding:32px 16px; }
  h1 { font-size:28px; margin:0 0 4px; } .sub { color:var(--muted); margin:0 0 24px; }
  .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(240px,1fr)); gap:16px; max-width:1200px; }
  figure { margin:0; background:var(--panel); border:1px solid var(--line); border-radius:10px; overflow:hidden; }
  .art svg { display:block; width:100%; height:auto; }
  figcaption { padding:12px 14px 14px; display:grid; gap:2px; }
  figcaption span { color:var(--muted); font-size:12px; } .num { font-family:ui-monospace, monospace; }
  figcaption p { margin:6px 0 0; color:var(--muted); font-size:13px; }
</style></head><body>
<h1>Địa hình</h1>
<p class="sub">${rows.length} tác phẩm sinh bằng thuật toán, SVG nhúng on-chain. Xuất từ scripts/art/dia-hinh.js.</p>
<div class="grid">
${cards}
</div></body></html>`;
fs.writeFileSync(path.join(outDir, "gallery.html"), html);

for (const r of rows) {
  console.log(`${r.num} ${r.item.motif.padEnd(16)} SVG ${String(r.svgBytes).padStart(5)} B  tokenURI ${String(r.uriBytes).padStart(5)} B`);
}
console.log(`\nĐã ghi ${rows.length} tác phẩm vào ${outDir}`);
