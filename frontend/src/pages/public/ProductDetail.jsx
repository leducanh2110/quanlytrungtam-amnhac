import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Button, Badge } from '../../components/ui';
import { productService } from '../../services';
import { useCart } from '../../contexts/CartContext';
import { ShoppingCart, Check, ChevronLeft, ShieldCheck, Truck, RefreshCw } from 'lucide-react';

export default function ProductDetail() {
  const { id } = useParams();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeImage, setActiveImage] = useState(0);
  const { addToCart } = useCart();

  useEffect(() => {
    productService.getById(id)
      .then(res => {
        setProduct(res.data);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="text-center py-20 font-medium">Đang tải thông tin sản phẩm...</div>;
  if (!product) return <div className="text-center py-20 text-red-500 font-medium">Không tìm thấy sản phẩm!</div>;

  const formatPrice = (p) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(p);

  return (
    <div className="bg-white min-h-screen pt-4 pb-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Breadcrumb */}
        <div className="py-4 flex flex-wrap items-center gap-2 text-sm text-gray-500 mb-6">
          <Link to="/shop" className="hover:text-primary flex items-center gap-1"><ChevronLeft className="w-4 h-4"/> Quay lại Cửa hàng</Link>
          <span>/</span>
          <span className="text-gray-900 font-medium truncate">{product.name}</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
          {/* Images Gallery */}
          <div className="space-y-4">
            <div className="aspect-square bg-gray-50 rounded-2xl overflow-hidden border border-gray-100 flex items-center justify-center">
               {product.images && product.images.length > 0 ? (
                  <img src={`http://localhost:5000${product.images[activeImage]}`} alt={product.name} className="w-full h-full object-contain" />
               ) : (
                  <div className="text-gray-300">Không có ảnh</div>
               )}
            </div>
            {product.images && product.images.length > 1 && (
               <div className="flex gap-4 overflow-x-auto hide-scrollbar pb-2">
                 {product.images.map((img, idx) => (
                   <button 
                     key={idx} 
                     onClick={() => setActiveImage(idx)}
                     className={`w-20 h-20 shrink-0 rounded-xl overflow-hidden border-2 transition-all cursor-pointer ${activeImage === idx ? 'border-primary ring-2 ring-primary/20' : 'border-gray-200 hover:border-gray-300'}`}
                   >
                     <img src={`http://localhost:5000${img}`} alt="" className="w-full h-full object-cover" />
                   </button>
                 ))}
               </div>
            )}
          </div>

          {/* Product Info */}
          <div className="flex flex-col">
            <Badge variant="default" className="w-max mb-3 uppercase tracking-wider text-xs">{product.brand || 'Guitar Center'}</Badge>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900 leading-tight mb-4">{product.name}</h1>
            
            <div className="flex items-end gap-3 mb-6 pb-6 border-b border-gray-100">
               <span className="text-4xl font-black text-red-600">{formatPrice(product.price)}</span>
            </div>

            <div className="space-y-4 mb-8 text-gray-600 leading-relaxed max-w-prose whitespace-pre-wrap">
               {product.description || 'Sản phẩm chính hãng với chất lượng đảm bảo. Vui lòng liên hệ để biết thêm chi tiết mộc mạc và âm thanh tuyệt hảo.'}
            </div>

            <div className="mb-8">
               <p className="text-sm font-medium text-gray-900 mb-2">Thông tin chứng thực</p>
               <ul className="space-y-3">
                 <li className="flex items-center gap-3 text-sm text-gray-700 bg-gray-50 p-3 rounded-lg"><ShieldCheck className="w-5 h-5 text-green-500" /> <span className="font-medium">Bảo hành 12 tháng</span> chính hãng</li>
                 <li className="flex items-center gap-3 text-sm text-gray-700 bg-gray-50 p-3 rounded-lg"><Truck className="w-5 h-5 text-blue-500" /> <span className="font-medium">Miễn phí vận chuyển</span> nội thành</li>
                 <li className="flex items-center gap-3 text-sm text-gray-700 bg-gray-50 p-3 rounded-lg"><RefreshCw className="w-5 h-5 text-purple-500" /> <span className="font-medium">1 đổi 1 </span> trong vòng 7 ngày</li>
               </ul>
            </div>

            <div className="mt-auto pt-6 border-t border-gray-100 flex flex-col sm:flex-row items-center gap-4">
              <div className="hidden sm:flex flex-col items-start gap-1">
                 <span className="text-xs text-gray-500 font-medium">Tình trạng</span>
                 {product.stock > 0 ? (
                    <span className="flex items-center gap-1.5 text-sm font-bold text-green-600 bg-green-50 px-3 py-1 rounded-full"><Check className="w-4 h-4"/> Còn {product.stock} sản phẩm</span>
                 ) : (
                    <Badge variant="danger">Hết hàng</Badge>
                 )}
              </div>
              <Button disabled={product.stock === 0} onClick={() => addToCart(product)} size="lg" className="flex-1 w-full flex items-center justify-center gap-2 text-lg shadow-lg shadow-blue-500/30">
                <ShoppingCart className="w-5 h-5" />
                {product.stock > 0 ? 'Thêm Vào Giỏ Hàng' : 'Tạm Thời Hết Hàng'}
              </Button>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
