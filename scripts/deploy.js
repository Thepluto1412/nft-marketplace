const { ethers, network, run } = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const [deployer] = await ethers.getSigners();
  const balance = await ethers.provider.getBalance(deployer.address);
  console.log("Network :", network.name);
  console.log("Deployer:", deployer.address);
  console.log("Balance :", ethers.formatEther(balance), "ETH");

  const nft = await (await ethers.getContractFactory("MyNFT")).deploy();
  await nft.waitForDeployment();
  console.log("MyNFT       :", nft.target);

  const market = await (await ethers.getContractFactory("Marketplace")).deploy();
  await market.waitForDeployment();
  console.log("Marketplace :", market.target);

  // Lưu địa chỉ để script demo dùng lại
  const dir = path.join(__dirname, "..", "deployments");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, `${network.name}.json`),
    JSON.stringify({ MyNFT: nft.target, Marketplace: market.target, deployer: deployer.address }, null, 2)
  );

  // Verify trên Etherscan (chỉ với mạng thật)
  if (network.name === "sepolia") {
    console.log("Đợi 5 block confirmation trước khi verify...");
    await nft.deploymentTransaction().wait(5);
    await market.deploymentTransaction().wait(5);

    for (const [name, address] of [["MyNFT", nft.target], ["Marketplace", market.target]]) {
      try {
        await run("verify:verify", { address, constructorArguments: [] });
        console.log(`Đã verify ${name}`);
      } catch (e) {
        console.log(`Verify ${name} lỗi hoặc đã verify rồi:`, e.message);
      }
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
