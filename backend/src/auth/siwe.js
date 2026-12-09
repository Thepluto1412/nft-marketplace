'use strict';

const crypto = require('node:crypto');
const { getAddress } = require('ethers');

const NONCE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const SIWE_STATEMENT = 'Sign in to Atalier. I accept the Atalier Terms v1 and Data Policy v1.';
const SIWE_NONCE_RE = /^[A-Za-z0-9]{16}$/;
const SIWE_SIG_RE = /^0x[0-9a-fA-F]{130}$/;

function siweNonceField(raw) {
  if (typeof raw !== 'string' || !SIWE_NONCE_RE.test(raw)) {
    throw new Error('nonce không hợp lệ');
  }
  return raw;
}

function siweSignatureField(raw) {
  if (typeof raw !== 'string' || !SIWE_SIG_RE.test(raw)) {
    throw new Error('chữ ký không hợp lệ');
  }
  return raw;
}

/**
 * Sinh chuỗi nonce ngẫu nhiên 16 ký tự chữ và số không lệch phân bố.
 */
function newNonce() {
  let out = '';
  for (let i = 0; i < 16; i += 1) {
    out += NONCE_ALPHABET[crypto.randomInt(NONCE_ALPHABET.length)];
  }
  return out;
}

/**
 * Dựng thông điệp đăng nhập EIP-4361 (SIWE) đúng từng dòng.
 */
function buildSiweMessage({ domain, address, uri, chainId, nonce, issuedAt, expirationTime }) {
  const checksumAddress = getAddress(address);
  const issuedIso = issuedAt instanceof Date ? issuedAt.toISOString() : String(issuedAt);
  const expirationIso =
    expirationTime instanceof Date ? expirationTime.toISOString() : String(expirationTime);

  return [
    `${domain} wants you to sign in with your Ethereum account:`,
    checksumAddress,
    '',
    SIWE_STATEMENT,
    '',
    `URI: ${uri}`,
    'Version: 1',
    `Chain ID: ${chainId}`,
    `Nonce: ${nonce}`,
    `Issued At: ${issuedIso}`,
    `Expiration Time: ${expirationIso}`,
  ].join('\n');
}

/**
 * Dựng thông điệp xác nhận tắt xác thực hai lớp cho tài khoản ví.
 */
function buildDisableTwoFactorMessage({ domain, address, nonce, issuedAt, expirationTime }) {
  const checksumAddress = getAddress(address);
  const issuedIso = issuedAt instanceof Date ? issuedAt.toISOString() : String(issuedAt);
  const expirationIso =
    expirationTime instanceof Date ? expirationTime.toISOString() : String(expirationTime);

  return [
    `${domain} cần bạn xác nhận tắt xác thực hai lớp cho tài khoản Atalier của ví:`,
    checksumAddress,
    '',
    'Ký tin nhắn này không tốn phí gas và không gửi giao dịch nào.',
    '',
    `Nonce: ${nonce}`,
    `Issued At: ${issuedIso}`,
    `Expiration Time: ${expirationIso}`,
  ].join('\n');
}

module.exports = {
  SIWE_STATEMENT,
  SIWE_NONCE_RE,
  SIWE_SIG_RE,
  siweNonceField,
  siweSignatureField,
  newNonce,
  buildSiweMessage,
  buildDisableTwoFactorMessage,
};
