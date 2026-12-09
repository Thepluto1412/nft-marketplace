'use strict';

const FEATURE_NAMES = Object.freeze([
  'liveEvents',
  'walletLogin',
  'passwordLogin',
  'support',
  'reports',
  'kyc',
  'email',
  'oauthLogin',
  'fiatSandbox',
]);

/**
 * Kiểm tra PUBLIC_ORIGIN có dạng http(s)://ten-mien[:cong] và không có đường dẫn, query, hash hay userinfo.
 */
function parsePublicOrigin(raw, errors) {
  const trimmed = String(raw ?? '').trim();
  try {
    const url = new URL(trimmed);
    if (
      (url.protocol !== 'http:' && url.protocol !== 'https:') ||
      url.pathname !== '/' ||
      url.search !== '' ||
      url.hash !== '' ||
      url.username !== '' ||
      url.password !== ''
    ) {
      errors.push('PUBLIC_ORIGIN phải có dạng http(s)://tên-miền[:cổng], không có đường dẫn');
      return '';
    }
    return url.origin;
  } catch {
    errors.push('PUBLIC_ORIGIN phải có dạng http(s)://tên-miền[:cổng], không có đường dẫn');
    return '';
  }
}

/**
 * Tách và kiểm tra danh sách tính năng bị tắt trong DISABLED_FEATURES.
 */
function parseDisabledFeatures(raw, errors) {
  const parts = String(raw ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  const unique = [...new Set(parts)];
  const invalid = unique.filter((name) => !FEATURE_NAMES.includes(name));
  if (invalid.length > 0) {
    errors.push(`DISABLED_FEATURES có tên không hợp lệ: ${invalid.join(', ')}`);
  }

  return Object.freeze(unique.filter((name) => FEATURE_NAMES.includes(name)));
}

module.exports = {
  FEATURE_NAMES,
  parsePublicOrigin,
  parseDisabledFeatures,
};
