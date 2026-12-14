import { useEffect } from 'react'

export default function TermsVi() {
  useEffect(() => {
    document.title = 'Điều khoản sử dụng — Atalier'
  }, [])

  return (
    <div className="max-w-3xl mx-auto w-full px-3 sm:px-5 py-8 space-y-6 text-left">
      <header className="border-b border-[var(--line)] pb-4 space-y-1.5">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
          Điều khoản sử dụng
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Phiên bản 2, hiệu lực từ 14/12/2026.
        </p>
      </header>

      <div className="panel-surface p-5 space-y-5">
        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            1. Atalier là gì
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Atalier là đồ án môn học của một nhóm sinh viên. Mua bán NFT chạy trên mạng thử nghiệm Ethereum Sepolia: ETH trên Sepolia không có giá trị tiền tệ và không đổi được ra tiền thật. Riêng Cửa hàng VND nhận thanh toán bằng tiền thật khi bạn chọn chuyển khoản ngân hàng (mục 7).
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            2. Ví và khóa riêng
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Bạn tự giữ ví và khóa riêng của mình. Atalier không bao giờ hỏi cụm từ khôi phục hay khóa riêng. Hãy dùng một ví riêng chỉ cho thử nghiệm.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            3. Giao dịch trên chuỗi
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Mọi giao dịch (mint, niêm yết, mua, hủy, rút tiền) do bạn ký trong ví và gửi thẳng tới hợp đồng thông minh. Giao dịch đã xác nhận là công khai và không đảo ngược được. Phí sàn do hợp đồng quy định và hiển thị trên trang trước khi bạn ký.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            4. Nội dung
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Không đưa lên Atalier nội dung vi phạm pháp luật Việt Nam, xâm phạm quyền tác giả, xúc phạm người khác hoặc nhằm lừa đảo. Nhóm phát triển có thể ẩn NFT vi phạm khỏi giao diện Atalier; dữ liệu trên blockchain thì không ai xóa được.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            5. Bảo vệ hệ thống
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Atalier có cơ chế phát hiện và chặn tấn công phục vụ môn học. Gửi quá nhiều yêu cầu, dò mật khẩu hay gửi mã độc có thể bị ghi nhận và bị chặn tạm thời.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            6. Trách nhiệm
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Atalier được cung cấp nguyên trạng để học tập, có thể thay đổi hoặc dừng bất cứ lúc nào, và không bảo đảm chạy liên tục.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            7. Cửa hàng VND và hoàn tiền
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Cửa hàng VND bán ấn bản số ngoài chuỗi. Nếu bạn chọn chuyển khoản ngân hàng (VietQR), đó là tiền thật, chuyển vào tài khoản ghi trên mã QR. Đơn chỉ tự hoàn tất khi máy chủ nhận được khoản chuyển đúng số tiền, đúng nội dung chuyển khoản và trước khi đơn hết hạn (15 phút sau khi tạo đơn). Khi đó bạn nhận một mã sở hữu lưu trong tài khoản Atalier. Mã này không phải NFT, không phải vé vào cửa và không đổi được thành vật phẩm ở trò chơi hay dịch vụ nào. NFT chỉ mua bằng ETH Sepolia, không mua bằng chuyển khoản.
          </p>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Hoàn tiền: nếu bạn đã chuyển tiền mà đơn không hoàn tất (sai số tiền, sai nội dung, chuyển sau khi đơn bị hủy hoặc hết hạn, hoặc vật phẩm đã hết), hãy gửi yêu cầu ở trang Hỗ trợ kèm mã đơn và thời điểm chuyển. Nhóm kiểm tra rồi hoàn lại toàn bộ số tiền vào tài khoản đã chuyển; việc này làm thủ công, không tự động. Với đơn đã hoàn tất mà bạn muốn hủy, hãy gửi yêu cầu ở trang Hỗ trợ để nhóm xem xét. Xóa tài khoản sẽ xóa lịch sử đơn hàng, nên hãy giữ mã đơn và biên lai ngân hàng.
          </p>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Thanh toán PayPal: khi PayPal chạy ở chế độ thử nghiệm (sandbox), giao dịch chỉ để thử, không dùng tiền thật và đơn thử nghiệm không giao vật phẩm thật (mã sở hữu có tiền tố TEST-, không trừ số lượng hàng). Khi bật PayPal thật (live), mọi yêu cầu hoàn tiền hợp lệ được xử lý trực tiếp qua PayPal.
          </p>
        </section>
      </div>
    </div>
  )
}
