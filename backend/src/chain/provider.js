'use strict';

const { JsonRpcProvider, Network } = require('ethers');

// Tạo provider chỉ-đọc tới RPC. staticNetwork: không hỏi lại chainId mỗi lần gọi.
// batchMaxCount 1: một số RPC công khai xử lý gói nhiều lệnh (batch) không ổn định.
function createProvider({ rpcUrl, chainId }) {
  return new JsonRpcProvider(rpcUrl, Network.from(chainId), {
    staticNetwork: true,
    batchMaxCount: 1,
  });
}

module.exports = { createProvider };
