'use strict';

const crypto = require('node:crypto');
const { COLLECTIONS } = require('../db');
const { vndToWei } = require('./fiat');
const { vndToUsd } = require('./paypal');
const { createEmailSender, buildShopReceiptEmailHtml } = require('../auth/email');

const SHOP_PROVIDER_RECEIPT_LABELS = Object.freeze({
  bank_transfer: 'Chuyển khoản ngân hàng (VietQR / SePay)',
  sepolia_eth: 'ETH Sepolia (MetaMask)',
  vnpay: 'VNPay',
  momo: 'Ví MoMo',
  paypal: 'PayPal',
});

/**
 * Gửi email biên nhận kèm mã sở hữu cho người mua đã xác minh email (best-effort, không làm hỏng đơn).
 */
async function sendShopReceiptEmail({ db, config, emailTransport = null, order }) {
  if (!config || !order || order.status !== 'completed' || !order.claimCode || !order.userId) {
    return false;
  }
  const disabled = config.disabledFeatures ?? [];
  if (disabled.includes('email')) return false;

  try {
    const user = await db
      .collection(COLLECTIONS.users)
      .findOne({ _id: order.userId }, { projection: { email: 1, emailVerified: 1 } });
    if (!user || user.emailVerified !== true || typeof user.email !== 'string' || !user.email.includes('@')) {
      return false;
    }
    const sender = createEmailSender({ config, transport: emailTransport });
    const amountVndFormatted = `${new Intl.NumberFormat('vi-VN').format(Number(order.amountVnd) || 0)} đ`;
    const amountDisplay =
      order.currency === 'USD' && order.amountUsd
        ? `${order.amountUsd} USD (${amountVndFormatted})`
        : amountVndFormatted;
    const providerLabel = SHOP_PROVIDER_RECEIPT_LABELS[order.provider] ?? order.provider;
    const publicOrigin = config.publicOrigin || 'http://localhost:5173';
    const ordersUrl = `${publicOrigin}/account#my-vnd-orders`;
    await sender.send({
      to: user.email,
      subject: `Atalier · Biên nhận mua ${order.itemName} (${order.claimCode})`,
      text: `Thanh toán thành công vật phẩm "${order.itemName}".\nMã đơn hàng: ${order.id ?? order._id}\nSố tiền: ${amountDisplay} (${providerLabel})\nMã sở hữu của bạn: ${order.claimCode}\nXem chi tiết tại: ${ordersUrl}`,
      html: buildShopReceiptEmailHtml({
        itemName: order.itemName,
        orderId: order.id ?? order._id,
        claimCode: order.claimCode,
        amountVndText: amountDisplay,
        providerLabel,
        txHash: order.txHash ?? null,
        ordersUrl,
      }),
      idempotencyKey: `shop-receipt/${order._id}`,
    });
    return true;
  } catch (err) {
    console.warn('[shop] Không gửi được email biên nhận (bỏ qua để giữ trạng thái đơn):', err?.message || err);
    return false;
  }
}

const CLAIM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SHOP_ORDER_PREFIX = 'ATS';
const SHOP_ORDER_TTL_MS = 15 * 60_000;

// Câu chung cho mọi món: người mua trả tiền thật nên phải biết rõ mình nhận được gì.
const OWNERSHIP_NOTE =
  'Sau khi thanh toán, bạn nhận một mã sở hữu và xem tác phẩm trong tài khoản Atalier. Đây không phải NFT trên blockchain.';

/**
 * Vật phẩm số thanh toán trực tiếp bằng VND (ấn bản số ngoài chuỗi, không cần ví hay SepoliaETH).
 * Dùng bộ sinh tranh / mẫu SVG sẵn có trên giao diện (không tải ảnh từ máy chủ ngoài).
 */
