/**
 * Bộ sinh tranh "Địa hình" — NGUỒN DUY NHẤT, dùng chung cho:
 *   - frontend (tab Mint, ảnh dự phòng): import { drawMotif, MOTIFS } from '../art/diaHinh'
 *   - scripts (seed, xuất gallery): require("../../frontend/src/art/diaHinh.js") (Node ≥ 22 hỗ trợ require ESM)
 *
 * 26 mô-típ phong cảnh và kiến trúc Việt Nam theo lối hình học phẳng.
 * Mỗi tranh = mô-típ + hạt giống (seed): cùng seed luôn cho cùng tranh.
 * Chỉ dùng JavaScript thuần (không Buffer, không DOM) để chạy được ở cả trình duyệt lẫn Node.
 * Sửa file này là sửa tranh on-chain của các lần mint sau — chạy lại
 * `node scripts/art/render-gallery.js` để xem trước.
 */

const C = {
  bone: "#E7E3D8",
  ink: "#14181D",
  cobalt: "#6E8BFF",
  gray: "#B8B5AB",
};

// PRNG mulberry32: xác định theo seed, đủ tốt cho mỹ thuật
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r0 = (n) => Math.round(n);
const between = (rand, lo, hi) => lo + rand() * (hi - lo);

// Băm ngắn, xác định (FNV-1a) — tạo id riêng cho từng tranh
function hashId(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

// Khung tranh: nền giấy, vùng vẽ 24..176 được cắt gọn, viền mực mảnh.
// Mọi id (clipPath, pattern) được gắn hậu tố băm từ nội dung, để nhiều tranh
// nhúng chung một trang HTML không mượn nhầm định nghĩa của nhau.
function frame(inner) {
  const sfx = hashId(inner);
  const body = inner.replace(/id="([a-z]+)"/g, `id="$1${sfx}"`).replace(/url\(#([a-z]+)\)/g, `url(#$1${sfx})`);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">` +
    `<rect width="200" height="200" fill="${C.bone}"/>` +
    `<clipPath id="k${sfx}"><rect x="24" y="24" width="152" height="152"/></clipPath>` +
    `<g clip-path="url(#k${sfx})">${body}</g>` +
    `<rect x="24" y="24" width="152" height="152" fill="none" stroke="${C.ink}" stroke-width="1.5"/>` +
    `</svg>`
  );
}

// 01 — Vịnh đá vôi: tháp đá cao, hẹp, vách dựng đứng, đứng rời nhau trên mặt nước;
// lớp xa nhạt, lớp gần đậm; nét nước cobalt chạy giữa các chân tháp
function vinh(seed) {
  const rand = rng(seed);
  const water = 136;
  const layers = [
    { n: 4, hMin: 44, hMax: 78, wMin: 14, wMax: 22, fill: C.gray, op: ' fill-opacity=".5"' },
    { n: 3, hMin: 34, hMax: 66, wMin: 16, wMax: 24, fill: C.gray, op: "" },
    { n: 2, hMin: 50, hMax: 92, wMin: 18, wMax: 28, fill: C.ink, op: "" },
  ];
  let out = "";
  for (const L of layers) {
    let d = "";
    for (let i = 0; i < L.n; i++) {
      const w = r0(between(rand, L.wMin, L.wMax));
      const x = r0(24 + ((i + rand() * 0.8) * 152) / L.n - w / 2);
      const top = r0(water - between(rand, L.hMin, L.hMax));
      const lean = r0(between(rand, -4, 4));
      // vách hơi nghiêng + đỉnh vòm hẹp
      d += `M${x} ${water}L${x + lean} ${top + 8}Q${r0(x + w / 2 + lean)} ${top - 6} ${x + w + lean} ${top + 8}L${x + w} ${water}Z`;
    }
    out += `<path d="${d}" fill="${L.fill}"${L.op}/>`;
  }
  out += `<path d="M24 ${water}H176" stroke="${C.ink}" stroke-width="1.2"/>`;
  let w = "";
  for (let y = water + 8; y < 176; y += 7) {
    w += `M${r0(between(rand, 28, 110))} ${y}h${r0(between(rand, 14, 48))}`;
  }
  out += `<path d="${w}" stroke="${C.cobalt}" stroke-width="2"/>`;
  out += `<circle cx="${r0(between(rand, 120, 156))}" cy="48" r="9" fill="none" stroke="${C.ink}" stroke-width="1.5"/>`;
  return frame(out);
}

// 02 — Ruộng bậc thang: các bờ ruộng gần song song cùng ôm một sườn đồi;
// một thửa đang ngập nước giữ lại màu trời (cobalt)
function ruong(seed) {
  const rand = rng(seed);
  const n = 11;
  const ph = between(rand, 0, 6.28);
  const fq = between(rand, 0.03, 0.042);
  const wet = 3 + Math.floor(rand() * 5);
  let out = "";
  for (let i = 0; i < n; i++) {
    const base = 30 + i * 13;
    const amp = 6 + i * 0.9;
    const drift = i * 0.12;
    let d = "";
    for (let x = 24; x <= 176; x += 25.33) {
      const y = base + amp * Math.sin(x * fq + ph + drift);
      d += `${d ? "L" : "M"}${r0(x)} ${r0(y)}`;
    }
    d += "V176H24Z";
    const fill = i === wet ? C.cobalt : i % 2 ? C.gray : C.bone;
    out += `<path d="${d}" fill="${fill}"/>`;
  }
  return frame(`<g stroke="${C.ink}" stroke-width="1.1" stroke-linejoin="round">${out}</g>`);
}

// 03 — Châu thổ (Cửu Long): một dòng sông chia thành chín nhánh cong mềm,
// toả ra chín cửa ở mép dưới; nhánh giữa đậm nhất, nhánh rìa mảnh dần
function chau(seed) {
  const rand = rng(seed);
  const sx = r0(between(rand, 88, 112));
  const sy = 24;
  // Hình thế như bản đồ: sông chảy chéo tây bắc → đông nam, đổ ra bờ biển chéo
  // ở góc dưới phải. Chín nhánh tách dần khỏi dòng chính, chạy gần song song
  // rồi ra chín cửa rải đều trên bờ biển.
  const c0 = r0(between(rand, 80, 96)); // bờ biển: từ (c0,176) tới (176,c0)
  const span = 176 - c0;
  const mouths = [];
  for (let k = 0; k < 9; k++) {
    const f = (k + 0.5) / 9;
    mouths.push([r0(c0 + f * span), r0(176 - f * span)]);
  }
  const src = [sx - 70 < 24 ? 26 : sx - 70, sy];
  const main = mouths[4];
  let out =
    `<rect x="24" y="24" width="152" height="152" fill="${C.gray}" fill-opacity=".45"/>` +
    `<path d="M${c0} 176L176 ${c0}V176Z" fill="${C.cobalt}"/>`;
  let thin = "";
  for (let k = 0; k < 9; k++) {
    if (k === 4) continue;
    // điểm tách nằm trên dòng chính; nhánh càng xa giữa tách càng sớm
    const f = 0.32 + (1 - Math.abs(k - 4) / 4) * 0.36 + between(rand, -0.04, 0.04);
    const bx = r0(src[0] + (main[0] - src[0]) * f);
    const by = r0(src[1] + (main[1] - src[1]) * f);
    const [mx, my] = mouths[k];
    const cx = r0((bx + mx) / 2 + (main[0] - src[0]) * 0.12);
    const cy = r0((by + my) / 2 + (main[1] - src[1]) * 0.12);
    thin += `M${bx} ${by}Q${cx} ${cy} ${mx} ${my}`;
  }
  out += `<path d="${thin}" stroke="${C.cobalt}" stroke-width="1.8" fill="none"/>`;
  out += `<path d="M${src[0]} ${src[1]}L${main[0]} ${main[1]}" stroke="${C.cobalt}" stroke-width="5" stroke-linecap="round"/>`;
  out += `<path d="M${c0} 176L176 ${c0}" stroke="${C.ink}" stroke-width="1.2"/>`;
  return frame(out);
}

// 04 — Mái ngói: lớp ngói vảy cá so le (dùng <pattern> cho gọn), đúng một viên đổi màu
function ngoi(seed) {
  const rand = rng(seed);
  const r = 16;
  // một ô pattern = hai hàng ngói so le, cao 44
  const tile =
    `<pattern id="t" width="32" height="44" patternUnits="userSpaceOnUse" x="24" y="24">` +
    `<rect width="32" height="22" fill="${C.bone}"/><rect y="22" width="32" height="22" fill="${C.gray}"/>` +
    `<path d="M0 0a${r} ${r} 0 0 0 32 0M-16 22a${r} ${r} 0 0 0 32 0M16 22a${r} ${r} 0 0 0 32 0M0 44a${r} ${r} 0 0 0 32 0" fill="none" stroke="${C.ink}" stroke-width="1.4"/>` +
    `</pattern>`;
  const row = 1 + Math.floor(rand() * 5);
  const col = Math.floor(rand() * 4);
  const x = 24 + (row % 2 ? -r : 0) + col * 2 * r + 2 * r;
  const y = 24 + row * 22;
  return frame(
    tile +
      `<rect x="24" y="24" width="152" height="152" fill="url(#t)"/>` +
      `<path d="M${x} ${y}a${r} ${r} 0 0 0 ${2 * r} 0z" fill="${C.cobalt}" stroke="${C.ink}" stroke-width="1.4"/>`,
  );
}

// 05 — Đèn lồng: đèn treo ở các độ dài khác nhau trên một sợi dây võng; một chiếc được thắp
function den(seed) {
  const rand = rng(seed);
  const sag = r0(between(rand, 44, 58));
  let out = `<path d="M24 34Q100 ${sag + 20} 176 34" fill="none" stroke="${C.ink}" stroke-width="1.2"/>`;
  const count = 7;
  const lit = 1 + Math.floor(rand() * (count - 2));
  let lines = "";
  for (let i = 0; i < count; i++) {
    const x = 37 + i * 21 + r0(between(rand, -3, 3));
    const t = (x - 24) / 152;
    const wireY = r0((1 - t) * (1 - t) * 34 + 2 * (1 - t) * t * (sag + 20) + t * t * 34);
    const rx = r0(between(rand, 7, 10));
    const ry = r0(between(rand, 10, 14));
    const y = wireY + r0(between(rand, 18, 70)) + ry;
    const fill = i === lit ? C.cobalt : i % 3 === 0 ? C.ink : C.gray;
    lines += `M${x} ${wireY}V${y - ry}M${x - 4} ${y - ry}h8M${x - 4} ${y + ry}h8M${x} ${y + ry}v6`;
    out += `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"/>`;
  }
  return frame(out + `<path d="${lines}" stroke="${C.ink}" stroke-width="1.6"/>`);
}

// 06 — Trăng trên sông: trăng tròn, vệt phản chiếu đứt quãng hẹp dần
function trang(seed) {
  const rand = rng(seed);
  const horizon = r0(between(rand, 104, 118));
  const mx = r0(between(rand, 70, 130));
  const mr = r0(between(rand, 18, 26));
  let out =
    `<rect x="24" y="24" width="152" height="${horizon - 24}" fill="${C.ink}"/>` +
    `<circle cx="${mx}" cy="${r0(between(rand, 54, 72))}" r="${mr}" fill="${C.bone}"/>` +
    `<rect x="24" y="${horizon}" width="152" height="${176 - horizon}" fill="${C.cobalt}"/>`;
  let d = "";
  let half = mr;
  for (let y = horizon + 6; y < 176; y += 7) {
    const jitter = between(rand, -3, 3);
    d += `M${r0(mx - half + jitter)} ${y}h${r0(half * 2 * between(rand, 0.5, 1))}`;
    half *= 0.82;
  }
  out += `<path d="${d}" stroke="${C.bone}" stroke-width="2.5"/>`;
  return frame(out);
}

// 07 — Nón lá: nan nón toả từ đỉnh, các vòng nón cắt ngang, quai cobalt
function non(seed) {
  const rand = rng(seed);
  const ax = r0(between(rand, 94, 106));
  const ay = r0(between(rand, 44, 52));
  const by = 140;
  const half = r0(between(rand, 64, 72));
  let out = `<path d="M${ax} ${ay}L${100 + half} ${by}Q100 ${by + 14} ${100 - half} ${by}Z" fill="${C.gray}" stroke="${C.ink}" stroke-width="1.5"/>`;
  let ribs = "";
  for (let k = 1; k < 10; k++) ribs += `M${ax} ${ay}L${r0(100 - half + (2 * half * k) / 10)} ${by + 5}`;
  let rings = "";
  for (let k = 1; k <= 5; k++) {
    const t = k / 6;
    const y = r0(ay + (by - ay) * t);
    const hw = r0(half * t);
    rings += `M${ax - hw} ${y}Q${ax} ${r0(y + 7 * t)} ${ax + hw} ${y}`;
  }
  out += `<path d="${ribs}" stroke="${C.ink}" stroke-width=".8"/><path d="${rings}" fill="none" stroke="${C.ink}"/>`;
  out += `<path d="M${100 - half + 22} ${by + 6}Q100 ${r0(between(rand, 164, 172))} ${100 + half - 22} ${by + 6}" fill="none" stroke="${C.cobalt}" stroke-width="3"/>`;
  return frame(out);
}

// 08 — Phố cổ: dãy mặt tiền nhà ống, một ô cửa sáng đèn
function pho(seed) {
  const rand = rng(seed);
  let out = "";
  let x = 24;
  const houses = [];
  while (x < 176) {
    const w = r0(between(rand, 24, 36));
    const h = r0(between(rand, 70, 112));
    houses.push({ x, w, h });
    x += w;
  }
  const litHouse = Math.floor(rand() * houses.length);
  const litFloor = Math.floor(rand() * 2);
  let dark = "";
  let lit = "";
  houses.forEach((hs, i) => {
    const top = 176 - hs.h;
    const fill = i % 2 ? C.gray : C.bone;
    out += `<path d="M${hs.x} 176V${top}l${hs.w / 2} -9l${hs.w / 2} 9V176Z" fill="${fill}" stroke="${C.ink}" stroke-width="1.3"/>`;
    for (let fl = 0; fl < 2; fl++) {
      const wy = top + 12 + fl * 26;
      const win = `M${hs.x + 6} ${wy}h${hs.w - 12}v12h-${hs.w - 12}z`;
      if (i === litHouse && fl === litFloor) lit += win;
      else dark += win;
    }
  });
  out += `<path d="${dark}" fill="${C.ink}"/><path d="${lit}" fill="${C.cobalt}"/>`;
  return frame(out);
}

// ===== Mô-típ mở rộng (09–26) =====

const pick = (rand, arr) => arr[Math.floor(rand() * arr.length)];

// 09 — Thuyền thúng: nhìn từ trên cao, những chiếc thúng tròn đan nan
// trôi trên mặt nước gợn cobalt; mỗi thúng một mái chèo
function thung(seed) {
  const rand = rng(seed);
  let ripples = "";
  for (let y = 34; y < 176; y += 14) {
    ripples += `M${r0(between(rand, 24, 90))} ${y}h${r0(between(rand, 20, 60))}`;
  }
  const boats = [];
  for (let tries = 0; boats.length < 5 && tries < 80; tries++) {
    const r = r0(between(rand, 15, 24));
    const x = r0(between(rand, 24 + r, 176 - r));
    const y = r0(between(rand, 24 + r, 176 - r));
    if (boats.every((b) => Math.hypot(b.x - x, b.y - y) > b.r + r + 8)) boats.push({ x, y, r });
  }
  let hulls = "";
  let weave = "";
  let oars = "";
  for (const b of boats) {
    hulls += `<circle cx="${b.x}" cy="${b.y}" r="${b.r}"/>`;
    weave += `<circle cx="${b.x}" cy="${b.y}" r="${b.r - 5}"/>`;
    const a = between(rand, 0, 6.28);
    oars += `M${b.x} ${b.y}l${r0(Math.cos(a) * (b.r + 12))} ${r0(Math.sin(a) * (b.r + 12))}`;
  }
  return frame(
    `<path d="${ripples}" stroke="${C.cobalt}" stroke-width="2"/>` +
      `<path d="${oars}" stroke="${C.ink}" stroke-width="2.2" stroke-linecap="round"/>` +
      `<g fill="${C.gray}" stroke="${C.ink}" stroke-width="1.4">${hulls}</g>` +
      `<g fill="none" stroke="${C.ink}" stroke-dasharray="2 2">${weave}</g>`,
  );
}

// 10 — Cầu tre: giàn cọc chéo hình chữ X đỡ mặt cầu võng
function cau(seed) {
  const rand = rng(seed);
  const water = r0(between(rand, 124, 138));
  const deck = r0(between(rand, 78, 92));
  const sag = r0(between(rand, 6, 14));
  const yAt = (x) => deck + sag * (1 - Math.pow((x - 100) / 76, 2));
  let legs = "";
  for (let x = 34; x <= 168; x += r0(between(rand, 18, 24))) {
    const y = r0(yAt(x));
    legs += `M${x - 8} ${y}L${x + 8} ${water + 10}M${x + 8} ${y}L${x - 8} ${water + 10}`;
  }
  let rail = `M24 ${r0(yAt(24))}`;
  for (let x = 44; x <= 176; x += 19) rail += `L${x} ${r0(yAt(x))}`;
  return frame(
    `<rect x="24" y="${water}" width="152" height="${176 - water}" fill="${C.cobalt}"/>` +
      `<path d="${legs}" stroke="${C.ink}" stroke-width="1.6"/>` +
      `<path d="${rail}" fill="none" stroke="${C.ink}" stroke-width="3"/>` +
      `<path d="M${r0(between(rand, 30, 60))} ${water + 14}h50M70 ${water + 28}h70" stroke="${C.bone}" stroke-width="2"/>`,
  );
}

// 11 — Cột cờ: ba tầng đế bậc thang, thân tháp, mặt trời cobalt sau lưng
function cotco(seed) {
  const rand = rng(seed);
  const cx = r0(between(rand, 92, 108));
  let out = `<circle cx="${cx + r0(between(rand, 22, 36))}" cy="${r0(between(rand, 54, 66))}" r="16" fill="${C.cobalt}"/>`;
  const tiers = [
    [64, 150, 176],
    [46, 128, 150],
    [30, 108, 128],
  ];
  for (const [hw, top, bot] of tiers) {
    out += `<path d="M${cx - hw} ${bot}L${cx - hw + 4} ${top}H${cx + hw - 4}L${cx + hw} ${bot}Z" fill="${C.gray}" stroke="${C.ink}" stroke-width="1.3"/>`;
  }
  out +=
    `<path d="M${cx - 9} 108V58H${cx + 9}V108Z" fill="${C.bone}" stroke="${C.ink}" stroke-width="1.3"/>` +
    `<path d="M${cx - 12} 58h24v-8h-24zM${cx} 50V30" fill="${C.ink}" stroke="${C.ink}" stroke-width="1.3"/>` +
    `<path d="M${cx} 30h14v8h-14" fill="${C.ink}"/>` +
    `<path d="M${cx - 4} 70v8M${cx - 4} 88v8M${cx + 4} 70v8M${cx + 4} 88v8" stroke="${C.ink}" stroke-width="1.5"/>`;
  return frame(out);
}

// 12 — Chùa Một Cột: một cột đá giữa hồ, gian chùa vuông mái cong
function motcot(seed) {
  const rand = rng(seed);
  const cx = r0(between(rand, 94, 106));
  const water = r0(between(rand, 126, 136));
  const roof = r0(between(rand, 54, 62));
  return frame(
    `<rect x="24" y="${water}" width="152" height="${176 - water}" fill="${C.cobalt}"/>` +
      `<path d="M30 ${water + 12}h40M118 ${water + 22}h46" stroke="${C.bone}" stroke-width="2"/>` +
      `<path d="M${cx - 5} ${water + 4}V${roof + 40}h10V${water + 4}z" fill="${C.gray}" stroke="${C.ink}" stroke-width="1.3"/>` +
      `<path d="M${cx - 16} ${roof + 40}Q${cx} ${roof + 30} ${cx + 16} ${roof + 40}" fill="none" stroke="${C.ink}" stroke-width="1.5"/>` +
      `<rect x="${cx - 18}" y="${roof + 14}" width="36" height="24" fill="${C.bone}" stroke="${C.ink}" stroke-width="1.3"/>` +
      `<path d="M${cx - 38} ${roof + 4}Q${cx - 28} ${roof + 16} ${cx - 18} ${roof + 14}H${cx + 18}Q${cx + 28} ${roof + 16} ${cx + 38} ${roof + 4}Q${cx} ${roof + 2} ${cx} ${roof - 14}Q${cx} ${roof + 2} ${cx - 38} ${roof + 4}Z" fill="${C.ink}"/>` +
      `<path d="M${cx - 8} ${roof + 22}h16v16h-16z" fill="${C.ink}"/>`,
  );
}

// 13 — Đầm sen: lá sen tròn có khe rải khắp mặt đầm, một nụ sen cobalt vươn lên
function sen(seed) {
  const rand = rng(seed);
  let leaves = "";
  let veins = "";
  // rải đều theo lưới 3x3 rồi xê dịch ngẫu nhiên để lá phủ cả mặt đầm
  for (let gy = 0; gy < 3; gy++) {
    for (let gx = 0; gx < 3; gx++) {
      if (rand() < 0.2) continue;
      const r = r0(between(rand, 11, 19));
      const x = r0(24 + 25 + gx * 51 + between(rand, -12, 12));
      const y = r0(24 + 30 + gy * 48 + between(rand, -10, 10));
      const a = between(rand, 0, 6.28);
      leaves += `<circle cx="${x}" cy="${y}" r="${r}"/>`;
      veins += `M${x} ${y}L${r0(x + Math.cos(a) * r)} ${r0(y + Math.sin(a) * r)}`;
    }
  }
  const bx = r0(between(rand, 70, 130));
  const by = r0(between(rand, 46, 60));
  return frame(
    `<g fill="${C.gray}" stroke="${C.ink}" stroke-width="1.2">${leaves}</g>` +
      `<path d="${veins}" stroke="${C.ink}"/>` +
      `<path d="M${bx} ${by + 14}Q${bx + 6} ${by + 50} ${bx - 4} 176" fill="none" stroke="${C.ink}" stroke-width="1.6"/>` +
      `<path d="M${bx} ${by - 14}C${bx + 14} ${by} ${bx + 10} ${by + 14} ${bx} ${by + 16}C${bx - 10} ${by + 14} ${bx - 14} ${by} ${bx} ${by - 14}Z" fill="${C.cobalt}" stroke="${C.ink}" stroke-width="1.2"/>`,
  );
}

// 14 — Đồng muối: lưới ô ruộng muối, đống muối tam giác, một ô còn nước
function muoi(seed) {
  const rand = rng(seed);
  const cols = 4;
  const rows = 5;
  const cw = 152 / cols;
  const rh = 152 / rows;
  const wet = Math.floor(rand() * cols * rows);
  let pans = "";
  let wetPan = "";
  let heaps = "";
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = r0(24 + c * cw);
      const y = r0(24 + r * rh);
      const cell = `M${x + 3} ${y + 3}h${r0(cw - 6)}v${r0(rh - 6)}h-${r0(cw - 6)}z`;
      if (r * cols + c === wet) wetPan += cell;
      else pans += cell;
      if (r * cols + c !== wet && rand() < 0.45) {
        const hx = r0(x + between(rand, 10, cw - 10));
        const hy = r0(y + rh - 6);
        heaps += `M${hx - 7} ${hy}L${hx} ${hy - 11}L${hx + 7} ${hy}Z`;
      }
    }
  }
  return frame(
    `<path d="${pans}" fill="${C.gray}" fill-opacity=".55" stroke="${C.ink}"/>` +
      `<path d="${wetPan}" fill="${C.cobalt}" stroke="${C.ink}"/>` +
      `<path d="${heaps}" fill="${C.bone}" stroke="${C.ink}" stroke-width="1.2"/>`,
  );
}

