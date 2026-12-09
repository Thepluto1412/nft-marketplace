import { useEffect } from 'react'

export default function Terms() {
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
          Phiên bản 1, hiệu lực từ 09/12/2026.
        </p>
      </header>

      <div className="panel-surface p-5 space-y-5">
        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            1. Atalier là gì
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Atalier là đồ án môn học của một nhóm sinh viên, chạy trên mạng thử nghiệm Ethereum Sepolia. Đây không phải dịch vụ thương mại. ETH trên Sepolia không có giá trị tiền tệ và không đổi được ra tiền thật.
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
      </div>
    </div>
  )
}
