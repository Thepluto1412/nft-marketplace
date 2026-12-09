'use strict';

const { formatLot } = require('./format');

function toIso(d) {
  if (d == null) return null;
  return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
}

/**
 * Chuyển document ticket sang Ticket công khai (không trả userId hay staffUserId).
 */
function toTicket(doc) {
  return {
    id: doc._id.toHexString(),
    category: doc.category,
    subject: doc.subject,
    status: doc.status,
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
    messages: (doc.messages ?? []).map((m) => ({
      from: m.from,
      body: m.body,
      at: toIso(m.at),
    })),
  };
}

/**
 * Chuyển document ticket sang TicketSummary (dùng messageCount và lastFrom tính sẵn trong pipeline).
 */
function toTicketSummary(doc) {
  return {
    id: doc._id.toHexString(),
    category: doc.category,
    subject: doc.subject,
    status: doc.status,
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
    messageCount: doc.messageCount ?? 0,
    lastFrom: doc.lastFrom ?? null,
  };
}

/**
 * Rút gọn thông tin tài khoản gửi cho quản trị viên.
 */
function toUserRef(user) {
  if (!user) return null;
  return {
    kind: user.kind,
    username: user.username ?? null,
    address: user.address ?? null,
  };
}

function toAdminTicket(doc, user) {
  return {
    ...toTicket(doc),
    user: toUserRef(user),
  };
}

function toAdminTicketSummary(doc) {
  return {
    ...toTicketSummary(doc),
    user: toUserRef(doc.user),
  };
}

/**
 * Chuyển document report sang Report công khai (không trả userId, resolvedBy, nft).
 */
function toReport(doc) {
  return {
    id: doc._id.toHexString(),
    tokenId: doc.tokenId,
    lot: formatLot(doc.tokenId),
    reason: doc.reason,
    details: doc.details ?? null,
    status: doc.status,
    createdAt: toIso(doc.createdAt),
    resolvedAt: toIso(doc.resolvedAt),
    note: doc.note ?? null,
  };
}

function toAdminReport(doc) {
  return {
    ...toReport(doc),
    reporter: toUserRef(doc.reporter),
    nftHidden: Boolean(doc.nftHidden),
  };
}

function toHiddenNft(doc) {
  return {
    tokenId: doc.tokenId,
    lot: formatLot(doc.tokenId),
    reason: doc.reason,
    hiddenAt: toIso(doc.hiddenAt),
  };
}

module.exports = {
  toTicket,
  toTicketSummary,
  toUserRef,
  toAdminTicket,
  toAdminTicketSummary,
  toReport,
  toAdminReport,
  toHiddenNft,
};
