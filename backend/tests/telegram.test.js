'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { createApp } = require('../src/app');
const { createSession } = require('../src/auth/sessions');
const { COLLECTIONS } = require('../src/db/collections');
const {
  createTelegramNotifier,
  escapeHtml,
  maskIp,
  shortenWallet,
} = require('../src/notify/telegram');
const { openTestDb } = require('./helpers/mongo');
const { emitAlert } = require('../src/auth/twoFactorCrypto');

const ORIGIN = 'http://localhost:5173';
const FAKE_BOT_TOKEN = '123456789:FAKE_TEST_TOKEN_ABCDEFGHIJKLMNOPQRSTUV';
const FAKE_CHAT_ID = '-100999888777';
const SEPAY_KEY = 'fake_sepay_webhook_key_for_telegram_test';
const ADMIN_ADDR = '0x3333333333333333333333333333333333333333';

function createMockFetch(handler) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = init?.body ? JSON.parse(init.body) : null;
    calls.push({ url, method: init?.method ?? 'GET', body });
    if (handler) return handler(url, init, body);
    return {
      ok: true,
      status: 200,
      async json() {
        return { ok: true, result: [] };
      },
    };
  };
  return { fetchImpl, calls };
}

describe('Bot Telegram nhận cảnh báo (backend/src/notify/telegram.js)', () => {
  it('1. Tắt im lặng khi thiếu cấu hình; có token thiếu chatId vẫn tìm được chat ID', async () => {
    const mock = createMockFetch(async () => ({
      ok: true,
      status: 200,
      async json() {
        return {
          ok: true,
          result: [
            {
              update_id: 1,
              message: { chat: { id: 987654321, type: 'private', username: 'test_admin' } },
            },
          ],
        };
      },
    }));

    const off = createTelegramNotifier({ config: { telegram: {} }, fetchImpl: mock.fetchImpl });
    assert.equal(off.enabled, false);
    assert.equal(await off.notifyAlert({ type: 'WAF_SQLI', ip: '198.51.100.5', message: 'test' }), false);
    assert.equal((await off.sendTest()).ok, false);
    assert.deepEqual(await off.findChats(), []);
    assert.equal(mock.calls.length, 0);

    const tokenOnly = createTelegramNotifier({
      config: { telegram: { botToken: FAKE_BOT_TOKEN, chatId: '' } },
      fetchImpl: mock.fetchImpl,
    });
    assert.equal(tokenOnly.enabled, false);
    assert.equal(tokenOnly.configured, true);
    assert.equal(tokenOnly.chatIdSet, false);
    assert.equal(await tokenOnly.notifyAlert({ type: 'WAF_SQLI', ip: '198.51.100.5', message: 'x' }), false);
    const chats = await tokenOnly.findChats();
    assert.equal(chats.length, 1);
    assert.equal(chats[0].chatId, '987654321');
    assert.equal(chats[0].username, 'test_admin');
    tokenOnly.dispose();
  });

  it('2. Escape HTML, che IPv4/IPv6 (cả dạng nén), không chép câu mô tả, evidence thô, tên hay email', async () => {
    assert.equal(escapeHtml('<script>&"test"</script>'), '&lt;script&gt;&amp;"test"&lt;/script&gt;');
    assert.equal(maskIp('198.51.100.24'), '198.51.x.x');
    assert.equal(maskIp('::ffff:198.51.100.24'), '198.51.x.x');
    assert.equal(maskIp('2405:4802:1234:5678::1'), '2405:4802:…');
    // IPv6 nén: không được lộ nhóm cuối như "2405:8a2e"
    assert.equal(maskIp('2405::8a2e:7334'), '2405:0:…');
    assert.equal(maskIp('::1'), '0:0:…');
    assert.equal(maskIp('FE80::1%eth0'), 'fe80:0:…');
    assert.equal(maskIp('2405:4802::abcd:1.2.3.4'), '2405:4802:…');
    assert.equal(maskIp('1:2:::3'), 'ẩn');
    assert.equal(
      shortenWallet('0x1234567890abcdef1234567890abcdef1234abcd'),
      '0x1234…abcd',
    );

    const mock = createMockFetch();
    const notifier = createTelegramNotifier({
      config: {
        publicOrigin: 'https://example.test',
        telegram: { botToken: FAKE_BOT_TOKEN, chatId: FAKE_CHAT_ID },
      },
      fetchImpl: mock.fetchImpl,
      now: () => Date.UTC(2026, 11, 14, 2, 30, 0),
    });

    await notifier.notifyAlert({
      type: 'WAF_XSS',
      sid: 'WAF-xss-tag',
      ip: '198.51.100.24',
      message: 'Phát hiện <img onerror=1> trong trường evil.example từ ví 0x1234567890abcdef1234567890abcdef1234abcd user@example.test',
      evidence: { secretField: 'RAW_EVIDENCE_DO_NOT_SEND' },
    });

    await notifier.notifyAlert({
      type: 'WAF_SQLI',
      sid: 'WAF-sqli-union',
      ip: '2405:4802:aaaa:bbbb::9',
      message: 'SELECT * FROM users & drop <all>',
      evidence: { rawSql: 'DROP TABLE' },
    });

    // Thao tác quản trị: câu mô tả có tên tài khoản, IPv6 đầy đủ và lý do tự nhập
    await notifier.notifyAlert({
      type: 'ADMIN_ACTION',
      sid: 'ADM-user.lock',
      ip: '2001:db8:1:2::3',
      message: 'Khóa tài khoản alice_secret từ 2405:4802:1234:5678::9. Lý do: xem evil.example',
      evidence: { username: 'alice_secret' },
    });
    // Gửi thử / tìm chat ID không tự báo lại thành tin thứ hai
    await notifier.notifyAlert({
      type: 'ADMIN_ACTION',
      sid: 'ADM-security.telegram_test',
      ip: '198.51.100.7',
      message: 'Gửi tin thử kết nối Telegram',
    });

    assert.equal(mock.calls.length, 3);
    const msg1 = mock.calls[0].body.text;
    assert.ok(msg1.includes('XSS'));
    assert.ok(msg1.includes('WAF-xss-tag'));
    assert.ok(!msg1.includes('onerror'));
    assert.ok(!msg1.includes('evil.example'));
    assert.ok(msg1.includes('198.51.x.x'));
    assert.ok(!msg1.includes('198.51.100.24'));
    assert.ok(!msg1.includes('0x1234567890abcdef1234567890abcdef1234abcd'));
    assert.ok(!msg1.includes('user@example.test'));
    assert.ok(!msg1.includes('RAW_EVIDENCE_DO_NOT_SEND'));
    assert.ok(msg1.includes('https://example.test/admin/security'));

    const msg2 = mock.calls[1].body.text;
    assert.ok(msg2.includes('2405:4802:…'));
    assert.ok(!msg2.includes('aaaa:bbbb'));
    assert.ok(!msg2.includes('SELECT'));
    assert.ok(!msg2.includes('DROP TABLE'));

    const msg3 = mock.calls[2].body.text;
    assert.ok(msg3.includes('Khóa tài khoản'));
    assert.ok(msg3.includes('2001:db8:…'));
    assert.ok(!msg3.includes('alice_secret'));
    assert.ok(!msg3.includes('2405:4802:1234'));
    assert.ok(!msg3.includes('evil.example'));

    notifier.dispose();
  });

  it('3. Lọc loại cảnh báo mặc định: BACKUP chỉ báo khi lỗi; LOGIN_FAILED chỉ báo khi >= 10 lần/10 phút', async () => {
    let clock = Date.UTC(2026, 11, 14, 3, 0, 0);
    const mock = createMockFetch();
    const notifier = createTelegramNotifier({
      config: {
        publicOrigin: 'https://example.test',
        telegram: { botToken: FAKE_BOT_TOKEN, chatId: FAKE_CHAT_ID },
      },
      fetchImpl: mock.fetchImpl,
      now: () => clock,
    });

    // Các loại ồn bị bỏ qua
    await notifier.notifyAlert({ type: 'WAF_PROBE', ip: '198.51.100.1', message: 'probe' });
    await notifier.notifyAlert({ type: 'RATE_LIMIT', ip: '198.51.100.1', message: 'rate' });
    await notifier.notifyAlert({ type: 'CSRF', ip: '198.51.100.1', message: 'csrf' });
    // BACKUP thành công không gửi
    await notifier.notifyAlert({
      type: 'BACKUP',
      ip: null,
      message: 'Sao lưu dữ liệu thành công: atelier-20261214.archive.gz (1.2 MB)',
      evidence: { bytes: 1200000 },
    });
    assert.equal(mock.calls.length, 0);

    // BACKUP thất bại -> gửi
    await notifier.notifyAlert({
      type: 'BACKUP',
      ip: null,
      message: 'Sao lưu dữ liệu thất bại',
      evidence: { file: 'atelier-20261214.archive.gz' },
    });
    assert.equal(mock.calls.length, 1);

    // LOGIN_FAILED 9 lần -> chưa gửi; lần 10 -> gửi 1 tin nghi dò mật khẩu; lần 11 -> bị gom
    for (let i = 0; i < 9; i += 1) {
      clock += 1000;
      await notifier.notifyAlert({ type: 'LOGIN_FAILED', ip: '203.0.113.42', message: 'sai mat khau' });
    }
    assert.equal(mock.calls.length, 1);

    clock += 1000;
    await notifier.notifyAlert({ type: 'LOGIN_FAILED', ip: '203.0.113.42', message: 'sai mat khau' });
    assert.equal(mock.calls.length, 2);
    assert.ok(mock.calls[1].body.text.includes('Nghi dò mật khẩu'));
    assert.ok(mock.calls[1].body.text.includes('203.0.x.x'));

    clock += 1000;
    await notifier.notifyAlert({ type: 'LOGIN_FAILED', ip: '203.0.113.42', message: 'sai mat khau' });
    assert.equal(mock.calls.length, 2);

    notifier.dispose();
  });

  it('4. Gom 10 phút theo type + IP và giới hạn 20 tin/giờ hoạt động đúng với now giả', async () => {
    let clock = Date.UTC(2026, 11, 14, 4, 0, 0);
    const mock = createMockFetch();
    const notifier = createTelegramNotifier({
      config: {
        publicOrigin: 'https://example.test',
        telegram: { botToken: FAKE_BOT_TOKEN, chatId: FAKE_CHAT_ID },
      },
      fetchImpl: mock.fetchImpl,
      now: () => clock,
    });

    // Gom 10 phút: lần 1 gửi ngay, 3 lần tiếp trong 10 phút chỉ đếm
    await notifier.notifyAlert({ type: 'WAF_SQLI', ip: '198.51.100.10', message: 'sqli 1' });
    clock += 60_000;
    await notifier.notifyAlert({ type: 'WAF_SQLI', ip: '198.51.100.11', message: 'sqli 2' });
    clock += 60_000;
    await notifier.notifyAlert({ type: 'WAF_SQLI', ip: '198.51.100.12', message: 'sqli 3' });
    clock += 60_000;
    await notifier.notifyAlert({ type: 'WAF_SQLI', ip: '198.51.100.13', message: 'sqli 4' });
    assert.equal(mock.calls.length, 1);

    // Sau 10 phút: flush gửi 1 tin tóm tắt "3 cảnh báo WAF_SQLI từ IP 198.51.x.x trong 10 phút qua"
    clock += 8 * 60_000;
    await notifier.flushExpired();
    assert.equal(mock.calls.length, 2);
    assert.ok(mock.calls[1].body.text.includes('3 cảnh báo WAF_SQLI'));
    assert.ok(mock.calls[1].body.text.includes('198.51.x.x'));

    // Đẩy thêm 17 tin từ các IP khác nhau: đủ 19 tin cảnh báo thường trong giờ
    for (let i = 1; i <= 17; i += 1) {
      clock += 1000;
      await notifier.notifyAlert({
        type: 'WAF_XSS',
        ip: `${10 + i}.20.1.1`,
        message: `xss ${i}`,
      });
    }
    assert.equal(mock.calls.length, 19);

    // Tin kế tiếp -> suất thứ 20 là đúng 1 tin thông báo dồn cảnh báo; sau đó chặn hẳn
    clock += 1000;
    await notifier.notifyAlert({ type: 'WAF_XSS', ip: '80.20.1.1', message: 'xss overflow 1' });
    assert.equal(mock.calls.length, 20);
    assert.ok(mock.calls[19].body.text.includes('Đang dồn nhiều cảnh báo'));

    clock += 1000;
    await notifier.notifyAlert({ type: 'WAF_XSS', ip: '81.20.1.1', message: 'xss overflow 2' });
    assert.equal(mock.calls.length, 20);

    notifier.dispose();
  });

  it('5. Token không bao giờ lộ trong log khi fetch lỗi', async () => {
    const logs = [];
    const fakeLogger = {
      warn: (...args) => logs.push(args.join(' ')),
      error: (...args) => logs.push(args.join(' ')),
    };
    const failingFetch = async (url) => {
      throw new Error(`network fail at ${url}`);
    };
    const notifier = createTelegramNotifier({
      config: {
        telegram: { botToken: FAKE_BOT_TOKEN, chatId: FAKE_CHAT_ID },
      },
      fetchImpl: failingFetch,
      logger: fakeLogger,
    });

    const res = await notifier.sendTest();
    assert.equal(res.ok, false);
    assert.ok(logs.length > 0);
    for (const line of logs) {
      assert.ok(!line.includes(FAKE_BOT_TOKEN));
      assert.ok(!line.includes('123456789:'));
    }
    notifier.dispose();
  });

  const SILENT_LOGGER = { warn() {}, error() {}, info() {}, log() {} };
  const baseTelegramConfig = (extra = {}) => ({
    publicOrigin: 'https://example.test',
    telegram: { botToken: FAKE_BOT_TOKEN, chatId: FAKE_CHAT_ID, ...extra },
  });

  it('7. Bão cảnh báo kéo dài 3 giờ: mọi khoảng 60 phút không quá 20 tin, tin báo dồn tối đa 1 lần/giờ', async () => {
    let clock = Date.UTC(2026, 11, 14, 5, 0, 0);
    const sent = [];
    const mock = createMockFetch((url, init, body) => {
      sent.push({ at: clock, notice: String(body?.text ?? '').includes('Đang dồn nhiều cảnh báo') });
      return { ok: true, status: 200, async json() { return { ok: true, result: {} }; } };
    });
    const notifier = createTelegramNotifier({
      config: baseTelegramConfig(),
      fetchImpl: mock.fetchImpl,
      now: () => clock,
      logger: SILENT_LOGGER,
    });

    // Mỗi 30 giây một cảnh báo từ một dải /16 mới, liên tục 3 giờ
    for (let i = 0; i < 360; i += 1) {
      clock += 30_000;
      await notifier.notifyAlert({
        type: 'WAF_SQLI',
        sid: 'WAF-sqli-union',
        ip: `${(i % 200) + 10}.${Math.floor(i / 200)}.1.1`,
      });
    }

    const HOUR = 60 * 60_000;
    for (const msg of sent) {
      const inWindow = sent.filter((m) => m.at > msg.at - HOUR && m.at <= msg.at).length;
      assert.ok(inWindow <= 20, `có ${inWindow} tin trong 60 phút`);
    }
    const notices = sent.filter((m) => m.notice);
    assert.ok(notices.length >= 1);
    for (let i = 1; i < notices.length; i += 1) {
      assert.ok(notices[i].at - notices[i - 1].at >= HOUR, 'tin báo dồn không được lặp lại trong 1 giờ');
    }
    // Hết giờ thì cảnh báo được gửi tiếp chứ không tắt hẳn
    assert.ok(sent.length > 40);

    notifier.dispose();
  });

  it('8. Thông báo đơn hàng có hạn mức riêng, không bị bão cảnh báo chặn', async () => {
    let clock = Date.UTC(2026, 11, 14, 9, 0, 0);
    const mock = createMockFetch();
    const notifier = createTelegramNotifier({
      config: baseTelegramConfig(),
      fetchImpl: mock.fetchImpl,
      now: () => clock,
      logger: SILENT_LOGGER,
    });

    for (let i = 0; i < 40; i += 1) {
      clock += 1000;
      await notifier.notifyAlert({ type: 'WAF_XSS', sid: 'WAF-xss-tag', ip: `${i + 10}.30.1.1` });
    }
    assert.equal(mock.calls.length, 20);

    clock += 1000;
    const ok = await notifier.notifyOrderPaid({
      _id: 'ATS20261214090000ABCDEF12',
      status: 'completed',
      provider: 'bank_transfer',
      amountVnd: 25000,
      itemName: 'Vật phẩm thử',
    });
    assert.equal(ok, true);
    assert.equal(mock.calls.length, 21);
    assert.ok(mock.calls[20].body.text.includes('đã thanh toán'));

    notifier.dispose();
  });

  it('9. LOGIN_FAILED cũng theo danh sách TELEGRAM_ALERT_TYPES', async () => {
    let clock = Date.UTC(2026, 11, 14, 10, 0, 0);
    const mock = createMockFetch();
    const notifier = createTelegramNotifier({
      config: baseTelegramConfig({ alertTypes: ['WAF_SQLI'] }),
      fetchImpl: mock.fetchImpl,
      now: () => clock,
      logger: SILENT_LOGGER,
    });
    for (let i = 0; i < 12; i += 1) {
      clock += 1000;
      await notifier.notifyAlert({ type: 'LOGIN_FAILED', sid: 'AUTH-password', ip: '203.0.113.50' });
    }
    assert.equal(mock.calls.length, 0);
    notifier.dispose();
  });

  it('10. Cảnh báo ghi bằng emitAlert (sai mật khẩu, sai 2FA) được chuyển cho bot', async () => {
    const inserted = [];
    const notified = [];
    const fakeDb = {
      collection(name) {
        if (name === COLLECTIONS.settings) return { findOne: async () => null };
        if (name === COLLECTIONS.alerts) {
          return {
            insertOne: async (doc) => {
              inserted.push(doc);
            },
          };
        }
        throw new Error(`bảng không mong đợi: ${name}`);
      },
    };
    const fakeNotifier = {
      notifyAlert: async (doc) => {
        notified.push(doc);
        return true;
      },
    };
    const waitUntil = async (check) => {
      for (let i = 0; i < 40 && !check(); i += 1) {
        await new Promise((r) => setTimeout(r, 5));
      }
    };

    emitAlert(
      fakeDb,
      { mode: 'IDS' },
      { ip: '203.0.113.9' },
      { type: 'LOGIN_FAILED', sid: 'AUTH-password', message: 'x', evidence: { failures: 1 }, action: 'logged' },
      fakeNotifier,
    );
    await waitUntil(() => notified.length === 1);
    assert.equal(inserted.length, 1);
    assert.equal(notified.length, 1);
    assert.equal(notified[0].type, 'LOGIN_FAILED');
    assert.equal(notified[0].ip, '203.0.113.9');

    // Không truyền notifier thì vẫn ghi cảnh báo như trước
    emitAlert(fakeDb, { mode: 'IDS' }, { ip: '203.0.113.9' }, { type: 'TWOFA_FAILED', sid: 'AUTH-2fa' });
    await waitUntil(() => inserted.length === 2);
    assert.equal(inserted.length, 2);
    assert.equal(notified.length, 1);
  });

  it('11. Đọc định kỳ cảnh báo BACKUP do script sao lưu ghi: chỉ báo khi lỗi, không báo lại', async () => {
    let clock = Date.UTC(2026, 11, 14, 20, 0, 0);
    const mock = createMockFetch();
    const notifier = createTelegramNotifier({
      config: baseTelegramConfig(),
      fetchImpl: mock.fetchImpl,
      now: () => clock,
      logger: SILENT_LOGGER,
    });
    const rows = [
      // Ghi trước lúc backend khởi động: bỏ qua
      { type: 'BACKUP', ts: new Date(clock - 60_000), message: 'Sao lưu dữ liệu thất bại' },
      { type: 'BACKUP', ts: new Date(clock + 60_000), message: 'Sao lưu dữ liệu thành công: a.archive.gz', evidence: { bytes: 10 } },
      { type: 'BACKUP', ts: new Date(clock + 120_000), message: 'Sao lưu dữ liệu thất bại', evidence: { file: 'b.archive.gz' } },
    ];
    const fakeCollection = {
      find(filter) {
        const since = filter.ts.$gt;
        const out = rows.filter((r) => r.type === filter.type && r.ts > since);
        return {
          sort() {
            return this;
          },
          limit() {
            return this;
          },
          async toArray() {
            return out;
          },
        };
      },
    };

    clock += 5 * 60_000;
    assert.equal(await notifier.pollBackupAlerts(fakeCollection), 1);
    assert.equal(mock.calls.length, 1);
    assert.ok(mock.calls[0].body.text.includes('Sao lưu dữ liệu lỗi'));
    assert.ok(!mock.calls[0].body.text.includes('b.archive.gz'));

    clock += 5 * 60_000;
    assert.equal(await notifier.pollBackupAlerts(fakeCollection), 0);
    assert.equal(mock.calls.length, 1);
    notifier.dispose();
  });

  it('12. Tìm chat ID báo đúng lỗi khi Telegram từ chối token', async () => {
    const mock = createMockFetch(() => ({
      ok: false,
      status: 401,
      async json() {
        return { ok: false, error_code: 401 };
      },
    }));
    const notifier = createTelegramNotifier({
      config: baseTelegramConfig({ chatId: '' }),
      fetchImpl: mock.fetchImpl,
      logger: SILENT_LOGGER,
    });
    await assert.rejects(() => notifier.findChats(), (err) => err.code === 'TELEGRAM_UNAUTHORIZED');
    notifier.dispose();
  });

  describe('6. Tích hợp API /api/admin/security/telegram, /api/config và notifyOrderPaid', () => {
    let t;
    let server;
    let baseUrl;
    let userCookie;
    let adminCookie;
    let tgCalls;

    before(async () => {
      t = await openTestDb();
      if (t.unavailable) return;

      await t.db
        .collection(COLLECTIONS.chainState)
        .updateOne({ _id: 'market' }, { $set: { owner: ADMIN_ADDR } }, { upsert: true });

      const nowDate = new Date();
      const consent = { terms: 1, privacy: 1, at: nowDate };
      const ins = await t.db.collection(COLLECTIONS.users).insertMany([
        {
          kind: 'password',
          username: 'user_tg_test',
          passwordHash: 'scrypt$32768$8$1$00$00',
          createdAt: nowDate,
          lastLoginAt: nowDate,
          consent,
        },
        {
          kind: 'wallet',
          address: ADMIN_ADDR,
          createdAt: nowDate,
          lastLoginAt: nowDate,
          consent,
        },
      ]);
      userCookie = `atelier_sid=${await createSession(t.db, ins.insertedIds[0], 'password')}`;
      adminCookie = `atelier_sid=${await createSession(t.db, ins.insertedIds[1], 'wallet')}`;

      const mock = createMockFetch(async (url) => {
        if (url.includes('/getUpdates')) {
          return {
            ok: true,
            status: 200,
            async json() {
              return {
                ok: true,
                result: [
                  {
                    update_id: 10,
                    message: {
                      chat: { id: -100999888777, type: 'supergroup', title: 'Canh bao Atalier' },
                    },
                  },
                ],
              };
            },
          };
        }
        return {
          ok: true,
          status: 200,
          async json() {
            return { ok: true, result: { message_id: 1 } };
          },
        };
      });
      tgCalls = mock.calls;

      const app = createApp({
        db: t.db,
        config: {
          chainId: 11155111,
          trustProxy: false,
          publicOrigin: ORIGIN,
          captchaSecret: 'telegram-test-secret-with-at-least-32-chars-01',
          captchaDifficulty: 8,
          fiat: {
            vnpay: { tmnCode: '', hashSecret: '' },
            momo: { partnerCode: '', accessKey: '', secretKey: '' },
            sepay: {
              bankBin: '970422',
              bankName: 'MBBank',
              accountNumber: '0123456789',
              accountName: 'NGUYEN VAN TEST',
              webhookApiKey: SEPAY_KEY,
            },
            vndPerEth: 80_000_000,
            fulfillmentMode: 'sandbox_hold',
          },
          telegram: {
            botToken: FAKE_BOT_TOKEN,
            chatId: FAKE_CHAT_ID,
          },
        },
        rateLimits: {
          general: { limit: 1000, windowMs: 60_000 },
          write: { limit: 200, windowMs: 60_000 },
          webhook: { limit: 200, windowMs: 60_000 },
        },
        telegramFetcher: mock.fetchImpl,
      });

      await new Promise((resolve) => {
        server = app.listen(0, '127.0.0.1', resolve);
      });
      baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
      if (server) await new Promise((resolve) => server.close(resolve));
      if (t && !t.unavailable) await t.drop();
    });

    it('Route telegram đòi quyền admin; /api/config không chứa token; đơn completed gọi notifyOrderPaid', async (ctx) => {
      if (t.unavailable) return ctx.skip(t.unavailable);

      // /api/config không chứa token
      const cfgRaw = await (await fetch(`${baseUrl}/api/config`)).text();
      assert.ok(!cfgRaw.includes(FAKE_BOT_TOKEN));
      assert.ok(!cfgRaw.includes(FAKE_CHAT_ID));

      // Chưa đăng nhập -> 401; user thường -> 403
      for (const ep of [
        { method: 'GET', path: '/api/admin/security/telegram' },
        { method: 'POST', path: '/api/admin/security/telegram/test' },
        { method: 'GET', path: '/api/admin/security/telegram/chats' },
      ]) {
        const anon = await fetch(`${baseUrl}${ep.path}`, {
          method: ep.method,
          headers: ep.method === 'POST' ? { Origin: ORIGIN } : {},
        });
        assert.equal(anon.status, 401);

        const regular = await fetch(`${baseUrl}${ep.path}`, {
          method: ep.method,
          headers: {
            Cookie: userCookie,
            ...(ep.method === 'POST' ? { Origin: ORIGIN } : {}),
          },
        });
        assert.equal(regular.status, 403);
      }

      // Admin GET /telegram
      const statusRes = await fetch(`${baseUrl}/api/admin/security/telegram`, {
        headers: { Cookie: adminCookie },
      });
      assert.equal(statusRes.status, 200);
      const statusText = await statusRes.text();
      assert.ok(!statusText.includes(FAKE_BOT_TOKEN));
      const statusJson = JSON.parse(statusText);
      assert.equal(statusJson.configured, true);
      assert.equal(statusJson.chatIdSet, true);
      assert.ok(Array.isArray(statusJson.types) && statusJson.types.includes('WAF_SQLI'));

      // Admin POST /telegram/test
      const testRes = await fetch(`${baseUrl}/api/admin/security/telegram/test`, {
        method: 'POST',
        headers: { Origin: ORIGIN, Cookie: adminCookie },
      });
      assert.equal(testRes.status, 200);
      assert.deepEqual(await testRes.json(), { ok: true });
      assert.ok(
        tgCalls.some((c) => c.body?.text?.includes('Atalier: kết nối Telegram thành công')),
      );

      // Admin GET /telegram/chats
      const chatsRes = await fetch(`${baseUrl}/api/admin/security/telegram/chats`, {
        headers: { Cookie: adminCookie },
      });
      assert.equal(chatsRes.status, 200);
      const chatsJson = await chatsRes.json();
      assert.equal(chatsJson.items.length, 1);
      assert.equal(chatsJson.items[0].chatId, '-100999888777');
      assert.equal(chatsJson.items[0].title, 'Canh bao Atalier');

      // Tạo đơn Cửa hàng VND và hoàn tất qua webhook SePay -> gọi notifyOrderPaid
      const createRes = await fetch(`${baseUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: userCookie },
        body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'bank_transfer' }),
      });
      assert.equal(createRes.status, 201);
      const { order } = await createRes.json();

      const callsBefore = tgCalls.length;
      const hookRes = await fetch(`${baseUrl}/api/payments/sepay/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Apikey ${SEPAY_KEY}` },
        body: JSON.stringify({
          id: 77001,
          gateway: 'MBBank',
          transferType: 'in',
          transferAmount: order.amountVnd,
          content: order.id,
        }),
      });
      assert.equal(hookRes.status, 200);

      // Chờ microtask fire-and-forget hoàn tất
      await new Promise((r) => setTimeout(r, 30));
      const orderMsgCall = tgCalls
        .slice(callsBefore)
        .find((c) => c.body?.text?.includes('đã thanh toán'));
      assert.ok(orderMsgCall, 'Phải gửi thông báo Telegram khi đơn chuyển sang completed');
      assert.ok(orderMsgCall.body.text.includes('Chuyển khoản'));
      assert.ok(orderMsgCall.body.text.includes('/admin/shop-orders'));
      assert.ok(!orderMsgCall.body.text.includes('AT-VND-'), 'Không được gửi mã sở hữu');
      assert.ok(!orderMsgCall.body.text.includes('user_tg_test'), 'Không được gửi tên người mua');
    });
  });
});
