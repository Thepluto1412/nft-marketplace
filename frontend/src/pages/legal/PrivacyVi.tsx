import { useEffect } from 'react'
import { ACTIVE_NETWORK } from '../../chain/networks'
import { DATA_SOURCE_MODE } from '../../data'

function getRpcHost(): string {
  try {
    return new URL(ACTIVE_NETWORK.rpcUrl).host
  } catch {
    return ACTIVE_NETWORK.rpcUrl
  }
}

export default function PrivacyVi() {
  useEffect(() => {
    document.title = 'Chính sách dữ liệu — Atalier'
  }, [])

  const rpcHost = getRpcHost()

  return (
    <div className="max-w-3xl mx-auto w-full px-3 sm:px-5 py-8 space-y-6 text-left">
      <header className="border-b border-[var(--line)] pb-4 space-y-1.5">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
          Chính sách dữ liệu
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Phiên bản 3, hiệu lực từ 14/12/2026. Áp dụng Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân.
        </p>
      </header>

      <div className="panel-surface p-5 space-y-5">
        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            1. Ai xử lý dữ liệu
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Nhóm sinh viên thực hiện đồ án Atalier. Dữ liệu chỉ dùng cho việc vận hành và chấm điểm đồ án. Các dịch vụ bên ngoài xử lý một phần dữ liệu cho máy chủ gồm: Resend gửi email (nhận địa chỉ email và nội dung thư như mã xác minh, liên kết đặt lại mật khẩu, biên nhận); SePay báo các khoản chuyển khoản vào tài khoản nhận tiền của Cửa hàng VND (gửi cho máy chủ số tiền, nội dung chuyển khoản và mã giao dịch; diễn giải của ngân hàng có thể kèm tên người chuyển); PayPal xử lý thanh toán USD cho Cửa hàng VND (khi bật: máy chủ gửi mã đơn, số tiền và tên vật phẩm tới PayPal; người mua đăng nhập trực tiếp trên trang của PayPal; Atalier chỉ lưu mã giao dịch PayPal và trạng thái, không lưu email, tên hay địa chỉ mà PayPal trả về); Google reCAPTCHA kiểm tra ô “Tôi không phải là người máy” (máy chủ gửi mã xác minh và địa chỉ IP của bạn); Google Drive lưu bản sao lưu cơ sở dữ liệu đã được mã hóa (Google không đọc được nội dung); Telegram (khi bật): máy chủ gửi bản tóm tắt cảnh báo bảo mật và thông báo đơn hàng tới tài khoản hoặc nhóm Telegram của quản trị viên. Tin cảnh báo gồm loại cảnh báo, mã luật hoặc tên thao tác quản trị, địa chỉ IP đã che bớt, thời điểm, và với cảnh báo thanh toán thì thêm mã đơn và số tiền; tin đơn hàng gồm mã đơn, số tiền, tên vật phẩm và cách thanh toán. Tin không có email, tên đăng nhập, địa chỉ ví đầy đủ hay số tài khoản.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            2. Dữ liệu chúng tôi lưu
          </h2>
          <ul className="space-y-1.5 text-xs text-[var(--muted)] leading-relaxed list-disc pl-5">
            <li>
              Tài khoản mật khẩu: tên đăng nhập, mã băm mật khẩu (thuật toán scrypt; máy chủ không lưu mật khẩu gốc), thời điểm tạo, lần đăng nhập gần nhất, thời điểm bạn đồng ý điều khoản.
            </li>
            <li>
              Tài khoản ví: địa chỉ ví công khai, thời điểm tạo, lần đăng nhập gần nhất, thời điểm bạn đồng ý điều khoản.
            </li>
            <li>
              Xác minh KYC (chỉ tài khoản ví, bản mô phỏng của đồ án): họ tên, ngày sinh và một ảnh giấy tờ giả bạn tự tải lên, chỉ để xác minh bạn đủ 18 tuổi. Nếu ngày sinh cho thấy bạn chưa đủ 18 tuổi, máy chủ từ chối và xóa ngay ảnh vừa tải. Chỉ quản trị viên xem được ảnh, và mỗi lần xem đều được ghi nhật ký. Ảnh, họ tên và ngày sinh bị xóa ngay khi quản trị viên duyệt hoặc từ chối, khi bạn rút hồ sơ hoặc xóa tài khoản; ảnh đã tải mà chưa gửi hồ sơ tự xóa sau 30 phút. Sau đó chỉ còn trạng thái xác minh, thời điểm duyệt, ví quản trị viên đã duyệt và lý do từ chối (nếu có). Ai cũng xem được một ví đã được xác minh hay chưa, nhưng không xem được nội dung hồ sơ.
            </li>
            <li>
              Email: nếu bạn nhập khi đăng ký hoặc thêm trong trang Tài khoản, máy chủ lưu địa chỉ email cùng trạng thái đã hay chưa xác minh. Email chưa xác minh chỉ dùng để gửi mã xác minh; sau khi xác minh mới dùng để khôi phục mật khẩu, đăng nhập mật khẩu thay cho tên đăng nhập và gửi biên nhận đơn hàng. Giữ tới khi bạn gỡ email hoặc xóa tài khoản.
            </li>
            <li>
              Đơn hàng Cửa hàng VND: mã đơn, vật phẩm, số tiền, phương thức thanh toán, trạng thái, thời điểm và mã sở hữu; nếu trả bằng ETH Sepolia thì thêm mã giao dịch trên chuỗi; nếu trả qua PayPal thì chỉ lưu thêm mã giao dịch PayPal và trạng thái, không lưu email, tên hay địa chỉ người mua từ PayPal. Giữ tới khi bạn xóa tài khoản.
            </li>
            <li>
              Đối soát chuyển khoản: với mỗi khoản SePay báo về, máy chủ chỉ lưu mã giao dịch, mã đơn và tên ngân hàng để chống xử lý trùng, tự xóa sau 90 ngày. Nội dung chuyển khoản và tên người chuyển không được lưu.
            </li>
            <li>
              Phiên đăng nhập: cookie atelier_sid chỉ dùng để giữ đăng nhập. Máy chủ lưu mã băm của cookie, không lưu IP hay trình duyệt của phiên. Phiên hết hạn sau 7 ngày hoặc khi bạn đăng xuất.
            </li>
            <li>
              Yêu cầu hỗ trợ: chủ đề, tiêu đề, nội dung các tin nhắn và thời điểm gửi, gắn với tài khoản của bạn. Giữ tới khi bạn xóa tài khoản.
            </li>
            <li>
              Báo cáo NFT vi phạm: NFT bị báo cáo, lý do, mô tả bạn viết và kết quả xử lý. Chỉ quản trị viên xem được. Giữ tới khi bạn xóa tài khoản.
            </li>
            <li>
              Chống dò mật khẩu: tên đăng nhập và địa chỉ IP của các lần đăng nhập sai, tự xóa 15 phút sau lần sai gần nhất.
            </li>
            <li>
              Cảnh báo bảo mật: địa chỉ IP, loại sự kiện, đường dẫn bị gọi, tên đăng nhập bị thử (nếu có) và báo cáo vi phạm CSP do trình duyệt tự gửi (chỉ thị bị vi phạm, nguồn bị chặn, đường dẫn trang), giữ 90 ngày. Khi bật thông báo Telegram, máy chủ chuyển tiếp bản tóm tắt cảnh báo tới tài khoản hoặc nhóm Telegram của quản trị viên với địa chỉ IP đã che bớt và không gửi kèm email, tên hay dữ liệu thô.
            </li>
            <li>
              Giới hạn tốc độ: số yêu cầu theo IP, chỉ giữ trong bộ nhớ máy chủ và mất khi khởi động lại.
            </li>
            <li>
              Bản sao lưu: máy chủ tự sao lưu cơ sở dữ liệu mỗi ngày và chỉ giữ 7 bản mới nhất. Nhóm có thể chép các bản này về máy tính của nhóm và giữ ở đó tối đa 14 bản. Mỗi bản sao lưu hằng ngày còn được mã hóa (AES-256) rồi lưu thêm trên Google Drive của nhóm, giữ tối đa 30 ngày; Google chỉ giữ file đã mã hóa và không đọc được nội dung. Bảng ảnh và hồ sơ KYC đang chờ duyệt (kyc_documents) được loại khỏi bản sao lưu kể từ phiên bản script sao lưu mới; nếu hệ thống phải khôi phục từ bản sao lưu thì các hồ sơ đang chờ duyệt tại thời điểm đó cần gửi lại. Dữ liệu khác đã xóa vẫn có thể còn trong các bản sao lưu cũ (bao gồm các bản tạo trước khi áp dụng thay đổi này) cho tới khi chúng bị thay bằng bản mới hơn (bản trên Google Drive bị xóa sau 30 ngày).
            </li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            3. Chúng tôi không thu thập
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Số điện thoại. Email chỉ được lưu khi bạn tự nhập (lúc đăng ký hoặc trong trang Tài khoản) hoặc khi bạn đăng nhập bằng tài khoản Google/GitHub có chia sẻ email; bạn có thể gỡ email bất cứ lúc nào trong trang Tài khoản. Atalier không lưu số tài khoản ngân hàng của người mua. Họ tên, ngày sinh và ảnh giấy tờ chỉ được thu khi bạn tự gửi hồ sơ xác minh KYC 18+ (mục 2). Atalier không dùng công cụ quảng cáo hay phân tích hành vi người dùng. Ngoại lệ duy nhất là ô Google reCAPTCHA: khi ô hiện, Google tự đánh giá trình duyệt có phải máy tự động hay không (xem mục Google reCAPTCHA bên dưới).
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            4. Dữ liệu trên blockchain
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Giao dịch trên Sepolia và địa chỉ ví thực hiện chúng là công khai và vĩnh viễn. Atalier không kiểm soát và không xóa được dữ liệu này.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            5. Bên thứ ba trình duyệt của bạn kết nối
          </h2>
          <ul className="space-y-1.5 text-xs text-[var(--muted)] leading-relaxed list-disc pl-5">
            <li>
              Nút RPC {rpcHost}: trình duyệt gọi trực tiếp để đọc dữ liệu Sepolia, nên bên vận hành nút này thấy địa chỉ IP của bạn.
            </li>
            <li>
              Google reCAPTCHA: ô xác minh chỉ hiện ở trang đăng ký, trang quên mật khẩu, và ở trang đăng nhập sau 3 lần nhập sai. Khi ô hiện, trình duyệt tải mã của Google, và mã này còn chạy tới khi bạn tải lại trang hoặc đóng thẻ; Google nhận địa chỉ IP, thông tin trình duyệt và cookie theo chính sách quyền riêng tư của Google. Máy chủ Atalier chỉ gửi mã xác minh và địa chỉ IP tới Google để kiểm tra.
            </li>
            <li>
              Atalier tự phục vụ phông chữ và không tải ảnh hay metadata NFT từ máy chủ ngoài (IPFS hay website khác). Chính sách bảo mật nội dung (CSP) của trang chặn mọi kết nối khác, trừ nút RPC và Google reCAPTCHA ở trên.
            </li>
            <li>
              MetaMask và các trang Etherscan, faucet chỉ khi bạn chủ động dùng; các bên này có chính sách riêng.
            </li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            6. Lưu trên thiết bị của bạn
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            {DATA_SOURCE_MODE === 'chain'
              ? 'Trình duyệt lưu bản sao dữ liệu chuỗi để tải nhanh hơn (localStorage, sessionStorage) và việc bạn đã đọc thông báo dự án.'
              : 'Trình duyệt chỉ lưu việc bạn đã đọc thông báo dự án (localStorage, sessionStorage).'}
            {' '}Bạn xóa được bằng cách xóa dữ liệu trang trong trình duyệt.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            7. Quyền của bạn
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Xem dữ liệu tài khoản ở trang Tài khoản. Rút lại sự đồng ý và yêu cầu xóa dữ liệu bằng nút Xóa tài khoản: máy chủ xóa ngay tài khoản (kể cả email), phiên, bộ đếm đăng nhập sai, yêu cầu hỗ trợ, báo cáo, hồ sơ KYC và lịch sử đơn hàng của bạn. Nếu còn cần hoàn tiền, hãy lưu mã đơn và biên lai ngân hàng trước khi xóa. Cảnh báo bảo mật được giữ tới hết 90 ngày vì mục đích bảo vệ hệ thống.
          </p>
        </section>
      </div>
    </div>
  )
}
