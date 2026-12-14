import { useEffect } from 'react'
import { Link } from 'react-router-dom'

export default function SecurityPolicyVi() {
  useEffect(() => {
    document.title = 'Chính sách an ninh'
  }, [])

  return (
    <div className="max-w-3xl mx-auto w-full px-3 sm:px-5 py-8 space-y-6 text-left">
      <header className="border-b border-[var(--line)] pb-4 space-y-1.5">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
          Chính sách an ninh
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Cập nhật lần cuối: 14/12/2026
        </p>
      </header>

      <div className="panel-surface p-5 space-y-5">
        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            1. Mục tiêu
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Atalier là sàn NFT chạy trên mạng thử nghiệm Sepolia, phục vụ học tập. Chính sách này mô tả cách nhóm bảo vệ tài khoản, dữ liệu và giao dịch của người dùng, cách phát hiện và xử lý sự cố, và những điều người dùng nên làm để tự bảo vệ.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            2. Các lớp bảo vệ
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Mỗi yêu cầu đi qua nhiều lớp. Một lớp bị vượt qua thì lớp sau vẫn chặn.
          </p>
          <ul className="space-y-1.5 text-xs text-[var(--muted)] leading-relaxed list-disc pl-5">
            <li>
              Cloudflare: mã hóa HTTPS, ẩn địa chỉ IP của máy chủ, hấp thụ tấn công từ chối dịch vụ (DDoS).
            </li>
            <li>
              Nginx: máy chủ gốc chỉ nhận kết nối từ dải IP của Cloudflare; mỗi IP tối đa 20 yêu cầu mỗi giây.
            </li>
            <li>
              Tường lửa ứng dụng (WAF): phát hiện SQL Injection, XSS, NoSQL Injection, duyệt thư mục, dò file nhạy cảm và công cụ quét tự động. Chế độ IDS chỉ ghi lại; chế độ IPS chặn ngay và tự chặn IP gửi 5 yêu cầu tấn công trong 10 phút, trong 10 phút.
            </li>
            <li>
              Giới hạn tần suất: mỗi IP tối đa 120 yêu cầu API mỗi phút, 30 lượt tìm kiếm mỗi phút, 10 lượt đăng nhập hoặc đăng ký mỗi 15 phút.
            </li>
            <li>
              Đăng nhập: mật khẩu tối thiểu 10 ký tự, gồm ít nhất 3 trong 4 loại ký tự và không nằm trong danh sách mật khẩu phổ biến; lưu bằng hàm băm scrypt với muối ngẫu nhiên riêng cho từng tài khoản. Trang đăng ký, quên mật khẩu và trang đăng nhập sau 3 lần sai yêu cầu xác minh Google reCAPTCHA ("Tôi không phải là người máy"); sau 5 lần sai mật khẩu, tên đăng nhập bị khóa 15 phút. Tài khoản mật khẩu và tài khoản ví đều bật được xác thực hai lớp bằng mã 6 số (TOTP); tài khoản ví đã bật thì ký xong vẫn phải nhập mã.
            </li>
            <li>
              Phiên đăng nhập: mã phiên ngẫu nhiên, máy chủ chỉ lưu giá trị băm SHA-256; cookie HttpOnly, Secure, SameSite=Strict.
            </li>
            <li>
              Chống giả mạo yêu cầu (CSRF): mọi yêu cầu thay đổi dữ liệu phải đến từ chính trang Atalier.
            </li>
            <li>
              Trình duyệt: chính sách nội dung (CSP) chỉ cho chạy script của Atalier và Google reCAPTCHA, cấm nhúng trang vào khung của trang khác, bắt buộc HTTPS (HSTS).
            </li>
            <li>
              Hợp đồng thông minh: chỉ chủ sàn được tạm dừng sàn, đổi phí và rút phí; chống tấn công gọi lại (reentrancy) khi mua và rút tiền; người bán tự rút tiền bán, sàn không giữ hộ.
            </li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            3. Phân quyền theo nguyên tắc tối thiểu
          </h2>
          <ul className="space-y-1.5 text-xs text-[var(--muted)] leading-relaxed list-disc pl-5">
            <li>
              Khách: xem tranh, xem lịch sử giao dịch.
            </li>
            <li>
              Người dùng đăng nhập: gửi yêu cầu hỗ trợ, báo cáo NFT vi phạm.
            </li>
            <li>
              Người mua, người bán: tự ký giao dịch bằng ví của mình. Khi đăng bán, người bán chỉ cho hợp đồng sàn quyền chuyển NFT đó lúc có người mua; sàn không giữ khóa ví của ai.
            </li>
            <li>
              Chủ sàn: kiểm duyệt nội dung, quản lý người dùng (khóa, mở khóa, xóa tài khoản vi phạm), tạm dừng sàn, đổi phí, giám sát an ninh. Quyền này gắn với ví sở hữu hợp đồng Marketplace và được kiểm tra lại với blockchain ở mỗi yêu cầu. Không có mật khẩu quản trị nào để đánh cắp; tài khoản mật khẩu không bao giờ có quyền quản trị.
            </li>
            <li>
              Khóa tài khoản: người bị khóa không đăng nhập được. Với tài khoản ví, ví đó cũng không đúc, niêm yết hay mua NFT được trên website, và tác phẩm đang bán chuyển sang Tạm ngừng bán. Hợp đồng trên blockchain là công khai nên website không chặn được giao dịch gọi thẳng vào hợp đồng.
            </li>
            <li>
              Xác minh KYC (18+): ví chưa được quản trị viên duyệt KYC không đúc, niêm yết hay mua NFT được trên website, và tác phẩm ví đó đang bán chuyển sang Chờ xác minh. Máy chủ tự tính tuổi và từ chối người dưới 18 tuổi; ảnh giấy tờ, họ tên, ngày sinh bị xóa ngay khi quản trị viên duyệt hoặc từ chối. Giống khóa ví, cách này không chặn được giao dịch gọi thẳng vào hợp đồng.
            </li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            4. Nhật ký và giám sát
          </h2>
          <ul className="space-y-1.5 text-xs text-[var(--muted)] leading-relaxed list-disc pl-5">
            <li>
              Mọi cảnh báo an ninh (tấn công bị phát hiện, đăng nhập sai, vượt giới hạn, vi phạm CSP) và mọi thao tác kiểm duyệt, quản lý người dùng, an ninh của chủ sàn đều được ghi lại, lưu 90 ngày. Thao tác trên hợp đồng (tạm dừng, đổi phí, rút phí) nằm công khai trên blockchain.
            </li>
            <li>
              Chủ sàn theo dõi cảnh báo trực tiếp trên trang Giám sát an ninh và có thể chặn hoặc bỏ chặn IP.
            </li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            5. Sao lưu và phục hồi
          </h2>
          <ul className="space-y-1.5 text-xs text-[var(--muted)] leading-relaxed list-disc pl-5">
            <li>
              Cơ sở dữ liệu được sao lưu tự động lúc 3 giờ 15 sáng mỗi ngày, giữ 7 bản gần nhất, mỗi bản kèm mã kiểm tra SHA-256.
            </li>
            <li>
              Bản sao lưu được chép thêm về máy tính của nhóm để lưu ngoại tuyến, tách khỏi máy chủ.
            </li>
            <li>
              Việc phục hồi được kiểm tra định kỳ bằng cách khôi phục vào một cơ sở dữ liệu riêng rồi đối chiếu số bản ghi.
            </li>
            <li>
              Dữ liệu giao dịch gốc nằm trên blockchain Sepolia; khi cần, chỉ mục có thể dựng lại từ blockchain.
            </li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            6. Quy trình báo cáo và xử lý sự cố
          </h2>
          <ol className="space-y-1.5 text-xs text-[var(--muted)] leading-relaxed list-decimal pl-5">
            <li>
              Phát hiện: cảnh báo tự động trên trang Giám sát an ninh, hoặc người dùng báo.
            </li>
            <li>
              Báo cáo: người dùng gửi yêu cầu tại{' '}
              <Link to="/support" className="text-[var(--accent)] hover:underline">
                trang Hỗ trợ
              </Link>
              , mô tả việc đã thấy và thời điểm. Không gửi mật khẩu, khóa riêng hay cụm từ khôi phục ví.
            </li>
            <li>
              Đánh giá và khoanh vùng: chuyển tường lửa sang chế độ IPS, chặn IP tấn công; nếu sự cố liên quan đến giao dịch thì tạm dừng sàn.
            </li>
            <li>
              Khắc phục: sửa lỗi, đổi các khóa bí mật bị ảnh hưởng, đăng xuất các phiên đáng ngờ.
            </li>
            <li>
              Phục hồi: khôi phục dữ liệu từ bản sao lưu gần nhất nếu dữ liệu bị hỏng, rồi mở lại sàn.
            </li>
            <li>
              Rút kinh nghiệm: ghi lại diễn biến và nguyên nhân, bổ sung luật tường lửa và cập nhật chính sách này.
            </li>
          </ol>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            7. Hướng dẫn an toàn cho người dùng
          </h2>
          <ul className="space-y-1.5 text-xs text-[var(--muted)] leading-relaxed list-disc pl-5">
            <li>
              Không bao giờ chia sẻ cụm từ khôi phục hay khóa riêng của ví. Atalier không bao giờ hỏi những thông tin này.
            </li>
            <li>
              Chỉ dùng Atalier tại tên miền atalier.click có biểu tượng ổ khóa HTTPS. Cẩn thận với trang giả mạo có tên gần giống.
            </li>
            <li>
              Dùng một ví MetaMask riêng cho mạng thử nghiệm, không dùng ví chứa tài sản thật.
            </li>
            <li>
              Đọc kỹ nội dung MetaMask yêu cầu ký trước khi xác nhận.
            </li>
            <li>
              Đặt mật khẩu riêng cho Atalier, không dùng lại mật khẩu ở nơi khác, và bật xác thực hai lớp.
            </li>
            <li>
              Thấy NFT lừa đảo hay vi phạm, hãy dùng nút Báo cáo trên trang NFT.
            </li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            8. Báo cáo lỗ hổng
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Nếu bạn tìm thấy lỗ hổng bảo mật, hãy gửi yêu cầu tại{' '}
            <Link to="/support" className="text-[var(--accent)] hover:underline">
              trang Hỗ trợ
            </Link>{' '}
            và không khai thác hay công bố trước khi nhóm sửa xong. Thông tin liên hệ bảo mật cũng có tại{' '}
            <a
              href="/.well-known/security.txt"
              className="font-mono text-[var(--accent)] hover:underline"
            >
              /.well-known/security.txt
            </a>
            .
          </p>
        </section>
      </div>
    </div>
  )
}