const DEFAULT_VND_ITEMS = Object.freeze([
  Object.freeze({
    _id: 'vnd-vinh-da-voi',
    sortOrder: 1,
    name: 'Vịnh đá vôi — Ấn bản số',
    subtitle: 'Quảng Ninh · Bộ sưu tập Địa hình',
    category: 'nghe-thuat-sinh',
    description:
      `Ấn bản sưu tầm số vẽ bằng thuật toán (SVG), cảm hứng tháp đá vôi vươn giữa sương sớm và mặt nước kẻ nét lam. ${OWNERSHIP_NOTE}`,
    priceVnd: 25_000,
    stock: 20,
    sold: 0,
    active: true,
    art: { kind: 'motif', motifId: 'vinh', seed: 1201 },
  }),
  Object.freeze({
    _id: 'vnd-pho-co-dem',
    sortOrder: 2,
    name: 'Phố cổ đêm đèn — Ấn bản số',
    subtitle: 'Hà Nội · Bộ sưu tập Địa hình',
    category: 'nghe-thuat-sinh',
    description:
      `Dãy mặt tiền nhà ống cao thấp nối nhau trong sắc đêm, duy nhất một ô cửa còn sáng đèn. ${OWNERSHIP_NOTE}`,
    priceVnd: 49_000,
    stock: 15,
    sold: 0,
    active: true,
    art: { kind: 'motif', motifId: 'pho', seed: 8608 },
  }),
  Object.freeze({
    _id: 'vnd-dia-mua-pho',
    sortOrder: 3,
    name: 'Mưa phùn phố cổ — Bìa đĩa số',
    subtitle: 'Ảnh bìa Lo-fi · Không kèm bản nhạc',
    category: 'am-nhac',
    description:
      `Ảnh bìa đĩa đơn phong cách Lo-fi tối giản. Chỉ có ảnh bìa: không kèm file nhạc hay quyền phát hành bài hát. ${OWNERSHIP_NOTE}`,
    priceVnd: 59_000,
    stock: 25,
    sold: 0,
    active: true,
    art: {
      kind: 'music',
      title: 'Mưa phùn phố cổ',
      artist: 'Atalier Studio',
      genre: 'Lo-fi',
      duration: '3:42',
      seed: 3104,
    },
  }),
  Object.freeze({
    _id: 'vnd-kiem-lam-ngoc',
    sortOrder: 4,
    name: 'Kiếm Lam Ngọc #01 — Thẻ minh họa',
    subtitle: 'Thẻ minh họa · Trò chơi hư cấu',
    category: 'game',
    description:
      `Thẻ minh họa thanh kiếm độ hiếm Sử thi trong "Biên niên Địa hình", một trò chơi hư cấu. Trò chơi này không có thật, nên mã sở hữu không đổi được thành vật phẩm trong trò chơi nào. ${OWNERSHIP_NOTE}`,
    priceVnd: 79_000,
    stock: 8,
    sold: 0,
    active: true,
    art: {
      kind: 'game',
      name: 'Kiếm Lam Ngọc',
      game: 'Biên niên Địa hình',
      type: 'Vũ khí',
      rarity: 'Sử thi',
      power: 88,
      seed: 4411,
    },
  }),
  Object.freeze({
    _id: 'vnd-ve-trien-lam',
    sortOrder: 5,
    name: 'Vé triển lãm Địa hình 2026',
    subtitle: 'Hạng VIP · Hà Nội · 20/12/2026',
    category: 've-su-kien',
    description:
      'Vé tham quan sự kiện giới thiệu đồ án và triển lãm tranh sinh thuật toán Địa hình. Kèm mã check-in duy nhất cấp riêng cho từng đơn.',
    priceVnd: 99_000,
    stock: 30,
    sold: 0,
    // Ngừng bán từ 14/12/2026: vé gắn với một sự kiện không có thật nên không được bán bằng tiền thật.
    // Giữ bản ghi để các đơn cũ vẫn hiển thị đúng.
    active: false,
    art: {
      kind: 'ticket',
      eventName: 'Triển lãm Địa hình 2026',
      date: '2026-12-20',
      venue: 'Không gian trưng bày Hà Nội',
      tier: 'VIP',
      ticketCode: 'AT-DH26-VIP1',
    },
  }),
  Object.freeze({
    _id: 'vnd-mat-trong-dong',
    sortOrder: 6,
    name: 'Mặt trống đồng — Ấn bản sưu tầm',
    subtitle: 'Đông Sơn · Giới hạn 10 bản',
    category: 'suu-tam',
    description:
      `Ấn bản giới hạn mô phỏng họa tiết mặt trống đồng Đông Sơn với ngôi sao nhiều cánh và vành chim lạc đồng tâm. Chỉ bán 10 bản. ${OWNERSHIP_NOTE}`,
    priceVnd: 199_000,
    stock: 10,
    sold: 0,
    active: true,
    art: { kind: 'motif', motifId: 'trongdong', seed: 2626 },
  }),
]);

/**
 * Đồng bộ danh mục vật phẩm VND (lũy đẳng). Tên, mô tả, giá, ảnh và trạng thái bán lấy theo mã nguồn
 * để sửa nội dung là lên ngay; tồn kho và số đã bán chỉ đặt lúc tạo, không bị ghi đè.
 */
