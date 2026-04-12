import { useState, useEffect } from 'react';
import { Table, Badge, Button, Modal, Input, Select, Card } from '../../components/ui';
import { productService } from '../../services';
import { useForm } from 'react-hook-form';
import { Plus, Trash2, Edit, Package, Image as ImageIcon } from 'lucide-react';

const categoryOptions = [
  { value: 'guitar_acoustic', label: 'Guitar Acoustic' },
  { value: 'guitar_classic', label: 'Guitar Classic' },
  { value: 'guitar_electric', label: 'Guitar Điện' },
  { value: 'guitar_bass', label: 'Guitar Bass' },
  { value: 'ukulele', label: 'Ukulele' },
  { value: 'day_dan', label: 'Dây đàn' },
  { value: 'pick', label: 'Phím gảy (Pick)' },
  { value: 'capo', label: 'Capo' },
  { value: 'tuner', label: 'Máy lên dây' },
  { value: 'bao_dan', label: 'Bao đàn / Case' },
  { value: 'day_deo', label: 'Dây đeo' },
  { value: 'ampli', label: 'Ampli' },
  { value: 'phu_kien_khac', label: 'Phụ kiện khác' },
];

export default function ManageProducts() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isStockModalOpen, setIsStockModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm();
  const [stockVal, setStockVal] = useState(0);
  const [stockSubmitting, setStockSubmitting] = useState(false);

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

  const onSubmit = async (data) => {
    try {
      const formData = new FormData();
      formData.append('name', data.name);
      formData.append('category', data.category);
      formData.append('price', data.price);
      formData.append('brand', data.brand || '');
      formData.append('description', data.description || '');
      formData.append('stock', data.stock || 0);

      if (data.images && data.images.length > 0) {
        for (let i = 0; i < data.images.length; i++) {
          formData.append('images', data.images[i]);
        }
      }

      await productService.create(formData);
      setIsModalOpen(false);
      reset();
      loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Lỗi khi tạo sản phẩm');
    }
  };

  const handleDelete = async (id, name) => {
    if (!confirm(`Xóa sản phẩm "${name}"? Thao tác này không thể hoàn tác.`)) return;
    try {
      await productService.delete(id);
      loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Lỗi xóa sản phẩm');
    }
  };

  const handleUpdateStock = async (e) => {
    e.preventDefault();
    setStockSubmitting(true);
    try {
        await productService.updateStock(selectedProduct._id, { stock: parseInt(stockVal) });
        setIsStockModalOpen(false);
        loadData();
    } catch (err) {
        alert(err.response?.data?.message || 'Lỗi cập nhật kho');
    } finally {
        setStockSubmitting(false);
    }
  };

  const formatPrice = (p) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(p);

  const columns = [
    { key: 'image', title: 'Ảnh', render: (_, row) => (
       <div className="w-12 h-12 bg-gray-100 rounded-lg overflow-hidden border">
         {row.images && row.images.length > 0 ? (
            <img src={`http://localhost:5000${row.images[0]}`} alt={row.name} className="w-full h-full object-cover" />
         ) : (
            <div className="w-full h-full flex items-center justify-center text-gray-400"><ImageIcon className="w-5 h-5"/></div>
         )}
       </div>
    )},
    { key: 'name', title: 'Tên Sản Phẩm', render: (val, row) => (
        <div>
          <p className="font-medium text-gray-900 line-clamp-1" title={val}>{val}</p>
          <p className="text-xs text-gray-500">{row.brand}</p>
        </div>
    )},
    { key: 'category', title: 'Danh mục', render: (val) => {
      const cat = categoryOptions.find(c => c.value === val);
      return <Badge variant="default">{cat ? cat.label : val}</Badge>;
    }},
    { key: 'price', title: 'Giá bán', render: (val) => <span className="text-red-600 font-medium">{formatPrice(val)}</span> },
    { key: 'stock', title: 'Tồn Kho', render: (val, row) => (
        <button 
           onClick={() => { setSelectedProduct(row); setStockVal(val); setIsStockModalOpen(true); }}
           className={`px-2 py-1 rounded text-xs font-semibold hover:opacity-80 transition cursor-pointer ${val > 10 ? 'bg-green-100 text-green-700' : val > 0 ? 'bg-orange-100 text-orange-700' : 'bg-red-100 text-red-700'}`}
        >
           {val > 0 ? `${val} cái` : 'Hết hàng'}
        </button>
    )},
    {
      key: '_id', title: 'Thao tác',
      render: (_, row) => (
        <div className="flex gap-2">
          <button onClick={() => handleDelete(row._id, row.name)} className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors cursor-pointer">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Quản lý Kho & Sản phẩm</h1>
          <p className="text-gray-500 mt-1">Setup gian hàng và số lượng tồn kho</p>
        </div>
        <Button onClick={() => { reset({}); setIsModalOpen(true); }} className="flex items-center gap-2">
          <Plus className="w-4 h-4" />
          Thêm Sản Phẩm
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
         <Card className="p-5 flex items-center gap-4 bg-gradient-to-r from-blue-50 to-white">
            <div className="w-12 h-12 bg-blue-100 text-blue-600 rounded-xl flex items-center justify-center shrink-0">
               <Package className="w-6 h-6" />
            </div>
            <div>
               <p className="text-sm text-gray-500 font-medium">Tổng Sản Phẩm</p>
               <h3 className="text-2xl font-bold text-gray-900">{products.length}</h3>
            </div>
         </Card>
      </div>

      <Table columns={columns} data={products} loading={loading} />

      {/* Modal Add Product */}
      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title="Thêm Sản Phẩm Mới" maxWidth="lg">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Input 
            label="Tên sản phẩm" 
            placeholder="VD: Guitar Acoustic Yamaha F310" 
            {...register('name', { required: 'Vui lòng nhập tên' })}
            error={errors.name?.message}
          />
          <div className="grid grid-cols-2 gap-4">
            <Select
                label="Danh mục"
                options={categoryOptions}
                {...register('category', { required: 'Vui lòng chọn danh mục' })}
                error={errors.category?.message}
            />
            <Input 
                label="Thương hiệu" 
                placeholder="VD: Yamaha" 
                {...register('brand')}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input 
                type="number"
                label="Giá bán (VND)" 
                placeholder="VD: 3500000" 
                {...register('price', { required: 'Vui lòng nhập giá tiền', min: 0 })}
                error={errors.price?.message}
            />
            <Input 
                type="number"
                label="Số lượng (Kho)" 
                placeholder="VD: 50" 
                {...register('stock', { min: 0 })}
            />
          </div>

          <div className="space-y-1">
             <label className="block text-sm font-medium text-gray-700">Mô tả chi tiết</label>
             <textarea
                className="w-full border border-gray-300 rounded-lg p-2 text-sm min-h-[80px]"
                {...register('description')}
             />
          </div>

          <div className="space-y-1">
             <label className="block text-sm font-medium text-gray-700">Hình ảnh (Nhiều ảnh)</label>
             <input type="file" multiple accept="image/*" {...register('images')} className="w-full border p-2 rounded-lg text-sm" />
             <p className="text-xs text-gray-500 mt-1">Hỗ trợ JPG, PNG. Có thể chọn nhiều file cùng lúc.</p>
          </div>

          <div className="pt-4 flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)}>Hủy</Button>
            <Button type="submit" loading={isSubmitting}>Lưu Sản Phẩm</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Cập nhật Kho */}
      <Modal isOpen={isStockModalOpen} onClose={() => setIsStockModalOpen(false)} title="Cập nhật số lượng kho">
         {selectedProduct && (
            <form onSubmit={handleUpdateStock} className="space-y-4">
               <div>
                  <p className="text-sm text-gray-500 mb-4">
                     Sản phẩm: <span className="font-medium text-gray-900">{selectedProduct.name}</span>
                  </p>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Số lượng tồn kho chính xác</label>
                  <input 
                     type="number" 
                     className="w-full border rounded-lg p-2" 
                     value={stockVal} 
                     onChange={(e) => setStockVal(e.target.value)} 
                     min={0}
                  />
               </div>
               <div className="pt-2 flex justify-end gap-3">
                 <Button type="button" variant="outline" onClick={() => setIsStockModalOpen(false)}>Hủy</Button>
                 <Button type="submit" loading={stockSubmitting}>Cập nhật</Button>
               </div>
            </form>
         )}
      </Modal>
    </div>
  );
}