// 15 — Vó bè: chòi nhỏ, hai cần tre cong, lưới vó hạ sát mặt nước
function vo(seed) {
  const rand = rng(seed);
  const water = r0(between(rand, 118, 128));
  const nx = r0(between(rand, 104, 118));
  const ny = water - 4;
  const nw = 52;
  let net = "";
  for (let k = 0; k <= 4; k++) net += `M${r0(nx + (k * nw) / 4)} ${ny}l${r0((2 - k) * -3)} 10`;
  return frame(
    `<rect x="24" y="${water}" width="152" height="${176 - water}" fill="${C.cobalt}"/>` +
      `<path d="M36 ${water}V${water - 26}h26V${water}" fill="${C.gray}" stroke="${C.ink}" stroke-width="1.3"/>` +
      `<path d="M30 ${water - 26}L49 ${water - 40}L68 ${water - 26}Z" fill="${C.ink}"/>` +
      `<path d="M62 ${water - 20}Q${nx} 30 ${nx + nw} ${ny}M62 ${water - 20}Q${nx - 20} 50 ${nx} ${ny}" fill="none" stroke="${C.ink}" stroke-width="2"/>` +
      `<path d="M${nx} ${ny}L${nx + nw / 2} ${r0(between(rand, 58, 74))}L${nx + nw} ${ny}" fill="none" stroke="${C.ink}" stroke-dasharray="3 3"/>` +
      `<path d="M${nx} ${ny}h${nw}${net}" stroke="${C.ink}" stroke-width="1.2"/>` +
      `<path d="M34 ${water + 18}h44M96 ${water + 30}h60" stroke="${C.bone}" stroke-width="2"/>`,
  );
}

