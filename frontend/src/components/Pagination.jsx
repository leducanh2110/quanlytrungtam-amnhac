import { Button } from './ui/index.jsx';

export default function Pagination({ page, totalPages, total, loading, onChange, label = 'danh sách' }) {
  return <nav aria-label={`Phân trang ${label}`} className="mt-5 flex flex-wrap justify-between items-center gap-3 text-sm text-slate-500">
    <p>{total} kết quả · Trang {page}/{Math.max(1, totalPages)}</p>
    <div className="flex gap-2">
      <Button variant="secondary" size="sm" disabled={loading || page <= 1} onClick={() => onChange(page - 1)}>Trước</Button>
      <Button variant="secondary" size="sm" disabled={loading || page >= Math.max(1, totalPages)} onClick={() => onChange(page + 1)}>Sau</Button>
    </div>
  </nav>;
}
