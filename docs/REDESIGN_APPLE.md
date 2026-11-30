# Thiết kế lại giao diện theo HIG — "Phòng tranh lúc chạng vạng"

> Rà soát và kế hoạch thiết kế lại bằng skill **apple-design** (Apple Human Interface Guidelines, bản cập nhật 2026).
> Ngày: 01/12/2026. Người viết: Claude. Thực thi: Antigravity.
> Tài liệu này **bổ sung và ghi đè** `FRONTEND_SPEC.md` ở các mục §5, §6.1, §8, §8b khi mâu thuẫn.

## 0. Phạm vi áp dụng HIG

Đây là **ứng dụng web** (React + Tailwind) trên trình duyệt máy tính và điện thoại. Theo skill, web chỉ áp
**nguyên tắc thiết kế** (`design-principles.md`) và **nền tảng**: khả năng tiếp cận, màu, chữ, bố cục, câu chữ.
Quy ước riêng của iOS/macOS (tab bar, menu bar, Liquid Glass, SF Symbols) **không áp** và không được bắt chước.

Trang đã đọc: `design-principles.md`, `branding.md`, `layout.md`, `color.md`, `dark-mode.md`, `typography.md`,
`lists-and-tables.md`, `collections.md`, `feedback.md`, `loading.md`, `writing.md`.

---

## 1. Design review: Atelier — bàn giao dịch NFT

### Summary

Mức đánh giá: **Needs work**. Không có lỗi Critical: tương phản chữ đều đạt (chữ chính 16.65:1, chữ phụ 6.11–7.23:1).
Nhưng có ba vấn đề High về bố cục và bản sắc.

Luận điểm hiện tại: *một bàn giao dịch dày đặc dữ liệu*. Điều sản phẩm này đáng được nhớ đến lại nằm ở chỗ khác:
**35 tác phẩm "Địa hình", mỗi bức một địa danh Việt Nam, vẽ trọn trên chuỗi**. Giao diện hiện tại chôn chúng
trong ảnh thu nhỏ 32 px và một khung "nền gần đen + một màu nhấn sáng". Skill gọi thẳng đây là một trong ba
khuôn mẫu phổ biến nhất của giao diện tự sinh.

### Critical

Không có.

### Improvements

- **[High] Tác phẩm bị chôn dưới dữ liệu.**
  - *Chi tiết:* chế độ mặc định là bảng, mỗi tranh chỉ là ảnh 32×32 px. Hai cột "Lot 0xx" (mono) và "Người bán"
    lặp lại chiếm gần nửa chiều ngang. Ở bản seed, cột "Người bán" giống hệt nhau trên cả 35 dòng.
  - *Căn cứ:* `design-principles.md › Purpose`: "Prioritize your app's most important features… and focus on making
    those features truly great". Và `design-principles.md › Simplicity`: "every element earning its place".
  - *Sửa:* mặc định mở **chế độ lưới** (tranh trước, dữ liệu sau). Ở chế độ bảng: ảnh lên 56 px; gộp Lot thành
    dòng phụ dưới tên; cột "Người bán" chỉ hiện khi bộ lọc có nhiều người bán, hoặc ghi "Bạn" khi là ví mình.
- **[High] Lưới không co giãn theo bề rộng.**
  - *Chi tiết:* ở 958 px lưới chỉ có 2 cột, mỗi thẻ rộng khoảng 430 px, một màn hình chỉ thấy được 2 tranh.
  - *Căn cứ:* `layout.md › Adaptability`: "Design a layout that adapts gracefully and consistently". Và
    `collections.md`: "Use the standard row or grid layout".
  - *Sửa:* `grid-template-columns: repeat(auto-fill, minmax(200px, 1fr))`. Kết quả là 3 cột ở 768 px,
    4–5 cột ở 1280 px, 6 cột ở 1600 px. Không cố định số cột theo breakpoint.
- **[High] Viền ô nhập và nút phụ gần như vô hình.**
  - *Chi tiết:* `--line #272E36` trên `--panel #14181D` chỉ đạt **1.30:1**. Ranh giới của điều khiển (ô giá
    Min/Max, select, nút phụ) cần ít nhất 3:1 (WCAG 1.4.11).
  - *Căn cứ:* `color.md › Accessibility`: "Avoid using colors that make it hard to perceive content… insufficient
    contrast can cause icons and text to blend with the background".
  - *Sửa:* tách hai token. `--hairline #272E36` chỉ dùng cho đường chia trang trí. `--edge #6B7584` dùng cho viền
    điều khiển, đạt **3.74:1** trên panel, **3.39:1** trên raised và **3.99:1** trên nền.
