'use strict';

const MAX_SVG_CHARS = 262144;
const MAX_ELEMENTS = 1000;
const MAX_DEPTH = 24;

const ALLOWED_ELEMENTS = new Set([
  'svg',
  'g',
  'defs',
  'title',
  'desc',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'clipPath',
  'linearGradient',
  'radialGradient',
  'stop',
]);

function isSpace(ch) {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f' || ch === '\v';
}

function isNameStart(ch) {
  const code = ch.charCodeAt(0);
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95;
}

function isNameChar(ch) {
  const code = ch.charCodeAt(0);
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    (code >= 48 && code <= 57) ||
    code === 95 ||
    code === 46 ||
    code === 58 ||
    code === 45
  );
}

function readName(text, start) {
  if (start >= text.length || !isNameStart(text[start])) return null;
  let end = start + 1;
  while (end < text.length && isNameChar(text[end])) {
    end += 1;
  }
  return text.slice(start, end);
}

/**
 * Kiểm tra SVG nhúng bằng tokenizer tuần tự để chặn thẻ nguy hiểm, DTD và XML bomb.
 */
function checkSvg(text) {
  if (typeof text !== 'string' || text.length < 1 || text.length > MAX_SVG_CHARS) {
    return false;
  }

  let s = text;
  if (s.startsWith('\uFEFF')) {
    s = s.slice(1);
  }
  s = s.replace(/^\s+/, '');

  const xmlDecl = /^<\?xml[^<>?]*\?>/.exec(s);
  if (xmlDecl) {
    s = s.slice(xmlDecl[0].length);
  }

  const stack = [];
  let elementCount = 0;
  let seenRoot = false;
  let i = 0;
  const len = s.length;

  while (i < len) {
    const ch = s[i];
    if (ch !== '<') {
      // Sau (hoặc trước) thẻ gốc khi ngăn xếp rỗng chỉ cho phép khoảng trắng.
      if (stack.length === 0 && !/\s/.test(ch)) {
        return false;
      }
      i += 1;
      continue;
    }

    if (s.startsWith('<!--', i)) {
      const end = s.indexOf('-->', i + 4);
      if (end === -1) return false;
      i = end + 3;
      continue;
    }

    if (s.startsWith('</', i)) {
      i += 2;
      const closeName = readName(s, i);
      if (!closeName) return false;
      i += closeName.length;
      while (i < len && isSpace(s[i])) i += 1;
      if (i >= len || s[i] !== '>') return false;
      i += 1;
      if (stack.length === 0 || stack[stack.length - 1] !== closeName) {
        return false;
      }
      stack.pop();
      continue;
    }

    if (i + 1 < len && isNameStart(s[i + 1])) {
      // Chỉ cho phép một thẻ gốc duy nhất.
      if (seenRoot && stack.length === 0) return false;

      const tagName = readName(s, i + 1);
      if (!tagName) return false;
      i += 1 + tagName.length;

      if (!seenRoot) {
        if (tagName !== 'svg') return false;
        seenRoot = true;
      }
      if (!ALLOWED_ELEMENTS.has(tagName)) return false;

      elementCount += 1;
      if (elementCount > MAX_ELEMENTS) return false;

      while (true) {
        while (i < len && isSpace(s[i])) i += 1;
        if (i >= len) return false;

        if (s.startsWith('/>', i)) {
          i += 2;
          break;
        }
        if (s[i] === '>') {
          i += 1;
          stack.push(tagName);
          if (stack.length > MAX_DEPTH) return false;
          break;
        }

        const attrName = readName(s, i);
        if (!attrName) return false;
        i += attrName.length;
        while (i < len && isSpace(s[i])) i += 1;
        if (i >= len || s[i] !== '=') return false;
        i += 1;
        while (i < len && isSpace(s[i])) i += 1;
        if (i >= len) return false;

        const quote = s[i];
        if (quote !== '"' && quote !== "'") return false;
        i += 1;

        const closeQuote = s.indexOf(quote, i);
        if (closeQuote === -1) return false;
        if (s.slice(i, closeQuote).includes('<')) return false;
        i = closeQuote + 1;
      }
      continue;
    }

    // Mọi dạng '<' khác (DOCTYPE, ENTITY, CDATA, PI sau phần đầu, '< '...) đều bị từ chối.
    return false;
  }

  return seenRoot && stack.length === 0;
}

module.exports = {
  checkSvg,
  ALLOWED_ELEMENTS,
  MAX_SVG_CHARS,
  MAX_ELEMENTS,
  MAX_DEPTH,
};
