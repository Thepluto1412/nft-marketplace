'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');

const { configureOutboundNetwork, OUTBOUND_CONNECT_ATTEMPT_TIMEOUT_MS } = require('../src/net/outbound');

describe('Thời gian chờ kết nối ra ngoài (Happy Eyeballs)', () => {
  it('nâng mức mặc định 250 ms của Node lên 2,5 giây', () => {
    net.setDefaultAutoSelectFamilyAttemptTimeout(250);
    assert.equal(OUTBOUND_CONNECT_ATTEMPT_TIMEOUT_MS, 2500);
    assert.equal(configureOutboundNetwork(), 2500);
    assert.equal(net.getDefaultAutoSelectFamilyAttemptTimeout(), 2500);
  });

  it('không hạ thời gian chờ đã đặt cao hơn', () => {
    net.setDefaultAutoSelectFamilyAttemptTimeout(5000);
    assert.equal(configureOutboundNetwork(), 5000);
    assert.equal(net.getDefaultAutoSelectFamilyAttemptTimeout(), 5000);
  });
});