- **[Medium] Ticker nặng thuật ngữ, đặt sai chỗ.**
  - *Chi tiết:* năm con số mono chạy suốt đầu trang, kèm "Khối #89" và "Đồng bộ tới #89". Đó là ngôn ngữ của
    máy, không phải của người mua tranh.
  - *Căn cứ:* `writing.md`: tên gọi lấy từ thứ người dùng nhận ra, không lấy từ cách hệ thống được xây dựng.
    Và `layout.md › Visual hierarchy`: "Order content by relative importance".
  - *Sửa:* ticker chỉ giữ **Đang bán, Giá sàn, Khối lượng**. "Phí sàn" chuyển vào hộp mua (nơi nó có nghĩa).
    "Khối #" và "Đồng bộ tới" chuyển xuống chân trang, dạng chấm trạng thái + tooltip.
- **[Medium] Lẫn quy ước viết hoa.**
  - *Chi tiết:* tiêu đề cột viết hoa toàn bộ (LOT, TÁC PHẨM), trong khi mọi chỗ khác viết hoa chữ đầu câu.
  - *Căn cứ:* `lists-and-tables.md`: "Use descriptive column headings… with title-style capitalization". Tiếng Việt
    tương ứng là viết hoa chữ đầu, áp **nhất quán**. Skill cũng ghi rõ "mixed conventions on one screen are a finding".
  - *Sửa:* tiêu đề cột dùng 12 px, đậm 600, viết hoa chữ đầu, màu `--muted`. Bỏ `uppercase` và `tracking-wider`.
- **[Medium] Thẻ lưới có "hai lớp khung".**
  - *Chi tiết:* tranh đã có lề giấy bone và viền mực riêng, lại nằm trong một thẻ bo góc có nền và viền thêm.
    Phần chữ bên dưới (Lot / tên / giá) xếp ba dòng như nhau, không có thứ bậc.
  - *Căn cứ:* `layout.md › Visual hierarchy`: "Group related items… use negative space".
  - *Sửa:* bỏ nền và viền thẻ, để tranh tự là khung (giống tranh in treo tường). Chú thích dạng **nhãn bảo tàng**:
    dòng 1 tên (14 px, đậm 600); dòng 2 vùng cảm hứng (12 px, muted); giá đặt cùng hàng với tên, căn phải, mono.
- **[Low] Nền giấy của tranh hơi chói trong bóng tối.**
  - *Chi tiết:* màu bone `#E7E3D8` trên nền `#0D0F12` đạt 14.97:1. Lưới nhiều tranh cạnh nhau tạo cảm giác loá.
  - *Căn cứ:* `dark-mode.md › Dark Mode colors`: "Soften the color of white backgrounds… slightly darkening the image
    to prevent the background from glowing".
  - *Sửa:* trong lưới và bảng, áp `filter: brightness(.92)` cho tranh. Ở trang chi tiết và inspector để sáng 100%:
    đó là lúc người xem chủ động ngắm tranh.

### Craft notes

- **[High] Chưa có quan điểm riêng ở tầng giao diện.**
  - Tông "gần đen + một màu nhấn sáng" chọn vì là bàn giao dịch kiểu Blur, chứ không vì chính bộ sưu tập này.
    Bản sắc thật đã có sẵn trong tranh: **giấy bone, mực graphite, xám, cobalt**.
  - Đề xuất: lấy mực của tranh làm nền giao diện, và màu giấy bone (pha ấm) làm màu chữ, để UI và tranh nói cùng
    một ngôn ngữ.
  - `branding.md`: "consider moving [brand color] into the content layer". Cobalt xuất hiện trong tranh như một nét
    nhấn của nội dung. Trên giao diện, cobalt chỉ dành cho **hành động chính và trạng thái được chọn**.
- **[Medium] Nét riêng phải nằm ở một chỗ.** Nét riêng nên là **nhãn bảo tàng** dưới mỗi tranh: tên, rồi vùng cảm
  hứng ("Hội An", "Kon Tum"). Trường "Vùng cảm hứng" đã có trong metadata nhưng chưa hiện ở đâu ngoài trang chi tiết.
- **[Low] Bớt một món phụ kiện.** Bỏ hẳn chế độ chuyển Bảng/Lưới ở **điện thoại**: dưới 768 px chỉ có lưới 2 cột.
  Bảng không hợp màn hình hẹp, và hiện đã tự đổi thành danh sách thẻ.

### What works

- Tương phản chữ: chính 16.65:1, phụ 6.11–7.23:1, nút chính 6.12:1. Giữ nguyên.
- Thứ tự tab, link bỏ qua tới nội dung, `role="status"` cho cập nhật trực tiếp, hộp thoại có focus trap.
  Đây là phần nền của `accessibility.md`. Giữ.
- Thông tin trạng thái nằm ngay cạnh đối tượng: chip "Không hợp lệ", nút Mua bị khoá kèm lý do.
  `feedback.md`: "integrating status feedback into your interface". Giữ.
