/**
 * Kịch bản khởi tạo dữ liệu mẫu (Seed Script) cho Bàn Giao Dịch NFT Marketplace
 * 
 * Tạo 8 NFT với metadata tự chứa (compact SVG Base64 data-URI < 2KB).
 * Bảng màu: Bone (#E7E3D8), Graphite (#14181D), Cobalt (#6E8BFF), Gray (#B8B5AB).
 * Niêm yết 6 tác phẩm (token 0–5) với giá từ 0.0005 ETH đến 0.01 ETH.
 * Giữ 2 tác phẩm (token 6–7) chưa niêm yết trong ví người tạo.
 * 
 * Chạy trên localhost:
 *   npx hardhat run scripts/seed.js --network localhost
 * 
 * Lưu ý: KHÔNG chạy trên Sepolia trong các phiên tự động.
 */

const { ethers, network } = require("hardhat");
const fs = require("fs");
const path = require("path");

// Bảng màu chuẩn Bone / Graphite / Cobalt / Xám
const COLORS = {
  bone: "#E7E3D8",
  graphite: "#14181D",
  cobalt: "#6E8BFF",
  gray: "#B8B5AB"
};

// Hàm tạo SVG nhỏ gọn phẳng (< 1.2 KB)
function createSvg(patternIndex) {
  let inner = "";
  switch (patternIndex) {
    case 0: // Vòng cung đối xứng (Arcs)
      inner = `
        <rect x="24" y="24" width="152" height="152" fill="${COLORS.gray}" opacity="0.35"/>
        <circle cx="100" cy="100" r="70" fill="${COLORS.graphite}"/>
        <circle cx="100" cy="100" r="40" fill="${COLORS.cobalt}"/>
        <path d="M 24 100 A 76 76 0 0 1 176 100 Z" fill="${COLORS.bone}"/>
        <circle cx="100" cy="100" r="16" fill="${COLORS.bone}" stroke="${COLORS.graphite}" stroke-width="3"/>
        <line x1="24" y1="176" x2="176" y2="24" stroke="${COLORS.graphite}" stroke-width="2"/>
      `;
      break;
    case 1: // Ô lưới cấu trúc (Grid)
      inner = `
        <rect x="24" y="24" width="70" height="70" fill="${COLORS.cobalt}"/>
        <rect x="94" y="24" width="82" height="70" fill="${COLORS.gray}"/>
        <rect x="24" y="94" width="70" height="82" fill="${COLORS.gray}" opacity="0.5"/>
        <rect x="94" y="94" width="82" height="82" fill="${COLORS.graphite}"/>
        <line x1="24" y1="94" x2="176" y2="94" stroke="${COLORS.graphite}" stroke-width="3"/>
        <line x1="94" y1="24" x2="94" y2="176" stroke="${COLORS.graphite}" stroke-width="3"/>
      `;
      break;
    case 2: // Khối chồng hình học (Blocks)
      inner = `
        <rect x="32" y="32" width="136" height="136" fill="${COLORS.gray}" opacity="0.3"/>
        <rect x="42" y="48" width="80" height="80" fill="${COLORS.graphite}"/>
        <rect x="68" y="38" width="56" height="104" fill="${COLORS.cobalt}"/>
        <circle cx="138" cy="138" r="26" fill="${COLORS.bone}" stroke="${COLORS.graphite}" stroke-width="2.5"/>
        <rect x="26" y="156" width="148" height="6" fill="${COLORS.graphite}"/>
      `;
      break;
    case 3: // Đường chéo nhịp điệu (Diagonals)
      inner = `
        <rect x="24" y="24" width="152" height="152" fill="${COLORS.gray}" opacity="0.25"/>
        <polygon points="24,24 176,24 24,176" fill="${COLORS.graphite}"/>
        <polygon points="68,24 176,132 176,24" fill="${COLORS.cobalt}"/>
        <circle cx="100" cy="100" r="30" fill="${COLORS.bone}" stroke="${COLORS.graphite}" stroke-width="3"/>
        <line x1="24" y1="24" x2="176" y2="176" stroke="${COLORS.bone}" stroke-width="2"/>
      `;
      break;
    case 4: // Vòng cung kép
      inner = `
        <circle cx="60" cy="100" r="50" fill="${COLORS.cobalt}"/>
        <circle cx="140" cy="100" r="50" fill="${COLORS.graphite}"/>
        <circle cx="100" cy="100" r="25" fill="${COLORS.bone}"/>
        <line x1="24" y1="100" x2="176" y2="100" stroke="${COLORS.graphite}" stroke-width="2"/>
      `;
      break;
    case 5: // Tháp cấu trúc
      inner = `
        <rect x="40" y="80" width="35" height="96" fill="${COLORS.graphite}"/>
        <rect x="80" y="45" width="40" height="131" fill="${COLORS.cobalt}"/>
        <rect x="125" y="100" width="45" height="76" fill="${COLORS.gray}"/>
        <circle cx="100" cy="25" r="10" fill="${COLORS.graphite}"/>
      `;
      break;
    case 6: // Điểm cân bằng
      inner = `
        <polygon points="100,40 50,140 150,140" fill="none" stroke="${COLORS.graphite}" stroke-width="3"/>
        <circle cx="100" cy="100" r="25" fill="${COLORS.cobalt}"/>
        <line x1="30" y1="155" x2="170" y2="155" stroke="${COLORS.graphite}" stroke-width="4"/>
      `;
      break;
    case 7: // Khúc xạ lăng kính
    default:
      inner = `
        <polygon points="100,30 170,160 30,160" fill="none" stroke="${COLORS.graphite}" stroke-width="3"/>
        <line x1="30" y1="90" x2="100" y2="110" stroke="${COLORS.graphite}" stroke-width="2"/>
        <line x1="100" y1="110" x2="175" y2="80" stroke="${COLORS.cobalt}" stroke-width="3"/>
        <line x1="100" y1="115" x2="175" y2="110" stroke="${COLORS.gray}" stroke-width="2"/>
        <circle cx="100" cy="110" r="10" fill="${COLORS.cobalt}"/>
      `;
      break;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="100%" height="100%"><rect width="200" height="200" fill="${COLORS.bone}"/>${inner.trim()}<rect x="24" y="24" width="152" height="152" fill="none" stroke="${COLORS.graphite}" stroke-width="1.5"/></svg>`.replace(/\s+/g, " ").trim();
  return svg;
}

function createMetadataUri(index, name, desc, style) {
  const svg = createSvg(index);
  const svgBase64 = Buffer.from(svg).toString("base64");
  const imageUri = `data:image/svg+xml;base64,${svgBase64}`;

  const metadata = {
    name,
    description: desc,
    image: imageUri,
    attributes: [
      { trait_type: "Trường phái", value: "Hình học phẳng số" },
      { trait_type: "Bố cục", value: style },
      { trait_type: "Bảng màu", value: "Bone & Cobalt" },
      { trait_type: "Định dạng", value: "Vector SVG Nhúng On-chain" }
    ]
  };

  const jsonString = JSON.stringify(metadata);
  const jsonBase64 = Buffer.from(jsonString).toString("base64");
  return `data:application/json;base64,${jsonBase64}`;
}

const SEED_CATALOGUE = [
  {
    name: "Tác phẩm số 01: Vòng cung đối xứng",
    desc: "Cấu trúc vòng cung đồng tâm lấy cảm hứng từ chuyển động cơ học số.",
    style: "Vòng cung",
    price: "0.0005",
    shouldList: true
  },
  {
    name: "Tác phẩm số 02: Ô lưới cấu trúc",
    desc: "Nghiên cứu nhịp điệu không gian tối giản với ma trận lưới ô vuông đối xứng.",
    style: "Ô lưới",
    price: "0.001",
    shouldList: true
  },
  {
    name: "Tác phẩm số 03: Khối chồng hình học",
    desc: "Giao thoa giữa mảng hình chữ nhật màu mực carbon và sắc xanh cobalt.",
    style: "Khối chồng",
    price: "0.002",
    shouldList: true
  },
  {
    name: "Tác phẩm số 04: Đường chéo nhịp điệu",
    desc: "Các đường dốc song song tạo lực kéo thị giác, kết hợp điểm dừng hình tròn đối trọng.",
    style: "Đường chéo",
    price: "0.003",
    shouldList: true
  },
  {
    name: "Tác phẩm số 05: Vòng cung kép",
    desc: "Giao thoa giữa hai trường không gian hình cầu trên trục nằm ngang.",
    style: "Vòng cung kép",
    price: "0.005",
    shouldList: true
  },
  {
    name: "Tác phẩm số 06: Tháp cấu trúc",
    desc: "Khối tháp kiến trúc vươn thẳng thử nghiệm độ tương phản giữa hình đặc và nét rỗng.",
    style: "Tháp cấu trúc",
    price: "0.01",
    shouldList: true
  },
  {
    name: "Tác phẩm số 07: Điểm cân bằng",
    desc: "Tam giác và khối cầu đặt trên trục cân bằng, biểu hiện trạng thái hài hòa động học.",
    style: "Điểm cân bằng",
    price: null,
    shouldList: false
  },
  {
    name: "Tác phẩm số 08: Khúc xạ lăng kính",
    desc: "Lăng kính đa giác phân tách chùm tia thành hai dải sắc độ đối lập trên bề mặt giấy bone.",
    style: "Khúc xạ",
    price: null,
    shouldList: false
  }
];

async function main() {
  console.log("============================================================");
  console.log("   ATELIER D'ART — KHỞI TẠO DỮ LIỆU BÀN GIAO DỊCH (SEED)    ");
  console.log("============================================================\n");

  const deploymentPath = path.join(__dirname, "..", "deployments", `${network.name}.json`);
  if (!fs.existsSync(deploymentPath)) {
    throw new Error(`Không tìm thấy file triển khai tại: ${deploymentPath}.`);
  }

  const dep = JSON.parse(fs.readFileSync(deploymentPath, "utf8"));
  const [signer] = await ethers.getSigners();
  const nft = await ethers.getContractAt("MyNFT", dep.MyNFT);
  const market = await ethers.getContractAt("Marketplace", dep.Marketplace);

  console.log(`Mạng kết nối : ${network.name}`);
  console.log(`Tài khoản ký : ${signer.address}`);
  console.log(`Hợp đồng NFT : ${nft.target}`);
  console.log(`Hợp đồng Sàn : ${market.target}\n`);

  for (let i = 0; i < SEED_CATALOGUE.length; i++) {
    const item = SEED_CATALOGUE[i];
    console.log(`[${i + 1}/8] Đang xử lý: ${item.name}`);

    const metadataUri = createMetadataUri(i, item.name, item.desc, item.style);
    
    // 1. Mint NFT
    const mintTx = await nft.mint(signer.address, metadataUri);
    const receipt = await mintTx.wait();
    
    const mintedEvent = receipt.logs
      .map(log => {
        try { return nft.interface.parseLog(log); } catch { return null; }
      })
      .find(e => e && e.name === "NFTMinted");

    const tokenId = mintedEvent ? mintedEvent.args.tokenId : BigInt(i);
    console.log(`  ✓ Đã đúc NFT #${tokenId}`);

    // 2. Niêm yết nếu được chỉ định
    if (item.shouldList && item.price) {
      const priceWei = ethers.parseEther(item.price);
      const approveTx = await nft.approve(market.target, tokenId);
      await approveTx.wait();

      const listTx = await market.listItem(nft.target, tokenId, priceWei);
      await listTx.wait();
      console.log(`  ✓ Đã niêm yết với giá ${item.price} ETH`);
    } else {
      console.log(`  - Giữ lại chưa niêm yết trong ví.`);
    }
  }

  console.log("\nHoàn tất khởi tạo dữ liệu mẫu thành công.");
}

main().catch(err => {
  console.error("Lỗi khởi tạo dữ liệu:", err);
  process.exitCode = 1;
});