async function ensureVndCatalogSeeded(db) {
  const now = new Date();
  const ops = DEFAULT_VND_ITEMS.map(({ _id, stock, sold, ...listing }) => ({
    updateOne: {
      filter: { _id },
      update: { $set: listing, $setOnInsert: { stock, sold, createdAt: now } },
      upsert: true,
    },
  }));
  await db.collection(COLLECTIONS.vndItems).bulkWrite(ops, { ordered: false });
}

function generateShopOrderId(nowMs = Date.now()) {
  const dt = new Date(nowMs);
  const pad = (n) => String(n).padStart(2, '0');
  const stamp =
    `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}` +
    `${pad(dt.getUTCHours())}${pad(dt.getUTCMinutes())}${pad(dt.getUTCSeconds())}`;
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `${SHOP_ORDER_PREFIX}${stamp}${rand}`;
}

function generateClaimCode() {
  const seg = () => {
    let out = '';
    for (let i = 0; i < 4; i += 1) {
      out += CLAIM_CHARS[crypto.randomInt(CLAIM_CHARS.length)];
    }
    return out;
  };
  return `AT-VND-${seg()}-${seg()}`;
}

/**
 * Hoàn tất đơn mua vật phẩm VND: chuyển trạng thái nguyên tử, trừ tồn kho và cấp mã sở hữu.
 * Nếu vừa hết hàng hoặc ngừng bán thì tự chuyển sang refund_required (Cần hoàn tiền).
 */
async function settleVndShopOrder({
  db,
  orderId,
  providerTxId = null,
  rawCode = null,
  txHash = null,
  paypalCaptureId = null,
  paypalStatus = null,
  simulated = false,
  allowCancelled = false,
  customStatusNote = null,
  alerts = null,
  modeStore = null,
  fallbackMode = 'IDS',
  req = null,
  config = null,
  emailTransport = null,
  notifier = null,
  now = Date.now,
}) {
  const ordersCol = db.collection(COLLECTIONS.vndOrders);
  const itemsCol = db.collection(COLLECTIONS.vndItems);
  const nowDate = new Date(now());

  const statusFilter = allowCancelled ? { $in: ['pending', 'cancelled'] } : 'pending';
  const previous = await ordersCol.findOneAndUpdate(
    { _id: orderId, status: statusFilter },
    {
      $set: {
        status: 'paid_processing',
        providerTxId: providerTxId ? String(providerTxId).slice(0, 64) : null,
        providerCode: rawCode !== null && rawCode !== undefined ? String(rawCode).slice(0, 32) : null,
        ...(paypalCaptureId ? { paypalCaptureId: String(paypalCaptureId).slice(0, 64) } : {}),
        ...(paypalStatus ? { paypalStatus: String(paypalStatus).slice(0, 32) } : {}),
        paidAt: nowDate,
        updatedAt: nowDate,
      },
    },
    { returnDocument: 'before' },
  );
  if (!previous) {
    const existing = await ordersCol.findOne({ _id: orderId });
    return { outcome: existing ? 'already_processed' : 'not_found', order: existing };
  }

  const wasCancelled = previous.status === 'cancelled';
  const isTestMode = previous.testMode === true;

  const itemAvailable = isTestMode
    ? await itemsCol.findOne({ _id: previous.itemId, active: true })
    : await itemsCol.findOneAndUpdate(
        { _id: previous.itemId, active: true, stock: { $gt: 0 } },
        { $inc: { stock: -1, sold: 1 } },
        { returnDocument: 'after' },
      );

  if (!itemAvailable) {
    const reason = 'Vật phẩm đã hết hàng hoặc ngừng bán tại thời điểm xác nhận thanh toán.';
    const refunded = await ordersCol.findOneAndUpdate(
      { _id: orderId },
      {
        $set: {
          status: 'refund_required',
          refundReason: reason,
          statusNote: `Không thể giao vật phẩm: ${reason}`,
          updatedAt: new Date(now()),
        },
      },
      { returnDocument: 'after' },
    );
    if (alerts) {
      await alerts.record({
        ip: req?.ip ?? null,
        type: 'FIAT_REFUND_REQUIRED',
        sid: `SHOP-${previous.provider}-out-of-stock`,
        message: `Đơn vật phẩm VND ${orderId} cần hoàn tiền vì hết hàng hoặc ngừng bán`,
        evidence: { orderId, itemId: previous.itemId, amountVnd: previous.amountVnd },
        action: 'logged',
        mode: modeStore ? modeStore.get() : fallbackMode,
      });
    }
    if (notifier && typeof notifier.notifyOrderPaid === 'function') {
      Promise.resolve(notifier.notifyOrderPaid(refunded)).catch(() => {});
    }
    return { outcome: 'ok', order: refunded };
  }

  // Đơn PayPal sandbox không hiện chữ "thử nghiệm" ở đâu cả (mã sở hữu, ghi chú, email, trang quản trị, Telegram).
  // testMode vẫn được lưu trong database để đơn sandbox không trừ kho.
  // Ghi chú không nói "đã nhận tiền" vì sandbox không có tiền thật.
  const claimCode = generateClaimCode();
  const note = customStatusNote
    ? String(customStatusNote).slice(0, 300)
    : isTestMode && previous.provider === 'paypal'
      ? 'Thanh toán PayPal thành công. Đã cấp mã sở hữu ấn bản số ngoài chuỗi.'
      : wasCancelled
        ? 'Nhận tiền sau khi đơn đã hủy; hệ thống vẫn giao vật phẩm.'
        : txHash
          ? 'Đã xác nhận giao dịch ETH Sepolia trên chuỗi. Đã cấp mã sở hữu ấn bản số ngoài chuỗi.'
          : previous.provider === 'bank_transfer'
            ? 'Đã nhận chuyển khoản ngân hàng qua VietQR / SePay. Đã cấp mã sở hữu ấn bản số ngoài chuỗi.'
            : previous.provider === 'paypal'
              ? 'Đã nhận thanh toán USD qua PayPal. Đã cấp mã sở hữu ấn bản số ngoài chuỗi.'
              : 'Thanh toán thử nghiệm (sandbox) thành công. Đã cấp mã sở hữu ấn bản số ngoài chuỗi.';

  const completed = await ordersCol.findOneAndUpdate(
    { _id: orderId },
    {
      $set: {
        status: 'completed',
        claimCode,
        ...(txHash ? { txHash } : {}),
        statusNote: note,
        updatedAt: new Date(now()),
      },
    },
    { returnDocument: 'after' },
  );
  if (config) {
    await sendShopReceiptEmail({ db, config, emailTransport, order: completed });
  }
  if (notifier && typeof notifier.notifyOrderPaid === 'function') {
    Promise.resolve(notifier.notifyOrderPaid(completed)).catch(() => {});
  }
  return { outcome: 'ok', order: completed };
}