// 16 — Mưa phùn: mưa xiên đứt nét trên dãy mái phố; một ô cửa sáng
function mua(seed) {
  const rand = rng(seed);
  let roofs = "M24 176";
  let x = 24;
  let lit = "";
  let wins = "";
  const litIndex = Math.floor(rand() * 5);
  for (let i = 0; x < 176; i++) {
    const w = r0(between(rand, 26, 38));
    const top = r0(between(rand, 96, 132));
    roofs += `V${top + 10}l${r0(w / 2)} -10l${w - r0(w / 2)} 10`;
    const win = `M${x + 8} ${top + 22}h${w - 16}v10h-${w - 16}z`;
    if (i === litIndex) lit += win;
    else wins += win;
    x += w;
  }
  roofs += "V176Z";
  let rain = "";
  for (let k = -2; k < 9; k++) {
    const sx = 24 + k * 22 + r0(between(rand, 0, 8));
    rain += `M${sx} 24l40 120`;
  }
  return frame(
    `<rect x="24" y="24" width="152" height="152" fill="${C.gray}" fill-opacity=".5"/>` +
      `<path d="${rain}" stroke="${C.ink}" stroke-width=".9" stroke-dasharray="5 9"/>` +
      `<path d="${roofs}" fill="${C.ink}"/>` +
      `<path d="${wins}" fill="${C.gray}"/><path d="${lit}" fill="${C.cobalt}"/>`,
  );
}

