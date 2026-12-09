import { Link } from 'react-router-dom'

export interface ConsentCheckboxesProps {
  termsChecked: boolean
  privacyChecked: boolean
  onChange: (next: { terms: boolean; privacy: boolean }) => void
  invalid?: boolean
  disabled?: boolean
}

export default function ConsentCheckboxes({
  termsChecked,
  privacyChecked,
  onChange,
  invalid = false,
  disabled = false,
}: ConsentCheckboxesProps) {
  return (
    <div
      className={`space-y-2.5 rounded-[6px] border p-3 ${
        invalid
          ? 'border-[var(--down)] bg-[var(--down-soft)]'
          : 'border-[var(--line)] bg-[var(--raised)]'
      }`}
    >
      <label className="flex items-start gap-2.5 text-xs text-[var(--text)] leading-relaxed cursor-pointer">
        <input
          type="checkbox"
          checked={termsChecked}
          disabled={disabled}
          onChange={(e) =>
            onChange({ terms: e.target.checked, privacy: privacyChecked })
          }
          className="mt-0.5 rounded border-[var(--edge)] bg-[var(--raised)] accent-[var(--accent)] cursor-pointer shrink-0"
        />
        <span>
          Tôi đã đọc và đồng ý{' '}
          <Link to="/terms" className="text-[var(--accent)] hover:underline">
            Điều khoản sử dụng
          </Link>{' '}
          (phiên bản 1).
        </span>
      </label>

      <label className="flex items-start gap-2.5 text-xs text-[var(--text)] leading-relaxed cursor-pointer">
        <input
          type="checkbox"
          checked={privacyChecked}
          disabled={disabled}
          onChange={(e) =>
            onChange({ terms: termsChecked, privacy: e.target.checked })
          }
          className="mt-0.5 rounded border-[var(--edge)] bg-[var(--raised)] accent-[var(--accent)] cursor-pointer shrink-0"
        />
        <span>
          Tôi đồng ý để Atelier xử lý dữ liệu cá nhân của tôi theo{' '}
          <Link to="/privacy" className="text-[var(--accent)] hover:underline">
            Chính sách dữ liệu
          </Link>{' '}
          (phiên bản 1).
        </span>
      </label>

      {invalid && (
        <p role="alert" className="text-xs text-[var(--down)]">
          Bạn cần đồng ý cả hai mục trên.
        </p>
      )}
    </div>
  )
}
