const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("Marketplace - pause & security", function () {
  let nft, market, owner, alice, bob;
  const PRICE = ethers.parseEther("1");
  const FEE = (PRICE * 250n) / 10000n;

  beforeEach(async () => {
    [owner, alice, bob] = await ethers.getSigners();
    nft = await (await ethers.getContractFactory("MyNFT")).deploy();
    market = await (await ethers.getContractFactory("Marketplace")).deploy();
    await nft.mint(alice.address, "ipfs://a"); // tokenId 0 của alice
  });

  describe("pause", () => {
    it("owner pause và phát event Paused", async () => {
      await expect(market.pause()).to.emit(market, "Paused").withArgs(owner.address);
      expect(await market.paused()).to.equal(true);
    });

    it("revert nếu không phải owner pause", async () => {
      await expect(market.connect(bob).pause())
        .to.be.revertedWithCustomError(market, "OwnableUnauthorizedAccount")
        .withArgs(bob.address);
    });

    it("listItem bị chặn khi đang pause", async () => {
      await nft.connect(alice).approve(market.target, 0);
      await market.pause();
      await expect(market.connect(alice).listItem(nft.target, 0, PRICE))
        .to.be.revertedWithCustomError(market, "EnforcedPause");
    });

    it("buyItem bị chặn khi đang pause", async () => {
      await nft.connect(alice).approve(market.target, 0);
      await market.connect(alice).listItem(nft.target, 0, PRICE);
      await market.pause();
      await expect(market.connect(bob).buyItem(nft.target, 0, { value: PRICE }))
        .to.be.revertedWithCustomError(market, "EnforcedPause");
    });

    it("cancelListing vẫn hoạt động khi đang pause", async () => {
      await nft.connect(alice).approve(market.target, 0);
      await market.connect(alice).listItem(nft.target, 0, PRICE);
      await market.pause();
      await market.connect(alice).cancelListing(nft.target, 0);
      expect((await market.listings(nft.target, 0)).price).to.equal(0);
    });

    it("withdrawProceeds vẫn hoạt động khi đang pause", async () => {
      await nft.connect(alice).approve(market.target, 0);
      await market.connect(alice).listItem(nft.target, 0, PRICE);
      await market.connect(bob).buyItem(nft.target, 0, { value: PRICE });
      await market.pause();
      await expect(market.connect(alice).withdrawProceeds())
        .to.changeEtherBalance(alice, PRICE - FEE);
    });

    it("unpause khôi phục việc mua bán", async () => {
      await nft.connect(alice).approve(market.target, 0);
      await market.connect(alice).listItem(nft.target, 0, PRICE);
      await market.pause();
      await market.unpause();
      await market.connect(bob).buyItem(nft.target, 0, { value: PRICE });
      expect(await nft.ownerOf(0)).to.equal(bob.address);
    });

    it("revert nếu unpause khi chưa pause", async () => {
      await expect(market.unpause())
        .to.be.revertedWithCustomError(market, "ExpectedPause");
    });
  });

  describe("reentrancy & pull-payment", () => {
    it("người bán độc hại không rút lặp được (TransferFailed, sổ vẫn nguyên)", async () => {
      const seller = await (await ethers.getContractFactory("ReentrantSeller")).deploy(market.target);
      await nft.connect(alice).transferFrom(alice.address, seller.target, 0);
      await seller.list(nft.target, 0, PRICE);
      await market.connect(bob).buyItem(nft.target, 0, { value: PRICE });

      await expect(seller.withdraw())
        .to.be.revertedWithCustomError(market, "TransferFailed");
      expect(await market.proceeds(seller.target)).to.equal(PRICE - FEE);
    });

    it("ví bán từ chối nhận ETH không chặn được giao dịch mua", async () => {
      const seller = await (await ethers.getContractFactory("RejectingSeller")).deploy(market.target);
      await nft.connect(alice).transferFrom(alice.address, seller.target, 0);
      await seller.list(nft.target, 0, PRICE);

      // người mua vẫn mua thành công
      await market.connect(bob).buyItem(nft.target, 0, { value: PRICE });
      expect(await nft.ownerOf(0)).to.equal(bob.address);
      expect(await market.proceeds(seller.target)).to.equal(PRICE - FEE);

      // chỉ riêng việc rút của ví đó bị lỗi
      await expect(seller.withdraw())
        .to.be.revertedWithCustomError(market, "TransferFailed");
    });

    it("người mua độc hại không mua lồng được, toàn bộ giao dịch bị revert", async () => {
      const buyer = await (await ethers.getContractFactory("ReentrantBuyer")).deploy(market.target);
      await nft.connect(alice).approve(market.target, 0);
      await market.connect(alice).listItem(nft.target, 0, PRICE);

      await expect(buyer.buy(nft.target, 0, { value: PRICE }))
        .to.be.revertedWithCustomError(market, "ReentrancyGuardReentrantCall");

      // trạng thái không đổi
      expect(await nft.ownerOf(0)).to.equal(alice.address);
      expect((await market.listings(nft.target, 0)).price).to.equal(PRICE);
    });
  });
});
