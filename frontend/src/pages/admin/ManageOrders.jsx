import { useState, useEffect } from 'react';
import { Table, Badge, Button, Select } from '../../components/ui';
import { orderService } from '../../services';
import { Truck, Check, XCircle } from 'lucide-react';

export default function ManageOrders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await orderService.getAll();
      setOrders(res.data.orders || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const formatPrice = (p) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(p);

  const handleUpdateStatus = async (id, field, value) => {
    try {
      if (!confirm('Xác nhận cập nhật trạng thái đơn hàng này?')) return;
      await orderService.updateStatus(id, { [field]: value });
      loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Có lỗi xảy ra');
    }
  };

  const statusOptions = {
    pending: { label: 'Chờ xử lý', color: 'bg-yellow-100 text-yellow-800' },
    processing: { label: 'Đang chuẩn bị', color: 'bg-blue-100 text-blue-800' },
    shipped: { label: 'Đang giao hàng', color: 'bg-indigo-100 text-indigo-800' },
    delivered: { label: 'Đã giao thành công', color: 'bg-green-100 text-green-800' },
    cancelled: { label: 'Đã hủy', color: 'bg-red-100 text-red-800' },
  };

  const paymentOptions = {
    unpaid: { label: 'Chưa thanh toán', color: 'default' },
    paid: { label: 'Đã Thanh Toán', color: 'success' },
    refunded: { label: 'Đã Hoàn Tiền', color: 'danger' }
  };

  const columns = [
    { key: '_id', title: 'Mã Đơn', render: (val) => <span className="font-mono text-xs text-gray-500">{val.slice(-6).toUpperCase()}</span> },
    { key: 'user', title: 'Khách hàng', render: (val, row) => (
       <div>
         <p className="font-medium text-gray-900">{val?.name || row.shippingAddress?.fullName}</p>
         <p className="text-xs text-gray-500">{row.shippingAddress?.phone}</p>
       </div>
    )},
    { key: 'items', title: 'Danh mục sp', render: (val) => (
       <div className="max-w-[200px]">
          <p className="text-sm text-gray-900 truncate" title={val.map(i => i.name).join(', ')}>
             {val[0]?.name} {val.length > 1 && <span className="text-gray-500 text-xs">(+{val.length - 1})</span>}
          </p>
       </div>
    )},
    { key: 'totalAmount', title: 'Tổng Tiền', render: (val) => <span className="font-bold text-red-600">{formatPrice(val)}</span> },
    { key: 'status', title: 'Trạng thái Giao', render: (val, row) => (
       <select 
         className={`text-xs font-semibold rounded-full px-2 py-1 border-0 ${statusOptions[val]?.color} cursor-pointer focus:ring-2`}
         value={val}
         onChange={(e) => handleUpdateStatus(row._id, 'status', e.target.value)}
       >
          <option value="pending">Chờ xử lý</option>
          <option value="processing">Đang chuẩn bị</option>
          <option value="shipped">Đang giao</option>
          <option value="delivered">Đã giao</option>
          <option value="cancelled">Hủy đơn</option>
       </select>
    )},
    { key: 'paymentStatus', title: 'Thanh toán', render: (val, row) => (
       <select 
         className={`text-xs font-semibold rounded-full px-2 py-1 border outline-none cursor-pointer ${val === 'paid' ? 'border-green-500 text-green-700 bg-green-50' : val === 'refunded' ? 'border-red-500 text-red-700 bg-red-50' : 'border-gray-300 text-gray-700 bg-gray-50'}`}
         value={val}
         onChange={(e) => handleUpdateStatus(row._id, 'paymentStatus', e.target.value)}
       >
          <option value="unpaid">Chưa thanh toán</option>
          <option value="paid">Đã Thu Tiền</option>
          <option value="refunded">Hoàn tiền</option>
       </select>
    )}
  ];

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Quản lý Đơn hàng</h1>
          <p className="text-gray-500 mt-1">Xử lý hóa đơn mua sắm nhạc cụ từ Khách hàng</p>
        </div>
      </div>

      <Table columns={columns} data={orders} loading={loading} />
    </div>
  );
}
