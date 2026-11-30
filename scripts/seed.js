/**
 * Kịch bản khởi tạo dữ liệu mẫu (Seed Script) cho Bàn Giao Dịch NFT Marketplace
 *
 * Mint 35 tác phẩm của bộ sưu tập "Địa hình" (scripts/art/dia-hinh.js + motifs-2.js):
 * tranh sinh bằng thuật toán, SVG nhúng thẳng vào metadata on-chain (data URI).
 * Niêm yết 26 tác phẩm với giá từ 0.0005 ETH đến 0.012 ETH (theo danh mục trong dia-hinh.js).
 * Giữ 9 tác phẩm chưa niêm yết trong ví người tạo.
 *
 * Xem trước bộ sưu tập (không cần chuỗi):
 *   node scripts/art/render-gallery.js   → art/dia-hinh/gallery.html
 *
 * Chạy trên Sepolia (dùng khóa ví deploy trong .env, cần SepoliaETH lấy từ faucet):
 *   npx hardhat run scripts/seed.js --network sepolia
 *
 * Lưu ý: mỗi lần chạy mint THÊM 35 tác phẩm (không chạy lại nếu đã seed).
 * Khoảng 87 giao dịch, gần 68 triệu gas, mất 45–55 phút. Chỉ chạy khi người dùng đồng ý.
 */

const { ethers, network } = require("hardhat");
const fs = require("fs");
const path = require("path");
const { COLLECTION, metadataFor, tokenUriFor } = require("./art/dia-hinh");

async function main() {
  console.log("============================================================");
  console.log("   ATELIER — KHỞI TẠO DỮ LIỆU MẪU: BỘ SƯU TẬP \"ĐỊA HÌNH\"    ");
  console.log("============================================================\n");

  const deploymentPath = path.join(__dirname, "..", "deployments", `${network.name}.json`);
  if (!fs.existsSync(deploymentPath)) {
    throw new Error(`Không tìm thấy file triển khai tại: ${deploymentPath}.`);
  }

  const dep = JSON.parse(fs.readFileSync(deploymentPath, "utf8"));
  const [signer] = await ethers.getSigners();
  const nft = await ethers.getContractAt("MyNFT", dep.MyNFT);
  const market = await ethers.getContractAt("Marketplace", dep.Marketplace);

  console.log(`Mạng kết nối : ${network.name}`);
  console.log(`Tài khoản ký : ${signer.address}`);
  console.log(`Hợp đồng NFT : ${nft.target}`);
  console.log(`Hợp đồng Sàn : ${market.target}\n`);

  for (let i = 0; i < COLLECTION.length; i++) {
    const item = COLLECTION[i];
    const { name } = metadataFor(i);
    console.log(`[${i + 1}/${COLLECTION.length}] Đang xử lý: ${name}`);

    // 1. Mint NFT với metadata on-chain
    const mintTx = await nft.mint(signer.address, tokenUriFor(i));
    const receipt = await mintTx.wait();

    const mintedEvent = receipt.logs
      .map((log) => {
        try {
          return nft.interface.parseLog(log);
        } catch {
          return null;
        }
      })
      .find((e) => e && e.name === "NFTMinted");

    if (!mintedEvent) throw new Error("Không tìm thấy event NFTMinted trong receipt.");
    const tokenId = mintedEvent.args.tokenId;
    console.log(`  ✓ Đã mint token #${tokenId} (gas ${receipt.gasUsed})`);

    // 2. Niêm yết nếu được chỉ định
    if (item.list && item.price) {
      const priceWei = ethers.parseEther(item.price);
      await (await nft.approve(market.target, tokenId)).wait();
      await (await market.listItem(nft.target, tokenId, priceWei)).wait();
      console.log(`  ✓ Đã niêm yết với giá ${item.price} ETH`);
    } else {
      console.log(`  - Giữ lại chưa niêm yết trong ví.`);
    }
  }

  console.log("\nHoàn tất khởi tạo dữ liệu mẫu thành công.");
}

main().catch((err) => {
  console.error("Lỗi khởi tạo dữ liệu:", err);
  process.exitCode = 1;
});
