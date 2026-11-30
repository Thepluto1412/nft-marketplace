/**
 * Bộ sưu tập "Địa hình" — danh mục 35 tác phẩm cho seed và gallery.
 * Bộ sinh tranh nằm ở frontend/src/art/diaHinh.js (nguồn duy nhất, dùng chung với tab Mint).
 * Node ≥ 22 cho phép require() một module ESM nên script CommonJS này dùng lại được.
 */
const { DRAW, COLORS, rng } = require("../../frontend/src/art/diaHinh.js");

/**
 * Danh mục bộ sưu tập 35 tác phẩm:
 *   01–08  tám mô-típ gốc
 *   09–25  mười bảy mô-típ mở rộng
 *   26–35  mười mô-típ thay cho các biến thể trùng lặp trước đây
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

  // 09–25: mô-típ mở rộng; 26–35: mô-típ mới thay cho biến thể trùng lặp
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
  { slug: "mat-trong-dong", motif: "Mặt trống đồng", region: "Đông Sơn", seed: 2626, draw: DRAW.trongdong,
    desc: "Mặt trống đồng nhìn thẳng: ngôi sao nhiều cánh ở tâm, các vành đồng tâm và đàn chim bay quanh vòng ngoài.",
    price: "0.009", list: true },
  { slug: "canh-co", motif: "Cánh cò", region: "Đồng bằng Bắc Bộ", seed: 2727, draw: DRAW.canhco,
    desc: "Đàn cò trắng bay chéo lên trời xanh, phía dưới là dải đất tối của cánh đồng.",
    price: "0.0008", list: true },
  { slug: "gieng-lang", motif: "Giếng làng", region: "Đường Lâm", seed: 2828, draw: DRAW.gieng,
    desc: "Miệng giếng nhìn từ trên xuống: hai vòng gạch xếp nan quạt bao quanh lòng nước.",
    price: "0.0018", list: true },
  { slug: "song-cua-go", motif: "Song cửa gỗ", region: "Hội An", seed: 2929, draw: DRAW.songcua,
    desc: "Lưới song cửa gỗ phủ kín khung tranh; qua một ô cửa, ánh sáng bên ngoài lọt vào.",
    price: null, list: false },
  { slug: "bac-da-len-chua", motif: "Bậc đá lên chùa", region: "Yên Tử", seed: 3030, draw: DRAW.bacda,
    desc: "Những bậc đá leo chéo lên nền trời tối, trên đỉnh là mái chùa nhỏ.",
    price: "0.0028", list: true },
  { slug: "canh-dao", motif: "Cành đào", region: "Nhật Tân", seed: 3131, draw: DRAW.canhdao,
    desc: "Một cành đào khô uốn chéo khung tranh, hoa điểm xuyết trên các đầu nhánh.",
    price: "0.0055", list: true },
  { slug: "cho-noi", motif: "Chợ nổi", region: "Cái Răng", seed: 3232, draw: DRAW.chonoi,
    desc: "Ghe xuồng xếp thành nhiều hàng trên sông, cây bẹo dựng đứng treo hàng để rao bán.",
    price: "0.0065", list: true },
  { slug: "nha-rong", motif: "Nhà rông", region: "Kon Tum", seed: 3333, draw: DRAW.nharong,
    desc: "Mái nhà rông hình lưỡi rìu vươn cao gần chạm mép khung, đặt trên hàng cột sàn.",
    price: null, list: false },
  { slug: "banh-chung", motif: "Bánh chưng", region: "Tết Nguyên đán", seed: 3434, draw: DRAW.banhchung,
    desc: "Chín chiếc bánh chưng buộc lạt xếp thành lưới; một chiếc đã bóc lá để lộ nhân.",
    price: "0.012", list: true },
  { slug: "den-cau-muc", motif: "Đèn câu mực", region: "Lý Sơn", seed: 3535, draw: DRAW.dencau,
    desc: "Biển đêm, hàng đèn thuyền câu mực sáng trên đường chân trời, bóng đèn đổ dọc xuống mặt nước.",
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
    name: item.motif,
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