- Skeleton đúng kích thước nội dung và tiến độ đồng bộ thật. `loading.md`: "Show something as soon as possible". Giữ.
- Hộp thoại xác nhận chỉ dùng cho việc không hoàn tác được: mua, tạm dừng sàn, hủy niêm yết. `feedback.md`:
  "Warn people when they initiate a task that can cause data loss that's unexpected and irreversible". Giữ.

### Platform notes

- **Chỉ chế độ tối là hợp lệ ở đây.** `dark-mode.md › Best practices`: "In rare cases, consider using only a dark
  appearance… for an app that supports immersive media viewing… lets the UI recede and helps people focus on the
  media". Một phòng tranh trực tuyến đúng là trường hợp này. Không thêm công tắc sáng/tối; trang cũng nên khai báo
  `color-scheme: dark`.
- Web không có Dynamic Type. Thay vào đó, chữ phải co giãn khi người dùng phóng to trình duyệt tới 200% mà không
  mất nội dung (WCAG 1.4.4). Kiểm bằng Ctrl + phím cộng.

---

## 2. Kế hoạch thiết kế: "Phòng tranh lúc chạng vạng"

**Sản phẩm:** sàn mua bán 35 tác phẩm on-chain về địa danh Việt Nam.
**Người dùng:** người xem tranh, người mua, người bán, và hội đồng chấm đồ án.
**Việc chính của màn hình đầu:** *xem tranh, chọn một bức, mua*.

### 2.1 Màu (chỉ chế độ tối, có lý do ở mục Platform notes)

| Token | Hex | Vai trò | Tương phản |
|---|---|---|---|
| `--base` | `#101318` | nền trang, gần màu mực của tranh | — |
| `--panel` | `#161A20` | bề mặt khối | — |
| `--raised` | `#1E232A` | hover, mục đang chọn, ô nhập | — |
| `--text` | `#EDEAE2` | chữ chính, màu giấy bone pha ấm | 15.48:1 trên base, 13.14:1 trên raised |
| `--muted` | `#A4ABB6` | chữ phụ, vùng cảm hứng | 8.05 / 7.55 / 6.83:1 trên base / panel / raised |
| `--edge` | `#6B7584` | **viền điều khiển** | 3.99 / 3.74 / 3.39:1 (≥ 3:1) |
| `--hairline` | `#272E36` | đường chia trang trí (không dùng cho điều khiển) | 1.27:1, chỉ để trang trí |
| `--accent` | `#6E8BFF` | hành động chính, mục được chọn, focus | 6.03:1 trên base, 5.12:1 trên raised |
| `--on-accent` | `#0B1022` | chữ trên nút cobalt | 6.12:1 |
| `--up` / `--down` / `--warn` | giữ nguyên | **chỉ** cho trạng thái | 9.75 / 7.11 / 10.87:1 |

Nguyên tắc: **một màu, một nghĩa** (`color.md`). Cobalt trên giao diện luôn có nghĩa "bấm được / đang chọn";
không dùng cobalt cho chữ trang trí hay icon tĩnh.

### 2.2 Chữ

- **Be Vietnam Pro** cho toàn bộ chữ, vì có đủ bộ dấu tiếng Việt. **JetBrains Mono** chỉ cho giá và địa chỉ.
  **Bỏ mono cho "Lot"**: Lot là nhãn, không phải số đo.
- Thang chữ (px): 12 nhãn · 13 bảng · 14 thân · 16 tên tranh ở inspector · 20 tiêu đề khối · 32 tên tranh ở trang
  chi tiết. Đậm 400 / 600 / 700, không dùng 300.
- Tên tranh ở trang chi tiết: 32 px, đậm 700, letter-spacing −0.01em, có thể xuống hai dòng.
  Đây là "chữ trưng bày" duy nhất.

### 2.3 Bố cục

**Rộng (≥ 1024 px).** Thanh trên gọn, lưới tranh là chính, inspector bên phải giữ nguyên:

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ◆ Atelier   Phòng tranh  Danh mục  Hoạt động            [ / Tìm tranh ]  Ví ▾ │
│ Đang bán 26 │ Giá sàn 0.0005 ETH │ Khối lượng 0.002 ETH                        │  ← 3 số, không còn "Khối #"
├──────────────────────────────────────────────────────────────────────────────┤
│ [Đang bán][Tất cả][Không hợp lệ]   Giá [min]–[max]   Sắp xếp ▾      ⊞ Lưới ☰ │
├──────────────────────────────────────────────────┬───────────────────────────┤
│ ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐    │  ┌─────────────────────┐  │
│ │ tranh│ │ tranh│ │ tranh│ │ tranh│ │ tranh│    │  │   tranh 100% sáng   │  │
│ └──────┘ └──────┘ └──────┘ └──────┘ └──────┘    │  └─────────────────────┘  │
│ Vịnh đá vôi  0.0005  Cánh cò  0.0008 …           │  Vịnh đá vôi               │
│ Quảng Ninh           Đồng bằng Bắc Bộ            │  Quảng Ninh, Lot 001        │
│ …  (auto-fill, minmax 200px)                     │  Giá / Phí sàn / Người bán  │
│                                                  │  [      Mua ngay      ]    │
└──────────────────────────────────────────────────┴───────────────────────────┘
  chân trang: ● Đồng bộ tới khối #12 246 379 │ Sepolia │ MyNFT 0x2062… │ Market 0x9fDC…