// 17 — Rừng tràm: thân tràm mảnh rải đều, tán xám, bóng phản chiếu đứt nét
function tram(seed) {
  const rand = rng(seed);
  const water = r0(between(rand, 112, 124));
  let trunks = "";
  let refl = "";
  let canopy = "";
  const n = 9;
  for (let i = 0; i < n; i++) {
    const x = r0(30 + ((i + between(rand, 0.15, 0.85)) * 140) / n);
    const top = r0(between(rand, 40, 76));
    trunks += `M${x} ${water}V${top}`;
    refl += `M${x} ${water + 3}V${r0(water + (water - top) * 0.45)}`;
    canopy += `<ellipse cx="${x}" cy="${top}" rx="${r0(between(rand, 8, 13))}" ry="${r0(between(rand, 10, 16))}"/>`;
  }
  return frame(
    `<rect x="24" y="${water}" width="152" height="${176 - water}" fill="${C.cobalt}"/>` +
      `<g fill="${C.gray}">${canopy}</g>` +
      `<path d="${trunks}" stroke="${C.ink}" stroke-width="1.6"/>` +
      `<path d="${refl}" stroke="${C.bone}" stroke-width="1.4" stroke-dasharray="4 4"/>`,
  );
}

// 18 — Đồi chè: luống chè chạy vòng ôm theo một quả đồi tròn (cắt theo hình đồi)
function che(seed) {
  const rand = rng(seed);
  const cx = r0(between(rand, 84, 116));
  const top = r0(between(rand, 64, 80));
  const hw = r0(between(rand, 86, 100));
  const hill = `M${cx - hw - 30} 190Q${cx} ${top - 50} ${cx + hw + 30} 190Z`;
  let rows = "";
  for (let k = 1; k <= 8; k++) {
    const t = k / 9;
    const y = r0(top + (190 - top) * t);
    const w = r0(hw * 1.3);
    rows += `M${cx - w} ${y + 14}Q${cx} ${y - 18} ${cx + w} ${y + 14}`;
  }
  return frame(
    `<clipPath id="h"><path d="${hill}"/></clipPath>` +
      `<circle cx="${r0(between(rand, 40, 70))}" cy="48" r="10" fill="${C.cobalt}"/>` +
      `<path d="${hill}" fill="${C.gray}" stroke="${C.ink}" stroke-width="1.4"/>` +
      `<path d="${rows}" clip-path="url(#h)" fill="none" stroke="${C.ink}" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 5"/>`,
  );
}

