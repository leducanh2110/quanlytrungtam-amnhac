import { useState, useEffect } from 'react';
import { Card, Badge, Button, Input } from '../../components/ui';
import { productService } from '../../services';
import { useCart } from '../../contexts/CartContext';
import { ShoppingCart, Search, Filter } from 'lucide-react';
import { Link } from 'react-router-dom';

const categories = [
  { id: 'all', name: 'Tất cả sản phẩm' },
  { id: 'guitar_acoustic', name: 'Guitar Acoustic' },
  { id: 'guitar_classic', name: 'Guitar Classic' },
  { id: 'guitar_electric', name: 'Guitar Điện' },
  { id: 'guitar_bass', name: 'Guitar Bass' },
  { id: 'ukulele', name: 'Ukulele' },
  { id: 'day_dan', name: 'Dây đàn' },
  { id: 'pick', name: 'Pick' },
  { id: 'capo', name: 'Capo' },
  { id: 'bao_dan', name: 'Bao đàn' },
  { id: 'ampli', name: 'Ampli' },
  { id: 'phu_kien_khac', name: 'Phụ kiện khác' }
];

export default function Shop() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState('all');
  const [search, setSearch] = useState('');
  const { addToCart } = useCart();

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await productService.getAll();
      setProducts(res.data.products || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const formatPrice = (p) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(p);

  const filteredProducts = products.filter(p => {
    const matchCat = activeCategory === 'all' || p.category === activeCategory;
    const matchSearch = p.name.toLowerCase().includes(search.toLowerCase());
    return matchCat && matchSearch;
  });

  return (
    <div className="bg-gray-50 min-h-screen py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Header */}
        <div className="text-center max-w-2xl mx-auto mb-12">
          <h1 className="text-4xl font-extrabold text-gray-900 tracking-tight mb-4">Cửa Hàng Guitar & Phụ Kiện</h1>
          <p className="text-lg text-gray-600">Những cây đàn chất lượng được tuyển chọn kỹ lưỡng dành riêng cho đam mê của bạn.</p>
        </div>

        {/* Filters */}
        <div className="flex flex-col md:flex-row gap-4 justify-between mb-8 items-center bg-white p-4 rounded-2xl shadow-sm border border-gray-100 border-b-2">
          <div className="flex gap-2 overflow-x-auto w-full md:w-auto pb-2 md:pb-0 hide-scrollbar">
            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(cat.id)}
                className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-all duration-200 cursor-pointer
                  ${activeCategory === cat.id ? 'bg-primary text-white shadow-md' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}
                `}
              >
                {cat.name}
              </button>
            ))}
          </div>
          <div className="w-full md:w-72 relative shrink-0">
             <Input 
               placeholder="Tìm theo tên..." 
               value={search} 
               onChange={(e) => setSearch(e.target.value)} 
             />
             <Search className="w-4 h-4 text-gray-400 absolute right-3 top-3" />
          </div>
        </div>

        {/* Product Grid */}
        {loading ? (
          <div className="text-center py-20 text-gray-500 font-medium">Đang tải cửa hàng...</div>
        ) : filteredProducts.length === 0 ? (
          <div className="text-center py-20 bg-white rounded-3xl border border-dashed border-gray-200">
             <Filter className="w-12 h-12 text-gray-300 mx-auto mb-3" />
             <p className="text-gray-500 text-lg">Không tìm thấy sản phẩm nào phù hợp.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {filteredProducts.map((p) => (
              <Link key={p._id} to={`/products/${p._id}`}>
                <Card className="h-full hover:shadow-xl transition-all duration-300 group overflow-hidden border-2 border-transparent hover:border-blue-100 cursor-pointer flex flex-col items-stretch">
                  <div className="aspect-square bg-gray-100 overflow-hidden relative">
                    {p.images && p.images.length > 0 ? (
                      <img src={`http://localhost:5000${p.images[0]}`} alt={p.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-gray-300">Không có ảnh</div>
                    )}
                    {p.stock === 0 && (
                      <div className="absolute inset-0 bg-white/60 backdrop-blur-sm flex flex-col items-center justify-center">
                         <Badge variant="danger" className="text-sm px-3 py-1 shadow-lg">Hết hàng</Badge>
                      </div>
                    )}
                  </div>
                  
                  <div className="p-5 flex-1 flex flex-col items-start bg-white z-10">
                    <p className="text-xs text-blue-600 font-bold tracking-wider uppercase mb-1">{p.brand || categories.find(c=>c.id===p.category)?.name}</p>
                    <h3 className="font-semibold text-gray-900 text-lg leading-tight mb-2 group-hover:text-primary transition-colors line-clamp-2">{p.name}</h3>
                    
                    <div className="mt-auto w-full flex items-center justify-between pt-4">
                      <span className="text-lg font-bold text-red-600">{formatPrice(p.price)}</span>
                      <button 
                        onClick={(e) => { e.preventDefault(); addToCart(p); }}
                        className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center group-hover:bg-primary group-hover:text-white transition-colors z-20 relative"
                      >
                        <ShoppingCart className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )}

      </div>
    </div>
  );
}