```

**Hẹp (< 768 px).** Lưới 2 cột, bộ lọc thu vào một nút, hộp mua là bottom sheet:

```
┌────────────────────────────┐
│ ◆ Atelier        Ví ▾  ☰   │
│ Đang bán 26 │ Sàn 0.0005    │
│ [Bộ lọc ▾]      Giá tăng ▾ │
│ ┌──────────┐ ┌──────────┐  │
│ │  tranh   │ │  tranh   │  │
│ └──────────┘ └──────────┘  │
│ Vịnh đá vôi   Cánh cò      │
│ Quảng Ninh    Bắc Bộ       │
│ 0.0005 ETH    0.0008 ETH   │
└────────────────────────────┘
```

**Bảng** (khi người dùng chọn ☰): ảnh 56 px · Tên (dòng 1) + "Lot 001, Quảng Ninh" (dòng 2, muted) · Giá
(mono, căn phải) · Trạng thái (chỉ khi khác "đang bán"). Cột Người bán chỉ hiện khi có từ 2 người bán trở lên.

### 2.4 Nét riêng (signature)

**Nhãn bảo tàng.** Mỗi tranh trên nền mực, chú thích hai dòng như tấm biển cạnh tranh ở bảo tàng: tên, rồi vùng
cảm hứng. Mọi thứ khác lùi lại. Nét này thuộc về *chính sản phẩm này*: bộ sưu tập là bản đồ các địa danh Việt Nam.
Một sàn NFT khác không có lý do để làm vậy.

### 2.5 Chuyển động

Chỉ **một khoảnh khắc dàn dựng**: lần đầu tải xong, các thẻ tranh hiện dần theo thứ tự đọc (stagger 24 ms, tối đa
12 thẻ, chỉ đổi opacity + 6 px, 220 ms). Mọi chuyển động khác là phản hồi cho hành động. Tắt hết khi người dùng bật
`prefers-reduced-motion`. Bỏ nháy nền ở ticker (đã bỏ hiệu ứng đếm số từ trước).

---

## 3. Tự phê bình kế hoạch

- *Kế hoạch này có phải mặc định cho mọi sàn NFT không?*
  - Bản đầu tiên mình nghĩ ra là "lưới thẻ bo góc + nền đen + nút gradient". Đó là template, nên đã bỏ.
  - Bản hiện tại lấy màu từ chính mực và giấy của tranh, và lấy nét riêng từ trường dữ liệu "Vùng cảm hứng" chỉ
    bộ sưu tập này có. **Giữ.**
- *Có phá quy ước quen thuộc không?* Không.
  - Thanh điều hướng, ô tìm kiếm, nút, hộp thoại, bảng sắp xếp được theo cột đều giữ nguyên vị trí và hành vi.
  - Chỉ đổi màu, cỡ chữ và trọng tâm bố cục. `branding.md`: "Express your brand with familiar components".
- *Bỏ được gì thêm?*
  - Bỏ "Phí sàn" và "Đã mint" khỏi ticker.
  - Bỏ "Khối #" khỏi đầu trang.
  - Bỏ nút Bảng/Lưới trên điện thoại.
  - Không còn gì bỏ được mà không mất chức năng.
- *Sàn chất lượng:*
  - Responsive tới 375 px.
  - Focus ring 2 px cobalt.
  - Có `prefers-reduced-motion`.
  - Phóng to 200% không mất nội dung.
  - Viền điều khiển ≥ 3:1.

## 4. Thứ tự thực hiện

1. **Khả năng tiếp cận:** token `--edge` cho mọi viền điều khiển; khai báo `color-scheme: dark`.
2. **Quy ước:** tiêu đề cột viết hoa chữ đầu; bỏ mono khỏi "Lot".
3. **Bố cục:** lưới auto-fill là mặc định; bảng gọn lại; ticker còn 3 số; trạng thái khối chuyển xuống chân trang.
4. **Nét riêng:** nhãn bảo tàng (tên + vùng cảm hứng) ở lưới, bảng, inspector; `brightness(.92)` cho tranh trong
   danh sách.
5. **Hoàn thiện:** chuyển động một khoảnh khắc; chạy lại phép đo tương phản; kiểm ở 375 / 768 / 1024 / 1440 px.
