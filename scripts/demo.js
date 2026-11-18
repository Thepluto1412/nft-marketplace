const { ethers, network } = require("hardhat");
const fs = require("fs");
const path = require("path");

const EXPLORER = "https://sepolia.etherscan.io/tx/";

// URI metadata của NFT: đặt NFT_METADATA_URI trong .env (ví dụ ipfs://<CID>/nft-0.json)
const PLACEHOLDER_URI = "ipfs://REPLACE_WITH_YOUR_CID";
const TOKEN_URI = process.env.NFT_METADATA_URI || PLACEHOLDER_URI;

async function main() {
  const file = path.join(__dirname, "..", "deployments", `${network.name}.json`);
  const dep = JSON.parse(fs.readFileSync(file, "utf8"));

  const [seller] = await ethers.getSigners(); // cũng là owner của sàn
  const nft = await ethers.getContractAt("MyNFT", dep.MyNFT);
  const market = await ethers.getContractAt("Marketplace", dep.Marketplace);

  const buyer = ethers.Wallet.createRandom().connect(ethers.provider);
  const price = ethers.parseEther("0.001");
  const link = (tx) => (network.name === "sepolia" ? EXPLORER + tx.hash : tx.hash);

  console.log("Seller:", seller.address);
  console.log("Buyer :", buyer.address);
  console.log("URI   :", TOKEN_URI);
  if (network.name === "sepolia" && TOKEN_URI === PLACEHOLDER_URI) {
    console.warn("Cảnh báo: chưa đặt NFT_METADATA_URI trong .env, NFT sẽ không có ảnh/mô tả.");
  }

  // 0. Cấp ETH cho người mua (để trả giá + gas)
  let tx = await seller.sendTransaction({ to: buyer.address, value: ethers.parseEther("0.005") });
  await tx.wait();
  console.log("0. Cấp ETH cho buyer     :", link(tx));

  // 1. Mint NFT cho seller
  tx = await nft.mint(seller.address, TOKEN_URI);
  const receipt = await tx.wait();
  const minted = receipt.logs
    .map((l) => { try { return nft.interface.parseLog(l); } catch { return null; } })
    .find((e) => e && e.name === "NFTMinted");
  const tokenId = minted.args.tokenId;
  console.log("1. Mint NFT #" + tokenId + "         :", link(tx));

  // 2. Approve và đăng bán
  tx = await nft.approve(market.target, tokenId);
  await tx.wait();
  console.log("2. Approve Marketplace    :", link(tx));

  tx = await market.listItem(nft.target, tokenId, price);
  await tx.wait();
  console.log("3. Đăng bán 0.001 ETH     :", link(tx));

  // 4. Buyer mua
  tx = await market.connect(buyer).buyItem(nft.target, tokenId, { value: price });
  await tx.wait();
  console.log("4. Buyer mua NFT          :", link(tx));
  console.log("   Chủ sở hữu mới:", await nft.ownerOf(tokenId));

  // 5. Seller rút tiền bán, owner rút phí sàn
  tx = await market.withdrawProceeds();
  await tx.wait();
  console.log("5. Seller rút tiền bán    :", link(tx));

  tx = await market.withdrawFees();
  await tx.wait();
  console.log("6. Owner rút phí sàn      :", link(tx));
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
