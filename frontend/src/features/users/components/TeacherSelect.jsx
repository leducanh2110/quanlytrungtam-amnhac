import { Link } from 'react-router-dom';
import { Button, Select } from '../../../components/ui/index.jsx';

export default function TeacherSelect({ result, value, onChange, required = false, disabled, label = 'Giảng viên', 'aria-label': ariaLabel = 'Giảng viên khóa học', error, ...props }) {
  return <div className="space-y-2">
    <Select {...props} label={label} aria-label={ariaLabel} required={required} disabled={disabled || result.loading || !!result.error} value={value || ''} onChange={onChange} error={error}
      options={[{ value: '', label: result.loading ? 'Đang tải giảng viên...' : required ? '-- Chọn giảng viên --' : 'Chưa phân công giảng viên' }, ...result.teachers.map(item => ({ value: item._id, label: `${item.name}${item.email ? ` (${item.email})` : ''}` }))]} />
    {result.error ? <div role="alert" className="text-sm text-red-600"><p>{result.error}</p><Button type="button" variant="secondary" size="sm" disabled={disabled} onClick={result.reload}>Tải lại giảng viên</Button></div> : !result.loading && !result.teachers.length && <p className="text-xs text-slate-500">Chưa có tài khoản giảng viên. <Link className="text-primary underline" to="/admin/users">Thêm giảng viên trong Quản lý người dùng</Link>.</p>}
  </div>;
}
