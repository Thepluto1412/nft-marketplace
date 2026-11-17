const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("Marketplace - buy, fees & withdraw", function () {
  let nft, market, owner, alice, bob;
  const PRICE = ethers.parseEther("1");
  const FEE = (PRICE * 250n) / 10000n; // 2.5%

  beforeEach(async () => {
    [owner, alice, bob] = await ethers.getSigners();
    nft = await (await ethers.getContractFactory("MyNFT")).deploy();
    market = await (await ethers.getContractFactory("Marketplace")).deploy();

    await nft.mint(alice.address, "ipfs://a"); // tokenId 0 của alice
    await nft.connect(alice).approve(market.target, 0);
    await market.connect(alice).listItem(nft.target, 0, PRICE);
  });

  describe("buyItem", () => {
    it("mua thành công: chuyển NFT, xóa listing, ghi sổ tiền và phí", async () => {
      await expect(market.connect(bob).buyItem(nft.target, 0, { value: PRICE }))
        .to.emit(market, "ItemSold")
        .withArgs(bob.address, nft.target, 0, alice.address, PRICE);

      expect(await nft.ownerOf(0)).to.equal(bob.address);
      expect((await market.listings(nft.target, 0)).price).to.equal(0);
      expect(await market.proceeds(alice.address)).to.equal(PRICE - FEE);
      expect(await market.accumulatedFees()).to.equal(FEE);
    });

    it("revert nếu trả thiếu tiền", async () => {
      await expect(market.connect(bob).buyItem(nft.target, 0, { value: PRICE - 1n }))
        .to.be.revertedWithCustomError(market, "WrongPayment");
    });

    it("revert nếu trả thừa tiền", async () => {
      await expect(market.connect(bob).buyItem(nft.target, 0, { value: PRICE + 1n }))
        .to.be.revertedWithCustomError(market, "WrongPayment");
    });

    it("revert nếu NFT chưa được đăng bán", async () => {
      await expect(market.connect(bob).buyItem(nft.target, 99, { value: PRICE }))
        .to.be.revertedWithCustomError(market, "NotListed");
    });

    it("revert nếu listing cũ (NFT đã chuyển đi ngoài sàn)", async () => {
      await nft.connect(alice).transferFrom(alice.address, owner.address, 0);
      await expect(market.connect(bob).buyItem(nft.target, 0, { value: PRICE }))
        .to.be.revertedWithCustomError(market, "StaleListing");
    });

    it("revert nếu người bán tự mua NFT của mình", async () => {
      await expect(market.connect(alice).buyItem(nft.target, 0, { value: PRICE }))
        .to.be.revertedWithCustomError(market, "CannotBuyOwnItem");
    });
  });

  describe("withdrawProceeds", () => {
    beforeEach(async () => {
      await market.connect(bob).buyItem(nft.target, 0, { value: PRICE });
    });

    it("người bán rút đúng số tiền và sổ về 0", async () => {
      const amount = PRICE - FEE;
      await expect(market.connect(alice).withdrawProceeds())
        .to.changeEtherBalances([alice, market], [amount, -amount]);
      expect(await market.proceeds(alice.address)).to.equal(0);
    });

    it("revert nếu không có tiền để rút", async () => {
      await expect(market.connect(bob).withdrawProceeds())
        .to.be.revertedWithCustomError(market, "NoProceeds");
    });
  });

  describe("withdrawFees", () => {
    it("owner rút đúng số phí", async () => {
      await market.connect(bob).buyItem(nft.target, 0, { value: PRICE });
      await expect(market.withdrawFees())
        .to.changeEtherBalances([owner, market], [FEE, -FEE]);
      expect(await market.accumulatedFees()).to.equal(0);
    });

    it("revert nếu không phải owner", async () => {
      await market.connect(bob).buyItem(nft.target, 0, { value: PRICE });
      await expect(market.connect(bob).withdrawFees())
        .to.be.revertedWithCustomError(market, "OwnableUnauthorizedAccount")
        .withArgs(bob.address);
    });

    it("revert nếu chưa có phí", async () => {
      await expect(market.withdrawFees())
        .to.be.revertedWithCustomError(market, "NoFees");
    });
  });

  describe("setFee", () => {
    it("owner đổi phí và phí mới được áp dụng", async () => {
      await expect(market.setFee(500)).to.emit(market, "FeeUpdated").withArgs(500);
      await market.connect(bob).buyItem(nft.target, 0, { value: PRICE });
      expect(await market.accumulatedFees()).to.equal((PRICE * 500n) / 10000n);
    });

    it("revert nếu phí vượt trần 10%", async () => {
      await expect(market.setFee(1001))
        .to.be.revertedWithCustomError(market, "FeeTooHigh");
    });

    it("revert nếu không phải owner", async () => {
      await expect(market.connect(bob).setFee(100))
        .to.be.revertedWithCustomError(market, "OwnableUnauthorizedAccount")
        .withArgs(bob.address);
    });
  });
});
