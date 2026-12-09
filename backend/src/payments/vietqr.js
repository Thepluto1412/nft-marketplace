'use strict';

const { qrMatrix } = require('../auth/qr');

const BANKS_BY_CODE = Object.freeze({
  MB: Object.freeze({ bin: '970422', name: 'MBBank' }),
  MBBANK: Object.freeze({ bin: '970422', name: 'MBBank' }),
  MBANK: Object.freeze({ bin: '970422', name: 'MBBank' }),
  VCB: Object.freeze({ bin: '970436', name: 'Vietcombank' }),
  VIETCOMBANK: Object.freeze({ bin: '970436', name: 'Vietcombank' }),
  TCB: Object.freeze({ bin: '970407', name: 'Techcombank' }),
  TECHCOMBANK: Object.freeze({ bin: '970407', name: 'Techcombank' }),
  ACB: Object.freeze({ bin: '970416', name: 'ACB' }),
  BIDV: Object.freeze({ bin: '970418', name: 'BIDV' }),
  TPB: Object.freeze({ bin: '970423', name: 'TPBank' }),
  TPBANK: Object.freeze({ bin: '970423', name: 'TPBank' }),
  VPB: Object.freeze({ bin: '970432', name: 'VPBank' }),
  VPBANK: Object.freeze({ bin: '970432', name: 'VPBank' }),
  ICB: Object.freeze({ bin: '970415', name: 'VietinBank' }),
  CTG: Object.freeze({ bin: '970415', name: 'VietinBank' }),
  VIETINBANK: Object.freeze({ bin: '970415', name: 'VietinBank' }),
  VBA: Object.freeze({ bin: '970405', name: 'Agribank' }),
  AGRI: Object.freeze({ bin: '970405', name: 'Agribank' }),
  AGRIBANK: Object.freeze({ bin: '970405', name: 'Agribank' }),
  OCB: Object.freeze({ bin: '970448', name: 'OCB' }),
  MSB: Object.freeze({ bin: '970426', name: 'MSB' }),
  VIB: Object.freeze({ bin: '970441', name: 'VIB' }),
  SHB: Object.freeze({ bin: '970443', name: 'SHB' }),
  STB: Object.freeze({ bin: '970403', name: 'Sacombank' }),
  SACOMBANK: Object.freeze({ bin: '970403', name: 'Sacombank' }),
  HDB: Object.freeze({ bin: '970437', name: 'HDBank' }),
  HDBANK: Object.freeze({ bin: '970437', name: 'HDBank' }),
  LPB: Object.freeze({ bin: '970449', name: 'LPBank' }),
  LPBANK: Object.freeze({ bin: '970449', name: 'LPBank' }),
  LIENVIETPOSTBANK: Object.freeze({ bin: '970449', name: 'LPBank' }),
  SEAB: Object.freeze({ bin: '970440', name: 'SeABank' }),
  SEABANK: Object.freeze({ bin: '970440', name: 'SeABank' }),
  EIB: Object.freeze({ bin: '970431', name: 'Eximbank' }),
  EXIMBANK: Object.freeze({ bin: '970431', name: 'Eximbank' }),
  NAB: Object.freeze({ bin: '970428', name: 'Nam A Bank' }),
  NAMABANK: Object.freeze({ bin: '970428', name: 'Nam A Bank' }),
  PVCB: Object.freeze({ bin: '970412', name: 'PVcomBank' }),
  PVCOMBANK: Object.freeze({ bin: '970412', name: 'PVcomBank' }),
  VCCB: Object.freeze({ bin: '970454', name: 'BVBank' }),
  BVB: Object.freeze({ bin: '970454', name: 'BVBank' }),
  BVBANK: Object.freeze({ bin: '970454', name: 'BVBank' }),
  TIMO: Object.freeze({ bin: '963388', name: 'Timo' }),
  CAKE: Object.freeze({ bin: '546034', name: 'CAKE by VPBank' }),
});

/**
 * Tra cứu mã BIN NAPAS 6 chữ số và tên hiển thị từ mã ngân hàng hoặc BIN trực tiếp.
 */
function resolveBank(rawCode, overrideName = '') {
  const clean = String(rawCode ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!clean) return null;
  if (/^\d{6}$/.test(clean)) {
    const byBin = Object.values(BANKS_BY_CODE).find((b) => b.bin === clean);
    return {
      bin: clean,
      name: String(overrideName || '').trim() || byBin?.name || `Ngân hàng (${clean})`,
    };
  }
  const found = BANKS_BY_CODE[clean];
  if (!found) return null;
  return {
    bin: found.bin,
    name: String(overrideName || '').trim() || found.name,
  };
}

function tlv(tag, value) {
  const v = String(value);
  return `${tag}${String(v.length).padStart(2, '0')}${v}`;
}

/**
 * Tính CRC-16/CCITT-FALSE (đa thức 0x1021, giá trị khởi tạo 0xFFFF) theo chuẩn EMVCo.
 */
function crc16Ccitt(input) {
  let crc = 0xffff;
  const buf = Buffer.from(String(input), 'utf8');
  for (const byte of buf) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Sinh chuỗi VietQR động (EMVCo + NAPAS 247 QRIBFTTA) để mọi ứng dụng ngân hàng Việt Nam quét trực tiếp.
 */
function buildVietQrPayload({ bankBin, accountNumber, amountVnd, description }) {
  const bin = String(bankBin ?? '').trim();
  const acc = String(accountNumber ?? '').trim();
  const amt = Math.round(Number(amountVnd));
  const desc = String(description ?? '').trim().slice(0, 50);

  if (!/^\d{6}$/.test(bin)) throw new Error('Mã BIN ngân hàng không hợp lệ');
  if (!/^[A-Za-z0-9]{4,24}$/.test(acc)) throw new Error('Số tài khoản ngân hàng không hợp lệ');
  if (!Number.isSafeInteger(amt) || amt <= 0) throw new Error('Số tiền VND không hợp lệ');

  const napasInfo =
    tlv('00', 'A000000727') +
    tlv('01', tlv('00', bin) + tlv('01', acc)) +
    tlv('02', 'QRIBFTTA');

  const body =
    tlv('00', '01') +
    tlv('01', '12') +
    tlv('38', napasInfo) +
    tlv('53', '704') +
    tlv('54', String(amt)) +
    tlv('58', 'VN') +
    (desc ? tlv('62', tlv('08', desc)) : '') +
    '6304';

  return `${body}${crc16Ccitt(body)}`;
}

/**
 * Vẽ mã QR dạng SVG data URI cục bộ (không gọi máy chủ QR ngoài, giữ nguyên CSP strict).
 */
function renderQrSvgDataUri(payload) {
  const { size, modules } = qrMatrix(payload);
  const margin = 2;
  const viewSize = size + margin * 2;
  let rects = '';
  for (let r = 0; r < size; r += 1) {
    const row = modules[r];
    for (let c = 0; c < size; c += 1) {
      if (row[c] === '1') {
        rects += `<rect x="${c + margin}" y="${r + margin}" width="1" height="1"/>`;
      }
    }
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" shape-rendering="crispEdges">` +
    `<rect width="${viewSize}" height="${viewSize}" fill="#ffffff"/>` +
    `<g fill="#111827">${rects}</g>` +
    `</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

module.exports = {
  BANKS_BY_CODE,
  resolveBank,
  tlv,
  crc16Ccitt,
  buildVietQrPayload,
  renderQrSvgDataUri,
};
