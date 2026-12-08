// ABI rút gọn (cú pháp human-readable của ethers v6), chỉ gồm những gì backend cần đọc.
// Đối chiếu với contracts/MyNFT.sol và contracts/Marketplace.sol; nếu contract đổi
// tên hay tham số của event thì phải sửa ở đây và trong schema.sql.

const MY_NFT_ABI = [
  // MyNFT.sol
  'event NFTMinted(address indexed to, uint256 indexed tokenId, string tokenURI)',
  // ERC-721 (OpenZeppelin): phát khi mint, khi bán qua sàn và khi chuyển trực tiếp
  'event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)',
  'function ownerOf(uint256 tokenId) view returns (address)',
  'function tokenURI(uint256 tokenId) view returns (string)',
];

const MARKETPLACE_ABI = [
  'event ItemListed(address indexed seller, address indexed nft, uint256 indexed tokenId, uint256 price)',
  'event ListingCancelled(address indexed seller, address indexed nft, uint256 indexed tokenId)',
  'event ItemSold(address indexed buyer, address indexed nft, uint256 indexed tokenId, address seller, uint256 price)',
  'event FeeUpdated(uint256 newFeeBps)',
  'event ProceedsWithdrawn(address indexed seller, uint256 amount)',
  'event FeesWithdrawn(address indexed to, uint256 amount)',
  // Pausable (OpenZeppelin v5)
  'event Paused(address account)',
  'event Unpaused(address account)',
  'function listings(address nft, uint256 tokenId) view returns (address seller, uint256 price)',
  'function feeBps() view returns (uint256)',
  'function accumulatedFees() view returns (uint256)',
  'function paused() view returns (bool)',
  // Ownable (OpenZeppelin v5)
  'function owner() view returns (address)',
];

module.exports = { MY_NFT_ABI, MARKETPLACE_ABI };