// 19 — Đồi cát: các lớp cồn cát cong, sống cát sắc nét, bầu trời cobalt
function cat(seed) {
  const rand = rng(seed);
  let out = `<rect x="24" y="24" width="152" height="60" fill="${C.cobalt}"/>`;
  const layers = [
    [70, C.bone],
    [100, C.gray],
    [128, C.bone],
    [152, C.gray],
  ];
  for (const [base, fill] of layers) {
    const peak = r0(between(rand, 50, 150));
    const h = r0(between(rand, 16, 30));
    out += `<path d="M24 ${base + 10}Q${r0((24 + peak) / 2)} ${base} ${peak} ${base - h}Q${r0(peak + 20)} ${base + 4} 176 ${base + 14}V176H24Z" fill="${fill}" stroke="${C.ink}" stroke-width="1.2"/>`;
  }
  return frame(out);
}

// 20 — Phố đường tàu: hai thanh ray hội tụ về một điểm, đèn tàu cobalt
function duongtau(seed) {
  const rand = rng(seed);
  const vx = r0(between(rand, 90, 110));
  const vy = r0(between(rand, 64, 76));
  let sleepers = "";
  for (let k = 1; k <= 8; k++) {
    const t = Math.pow(k / 8, 1.8);
    const y = r0(vy + (176 - vy) * t);
    const hw = r0(6 + 60 * t);
    sleepers += `M${vx - hw} ${y}H${vx + hw}`;
  }
  return frame(
    `<path d="M24 24L${vx - 10} ${vy}V176H24Z" fill="${C.gray}"/>` +
      `<path d="M176 24L${vx + 10} ${vy}V176H176Z" fill="${C.gray}" fill-opacity=".6"/>` +
      `<path d="M24 60L${vx - 10} ${vy + 4}M24 100L${vx - 10} ${vy + 10}M176 70L${vx + 10} ${vy + 6}M176 110L${vx + 10} ${vy + 12}" stroke="${C.ink}"/>` +
      `<path d="${sleepers}" stroke="${C.ink}" stroke-width="2"/>` +
      `<path d="M${vx - 3} ${vy}L${vx - 50} 176M${vx + 3} ${vy}L${vx + 50} 176" stroke="${C.ink}" stroke-width="2.5"/>` +
      `<circle cx="${vx}" cy="${vy - 4}" r="6" fill="${C.cobalt}"/>`,
  );
}

