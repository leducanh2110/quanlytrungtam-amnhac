import { ShoppingCart } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCart } from '../context.js';
import { Button, Modal, Select } from '../../../components/ui/index.jsx';
export default function AddToCartButton({ course, className = '', studyFormat }) {
  const { items, addToCart } = useCart();
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState('');
  const selectId = useId();
  const added = items.some(item => item.courseId === course._id);
  if (!(course.onlineFormats || ['self_paced']).includes('self_paced')) return null;
  return <>
    {added ? <div className={`rounded-xl bg-blue-50 p-3 text-sm flex flex-wrap justify-between gap-2 ${className}`}><span className="text-slate-600">Đã trong giỏ</span><Link to="/cart" className="text-blue-700 font-semibold">Xem giỏ hàng</Link></div> :
    <Button type="button" variant="outline" icon={ShoppingCart} className={className} disabled={added || items.length >= 30}
      onClick={() => {
        if (studyFormat === 'self_paced') { addToCart(course, studyFormat); return; }
        setFormat(''); setOpen(true);
      }}>{items.length >= 30 ? 'Giỏ tối đa 30 sản phẩm' : studyFormat === 'self_paced' ? 'Chọn tự học và thêm vào giỏ' : 'Thêm vào giỏ hàng'}</Button>}
    <Modal isOpen={open} onClose={() => setOpen(false)} title="Chọn hình thức học">
      <form className="space-y-4" onSubmit={event => {
        event.preventDefault();
        if (format !== 'self_paced') return;
        addToCart(course, format); setOpen(false);
      }}>
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4"><p className="text-sm text-slate-500">Khóa học bạn chọn</p><p className="font-semibold text-lg mt-1">{course.title}</p><p className="text-blue-700 font-semibold mt-2">{Number(course.price || 0).toLocaleString('vi-VN')}đ</p></div>
        <Select label="Hình thức học *" id={selectId} required value={format} onChange={event => setFormat(event.target.value)}>
          <option value="">-- Chọn hình thức học --</option>
          {(course.onlineFormats || ['self_paced']).map(value => <option key={value} value={value}>{({ self_paced: 'Online qua video & tài liệu có sẵn', one_to_one: 'Online 1 kèm 1', group: 'Online theo lớp' })[value]}</option>)}
          <option value="offline_class">Theo lớp tại trung tâm</option>
          <option value="offline_1v1">1 kèm 1 tại trung tâm</option>
        </Select>
        {format && format !== 'self_paced' ? <>
          <p className="text-sm text-gray-600">Hình thức này cần đăng ký lịch học hoặc tư vấn và xếp lớp. Vui lòng tiếp tục tại trang khóa học.</p>
          <Link className="block text-center rounded-xl bg-blue-600 text-white px-4 py-3 font-semibold" to={`/courses/${course.slug || course._id}?format=${format}#study-formats`} onClick={() => setOpen(false)}>Đến trang đăng ký hình thức học</Link>
        </> : <>
          <p className="text-sm text-gray-500">Giỏ hàng áp dụng cho khóa học qua video và tài liệu có sẵn.</p>
          <Button className="w-full" type="submit" disabled={format !== 'self_paced'}>Xác nhận thêm vào giỏ</Button>
        </>}
      </form>
    </Modal>
  </>;
}
