'use strict';

const SECURITY_HEADERS = [
  'strict-transport-security',
  'content-security-policy',
  'x-frame-options',
  'x-content-type-options',
  'referrer-policy',
  'permissions-policy',
];

const BRUTEFORCE_PASSWORDS = [
  '123456',
  'password',
  '12345678',
  'qwerty',
  'matkhau123',
  'admin@123',
];

const BRUTEFORCE_STOP_CODES = new Set([
  'CAPTCHA_REQUIRED',
  'LOGIN_LOCKED',
  'RATE_LIMITED',
  'IP_BLOCKED',
]);

function extractFrameAncestors(cspValue) {
  if (!cspValue) return '';
  const parts = String(cspValue)
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.find((part) => part.toLowerCase().startsWith('frame-ancestors')) || '';
}

function resolveExplain(step, result) {
  if (typeof step.getExplain === 'function') {
    const custom = step.getExplain(result);
    if (custom) return custom;
  }
  const map = {
    blocked: step.explainBlocked,
    limited: step.explainLimited,
    rejected: step.explainRejected,
    passed: step.explainPassed,
    error: step.explainError,
  };
  return map[result.verdict] || step.explain || '';
}

const SCENARIOS = [
  {
    id: 'headers',
    title: 'Header bảo mật',
    summary: 'Xem các header bảo vệ trình duyệt mà web gửi kèm.',
    steps: [
      {
        label: 'Kiểm tra header bảo mật trang chủ',
        method: 'GET',
        path: '/',
        inspectHeaders: SECURITY_HEADERS,
        evaluate({ headers, error, verdict, layer }) {
          if (error) return { verdict, layer };
          const headerChecks = SECURITY_HEADERS.map((name) => {
            const value = headers[name] || '';
            return { name, present: Boolean(value), value };
          });
          const allPresent = headerChecks.every((item) => item.present);
          return {
            verdict: allPresent ? 'passed' : 'rejected',
            layer: allPresent ? 'Header bảo mật' : 'Thiếu header bảo mật',
            extra: { headerChecks },
          };
        },
        explain:
          'HSTS bắt trình duyệt luôn dùng HTTPS; CSP chỉ cho chạy script của chính trang; X-Frame-Options chống nhúng trang; nosniff chống đoán sai kiểu file.',
      },
    ],
  },
  {
    id: 'sqli',
    title: 'SQL Injection',
    summary: 'Chèn câu lệnh SQL vào ô tìm kiếm và ô đăng nhập.',
    steps: [
      {
        label: 'Tìm kiếm với payload OR 1=1',
        method: 'GET',
        path: `/api/nfts?q=${encodeURIComponent("' OR 1=1 --")}`,
        explainBlocked: 'Tường lửa nhận ra mẫu SQL Injection và chặn ngay (chế độ IPS).',
        explainPassed:
          'Đang ở chế độ IDS nên tường lửa chỉ ghi lại. Vẫn an toàn: MongoDB không chạy câu lệnh SQL và dữ liệu luôn được truyền như chuỗi, nên câu tấn công chỉ là một từ khóa vô nghĩa.',
        explainRejected:
          'Đang ở chế độ IDS nên tường lửa chỉ ghi lại. Vẫn an toàn: MongoDB không chạy câu lệnh SQL và dữ liệu luôn được truyền như chuỗi, nên câu tấn công chỉ là một từ khóa vô nghĩa.',
      },
      {
        label: 'Tìm kiếm với payload UNION SELECT',
        method: 'GET',
        path: `/api/nfts?q=${encodeURIComponent('1 UNION SELECT username, password FROM users')}`,
        explainBlocked: 'Tường lửa nhận ra mẫu SQL Injection và chặn ngay (chế độ IPS).',
        explainPassed:
          'Đang ở chế độ IDS nên tường lửa chỉ ghi lại. Vẫn an toàn: MongoDB không chạy câu lệnh SQL và dữ liệu luôn được truyền như chuỗi, nên câu tấn công chỉ là một từ khóa vô nghĩa.',
        explainRejected:
          'Đang ở chế độ IDS nên tường lửa chỉ ghi lại. Vẫn an toàn: MongoDB không chạy câu lệnh SQL và dữ liệu luôn được truyền như chuỗi, nên câu tấn công chỉ là một từ khóa vô nghĩa.',
      },
      {
        label: 'Đăng nhập bằng chuỗi SQL injection',
        method: 'POST',
        path: '/api/auth/login',
        body: JSON.stringify({ username: "admin' --", password: 'khong-quan-trong' }),
        explainBlocked: 'Tường lửa nhận ra mẫu SQL Injection và chặn ngay (chế độ IPS).',
        explainPassed:
          'Đang ở chế độ IDS nên tường lửa chỉ ghi lại. Vẫn an toàn: MongoDB không chạy câu lệnh SQL và dữ liệu luôn được truyền như chuỗi, nên câu tấn công chỉ là một từ khóa vô nghĩa.',
        explainRejected:
          'Đang ở chế độ IDS nên tường lửa chỉ ghi lại. Vẫn an toàn: MongoDB không chạy câu lệnh SQL và dữ liệu luôn được truyền như chuỗi, nên câu tấn công chỉ là một từ khóa vô nghĩa.',
      },
    ],
  },
  {
    id: 'xss',
    title: 'XSS (chèn mã script)',
    summary: 'Chèn thẻ script để đánh cắp cookie của người xem.',
    steps: [
      {
        label: 'Tìm kiếm với thẻ script đánh cắp cookie',
        method: 'GET',
        path: `/api/nfts?q=${encodeURIComponent('<script>alert(document.cookie)</script>')}`,
        explainBlocked: 'Tường lửa nhận ra mẫu XSS và chặn ngay (chế độ IPS).',
        explainPassed:
          'Đang ở chế độ IDS nên tường lửa chỉ ghi lại; lớp CSP ở bước 3 vẫn chặn script.',
      },
      {
        label: 'Tìm kiếm với thẻ img onerror',
        method: 'GET',
        path: `/api/nfts?q=${encodeURIComponent('<img src=x onerror=alert(1)>')}`,
        explainBlocked: 'Tường lửa nhận ra mẫu XSS và chặn ngay (chế độ IPS).',
        explainPassed:
          'Đang ở chế độ IDS nên tường lửa chỉ ghi lại; lớp CSP ở bước 3 vẫn chặn script.',
      },
      {
        label: 'Kiểm tra Content-Security-Policy trên trang chủ',
        method: 'GET',
        path: '/',
        inspectHeaders: ['content-security-policy'],
        evaluate({ headers, error, verdict, layer }) {
          if (error) return { verdict, layer };
          const csp = headers['content-security-policy'] || '';
          if (csp.includes("script-src 'self'")) {
            return { verdict: 'blocked', layer: 'Trình duyệt (CSP)' };
          }
          return { verdict, layer };
        },
        explain:
          "Kể cả khi mã độc lọt vào trang, trình duyệt chỉ chạy script của chính atalier.click (script-src 'self'), còn giao diện React luôn hiển thị dữ liệu như chữ thường. Cookie phiên còn có cờ HttpOnly nên script không đọc được.",
      },
    ],
  },
  {
    id: 'nosql',
    title: 'NoSQL Injection',
    summary: 'Gửi toán tử MongoDB thay cho tên đăng nhập để vượt qua kiểm tra.',
    steps: [
      {
        label: 'Đăng nhập bằng toán tử $ne trong JSON',
        method: 'POST',
        path: '/api/auth/login',
        body: JSON.stringify({ username: { $ne: null }, password: { $ne: null } }),
        explainBlocked: 'Tường lửa nhận ra mẫu NoSQL Injection và chặn ngay (chế độ IPS).',
        explainPassed:
          'Lọt qua tường lửa (chế độ IDS) nhưng máy chủ chỉ nhận chuỗi, không nhận object, nên toán tử $ne không bao giờ tới được MongoDB.',
        explainRejected:
          'Lọt qua tường lửa (chế độ IDS) nhưng máy chủ chỉ nhận chuỗi, không nhận object, nên toán tử $ne không bao giờ tới được MongoDB.',
      },
      {
        label: 'Truy vấn NFT với tham số owner[$ne]',
        method: 'GET',
        path: '/api/nfts?owner[$ne]=0x0000000000000000000000000000000000000000',
        explainBlocked: 'Tường lửa nhận ra mẫu NoSQL Injection và chặn ngay (chế độ IPS).',
        explainPassed:
          'Lọt qua tường lửa (chế độ IDS) nhưng máy chủ chỉ nhận chuỗi, không nhận object, nên toán tử $ne không bao giờ tới được MongoDB.',
        explainRejected:
          'Lọt qua tường lửa (chế độ IDS) nhưng máy chủ chỉ nhận chuỗi, không nhận object, nên toán tử $ne không bao giờ tới được MongoDB.',
      },
    ],
  },
  {
    id: 'probe',
    title: 'Dò file nhạy cảm',
    summary: 'Tìm file cấu hình, mã nguồn và trang quản trị bị lộ.',
    steps: [
      {
        label: 'Dò file .env',
        method: 'GET',
        path: '/.env',
        explain:
          'Không có file nào bị lộ: Nginx không bao giờ trả file ẩn, và mỗi lượt dò được ghi thành cảnh báo trên trang Giám sát an ninh.',
      },
      {
        label: 'Dò cấu hình Git',
        method: 'GET',
        path: '/.git/config',
        explain:
          'Không có file nào bị lộ: Nginx không bao giờ trả file ẩn, và mỗi lượt dò được ghi thành cảnh báo trên trang Giám sát an ninh.',
      },
      {
        label: 'Dò trang đăng nhập WordPress',
        method: 'GET',
        path: '/wp-login.php',
        explain:
          'Không có file nào bị lộ: Nginx không bao giờ trả file ẩn, và mỗi lượt dò được ghi thành cảnh báo trên trang Giám sát an ninh.',
      },
      {
        label: 'Dò phpMyAdmin',
        method: 'GET',
        path: '/phpmyadmin/',
        explain:
          'Không có file nào bị lộ: Nginx không bao giờ trả file ẩn, và mỗi lượt dò được ghi thành cảnh báo trên trang Giám sát an ninh.',
      },
      {
        label: 'Dò đường dẫn traversal tới /etc/passwd',
        method: 'GET',
        path: `/api/nfts?q=${encodeURIComponent('../../../../etc/passwd')}`,
        explain:
          'Không có file nào bị lộ: Nginx không bao giờ trả file ẩn, và mỗi lượt dò được ghi thành cảnh báo trên trang Giám sát an ninh.',
      },
    ],
  },
  {
    id: 'scanner',
    title: 'Công cụ quét tự động',
    summary: 'Giả làm sqlmap và Nikto, hai công cụ quét lỗ hổng phổ biến.',
    steps: [
      {
        label: 'Giả lập công cụ quét sqlmap',
        method: 'GET',
        path: '/api/stats',
        headers: {
          'User-Agent': 'sqlmap/1.8.4#stable (https://sqlmap.org)',
        },
        explainBlocked: 'Tường lửa nhận ra dấu hiệu của công cụ quét và chặn.',
        explainPassed: 'Chế độ IDS: đã ghi lại để quản trị viên biết web đang bị quét.',
      },
      {
        label: 'Giả lập công cụ quét Nikto',
        method: 'GET',
        path: '/api/nfts',
        headers: {
          'User-Agent': 'Mozilla/5.00 (Nikto/2.5.0) (Evasions:None) (Test:000001)',
        },
        explainBlocked: 'Tường lửa nhận ra dấu hiệu của công cụ quét và chặn.',
        explainPassed: 'Chế độ IDS: đã ghi lại để quản trị viên biết web đang bị quét.',
      },
    ],
  },
  {
    id: 'bruteforce',
    title: 'Dò mật khẩu',
    summary: 'Thử liên tiếp các mật khẩu phổ biến cho một tài khoản.',
    steps: BRUTEFORCE_PASSWORDS.map((pwd, idx) => ({
      label: `Thử mật khẩu #${idx + 1}: ${pwd}`,
      method: 'POST',
      path: '/api/auth/login',
      body: JSON.stringify({ username: 'nan_nhan_demo', password: pwd }),
      getExplain(result) {
        if (result.code === 'CAPTCHA_REQUIRED') {
          return 'Sau 3 lần sai, mỗi lần thử phải kèm lời giải captcha (một bài toán tính toán nặng), nên dò mật khẩu tự động trở nên rất chậm. Công cụ dừng ở đây và không giải captcha. Nếu vẫn cố sai đến lần thứ 5, đăng nhập bị khóa 15 phút.';
        }
        if (result.code === 'INVALID_CREDENTIALS') {
          return 'Sai mật khẩu, máy chủ đếm số lần sai của IP và của tài khoản.';
        }
        if (result.code === 'LOGIN_LOCKED') {
          return 'Tài khoản bị khóa tạm 15 phút sau 5 lần đăng nhập sai.';
        }
        if (result.code === 'RATE_LIMITED' || result.code === 'IP_BLOCKED') {
          return 'Máy chủ đã giới hạn tần suất hoặc chặn IP để ngăn dò mật khẩu tiếp.';
        }
        return '';
      },
    })),
    shouldStopAfter(stepResult) {
      return Boolean(stepResult.code && BRUTEFORCE_STOP_CODES.has(stepResult.code));
    },
  },
  {
    id: 'ratelimit',
    title: 'Spam yêu cầu',
    summary: 'Gửi dồn dập lệnh tìm kiếm để làm quá tải máy chủ.',
    delayMs: 60,
    steps: Array.from({ length: 35 }, (_, idx) => {
      const n = idx + 1;
      return {
        label: `Gửi tìm kiếm spam #${n}`,
        method: 'GET',
        path: `/api/nfts?q=spam${n}`,
        explain:
          'Mỗi IP chỉ được tìm kiếm 30 lần mỗi phút; vượt mức thì máy chủ trả 429 kèm thời gian phải chờ. Ở tầng ngoài, Nginx giới hạn 20 yêu cầu mỗi giây và Cloudflare hấp thụ các đợt DDoS lớn.',
      };
    }),
    createState() {
      return { first429Seen: false, extraAfter429: 0 };
    },
    shouldStopAfter(stepResult, state) {
      if (state.first429Seen) {
        state.extraAfter429 += 1;
        return state.extraAfter429 >= 2;
      }
      if (stepResult.status === 429) {
        state.first429Seen = true;
      }
      return false;
    },
  },
  {
    id: 'csrf',
    title: 'Giả mạo yêu cầu (CSRF)',
    summary: 'Một trang độc hại ở tên miền khác cố gửi yêu cầu nhân danh người dùng.',
    steps: [
      {
        label: 'Đăng xuất từ Origin giả mạo',
        method: 'POST',
        path: '/api/auth/logout',
        headers: { Origin: 'https://trang-doc-hai.example' },
        body: '{}',
        explain:
          'Máy chủ chỉ nhận yêu cầu thay đổi dữ liệu có Origin là atalier.click. Cookie phiên còn đặt SameSite=Strict nên trình duyệt không gửi cookie kèm yêu cầu từ trang khác.',
      },
      {
        label: 'Gửi yêu cầu hỗ trợ từ Origin giả mạo',
        method: 'POST',
        path: '/api/support',
        headers: { Origin: 'https://trang-doc-hai.example' },
        body: JSON.stringify({ subject: 'Tặng quà', message: 'Bấm vào đây' }),
        explain:
          'Máy chủ chỉ nhận yêu cầu thay đổi dữ liệu có Origin là atalier.click. Cookie phiên còn đặt SameSite=Strict nên trình duyệt không gửi cookie kèm yêu cầu từ trang khác.',
      },
      {
        label: 'Đăng xuất không gửi header Origin',
        method: 'POST',
        path: '/api/auth/logout',
        omitOrigin: true,
        body: '{}',
        explain:
          'Máy chủ chỉ nhận yêu cầu thay đổi dữ liệu có Origin là atalier.click. Cookie phiên còn đặt SameSite=Strict nên trình duyệt không gửi cookie kèm yêu cầu từ trang khác.',
      },
    ],
  },
  {
    id: 'clickjacking',
    title: 'Nhúng trang (clickjacking)',
    summary: 'Nhúng web vào khung vô hình của trang khác để lừa người dùng bấm.',
    steps: [
      {
        label: 'Kiểm tra X-Frame-Options và frame-ancestors',
        method: 'GET',
        path: '/',
        inspectHeaders: ['x-frame-options', 'content-security-policy'],
        evaluate({ headers, error, verdict, layer, responseHeaders }) {
          const csp = headers['content-security-policy'] || '';
          const frameAncestors = extractFrameAncestors(csp);
          if (frameAncestors && responseHeaders) {
            responseHeaders['content-security-policy'] = frameAncestors;
          }
          if (error) return { verdict, layer };
          const xfo = (headers['x-frame-options'] || '').trim().toUpperCase();
          if (xfo === 'DENY' || /frame-ancestors\s+'none'/i.test(csp)) {
            return { verdict: 'blocked', layer: 'Trình duyệt' };
          }
          return { verdict, layer };
        },
        explain:
          "Trình duyệt từ chối hiển thị web bên trong trang khác (X-Frame-Options: DENY, frame-ancestors 'none'), nên khung bên dưới để trống.",
      },
    ],
  },
  {
    id: 'origin-bypass',
    title: 'Đánh thẳng vào máy chủ gốc',
    summary: 'Bỏ qua Cloudflare, kết nối thẳng tới IP máy chủ để tấn công.',
    liveOnly: true,
    steps: [
      {
        label: 'Kết nối thẳng cổng 8443 máy chủ gốc',
        method: 'GET',
        path: '/',
        originBypass: true,
        headers: { Host: 'atalier.click' },
        explainBlocked:
          'Máy chủ gốc chỉ nhận kết nối từ dải IP của Cloudflare; kết nối từ nơi khác bị Nginx đóng ngay (mã 444). Kẻ tấn công không thể vòng qua Cloudflare để đánh sập máy chủ.',
      },
    ],
  },
  {
    id: 'spoof-ip',
    title: 'Giả mạo địa chỉ IP',
    summary: 'Gửi header giả để che IP thật khi tấn công.',
    steps: [
      {
        label: 'Gửi tìm kiếm XSS kèm header IP giả 203.0.113.66',
        method: 'GET',
        path: `/api/nfts?q=${encodeURIComponent('<script>gia-mao-ip</script>')}`,
        headers: {
          'X-Forwarded-For': '203.0.113.66',
          'X-Real-IP': '203.0.113.66',
        },
        explain:
          'Mở trang Giám sát an ninh: cảnh báo vừa rồi ghi IP thật của bạn, không phải 203.0.113.66. Nginx chỉ tin địa chỉ do Cloudflare cung cấp và ghi đè header X-Forwarded-For.',
      },
    ],
  },
];

function getScenarioById(id) {
  return SCENARIOS.find((s) => s.id === id) || null;
}

function listScenarios() {
  return SCENARIOS.map((s) => ({
    id: s.id,
    title: s.title,
    summary: s.summary,
    liveOnly: Boolean(s.liveOnly),
  }));
}

module.exports = {
  SCENARIOS,
  getScenarioById,
  listScenarios,
  resolveExplain,
};
