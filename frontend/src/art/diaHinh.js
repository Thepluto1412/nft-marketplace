/**
 * Bộ sinh tranh "Địa hình" — NGUỒN DUY NHẤT, dùng chung cho:
 *   - frontend (tab Mint, ảnh dự phòng): import { drawMotif, MOTIFS } from '../art/diaHinh'
 *   - scripts (seed, xuất gallery): require("../../frontend/src/art/diaHinh.js") (Node ≥ 22 hỗ trợ require ESM)
 *
 * 35 mô-típ phong cảnh và kiến trúc Việt Nam theo lối hình học phẳng.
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
  // Mặt phá chiếm hai phần ba khung; chòi nhà sàn bên trái, hai cần tre cong
  // kéo tấm lưới vó vuông đang chìm sâu dưới nước ở giữa khung.
  const rand = rng(seed);
  const water = r0(between(rand, 62, 72));
  const nx = r0(between(rand, 92, 104));
  const nw = r0(between(rand, 56, 66));
  const ny = water + r0(between(rand, 34, 48));
  const nh = r0(nw * 0.6);
  let mesh = "";
  for (let k = 0; k <= 5; k++) {
    mesh += `M${r0(nx + (k * nw) / 5)} ${ny}v${nh}`;
    if (k <= 3) mesh += `M${nx} ${r0(ny + (k * nh) / 3)}h${nw}`;
  }
  const apexX = r0(nx + nw / 2);
  const apexY = r0(between(rand, 34, 44));
  return frame(
    `<rect x="24" y="${water}" width="152" height="${176 - water}" fill="${C.cobalt}"/>` +
      `<path d="M36 ${water - 6}v26M48 ${water - 6}v30M60 ${water - 6}v24" stroke="${C.ink}" stroke-width="2"/>` +
      `<rect x="30" y="${water - 26}" width="36" height="20" fill="${C.gray}" stroke="${C.ink}" stroke-width="1.3"/>` +
      `<path d="M26 ${water - 26}L48 ${water - 42}L70 ${water - 26}Z" fill="${C.ink}"/>` +
      `<path d="M66 ${water - 20}Q${apexX - 20} ${apexY - 10} ${apexX} ${apexY}" fill="none" stroke="${C.ink}" stroke-width="2.4"/>` +
      `<path d="M${apexX} ${apexY}L${nx} ${ny}M${apexX} ${apexY}L${nx + nw} ${ny}" stroke="${C.ink}" stroke-dasharray="3 3"/>` +
      `<path d="${mesh}" stroke="${C.bone}" stroke-width="1.2"/>` +
      `<path d="M${nx} ${ny}h${nw}v${nh}h${-nw}z" fill="none" stroke="${C.ink}" stroke-width="1.6"/>` +
      `<path d="M30 ${water + 52}h40M118 ${water + 14}h46" stroke="${C.bone}" stroke-width="2"/>`,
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

// 26 — Mặt trống đồng: vòng tròn đồng tâm, ngôi sao nhiều cánh ở tâm, vành hoa văn
function trongdong(seed) {
  const rand = rng(seed);
  const rays = 12 + 2 * Math.floor(rand() * 3);
  let star = "";
  for (let k = 0; k < rays; k++) {
    const a = (k / rays) * 6.2832;
    const b = a + Math.PI / rays;
    star += `${k ? "L" : "M"}${r0(100 + Math.cos(a) * 26)} ${r0(100 + Math.sin(a) * 26)}L${r0(100 + Math.cos(b) * 9)} ${r0(100 + Math.sin(b) * 9)}`;
  }
  let ticks = "";
  const n = 36;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * 6.2832;
    ticks += `M${r0(100 + Math.cos(a) * 40)} ${r0(100 + Math.sin(a) * 40)}L${r0(100 + Math.cos(a) * 48)} ${r0(100 + Math.sin(a) * 48)}`;
  }
  // vành chim bay: các vạch chéo ngắn quanh vòng ngoài
  let birds = "";
  const m = 8 + Math.floor(rand() * 4);
  for (let k = 0; k < m; k++) {
    const a = (k / m) * 6.2832 + between(rand, 0, 0.2);
    const x = 100 + Math.cos(a) * 62;
    const y = 100 + Math.sin(a) * 62;
    birds += `M${r0(x)} ${r0(y)}l${r0(Math.cos(a + 1.7) * 8)} ${r0(Math.sin(a + 1.7) * 8)}`;
  }
  return frame(
    `<rect x="24" y="24" width="152" height="152" fill="${C.ink}"/>` +
      `<circle cx="100" cy="100" r="74" fill="${C.gray}"/>` +
      `<g fill="none" stroke="${C.ink}" stroke-width="1.4"><circle cx="100" cy="100" r="70"/><circle cx="100" cy="100" r="54"/><circle cx="100" cy="100" r="34"/></g>` +
      `<path d="${ticks}" stroke="${C.ink}" stroke-width="1.6"/>` +
      `<path d="${birds}" stroke="${C.ink}" stroke-width="3" stroke-linecap="round"/>` +
      `<path d="${star}Z" fill="${C.cobalt}"/>`,
  );
}

// 27 — Cánh cò: đàn cò trắng bay chéo trên nền trời cobalt
function canhco(seed) {
  const rand = rng(seed);
  let birds = "";
  const n = 5 + Math.floor(rand() * 4);
  for (let i = 0; i < n; i++) {
    const t = (i + between(rand, 0.1, 0.9)) / n;
    const x = r0(36 + t * 128 + between(rand, -8, 8));
    const y = r0(150 - t * 100 + between(rand, -14, 14));
    const s = between(rand, 0.7, 1.3);
    const w = r0(16 * s);
    const h = r0(6 * s);
    // cánh hình chữ M thon: hai đường cong nối tại thân
    birds += `M${x - w} ${y - h}Q${x - r0(w / 2)} ${y - h * 2} ${x} ${y}Q${x + r0(w / 2)} ${y - h * 2} ${x + w} ${y - h}Q${x + r0(w / 2)} ${y - r0(h / 2)} ${x} ${y + 2}Q${x - r0(w / 2)} ${y - r0(h / 2)} ${x - w} ${y - h}Z`;
  }
  return frame(
    `<rect x="24" y="24" width="152" height="152" fill="${C.cobalt}"/>` +
      `<path d="M24 160Q100 150 176 162V176H24Z" fill="${C.ink}"/>` +
      `<path d="${birds}" fill="${C.bone}" stroke="${C.ink}" stroke-width=".8"/>`,
  );
}

// 28 — Giếng làng: giếng tròn nhìn từ trên xuống, vòng gạch toả, lòng giếng cobalt
function gieng(seed) {
  const rand = rng(seed);
  const cx = r0(between(rand, 92, 108));
  const cy = r0(between(rand, 92, 108));
  let bricks = "";
  for (const [r1, r2, n] of [[34, 50, 18], [50, 66, 24]]) {
    const off = between(rand, 0, 1);
    for (let k = 0; k < n; k++) {
      const a = ((k + off) / n) * 6.2832;
      bricks += `M${r0(cx + Math.cos(a) * r1)} ${r0(cy + Math.sin(a) * r1)}L${r0(cx + Math.cos(a) * r2)} ${r0(cy + Math.sin(a) * r2)}`;
    }
  }
  return frame(
    `<rect x="24" y="24" width="152" height="152" fill="${C.gray}" fill-opacity=".5"/>` +
      `<circle cx="${cx}" cy="${cy}" r="66" fill="${C.bone}" stroke="${C.ink}" stroke-width="1.5"/>` +
      `<circle cx="${cx}" cy="${cy}" r="50" fill="none" stroke="${C.ink}" stroke-width="1.2"/>` +
      `<path d="${bricks}" stroke="${C.ink}" stroke-width="1.2"/>` +
      `<circle cx="${cx}" cy="${cy}" r="34" fill="${C.ink}"/>` +
      `<circle cx="${cx + r0(between(rand, -6, 6))}" cy="${cy + r0(between(rand, -6, 6))}" r="20" fill="${C.cobalt}"/>`,
  );
}

// 29 — Song cửa gỗ: lưới song cửa dày phủ kín khung, một ô hé ánh sáng
function songcua(seed) {
  const rand = rng(seed);
  const n = 6 + Math.floor(rand() * 3);
  const step = 152 / n;
  let grid = "";
  for (let k = 1; k < n; k++) {
    const p = r0(24 + k * step);
    grid += `M${p} 24V176M24 ${p}H176`;
  }
  // hoạ tiết chữ thập nhỏ ở giao điểm
  let knots = "";
  for (let i = 1; i < n; i++) {
    for (let j = 1; j < n; j++) {
      if ((i + j) % 2) continue;
      const x = r0(24 + i * step);
      const y = r0(24 + j * step);
      knots += `M${x - 4} ${y - 4}h8v8h-8z`;
    }
  }
  const li = Math.floor(rand() * n);
  const lj = Math.floor(rand() * n);
  return frame(
    `<rect x="24" y="24" width="152" height="152" fill="${C.ink}"/>` +
      `<rect x="${r0(24 + li * step) + 3}" y="${r0(24 + lj * step) + 3}" width="${r0(step) - 6}" height="${r0(step) - 6}" fill="${C.cobalt}"/>` +
      `<path d="${grid}" stroke="${C.gray}" stroke-width="5"/>` +
      `<path d="${knots}" fill="${C.gray}" stroke="${C.ink}"/>`,
  );
}

// 30 — Bậc đá lên chùa: bậc thang zíc zắc leo chéo lên nền trời mực, mái chùa trên đỉnh
function bacda(seed) {
  const rand = rng(seed);
  const steps = 9 + Math.floor(rand() * 3);
  const sw = 120 / steps;
  const sh = 110 / steps;
  let d = `M24 176`;
  for (let k = 0; k < steps; k++) d += `V${r0(176 - (k + 1) * sh)}h${r0(sw)}`;
  d += "V176Z";
  const tx = r0(24 + steps * sw);
  const ty = r0(176 - steps * sh);
  return frame(
    `<rect x="24" y="24" width="152" height="152" fill="${C.ink}"/>` +
      `<circle cx="${r0(between(rand, 44, 70))}" cy="${r0(between(rand, 44, 60))}" r="9" fill="${C.cobalt}"/>` +
      `<path d="${d}" fill="${C.gray}" stroke="${C.ink}" stroke-width="1.2"/>` +
      `<path d="M${tx - 18} ${ty}Q${tx - 4} ${ty - 6} ${tx} ${ty - 16}Q${tx + 4} ${ty - 6} ${tx + 18} ${ty}Z" fill="${C.bone}"/>` +
      `<path d="M${tx - 10} ${ty}v10h20v-10" fill="${C.bone}"/>`,
  );
}

// 31 — Cành đào: cành khô uốn chéo, hoa điểm xuyết, nền xám
function canhdao(seed) {
  const rand = rng(seed);
  // nhánh gom theo cấp (mỗi cấp một path, nét mỏng dần); hoa vẽ bằng nét dài 0 đầu tròn cho gọn
  const wood = ["", "", "", "", ""];
  const flowers = [];
  const grow = (x, y, ang, len, depth) => {
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;
    const mx = (x + x2) / 2 + between(rand, -6, 6);
    const my = (y + y2) / 2 + between(rand, -6, 6);
    wood[depth] += `M${r0(x)} ${r0(y)}Q${r0(mx)} ${r0(my)} ${r0(x2)} ${r0(y2)}`;
    if (depth === 0) {
      flowers.push([x2, y2]);
      return;
    }
    flowers.push([mx, my]);
    if (rand() < 0.5) flowers.push([(x + mx) / 2, (y + my) / 2]);
    grow(x2, y2, ang + between(rand, -0.6, -0.15), len * 0.72, depth - 1);
    grow(x2, y2, ang + between(rand, 0.15, 0.6), len * 0.68, depth - 1);
  };
  grow(24, between(rand, 156, 172), between(rand, -0.8, -0.55), 58, 4);
  let bone = "";
  let blue = "";
  flowers.forEach(([x, y], i) => {
    const dot = `M${r0(x)} ${r0(y)}h0`;
    if (i % 5 === 0) blue += dot;
    else bone += dot;
  });
  let branches = "";
  wood.forEach((d, depth) => {
    if (d) branches += `<path d="${d}" stroke-width="${(1 + depth * 1.5).toFixed(1)}"/>`;
  });
  return frame(
    `<rect x="24" y="24" width="152" height="152" fill="${C.gray}"/>` +
      `<g fill="none" stroke="${C.ink}" stroke-linecap="round">${branches}</g>` +
      `<g stroke-linecap="round"><path d="${bone}" stroke="${C.bone}" stroke-width="8"/><path d="${blue}" stroke="${C.cobalt}" stroke-width="11"/></g>`,
  );
}

// 32 — Chợ nổi: ghe xếp tầng trên sông cobalt, cây bẹo dựng đứng treo hàng
function chonoi(seed) {
  const rand = rng(seed);
  let hulls = "";
  let poles = "";
  let goods = "";
  for (let row = 0; row < 4; row++) {
    const y = 68 + row * 30;
    let x = 24 - r0(between(rand, 0, 20));
    while (x < 176) {
      const w = r0(between(rand, 40, 64));
      hulls += `M${x} ${y}h${w}l-8 10h${-(w - 16)}z`;
      if (rand() < 0.7) {
        const px = x + r0(w / 2);
        const top = y - r0(between(rand, 26, 40));
        poles += `M${px} ${y}V${top}`;
        goods += `<circle cx="${px}" cy="${top + 4}" r="4" fill="${rand() < 0.25 ? C.cobalt : C.bone}" stroke="${C.ink}"/>`;
      }
      x += w + r0(between(rand, 6, 16));
    }
  }
  return frame(
    `<rect x="24" y="56" width="152" height="120" fill="${C.cobalt}"/>` +
      `<path d="${poles}" stroke="${C.ink}" stroke-width="1.4"/>` +
      `<path d="${hulls}" fill="${C.ink}"/>${goods}`,
  );
}

// 33 — Nhà rông: mái lưỡi rìu cao vút chiếm trọn khung, nhà sàn trên cột
function nharong(seed) {
  const rand = rng(seed);
  const cx = r0(between(rand, 94, 106));
  const top = r0(between(rand, 28, 36));
  const eave = r0(between(rand, 118, 126));
  const half = r0(between(rand, 34, 42));
  let thatch = "";
  for (let y = top + 16; y < eave; y += 9) {
    const t = (y - top) / (eave - top);
    thatch += `M${r0(cx - half * t * 1.15)} ${y}H${r0(cx + half * t * 1.15)}`;
  }
  return frame(
    `<path d="M24 150H176V176H24Z" fill="${C.gray}"/>` +
      `<path d="M${cx - 30} ${eave}V150M${cx - 10} ${eave}V150M${cx + 10} ${eave}V150M${cx + 30} ${eave}V150" stroke="${C.ink}" stroke-width="3"/>` +
      `<rect x="${cx - 36}" y="${eave}" width="72" height="12" fill="${C.ink}"/>` +
      `<path d="M${cx} ${top}Q${cx - half * 0.5} ${r0((top + eave) / 2)} ${cx - half - 6} ${eave}H${cx + half + 6}Q${cx + half * 0.5} ${r0((top + eave) / 2)} ${cx} ${top}Z" fill="${C.ink}"/>` +
      `<path d="${thatch}" stroke="${C.gray}" stroke-width="1.2"/>` +
      `<path d="M${cx - 6} ${top - 2}l6 -6l6 6" fill="none" stroke="${C.cobalt}" stroke-width="3"/>`,
  );
}

// 34 — Bánh chưng: bánh vuông buộc lạt, xếp lưới nhìn từ trên xuống, một chiếc bóc lá
function banhchung(seed) {
  const rand = rng(seed);
  const n = 3;
  const cell = 152 / n;
  const pad = 7;
  const opened = Math.floor(rand() * n * n);
  let cakes = "";
  let ties = "";
  let inside = "";
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const x = r0(24 + i * cell + pad + between(rand, -2, 2));
      const y = r0(24 + j * cell + pad + between(rand, -2, 2));
      const s = r0(cell - 2 * pad);
      if (i * n + j === opened) {
        inside += `<rect x="${x}" y="${y}" width="${s}" height="${s}" fill="${C.bone}" stroke="${C.ink}" stroke-width="1.3"/><rect x="${x + 12}" y="${y + 12}" width="${s - 24}" height="${s - 24}" fill="${C.cobalt}"/>`;
        continue;
      }
      cakes += `M${x} ${y}h${s}v${s}h${-s}z`;
      const a = r0(s / 3);
      ties += `M${x + a} ${y}v${s}M${x + 2 * a} ${y}v${s}M${x} ${y + a}h${s}M${x} ${y + 2 * a}h${s}`;
    }
  }
  return frame(
    `<rect x="24" y="24" width="152" height="152" fill="${C.ink}"/>` +
      `<path d="${cakes}" fill="${C.gray}" stroke="${C.ink}" stroke-width="1.3"/>` +
      `<path d="${ties}" stroke="${C.bone}" stroke-width="1.6"/>${inside}`,
  );
}

// 35 — Đèn câu mực: biển đêm, hàng đèn sáng trên đường chân trời, bóng đèn dọc xuống mặt nước
function dencau(seed) {
  // Cận cảnh: hai, ba thuyền câu xám nằm thấp, mỗi thuyền một giàn đèn lớn sáng rực,
  // vệt sáng đổ thẳng xuống mặt biển đêm; xa xa vài đốm đèn trên đường chân trời.
  const rand = rng(seed);
  const horizon = r0(between(rand, 66, 78));
  const sea = r0(between(rand, 132, 140));
  let far = "";
  for (let i = 0; i < 6; i++) far += `M${r0(between(rand, 30, 170))} ${horizon - 2}h0`;
  let hulls = "";
  let rigs = "";
  let lamps = "";
  let glow = "";
  let litLamp = "";
  const boats = 2 + Math.floor(rand() * 2);
  const accentBoat = Math.floor(rand() * boats);
  for (let b = 0; b < boats; b++) {
    const w = r0(between(rand, 52, 64));
    const x = r0(24 + ((b + 0.5) * 152) / boats - w / 2 + between(rand, -6, 6));
    const rig = sea - r0(between(rand, 34, 48));
    hulls += `M${x} ${sea}h${w}l-8 12h${-(w - 16)}z`;
    rigs += `M${x + 8} ${sea}V${rig}H${x + w - 8}V${sea}`;
    const n = 5;
    for (let k = 0; k < n; k++) {
      const lx = r0(x + 8 + ((k + 0.5) * (w - 16)) / n);
      const dot = `M${lx} ${rig + 7}h0`;
      if (b === accentBoat && k === 2) litLamp += dot;
      else lamps += dot;
      glow += `M${lx} ${sea + 16}v${r0(between(rand, 8, 22))}`;
    }
  }
  return frame(
    `<rect x="24" y="24" width="152" height="152" fill="${C.ink}"/>` +
      `<path d="M24 ${horizon}H176" stroke="${C.gray}" stroke-width=".8"/>` +
      `<path d="${far}" stroke="${C.bone}" stroke-width="3" stroke-linecap="round"/>` +
      `<path d="${glow}" stroke="${C.bone}" stroke-width="2" stroke-dasharray="2 3"/>` +
      `<path d="${rigs}" fill="none" stroke="${C.gray}" stroke-width="1.6"/>` +
      `<path d="${hulls}" fill="${C.gray}"/>` +
      `<g stroke-linecap="round"><path d="${lamps}" stroke="${C.bone}" stroke-width="9"/><path d="${litLamp}" stroke="${C.cobalt}" stroke-width="11"/></g>`,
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
  { id: "trongdong", name: "Mặt trống đồng", region: "Đông Sơn" },
  { id: "canhco", name: "Cánh cò", region: "Đồng bằng Bắc Bộ" },
  { id: "gieng", name: "Giếng làng", region: "Đường Lâm" },
  { id: "songcua", name: "Song cửa gỗ", region: "Hội An" },
  { id: "bacda", name: "Bậc đá lên chùa", region: "Yên Tử" },
  { id: "canhdao", name: "Cành đào", region: "Nhật Tân" },
  { id: "chonoi", name: "Chợ nổi", region: "Cái Răng" },
  { id: "nharong", name: "Nhà rông", region: "Kon Tum" },
  { id: "banhchung", name: "Bánh chưng", region: "Tết Nguyên đán" },
  { id: "dencau", name: "Đèn câu mực", region: "Lý Sơn" },
];

/** Hàm vẽ theo id mô-típ. */
export const DRAW = {
  vinh, ruong, chau, ngoi, den, trang, non, pho,
  thung, cau, cotco, motcot, sen, muoi, vo, mua, tram, che, cat, duongtau, thocam, phao, dieu, binhminh, hang,
  trongdong, canhco, gieng, songcua, bacda, canhdao, chonoi, nharong, banhchung, dencau,
};

/** Vẽ một tranh: trả về chuỗi SVG (≈ 0.6–1.3 KB). Seed được chuẩn hoá về số nguyên không âm. */
export function drawMotif(id, seed) {
  const fn = DRAW[id];
  if (!fn) throw new Error(`Mô-típ không tồn tại: ${id}`);
  const s = Number.isFinite(seed) ? Math.max(0, Math.floor(seed)) : 0;
  return fn(s);
}

export { C as COLORS, rng };
