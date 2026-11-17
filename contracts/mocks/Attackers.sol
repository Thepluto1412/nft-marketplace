// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import "../Marketplace.sol";

/// Người bán độc hại: khi nhận ETH thì cố gọi lại withdrawProceeds.
contract ReentrantSeller {
    Marketplace public market;

    constructor(Marketplace _market) {
        market = _market;
    }

    function list(IERC721 nft, uint256 tokenId, uint256 price) external {
        nft.approve(address(market), tokenId);
        market.listItem(address(nft), tokenId, price);
    }

    function withdraw() external {
        market.withdrawProceeds();
    }

    receive() external payable {
        market.withdrawProceeds(); // reentrancy
    }
}

/// Người bán không nhận được ETH (không có receive/fallback).
contract RejectingSeller {
    Marketplace public market;

    constructor(Marketplace _market) {
        market = _market;
    }

    function list(IERC721 nft, uint256 tokenId, uint256 price) external {
        nft.approve(address(market), tokenId);
        market.listItem(address(nft), tokenId, price);
    }

    function withdraw() external {
        market.withdrawProceeds();
    }
}

/// Người mua độc hại: khi nhận NFT thì cố mua tiếp trong cùng giao dịch.
contract ReentrantBuyer is IERC721Receiver {
    Marketplace public market;

    constructor(Marketplace _market) {
        market = _market;
    }

    function buy(address nft, uint256 tokenId) external payable {
        market.buyItem{value: msg.value}(nft, tokenId);
    }

    function onERC721Received(address, address, uint256 tokenId, bytes calldata)
        external
        returns (bytes4)
    {
        market.buyItem(msg.sender, tokenId); // reentrancy
        return IERC721Receiver.onERC721Received.selector;
    }
}
