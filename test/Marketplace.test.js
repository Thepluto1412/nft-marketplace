const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("Marketplace - list & cancel", function () {
  let nft, market, owner, alice, bob;
  const PRICE = ethers.parseEther("1");

  beforeEach(async () => {
    [owner, alice, bob] = await ethers.getSigners();
    nft = await (await ethers.getContractFactory("MyNFT")).deploy();
    market = await (await ethers.getContractFactory("Marketplace")).deploy();
    await nft.mint(alice.address, "ipfs://a"); // tokenId 0 thuộc alice
  });

  describe("listItem", () => {
    it("đăng bán thành công và phát event", async () => {
      await nft.connect(alice).approve(market.target, 0);
      await expect(market.connect(alice).listItem(nft.target, 0, PRICE))
        .to.emit(market, "ItemListed")
        .withArgs(alice.address, nft.target, 0, PRICE);

      const l = await market.listings(nft.target, 0);
      expect(l.seller).to.equal(alice.address);
      expect(l.price).to.equal(PRICE);
    });

    it("chấp nhận approveForAll", async () => {
      await nft.connect(alice).setApprovalForAll(market.target, true);
      await market.connect(alice).listItem(nft.target, 0, PRICE);
      expect((await market.listings(nft.target, 0)).price).to.equal(PRICE);
    });

    it("revert nếu giá bằng 0", async () => {
      await nft.connect(alice).approve(market.target, 0);
      await expect(market.connect(alice).listItem(nft.target, 0, 0))
        .to.be.revertedWithCustomError(market, "PriceZero");
    });

    it("revert nếu không phải chủ NFT", async () => {
      await nft.connect(alice).approve(market.target, 0);
      await expect(market.connect(bob).listItem(nft.target, 0, PRICE))
        .to.be.revertedWithCustomError(market, "NotOwner");
    });

    it("revert nếu chưa approve", async () => {
      await expect(market.connect(alice).listItem(nft.target, 0, PRICE))
        .to.be.revertedWithCustomError(market, "NotApproved");
    });

    it("revert nếu đã đăng bán rồi", async () => {
      await nft.connect(alice).approve(market.target, 0);
      await market.connect(alice).listItem(nft.target, 0, PRICE);
      await expect(market.connect(alice).listItem(nft.target, 0, PRICE))
        .to.be.revertedWithCustomError(market, "AlreadyListed");
    });

    it("chủ mới đăng lại sẽ ghi đè listing cũ", async () => {
      await nft.connect(alice).approve(market.target, 0);
      await market.connect(alice).listItem(nft.target, 0, PRICE);

      // alice chuyển NFT cho bob ngoài sàn, bob đăng lại với giá khác
      await nft.connect(alice).transferFrom(alice.address, bob.address, 0);
      await nft.connect(bob).approve(market.target, 0);
      await market.connect(bob).listItem(nft.target, 0, PRICE * 2n);

      const l = await market.listings(nft.target, 0);
      expect(l.seller).to.equal(bob.address);
      expect(l.price).to.equal(PRICE * 2n);
    });
  });

  describe("cancelListing", () => {
    beforeEach(async () => {
      await nft.connect(alice).approve(market.target, 0);
      await market.connect(alice).listItem(nft.target, 0, PRICE);
    });

    it("người bán hủy thành công và phát event", async () => {
      await expect(market.connect(alice).cancelListing(nft.target, 0))
        .to.emit(market, "ListingCancelled")
        .withArgs(alice.address, nft.target, 0);
      expect((await market.listings(nft.target, 0)).price).to.equal(0);
    });

    it("revert nếu không phải người bán", async () => {
      await expect(market.connect(bob).cancelListing(nft.target, 0))
        .to.be.revertedWithCustomError(market, "NotSeller");
    });

    it("revert nếu chưa có listing", async () => {
      await expect(market.connect(alice).cancelListing(nft.target, 5))
        .to.be.revertedWithCustomError(market, "NotListed");
    });
  });
});