// 21 — Thổ cẩm: các dải hoa văn răng cưa nằm gọn trong dải, một dải cobalt
function thocam(seed) {
  const rand = rng(seed);
  const bands = 5;
  const bh = 152 / bands;
  const accent = Math.floor(rand() * bands);
  let fills = "";
  let zig = "";
  for (let b = 0; b < bands; b++) {
    const y = r0(24 + b * bh);
    const mid = r0(y + bh / 2);
    const amp = r0(bh / 2 - 7);
    const step = pick(rand, [16, 19, 25]);
    const fill = b === accent ? C.cobalt : b % 2 ? C.gray : C.bone;
    fills += `<rect x="24" y="${y}" width="152" height="${r0(bh)}" fill="${fill}"/>`;
    zig += `M24 ${mid}`;
    for (let x = 24, up = b % 2 === 0; x < 176; x += step, up = !up) zig += `l${step} ${up ? -amp : amp}`;
    zig += `M24 ${mid + amp + 3}H176`;
  }
  return frame(fills + `<path d="${zig}" fill="none" stroke="${C.ink}" stroke-width="1.6" stroke-linejoin="round"/>`);
}

// 22 — Pháo hoa: 2–3 chùm pháo toả tia trên nền trời mực, Tháp Rùa dưới hồ
function phao(seed) {
  const rand = rng(seed);
  let out = `<rect x="24" y="24" width="152" height="152" fill="${C.ink}"/>`;
  const count = 2 + Math.floor(rand() * 2);
  const accent = Math.floor(rand() * count);
  for (let i = 0; i < count; i++) {
    const x = r0(36 + ((i + between(rand, 0.25, 0.75)) * 128) / count);
    const y = r0(between(rand, 44, 92));
    const r = r0(between(rand, 14, 28));
    const rays = 10 + Math.floor(rand() * 8);
    let d = "";
    for (let k = 0; k < rays; k++) {
      const a = (k / rays) * 6.283;
      d += `M${r0(x + Math.cos(a) * r * 0.35)} ${r0(y + Math.sin(a) * r * 0.35)}L${r0(x + Math.cos(a) * r)} ${r0(y + Math.sin(a) * r)}`;
    }
    out += `<path d="${d}" stroke="${i === accent ? C.cobalt : C.bone}" stroke-width="1.8" stroke-linecap="round"/>`;
  }
  const tx = r0(between(rand, 84, 116));
  out +=
    `<path d="M24 150H176" stroke="${C.gray}"/>` +
    `<path d="M${tx - 16} 150v-14h32v14zM${tx - 11} 136v-10h22v10zM${tx - 6} 126v-8h12v8z" fill="${C.gray}"/>`;
  return frame(out);
}

