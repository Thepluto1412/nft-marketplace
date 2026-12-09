'use strict';

const crypto = require('node:crypto');
const { getAddress } = require('ethers');

const NONCE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const SIWE_STATEMENT = 'Sign in to Atelier. I accept the Atelier Terms v1 and Data Policy v1.';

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

module.exports = {
  SIWE_STATEMENT,
  newNonce,
  buildSiweMessage,
};
