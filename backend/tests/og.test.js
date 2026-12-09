'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { checkSvg } = require('../src/og/svgCheck');
const { extractEmbeddedSvg, MAX_IMAGE_BYTES } = require('../src/og/image');
const { defaultCardSvg, itemCardSvg } = require('../src/og/card');
const { createOgRenderer } = require('../src/og/renderer');

const HEAVY_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><filter id="f" x="-50" y="-50" width="100" height="100"><feGaussianBlur stdDeviation="1000"/></filter><rect width="100" height="100" fill="green" filter="url(#f)"/></svg>';

describe('og/svgCheck', () => {
  it('chấp nhận SVG giống tranh thật và khai báo XML ở đầu', () => {
    const artwork =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">' +
      '<defs><clipPath id="c"><rect x="10" y="10" width="380" height="380"/></clipPath>' +
      '<linearGradient id="g"><stop offset="0%" stop-color="#112233"/><stop offset="100%" stop-color="#445566"/></linearGradient></defs>' +
      '<title>Phong cảnh</title><desc>Mô tả</desc>' +
      '<g clip-path="url(#c)">' +
      '<rect x="0" y="0" width="400" height="400" fill="url(#g)"/>' +
      '<path d="M0 300 Q200 180 400 300 L400 400 L0 400 Z" fill="#224466"/>' +
      '<circle cx="100" cy="100" r="30" fill="#ffdd88"/>' +
      '<ellipse cx="260" cy="120" rx="40" ry="20" fill="#ffffff"/>' +
      '</g></svg>';
    assert.equal(checkSvg(artwork), true);
    assert.equal(checkSvg(`<?xml version="1.0" encoding="UTF-8"?>\n${artwork}`), true);
    assert.equal(checkSvg('\uFEFF  <?xml version="1.0"?><svg><rect width="10" height="10"/></svg>'), true);
  });

  it('từ chối mọi thẻ ngoài danh sách cho phép', () => {
    const forbiddenTags = [
      '<svg><image href="https://evil.example/a.png"/></svg>',
      '<svg><use href="#x"/></svg>',
      '<svg><defs><pattern id="p" width="10" height="10"/></defs></svg>',
      '<svg><filter id="f"></filter></svg>',
      '<svg><feGaussianBlur stdDeviation="5"/></svg>',
      '<svg><mask id="m"></mask></svg>',
      '<svg><text x="10" y="20">hi</text></svg>',
      '<svg><foreignObject width="10" height="10"></foreignObject></svg>',
      '<svg><script>alert(1)</script></svg>',
      '<svg><style>rect{fill:red}</style></svg>',
    ];
    for (const svg of forbiddenTags) {
      assert.equal(checkSvg(svg), false, `Phải từ chối: ${svg}`);
    }
  });

  it('từ chối DOCTYPE, ENTITY, CDATA, tiền tố namespace và lỗi cấu trúc XML', () => {
    assert.equal(checkSvg('<!DOCTYPE svg><svg/>'), false);
    assert.equal(checkSvg('<!DOCTYPE svg [<!ENTITY x "a">]><svg/>'), false);
    assert.equal(checkSvg('<svg><![CDATA[<rect/>]]></svg>'), false);
    assert.equal(checkSvg('<svg><svg:rect width="10" height="10"/></svg>'), false);
    assert.equal(checkSvg('<g><rect/></g>'), false);
    assert.equal(checkSvg('<svg/><svg/>'), false);
    assert.equal(checkSvg('<svg><g></rect></svg>'), false);
    assert.equal(checkSvg('<svg><g>'), false);
    assert.equal(checkSvg('<svg><rect title="a<b"/></svg>'), false);
  });

  it('từ chối vượt quá 1000 thẻ hoặc lồng sâu hơn 24 cấp', () => {
    const tooMany = `<svg>${'<rect/>'.repeat(1000)}</svg>`;
    assert.equal(checkSvg(tooMany), false);

    const exact1000 = `<svg>${'<rect/>'.repeat(999)}</svg>`;
    assert.equal(checkSvg(exact1000), true);

    const deep25 = `<svg>${'<g>'.repeat(25)}${'</g>'.repeat(25)}</svg>`;
    assert.equal(checkSvg(deep25), false);
  });

  it('tokenizer không bị lừa bởi dấu đóng/lớn hơn trong thuộc tính hoặc nội dung chữ', () => {
    assert.equal(checkSvg('<svg><g title="</g>"><use/></g></svg>'), false);
    assert.equal(checkSvg('<svg><title>a > b</title></svg>'), true);
  });
});