// 23 — Cánh diều: diều quả trám bay trên cánh đồng, đuôi lượn sóng
function dieu(seed) {
  const rand = rng(seed);
  const kx = r0(between(rand, 100, 140));
  const ky = r0(between(rand, 52, 70));
  let tail = `M${kx} ${ky + 26}`;
  for (let k = 1; k <= 5; k++) tail += `Q${kx + (k % 2 ? 10 : -10)} ${ky + 26 + k * 10 - 5} ${kx} ${ky + 26 + k * 10}`;
  let field = "";
  for (let y = 140; y < 176; y += 9) field += `M24 ${y}H176`;
  return frame(
    `<rect x="24" y="136" width="152" height="40" fill="${C.gray}" fill-opacity=".6"/>` +
      `<path d="${field}" stroke="${C.ink}" stroke-width=".8"/>` +
      `<path d="M40 150Q${r0(between(rand, 60, 90))} 110 ${kx} ${ky + 26}" fill="none" stroke="${C.ink}" stroke-width=".9"/>` +
      `<path d="${tail}" fill="none" stroke="${C.ink}" stroke-width="1.2"/>` +
      `<path d="M${kx} ${ky - 22}L${kx + 16} ${ky}L${kx} ${ky + 26}L${kx - 16} ${ky}Z" fill="${C.cobalt}" stroke="${C.ink}" stroke-width="1.4"/>` +
      `<path d="M${kx} ${ky - 22}V${ky + 26}M${kx - 16} ${ky}H${kx + 16}" stroke="${C.ink}"/>`,
  );
}

// 24 — Bình minh biển: nửa mặt trời nhô khỏi chân trời, sóng kẻ ngang
function binhminh(seed) {
  const rand = rng(seed);
  const horizon = r0(between(rand, 96, 112));
  const sx = r0(between(rand, 70, 130));
  const sr = r0(between(rand, 24, 32));
  let waves = "";
  for (let y = horizon + 8, k = 0; y < 176; y += 9, k++) {
    const off = r0(between(rand, 0, 30));
    waves += `M${24 + off} ${y}h${r0(between(rand, 40, 90))}`;
  }
  return frame(
    `<path d="M${sx - sr} ${horizon}A${sr} ${sr} 0 0 1 ${sx + sr} ${horizon}Z" fill="${C.cobalt}"/>` +
      `<rect x="24" y="${horizon}" width="152" height="${176 - horizon}" fill="${C.ink}"/>` +
      `<path d="${waves}" stroke="${C.gray}" stroke-width="2"/>` +
      `<path d="M${sx - sr + 6} ${horizon + 8}h${2 * sr - 12}M${sx - sr + 14} ${horizon + 17}h${2 * sr - 28}" stroke="${C.cobalt}" stroke-width="2.5"/>`,
  );
}

