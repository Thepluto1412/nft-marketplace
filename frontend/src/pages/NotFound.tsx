import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'

export default function NotFound() {
  useEffect(() => {
    document.title = 'Không tìm thấy trang — Atelier'
  }, [])

  return (
    <main className="max-w-md mx-auto px-4 py-24 text-center space-y-4">
      <div className="bg-[var(--panel)] border border-[var(--line)] rounded-[10px] p-8 space-y-4">
        <p className="font-mono text-4xl font-bold text-[var(--accent)]">404</p>
        <h1 className="font-sans font-semibold text-xl text-[var(--text)]">Trang không tồn tại</h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Đường dẫn bạn yêu cầu không tồn tại hoặc đã được di chuyển trên sàn giao dịch.
        </p>
        <div className="pt-2">
          <Link to="/" className="btn-primary text-xs py-2 px-4 inline-flex items-center gap-1.5">
            <ArrowLeft size={14} />
            <span>Quay về bảng giao dịch</span>
          </Link>
        </div>
      </div>
    </main>
  )
}
