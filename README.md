# NFT Marketplace (Đề tài 13 - Lập trình Blockchain)

Sàn giao dịch NFT đơn giản bằng Solidity 0.8.24, Hardhat 2.x và OpenZeppelin v5.

## Cấu trúc

```
contracts/        MyNFT.sol (ERC-721), Marketplace.sol
contracts/mocks/  Attackers.sol (contract tấn công, chỉ dùng cho test)
test/             38 test: MyNFT, Marketplace, buy/fees, pause/security
scripts/          deploy.js, demo.js
metadata/         nft-0.json (mẫu metadata ERC-721 để upload IPFS)
deployments/      địa chỉ contract theo từng mạng
```

## Chức năng

- `MyNFT.mint(to, uri)`: mint NFT kèm metadata.
- `Marketplace.listItem / cancelListing / buyItem`: đăng bán, hủy, mua bằng ETH.
- Phí sàn mặc định 2.5% (`setFee`, tối đa 10%), tiền bán theo mô hình pull-payment
  (`withdrawProceeds`, `withdrawFees`).
- `pause / unpause` chặn `listItem` và `buyItem`; hủy bán và rút tiền vẫn hoạt động.

## Cài đặt và chạy test

```bash
npm install
npx hardhat compile
npx hardhat test
npx hardhat coverage
```

## Chạy thử trên mạng local

```bash
# Terminal 1
npx hardhat node

# Terminal 2
npx hardhat run scripts/deploy.js --network localhost
npx hardhat run scripts/demo.js --network localhost
```

## Deploy lên Sepolia

1. Sao chép `.env.example` thành `.env` và điền `SEPOLIA_RPC_URL`, `PRIVATE_KEY`
   (ví test riêng, có ETH Sepolia), `ETHERSCAN_API_KEY`. Không commit file `.env`.
2. (Tùy chọn) Upload ảnh và `metadata/nft-0.json` lên IPFS (ví dụ Pinata), thay
   `REPLACE_WITH_IMAGE_CID` trong file JSON, rồi đặt `NFT_METADATA_URI` trong `.env`.
3. Chạy:

```bash
npx hardhat run scripts/deploy.js --network sepolia
npx hardhat run scripts/demo.js --network sepolia
```

`deploy.js` tự đợi confirmation và verify trên Etherscan. Nếu verify lỗi, chạy tay:

```bash
npx hardhat verify --network sepolia <địa chỉ MyNFT>
npx hardhat verify --network sepolia <địa chỉ Marketplace>
```

## Phân tích tĩnh (Slither)

```bash
pip install slither-analyzer solc-select
solc-select install 0.8.24
solc-select use 0.8.24
slither . --filter-paths "node_modules|contracts/mocks"
```
