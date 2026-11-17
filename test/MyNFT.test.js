const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("MyNFT", function () {
  let nft, owner, alice;

  beforeEach(async () => {
    [owner, alice] = await ethers.getSigners();
    nft = await (await ethers.getContractFactory("MyNFT")).deploy();
  });

  it("mint đúng chủ sở hữu và tokenURI", async () => {
    await nft.mint(alice.address, "ipfs://test-uri");
    expect(await nft.ownerOf(0)).to.equal(alice.address);
    expect(await nft.tokenURI(0)).to.equal("ipfs://test-uri");
  });

  it("tokenId tăng dần", async () => {
    await nft.mint(alice.address, "ipfs://a");
    await nft.mint(alice.address, "ipfs://b");
    expect(await nft.ownerOf(1)).to.equal(alice.address);
  });

  it("phát event NFTMinted", async () => {
    await expect(nft.mint(alice.address, "ipfs://a"))
      .to.emit(nft, "NFTMinted")
      .withArgs(alice.address, 0, "ipfs://a");
  });
});
