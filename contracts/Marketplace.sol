// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC721/IERC721.sol";

contract Marketplace {
    struct Listing {
        address seller;
        uint256 price;
    }

    // nft address => tokenId => listing
    mapping(address => mapping(uint256 => Listing)) public listings;

    event ItemListed(address indexed seller, address indexed nft, uint256 indexed tokenId, uint256 price);
    event ListingCancelled(address indexed seller, address indexed nft, uint256 indexed tokenId);

    error PriceZero();
    error NotOwner();
    error NotApproved();
    error AlreadyListed();
    error NotListed();
    error NotSeller();

    function listItem(address nft, uint256 tokenId, uint256 price) external {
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
}