describe('og/image & og/card', () => {
  it('tách SVG từ data URI base64 lồng base64 và URI mã hóa URL', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>';
    const imgB64 = `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
    const metaB64 = `data:application/json;base64,${Buffer.from(JSON.stringify({ image: imgB64 }), 'utf8').toString('base64')}`;
    assert.equal(extractEmbeddedSvg(metaB64), svg);

    const imgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    const metaUrl = `data:application/json,${encodeURIComponent(JSON.stringify({ image: imgUrl }))}`;
    assert.equal(extractEmbeddedSvg(metaUrl), svg);
  });

  it('trả null cho ảnh không phải SVG, URL ngoài, JSON hỏng và vượt 262144 byte', () => {
    const pngMeta = `data:application/json,${encodeURIComponent(JSON.stringify({ image: 'data:image/png;base64,AAAA' }))}`;
    assert.equal(extractEmbeddedSvg(pngMeta), null);

    const httpsImgMeta = `data:application/json,${encodeURIComponent(JSON.stringify({ image: 'https://evil.example/a.svg' }))}`;
    assert.equal(extractEmbeddedSvg(httpsImgMeta), null);

    assert.equal(extractEmbeddedSvg('https://evil.example/meta.json'), null);
    assert.equal(extractEmbeddedSvg('data:application/json,{broken'), null);

    const prefix = '<svg>';
    const suffix = '</svg>';
    const padExact = 'a'.repeat(MAX_IMAGE_BYTES - prefix.length - suffix.length);
    const exactSvg = `${prefix}${padExact}${suffix}`;
    assert.equal(Buffer.byteLength(exactSvg, 'utf8'), MAX_IMAGE_BYTES);
    const overSvg = `${prefix}${padExact}b${suffix}`;
    assert.equal(Buffer.byteLength(overSvg, 'utf8'), MAX_IMAGE_BYTES + 1);

    const makeUri = (s) =>
      `data:application/json;base64,${Buffer.from(
        JSON.stringify({ image: `data:image/svg+xml;base64,${Buffer.from(s, 'utf8').toString('base64')}` }),
        'utf8',
      ).toString('base64')}`;

    assert.equal(extractEmbeddedSvg(makeUri(exactSvg)), exactSvg);
    assert.equal(extractEmbeddedSvg(makeUri(overSvg)), null);
  });

  it('itemCardSvg mã hóa href chỉ gồm ký tự base64 ngay cả khi SVG chứa " và <', () => {
    const tricky = '<svg title="a &quot; b"><title>1 < 2</title></svg>';
    const card = itemCardSvg(tricky);
    const match = /href="data:image\/svg\+xml;base64,([^"]*)"/.exec(card);
    assert.ok(match);
    assert.match(match[1], /^[A-Za-z0-9+/=]+$/);
    assert.equal(Buffer.from(match[1], 'base64').toString('utf8'), tricky);
  });
});

describe('og/renderer', () => {
  it('vẽ defaultCardSvg thành PNG 1200x630 hợp lệ', async () => {
    const renderer = createOgRenderer();
    try {
      const res = await renderer.render(defaultCardSvg());
      assert.equal(res.ok, true);
      assert.ok(Buffer.isBuffer(res.png));
      assert.equal(
        res.png.subarray(0, 8).toString('hex'),
        '89504e470d0a1a0a',
      );
      assert.equal(res.png.readUInt32BE(16), 1200);
      assert.equal(res.png.readUInt32BE(20), 630);
    } finally {
      await renderer.close();
    }
  });

  it('hủy worker khi quá timeoutMs và khởi tạo worker mới cho việc kế tiếp', async () => {
    const renderer = createOgRenderer({ timeoutMs: 200 });
    try {
      const started = Date.now();
      const heavyRes = await renderer.render(itemCardSvg(HEAVY_SVG));
      const elapsed = Date.now() - started;
      assert.deepEqual(heavyRes, { ok: false, reason: 'failed' });
      assert.ok(elapsed < 2000, `Quá thời gian: ${elapsed}ms`);

      const nextRes = await renderer.render(defaultCardSvg());
      assert.equal(nextRes.ok, true);
    } finally {
      await renderer.close();
    }
  });

  it('trả busy ngay khi hàng chờ đầy maxQueue: 1', async () => {
    const renderer = createOgRenderer({ timeoutMs: 200, maxQueue: 1 });
    try {
      const p1 = renderer.render(itemCardSvg(HEAVY_SVG));
      const p2 = renderer.render(itemCardSvg(HEAVY_SVG));
      const p3 = renderer.render(itemCardSvg(HEAVY_SVG));
      const third = await p3;
      assert.deepEqual(third, { ok: false, reason: 'busy' });
      await Promise.all([p1, p2]);
    } finally {
      await renderer.close();
    }
  });

  it('close() giải phóng các việc đang chờ với reason busy', async () => {
    const renderer = createOgRenderer({ timeoutMs: 1000, maxQueue: 4 });
    const p1 = renderer.render(itemCardSvg(HEAVY_SVG));
    const p2 = renderer.render(defaultCardSvg());
    const p3 = renderer.render(defaultCardSvg());
    await renderer.close();
    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
    assert.deepEqual(r1, { ok: false, reason: 'busy' });
    assert.deepEqual(r2, { ok: false, reason: 'busy' });
    assert.deepEqual(r3, { ok: false, reason: 'busy' });
  });
});
