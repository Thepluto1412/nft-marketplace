'use strict';

const qrcode = require('qrcode-generator');

/**
 * Tạo ma trận mã QR mức sửa lỗi M kích thước size x size gồm '1' (đen) và '0' (trắng).
 */
function qrMatrix(text) {
  if (typeof text !== 'string' || text.length === 0) {
    throw new Error('Nội dung mã QR không hợp lệ');
  }
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  const modules = [];

  for (let row = 0; row < size; row += 1) {
    let line = '';
    for (let col = 0; col < size; col += 1) {
      line += qr.isDark(row, col) ? '1' : '0';
    }
    modules.push(line);
  }

  return { size, modules };
}

module.exports = { qrMatrix };
