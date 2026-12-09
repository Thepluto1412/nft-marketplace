'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { createEmailSender } = require('../src/auth/email');

const CONFIG = {
  email: {
    provider: 'resend',
    from: 'Atalier <lienhecskh@atalier.click>',
    resendApiKey: 're_test_dummy_key',
  },
};

function jsonResponse(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function makeSender(responses) {
  const calls = [];
  const sleeps = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  const sender = createEmailSender({
    config: CONFIG,
    fetchImpl,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  });
  return { sender, calls, sleeps };
}

const MESSAGE = {
  to: 'nguoidung@example.com',
  subject: 'Atalier · Đặt lại mật khẩu',
  text: 'nội dung',
  html: '<p>nội dung</p>',
  idempotencyKey: 'reset-password/abc123',
};

describe('Bộ gửi email Resend: khóa chống gửi trùng và tự thử lại', () => {
  it('1. Gửi thành công: kèm Idempotency-Key, đúng người gửi và trả về id thư', async () => {
    const { sender, calls, sleeps } = makeSender([jsonResponse(200, { id: 'email_1' })]);
    const result = await sender.send(MESSAGE);

    assert.deepEqual(result, { simulated: false, id: 'email_1' });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.resend.com/emails');
    assert.equal(calls[0].init.headers['Idempotency-Key'], 'reset-password/abc123');
    const body = JSON.parse(calls[0].init.body);
    assert.equal(body.from, 'Atalier <lienhecskh@atalier.click>');
    assert.deepEqual(body.to, ['nguoidung@example.com']);
    assert.equal(sleeps.length, 0);
  });

  it('2. Lỗi 5xx rồi lỗi mạng → thử lại với cùng khóa, lần 3 thành công', async () => {
    const { sender, calls, sleeps } = makeSender([
      jsonResponse(503, { message: 'unavailable' }),
      new TypeError('fetch failed'),
      jsonResponse(200, { id: 'email_2' }),
    ]);
    const result = await sender.send(MESSAGE);

    assert.equal(result.id, 'email_2');
    assert.equal(calls.length, 3);
    for (const c of calls) {
      assert.equal(c.init.headers['Idempotency-Key'], 'reset-password/abc123');
    }
    assert.deepEqual(sleeps, [300, 900]);
  });

  it('3. Lỗi 429 tôn trọng retry-after (giới hạn tối đa 5 giây)', async () => {
    const { sender, sleeps } = makeSender([
      jsonResponse(429, { message: 'rate limited' }, { 'retry-after': '2' }),
      jsonResponse(429, { message: 'rate limited' }, { 'retry-after': '60' }),
      jsonResponse(200, { id: 'email_3' }),
    ]);
    const result = await sender.send(MESSAGE);

    assert.equal(result.id, 'email_3');
    assert.deepEqual(sleeps, [2000, 5000]);
  });

  it('4. Lỗi 4xx khác (ví dụ 422) không thử lại và báo EMAIL_DELIVERY_FAILED', async () => {
    const { sender, calls, sleeps } = makeSender([jsonResponse(422, { message: 'invalid from' })]);

    await assert.rejects(sender.send(MESSAGE), (err) => {
      assert.equal(err.status ?? err.statusCode, 502);
      assert.equal(err.code, 'EMAIL_DELIVERY_FAILED');
      return true;
    });
    assert.equal(calls.length, 1);
    assert.equal(sleeps.length, 0);
  });

  it('5. Lỗi mạng cả 3 lần → dừng sau 3 lần với thông báo không kết nối được', async () => {
    const { sender, calls } = makeSender([
      new TypeError('fetch failed'),
      new TypeError('fetch failed'),
      new TypeError('fetch failed'),
    ]);

    await assert.rejects(sender.send(MESSAGE), (err) => {
      assert.equal(err.code, 'EMAIL_DELIVERY_FAILED');
      assert.match(err.message, /Không thể kết nối/);
      return true;
    });
    assert.equal(calls.length, 3);
  });

  it('6. Chế độ mock không gọi mạng', async () => {
    let called = false;
    const sender = createEmailSender({
      config: { email: { provider: 'mock' } },
      fetchImpl: async () => {
        called = true;
        return jsonResponse(200, {});
      },
    });
    const result = await sender.send(MESSAGE);
    assert.deepEqual(result, { simulated: true });
    assert.equal(called, false);
  });
});