function toIso(d) {
  if (!d) return null;
  return d instanceof Date ? d.toISOString() : String(d);
}

function toPublicVndItem(doc, vndPerEth = 80_000_000, paypalVndPerUsd = null) {
  return {
    id: doc._id,
    name: doc.name,
    subtitle: doc.subtitle ?? '',
    category: doc.category,
    description: doc.description ?? '',
    priceVnd: doc.priceVnd,
    priceUsd: paypalVndPerUsd ? vndToUsd(doc.priceVnd, paypalVndPerUsd) : null,
    priceWei: vndToWei(doc.priceVnd, vndPerEth),
    stock: doc.stock ?? 0,
    sold: doc.sold ?? 0,
    offChain: true,
    art: doc.art,
  };
}

function toPublicVndOrder(doc) {
  return {
    id: doc._id,
    itemId: doc.itemId,
    itemName: doc.itemName,
    art: doc.art,
    provider: doc.provider,
    offChain: true,
    amountVnd: doc.amountVnd,
    currency: doc.currency ?? 'VND',
    amountUsd: doc.amountUsd ?? null,
    testMode: doc.testMode === true,
    payToAddress: doc.payToAddress ?? null,
    expectedWei: doc.expectedWei ?? null,
    txHash: doc.txHash ?? null,
    bankTransfer: doc.bankTransfer ?? null,
    status: doc.status,
    claimCode: doc.claimCode ?? null,
    statusNote: doc.statusNote ?? null,
    refundReason: doc.refundReason ?? null,
    refundNote: doc.refundNote ?? null,
    createdAt: toIso(doc.createdAt),
    paidAt: toIso(doc.paidAt),
    refundedAt: toIso(doc.refundedAt),
    expiresAt: toIso(doc.expiresAt),
  };
}

function toAdminVndOrder(doc, user) {
  const { toUserRef } = require('../api/supportFormat');
  return {
    ...toPublicVndOrder(doc),
    providerTxId: doc.providerTxId ?? null,
    providerCode: doc.providerCode ?? null,
    paypalCaptureId: doc.paypalCaptureId ?? null,
    user: toUserRef(user),
  };
}

module.exports = {
  DEFAULT_VND_ITEMS,
  SHOP_ORDER_PREFIX,
  SHOP_ORDER_TTL_MS,
  ensureVndCatalogSeeded,
  generateShopOrderId,
  generateClaimCode,
  settleVndShopOrder,
  toPublicVndItem,
  toPublicVndOrder,
  toAdminVndOrder,
};
