// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";

contract Marketplace is Ownable, ReentrancyGuard, Pausable {
    struct Listing {
        address seller;
        uint256 price;
    }

    uint256 public constant MAX_FEE_BPS = 1000; // 10%
    uint256 public feeBps = 250;                // 2.5%
    uint256 public accumulatedFees;

    // nft address => tokenId => listing
    mapping(address => mapping(uint256 => Listing)) public listings;
    // tiền người bán chờ rút
    mapping(address => uint256) public proceeds;

    event ItemListed(address indexed seller, address indexed nft, uint256 indexed tokenId, uint256 price);
    event ListingCancelled(address indexed seller, address indexed nft, uint256 indexed tokenId);
    event ItemSold(address indexed buyer, address indexed nft, uint256 indexed tokenId, address seller, uint256 price);
    event FeeUpdated(uint256 newFeeBps);
    event ProceedsWithdrawn(address indexed seller, uint256 amount);
    event FeesWithdrawn(address indexed to, uint256 amount);

    error PriceZero();
    error NotOwner();
    error NotApproved();
    error AlreadyListed();
    error NotListed();
    error NotSeller();
    error WrongPayment();
    error StaleListing();
    error CannotBuyOwnItem();
    error NoProceeds();
    error NoFees();
    error FeeTooHigh();
    error TransferFailed();

    constructor() Ownable(msg.sender) {}

    function listItem(address nft, uint256 tokenId, uint256 price) external whenNotPaused {
        if (price == 0) revert PriceZero();

        IERC721 token = IERC721(nft);
        if (token.ownerOf(tokenId) != msg.sender) revert NotOwner();
        if (
            token.getApproved(tokenId) != address(this) &&
            !token.isApprovedForAll(msg.sender, address(this))
        ) revert NotApproved();

        Listing memory existing = listings[nft][tokenId];
        if (existing.price != 0 && existing.seller == msg.sender) revert AlreadyListed();

        listings[nft][tokenId] = Listing(msg.sender, price);
        emit ItemListed(msg.sender, nft, tokenId, price);
    }

    function cancelListing(address nft, uint256 tokenId) external {
        Listing memory listing = listings[nft][tokenId];
        if (listing.price == 0) revert NotListed();
        if (listing.seller != msg.sender) revert NotSeller();

        delete listings[nft][tokenId];
        emit ListingCancelled(msg.sender, nft, tokenId);
    }

    function buyItem(address nft, uint256 tokenId) external payable nonReentrant whenNotPaused {
        Listing memory listing = listings[nft][tokenId];
        if (listing.price == 0) revert NotListed();
        if (msg.value != listing.price) revert WrongPayment();
        if (msg.sender == listing.seller) revert CannotBuyOwnItem();

        IERC721 token = IERC721(nft);
        if (token.ownerOf(tokenId) != listing.seller) revert StaleListing();

        // Effects: cập nhật trạng thái trước
        delete listings[nft][tokenId];
        uint256 fee = (listing.price * feeBps) / 10_000;
        accumulatedFees += fee;
        proceeds[listing.seller] += listing.price - fee;

        // Interactions: chuyển NFT sau cùng
        token.safeTransferFrom(listing.seller, msg.sender, tokenId);

        emit ItemSold(msg.sender, nft, tokenId, listing.seller, listing.price);
    }

    function withdrawProceeds() external nonReentrant {
        uint256 amount = proceeds[msg.sender];
        if (amount == 0) revert NoProceeds();

        proceeds[msg.sender] = 0;
        (bool ok, ) = payable(msg.sender).call{value: amount}("");
        if (!ok) revert TransferFailed();

        emit ProceedsWithdrawn(msg.sender, amount);
    }

    function withdrawFees() external onlyOwner nonReentrant {
        uint256 amount = accumulatedFees;
        if (amount == 0) revert NoFees();

        accumulatedFees = 0;
        (bool ok, ) = payable(owner()).call{value: amount}("");
        if (!ok) revert TransferFailed();

        emit FeesWithdrawn(owner(), amount);
    }

    function setFee(uint256 newFeeBps) external onlyOwner {
        if (newFeeBps > MAX_FEE_BPS) revert FeeTooHigh();
        feeBps = newFeeBps;
        emit FeeUpdated(newFeeBps);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }
}