// 25 — Hang động: khối đá mực, miệng hang rộng mở lên trời, cột sáng mảnh
function hang(seed) {
  const rand = rng(seed);
  const ox = r0(between(rand, 80, 120));
  const ow = r0(between(rand, 34, 46));
  let mouth = `M${ox - ow} 24`;
  for (let k = 1; k <= 5; k++) mouth += `L${r0(ox - ow + (k * 2 * ow) / 6 + between(rand, -5, 5))} ${r0(between(rand, 40, 66))}`;
  mouth += `L${ox + ow} 24Z`;
  const floor = r0(between(rand, 150, 160));
  const bx = r0(ox + between(rand, -8, 8));
  return frame(
    `<rect x="24" y="24" width="152" height="152" fill="${C.ink}"/>` +
      `<path d="${mouth}" fill="${C.bone}"/>` +
      `<path d="M${ox - 14} 52L${ox + 12} 52L${bx + 22} ${floor}L${bx - 26} ${floor}Z" fill="${C.cobalt}" fill-opacity=".4"/>` +
      `<path d="M24 ${floor}Q100 ${floor - 10} 176 ${floor + 4}V176H24Z" fill="${C.gray}"/>` +
      `<path d="M${bx - 3} ${floor - 4}v-12l3 -6l3 6v12z" fill="${C.ink}"/>`,
  );
}

// 26 — Trăng non trên sông: trăng lưỡi liềm, vệt phản chiếu mảnh
function trangnon(seed) {
  const rand = rng(seed);
  const horizon = r0(between(rand, 104, 118));
  const mx = r0(between(rand, 70, 130));
  const my = r0(between(rand, 54, 70));
  const mr = r0(between(rand, 16, 22));
  let d = "";
  let half = mr * 0.5;
  for (let y = horizon + 8; y < 176; y += 9) {
    d += `M${r0(mx - half + between(rand, -2, 2))} ${y}h${r0(half * 2)}`;
    half *= 0.8;
  }
  return frame(
    `<rect x="24" y="24" width="152" height="${horizon - 24}" fill="${C.ink}"/>` +
      `<circle cx="${mx}" cy="${my}" r="${mr}" fill="${C.bone}"/>` +
      `<circle cx="${mx + r0(mr * 0.45)}" cy="${my - r0(mr * 0.2)}" r="${mr}" fill="${C.ink}"/>` +
      `<rect x="24" y="${horizon}" width="152" height="${176 - horizon}" fill="${C.cobalt}"/>` +
      `<path d="${d}" stroke="${C.bone}" stroke-width="2"/>`,
  );
}

/** Danh mục mô-típ: id ổn định (dùng trong metadata/URL), tên hiển thị, vùng cảm hứng. */
export const MOTIFS = [
  { id: "vinh", name: "Vịnh đá vôi", region: "Quảng Ninh" },
  { id: "ruong", name: "Ruộng bậc thang", region: "Mù Cang Chải" },
  { id: "chau", name: "Cửu Long", region: "Đồng bằng sông Cửu Long" },
  { id: "ngoi", name: "Mái ngói", region: "Huế" },
  { id: "den", name: "Đèn lồng", region: "Hội An" },
  { id: "trang", name: "Trăng trên sông", region: "Sông Hương" },
  { id: "non", name: "Nón lá", region: "Làng Chuông" },
  { id: "pho", name: "Phố cổ", region: "Hà Nội" },
  { id: "thung", name: "Thuyền thúng", region: "Hội An" },
  { id: "cau", name: "Cầu tre", region: "Cồn Phụng" },
  { id: "cotco", name: "Cột cờ", region: "Hà Nội" },
  { id: "motcot", name: "Chùa Một Cột", region: "Hà Nội" },
  { id: "sen", name: "Đầm sen", region: "Đồng Tháp" },
  { id: "muoi", name: "Đồng muối", region: "Hòn Khói" },
  { id: "vo", name: "Vó bè", region: "Phá Tam Giang" },
  { id: "mua", name: "Mưa phùn", region: "Hà Nội" },
  { id: "tram", name: "Rừng tràm", region: "Trà Sư" },
  { id: "che", name: "Đồi chè", region: "Mộc Châu" },
  { id: "cat", name: "Đồi cát", region: "Mũi Né" },
  { id: "duongtau", name: "Phố đường tàu", region: "Hà Nội" },
  { id: "thocam", name: "Thổ cẩm", region: "Sa Pa" },
  { id: "phao", name: "Pháo hoa", region: "Hồ Gươm" },
  { id: "dieu", name: "Cánh diều", region: "Đồng quê Bắc Bộ" },
  { id: "binhminh", name: "Bình minh biển", region: "Nha Trang" },
  { id: "hang", name: "Hang động", region: "Phong Nha" },
  { id: "trangnon", name: "Trăng non trên sông", region: "Sông Hương" },
];

/** Hàm vẽ theo id mô-típ. */
export const DRAW = {
  vinh, ruong, chau, ngoi, den, trang, non, pho,
  thung, cau, cotco, motcot, sen, muoi, vo, mua, tram, che, cat, duongtau, thocam, phao, dieu, binhminh, hang, trangnon,
};

/** Vẽ một tranh: trả về chuỗi SVG (≈ 0.6–1.3 KB). Seed được chuẩn hoá về số nguyên không âm. */
export function drawMotif(id, seed) {
  const fn = DRAW[id];
  if (!fn) throw new Error(`Mô-típ không tồn tại: ${id}`);
  const s = Number.isFinite(seed) ? Math.max(0, Math.floor(seed)) : 0;
  return fn(s);
}

export { C as COLORS, rng };
