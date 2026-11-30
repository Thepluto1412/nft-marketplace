/**
 * Bộ sưu tập "Địa hình" — danh mục 35 tác phẩm cho seed và gallery.
 * Bộ sinh tranh nằm ở frontend/src/art/diaHinh.js (nguồn duy nhất, dùng chung với tab Mint).
 * Node ≥ 22 cho phép require() một module ESM nên script CommonJS này dùng lại được.
 */
const { DRAW, COLORS, rng } = require("../../frontend/src/art/diaHinh.js");

/**
 * Danh mục bộ sưu tập 35 tác phẩm:
 *   01–08  tám mô-típ gốc
 *   09–26  mười tám mô-típ mở rộng (scripts/art/motifs-2.js)
 *   27–35  chín biến thể "II" của các mô-típ mạnh nhất (seed khác → bố cục khác)
 * Giá và trạng thái niêm yết dùng cho seed local: 26 niêm yết, 9 giữ lại.
 */
const COLLECTION = [
  { slug: "vinh-da-voi", motif: "Vịnh đá vôi", region: "Quảng Ninh", seed: 1201, draw: DRAW.vinh,
    desc: "Tháp đá vôi vách dựng đứng đứng rời nhau, lớp xa nhạt dần vào sương; mặt nước kẻ bằng những nét cobalt đứt quãng.",
    price: "0.0005", list: true },
  { slug: "ruong-bac-thang", motif: "Ruộng bậc thang", region: "Mù Cang Chải", seed: 2402, draw: DRAW.ruong,
    desc: "Đường đồng mức lượn sóng xếp tầng như thửa ruộng mùa nước đổ; một thửa giữ lại màu trời.",
    price: "0.001", list: true },
  { slug: "cuu-long", motif: "Cửu Long", region: "Đồng bằng sông Cửu Long", seed: 3603, draw: DRAW.chau,
    desc: "Một dòng sông chia thành chín nhánh cong mềm, toả ra chín cửa biển — Cửu Long, chín con rồng.",
    price: "0.002", list: true },
  { slug: "mai-ngoi", motif: "Mái ngói", region: "Huế", seed: 4804, draw: DRAW.ngoi,
    desc: "Lớp ngói vảy cá so le phủ kín khung tranh; đúng một viên ngói đổi màu.",
    price: "0.003", list: true },
  { slug: "den-long", motif: "Đèn lồng", region: "Hội An", seed: 5005, draw: DRAW.den,
    desc: "Bảy chiếc đèn lồng treo ở những độ dài khác nhau trên một sợi dây võng; một chiếc được thắp.",
    price: "0.005", list: true },
  { slug: "trang-tren-song", motif: "Trăng trên sông", region: "Sông Hương", seed: 6206, draw: DRAW.trang,
    desc: "Trăng tròn trên nền trời mực, vệt sáng phản chiếu đứt quãng và hẹp dần trên mặt sông.",
    price: "0.01", list: true },
  { slug: "non-la", motif: "Nón lá", region: "Làng Chuông", seed: 7407, draw: DRAW.non,
    desc: "Nan nón toả ra từ một đỉnh, các vòng nón cắt ngang và một dải quai màu cobalt.",
    price: null, list: false },
  { slug: "pho-co", motif: "Phố cổ", region: "Hà Nội", seed: 8608, draw: DRAW.pho,
    desc: "Dãy mặt tiền nhà ống cao thấp nối nhau; trong cả dãy phố chỉ một ô cửa còn sáng đèn.",
    price: null, list: false },

  // 09–26: mô-típ mở rộng
  { slug: "thuyen-thung", motif: "Thuyền thúng", region: "Hội An", seed: 9109, draw: DRAW.thung,
    desc: "Những chiếc thúng tròn đan nan nằm rải rác trên mặt nước lặng, nhìn từ trên cao.",
    price: "0.0015", list: true },
  { slug: "cau-tre", motif: "Cầu tre", region: "Cồn Phụng", seed: 1010, draw: DRAW.cau,
    desc: "Giàn cọc tre chéo hình chữ X đỡ một mặt cầu võng nhẹ qua con rạch xanh.",
    price: "0.002", list: true },
  { slug: "cot-co", motif: "Cột cờ", region: "Hà Nội", seed: 1111, draw: DRAW.cotco,
    desc: "Ba tầng đế bậc thang và thân tháp tám cạnh, đứng trước một vầng mặt trời cobalt.",
    price: "0.004", list: true },
  { slug: "chua-mot-cot", motif: "Chùa Một Cột", region: "Hà Nội", seed: 1212, draw: DRAW.motcot,
    desc: "Gian chùa vuông mái cong đặt trên một cột đá duy nhất giữa hồ.",
    price: "0.006", list: true },
  { slug: "dam-sen", motif: "Đầm sen", region: "Đồng Tháp", seed: 1313, draw: DRAW.sen,
    desc: "Lá sen tròn phủ kín mặt đầm; giữa đám lá, một nụ sen vươn lên.",
    price: "0.0025", list: true },
  { slug: "dong-muoi", motif: "Đồng muối", region: "Hòn Khói", seed: 1414, draw: DRAW.muoi,
    desc: "Lưới ô ruộng muối và những đống muối nhọn; chỉ một ô còn đọng nước.",
    price: null, list: false },
  { slug: "vo-be", motif: "Vó bè", region: "Phá Tam Giang", seed: 1515, draw: DRAW.vo,
    desc: "Chòi nhỏ bên mép nước, hai cần tre cong kéo tấm lưới vó hạ sát mặt phá.",
    price: "0.003", list: true },
  { slug: "mua-phun", motif: "Mưa phùn", region: "Hà Nội", seed: 1616, draw: DRAW.mua,
    desc: "Mưa xiên đứt nét phủ lên dãy mái phố tối; một ô cửa vẫn sáng.",
    price: "0.0035", list: true },
  { slug: "rung-tram", motif: "Rừng tràm", region: "Trà Sư", seed: 1717, draw: DRAW.tram,
    desc: "Thân tràm mảnh đứng dày trên mặt nước, bóng in xuống thành những nét đứt.",
    price: "0.0045", list: true },
  { slug: "doi-che", motif: "Đồi chè", region: "Mộc Châu", seed: 1818, draw: DRAW.che,
    desc: "Những luống chè chạy vòng ôm trọn một quả đồi tròn dưới mặt trời nhỏ.",
    price: null, list: false },
  { slug: "doi-cat", motif: "Đồi cát", region: "Mũi Né", seed: 1919, draw: DRAW.cat,
    desc: "Các lớp cồn cát nối nhau dưới bầu trời cobalt, mỗi sống cát là một nét mực sắc.",
    price: "0.002", list: true },
  { slug: "pho-duong-tau", motif: "Phố đường tàu", region: "Hà Nội", seed: 2020, draw: DRAW.duongtau,
    desc: "Hai thanh ray hội tụ giữa hai dãy nhà sát nhau; ở cuối đường, ngọn đèn tàu.",
    price: "0.007", list: true },
  { slug: "tho-cam", motif: "Thổ cẩm", region: "Sa Pa", seed: 2121, draw: DRAW.thocam,
    desc: "Các dải hoa văn răng cưa dệt chồng lên nhau; một dải nhuộm màu cobalt.",
    price: null, list: false },
  { slug: "phao-hoa", motif: "Pháo hoa", region: "Hồ Gươm", seed: 2222, draw: DRAW.phao,
    desc: "Hai chùm pháo hoa nở trên nền trời đêm, bên dưới là bóng Tháp Rùa.",
    price: "0.008", list: true },
  { slug: "canh-dieu", motif: "Cánh diều", region: "Đồng quê Bắc Bộ", seed: 2323, draw: DRAW.dieu,
    desc: "Một cánh diều quả trám bay cao trên cánh đồng, đuôi diều lượn theo gió.",
    price: "0.0012", list: true },
  { slug: "binh-minh-bien", motif: "Bình minh biển", region: "Nha Trang", seed: 2424, draw: DRAW.binhminh,
    desc: "Nửa vầng mặt trời nhô khỏi chân trời, sóng biển kẻ thành những vạch ngang.",
    price: "0.005", list: true },
  { slug: "hang-dong", motif: "Hang động", region: "Phong Nha", seed: 2525, draw: DRAW.hang,
    desc: "Miệng hang mở lên trời, một cột sáng rọi xuống nền hang và bóng một cây nhỏ.",
    price: null, list: false },
  { slug: "trang-non", motif: "Trăng non trên sông", region: "Sông Hương", seed: 2626, draw: DRAW.trangnon,
    desc: "Trăng lưỡi liềm trên trời mực, vệt phản chiếu mảnh dần trên mặt sông.",
    price: "0.009", list: true },

  // 27–35: biến thể "II" — cùng thuật toán, seed khác
  { slug: "vinh-da-voi-ii", motif: "Vịnh đá vôi II", region: "Quảng Ninh", seed: 2727, draw: DRAW.vinh,
    desc: "Biến thể thứ hai của Vịnh đá vôi: các tháp đá đổi chỗ, mặt trời lệch về một phía.",
    price: "0.0008", list: true },
  { slug: "ruong-bac-thang-ii", motif: "Ruộng bậc thang II", region: "Hoàng Su Phì", seed: 2828, draw: DRAW.ruong,
    desc: "Biến thể thứ hai của Ruộng bậc thang: sườn đồi dốc hơn, thửa nước nằm ở tầng khác.",
    price: "0.0018", list: true },
  { slug: "cuu-long-ii", motif: "Cửu Long II", region: "Đồng bằng sông Cửu Long", seed: 2929, draw: DRAW.chau,
    desc: "Biến thể thứ hai của Cửu Long: bờ biển lùi vào, các nhánh sông tách sớm hơn.",
    price: null, list: false },
  { slug: "mai-ngoi-ii", motif: "Mái ngói II", region: "Hội An", seed: 3030, draw: DRAW.ngoi,
    desc: "Biến thể thứ hai của Mái ngói: viên ngói đổi màu nằm ở hàng khác.",
    price: "0.0028", list: true },
  { slug: "den-long-ii", motif: "Đèn lồng II", region: "Hội An", seed: 3131, draw: DRAW.den,
    desc: "Biến thể thứ hai của Đèn lồng: dây võng sâu hơn, chiếc đèn được thắp ở vị trí khác.",
    price: "0.0055", list: true },
  { slug: "pho-co-ii", motif: "Phố cổ II", region: "Hà Nội", seed: 3232, draw: DRAW.pho,
    desc: "Biến thể thứ hai của Phố cổ: dãy nhà cao thấp khác, ô cửa sáng ở tầng khác.",
    price: "0.0065", list: true },
  { slug: "doi-cat-ii", motif: "Đồi cát II", region: "Mũi Né", seed: 3333, draw: DRAW.cat,
    desc: "Biến thể thứ hai của Đồi cát: sống cát dời chỗ theo gió.",
    price: null, list: false },
  { slug: "phao-hoa-ii", motif: "Pháo hoa II", region: "Hồ Gươm", seed: 3434, draw: DRAW.phao,
    desc: "Biến thể thứ hai của Pháo hoa: hai chùm pháo nở ở độ cao khác.",
    price: "0.012", list: true },
  { slug: "thuyen-thung-ii", motif: "Thuyền thúng II", region: "Cửa Đại", seed: 3535, draw: DRAW.thung,
    desc: "Biến thể thứ hai của Thuyền thúng: các thúng trôi dạt thành một nhóm khác.",
    price: null, list: false },
];

function svgFor(index) {
  const item = COLLECTION[index];
  return item.draw(item.seed);
}

function metadataFor(index) {
  const item = COLLECTION[index];
  const svg = svgFor(index);
  return {
    name: `Địa hình ${String(index + 1).padStart(2, "0")}: ${item.motif}`,
    description: item.desc,
    image: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`,
    attributes: [
      { trait_type: "Bộ sưu tập", value: "Địa hình" },
      { trait_type: "Mô-típ", value: item.motif },
      { trait_type: "Vùng cảm hứng", value: item.region },
      { trait_type: "Hạt giống", value: String(item.seed) },
      { trait_type: "Định dạng", value: "SVG nhúng on-chain" },
    ],
  };
}

function tokenUriFor(index) {
  const json = JSON.stringify(metadataFor(index));
  return `data:application/json;base64,${Buffer.from(json).toString("base64")}`;
}

module.exports = { COLLECTION, COLORS, svgFor, metadataFor, tokenUriFor, rng };
