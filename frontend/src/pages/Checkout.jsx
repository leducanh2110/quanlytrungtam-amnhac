import { useState } from 'react';
import { useCart } from '../contexts/CartContext';
import { useAuth } from '../contexts/AuthContext';
import { Button, Input, Card, Select } from '../components/ui';
import { orderService } from '../services';
import { useNavigate, Link } from 'react-router-dom';
import { ShoppingBag, ChevronLeft, CheckCircle2 } from 'lucide-react';
import { useForm } from 'react-hook-form';

export default function Checkout() {
  const { cart, totalAmount, totalItems, clearCart } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [isSuccess, setIsSuccess] = useState(false);
  const [createdOrder, setCreatedOrder] = useState(null);

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    defaultValues: {
      fullName: user?.name || '',
    }
  });

  const formatPrice = (p) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(p);

  const onSubmit = async (data) => {
    if (cart.length === 0) return alert('Giỏ hàng trống!');
    try {
      const orderData = {
        items: cart,
        shippingAddress: {
          fullName: data.fullName,
          phone: data.phone,
          address: data.address,
          note: data.note || ''
        },
        paymentMethod: data.paymentMethod,
        totalAmount
      };

      const res = await orderService.create(orderData);
      setCreatedOrder(res.data.order);
      setIsSuccess(true);
      clearCart();
    } catch (err) {
      alert(err.response?.data?.message || 'Lỗi khi đặt hàng!');
    }
  };

  if (isSuccess) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center py-12 px-4">
        <Card className="max-w-md w-full p-8 text-center bg-white shadow-xl">
          <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 className="w-10 h-10 text-green-600" />
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Đặt hàng thành công!</h2>
          <p className="text-gray-500 mb-6 flex flex-col gap-1">
             <span>Mã đơn hàng: <strong className="text-gray-900">{createdOrder?._id}</strong></span>
             <span>Cảm ơn bạn đã tin tưởng Guitar Center. Chúng tôi sẽ liên hệ để xác nhận đơn hàng sớm nhất.</span>
          </p>
          <div className="space-y-3">
             <Button className="w-full" onClick={() => navigate('/shop')}>Tiếp tục mua sắm</Button>
             <Link to="/dashboard"><Button variant="outline" className="w-full">Về trang quản lý của tôi</Button></Link>
          </div>
        </Card>
      </div>
    );
  }

  if (cart.length === 0) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center">
        <ShoppingBag className="w-16 h-16 text-gray-300 mb-4" />
        <h2 className="text-xl font-bold text-gray-900 mb-2">Giỏ hàng của bạn đang trống</h2>
        <Button onClick={() => navigate('/shop')} className="mt-4">Quay lại cửa hàng</Button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <Link to="/shop" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-primary mb-6 transition-colors">
         <ChevronLeft className="w-4 h-4" /> Quay lại chọn thêm sản phẩm
      </Link>

      <h1 className="text-3xl font-extrabold text-gray-900 mb-8">Thanh toán đơn hàng</h1>

      <div className="flex flex-col lg:flex-row gap-8">
        {/* Form Thanh Toán */}
        <div className="flex-1">
          <Card className="p-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-6 border-b pb-4">Thông tin giao hàng</h2>
            <form id="checkout-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                 <Input 
                   label="Họ và tên" 
                   placeholder="Nhập họ tên người nhận" 
                   {...register('fullName', { required: 'Vui lòng nhập họ tên' })}
                   error={errors.fullName?.message}
                 />
                 <Input 
                   label="Số điện thoại" 
                   placeholder="0912..." 
                   {...register('phone', { required: 'Vui lòng nhập sđt' })}
                   error={errors.phone?.message}
                 />
              </div>
              <Input 
                 label="Địa chỉ nhận hàng chi tiết" 
                 placeholder="Số nhà, tên đường, phường/xã, quận/huyện, tỉnh/thành phố" 
                 {...register('address', { required: 'Vui lòng nhập địa chỉ' })}
                 error={errors.address?.message}
              />
              <div className="space-y-1">
                 <label className="block text-sm font-medium text-gray-700">Ghi chú thêm (Tùy chọn)</label>
                 <textarea
                    className="w-full border border-gray-300 rounded-lg p-3 text-sm min-h-[80px]"
                    placeholder="Ví dụ: Giao hàng giờ hành chính"
                    {...register('note')}
                 />
              </div>

              <h2 className="text-xl font-semibold text-gray-900 mb-4 mt-8 border-b pb-4 pt-4">Phương thức thanh toán</h2>
              <Select
                 options={[
                    { value: 'cod', label: 'Thanh toán khi nhận hàng (COD)' },
                    { value: 'bank_transfer', label: 'Chuyển khoản ngân hàng' },
                    { value: 'momo', label: 'Thanh toán MOMO' }
                 ]}
                 {...register('paymentMethod')}
              />
            </form>
          </Card>
        </div>

        {/* Tổng kết đơn */}
        <div className="w-full lg:w-96 shrink-0">
          <Card className="p-6 bg-gray-50 border-gray-200">
             <h2 className="text-lg font-semibold text-gray-900 mb-4">Tổng quan đơn hàng</h2>
             <div className="space-y-4 mb-6">
                {cart.map(item => (
                   <div key={item.product} className="flex gap-3">
                      <div className="w-16 h-16 bg-white rounded-lg border overflow-hidden shrink-0">
                         {item.image ? <img src={`http://localhost:5000${item.image}`} className="w-full h-full object-cover"/> : <div className="w-full h-full bg-gray-200"/>}
                      </div>
                      <div className="flex-1 text-sm">
                         <p className="font-medium text-gray-900 line-clamp-2">{item.name}</p>
                         <p className="text-gray-500 mt-1">SL: {item.quantity}</p>
                      </div>
                      <div className="font-semibold text-gray-900 text-sm whitespace-nowrap">
                         {formatPrice(item.price * item.quantity)}
                      </div>
                   </div>
                ))}
             </div>

             <div className="border-t border-gray-200 pt-4 space-y-3 mb-6">
                <div className="flex justify-between text-gray-500 text-sm">
                   <span>Tạm tính ({totalItems} sp)</span>
                   <span>{formatPrice(totalAmount)}</span>
                </div>
                <div className="flex justify-between text-gray-500 text-sm">
                   <span>Phí vận chuyển</span>
                   <span className="text-green-600 font-medium">Miễn phí</span>
                </div>
                <div className="flex justify-between items-end mt-2 pt-2 border-t border-gray-200 border-dashed">
                   <span className="font-semibold text-gray-900">Tổng cộng</span>
                   <span className="text-2xl font-black text-red-600">{formatPrice(totalAmount)}</span>
                </div>
             </div>

             <Button 
               form="checkout-form"
               type="submit"
               loading={isSubmitting}
               className="w-full text-lg h-12 shadow-xl shadow-blue-500/20"
             >
               Đặt Hàng Ngay
             </Button>
          </Card>
        </div>
      </div>
    </div>
  );
}
