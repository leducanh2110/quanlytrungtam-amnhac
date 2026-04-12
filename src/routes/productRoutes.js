const express = require('express');
const router = express.Router();
const productController = require('../controllers/productController');
const { protect, adminOnly } = require('../middlewares/authMiddleware');
const upload = require('../middlewares/uploadMiddleware');

// ================================================================
// SẢN PHẨM / PHỤ KIỆN ROUTES
// ================================================================

// Lấy sản phẩm nổi bật (đặt TRƯỚC /:id)
// GET /api/products/featured/list
router.get('/featured/list', productController.getFeaturedProducts);

// Lấy sản phẩm theo danh mục (đặt TRƯỚC /:id)
// GET /api/products/category/:category
router.get('/category/:category', productController.getProductsByCategory);

// Lấy tất cả sản phẩm (lọc, tìm kiếm, phân trang)
// GET /api/products
// GET /api/products?category=guitar_acoustic&brand=Yamaha
// GET /api/products?search=F310&minPrice=1000000&maxPrice=5000000
// GET /api/products?sort=price_asc&page=1&limit=12
// GET /api/products?featured=true&condition=new
router.get('/', productController.getAllProducts);

// Tạo sản phẩm mới (có upload nhiều ảnh)
// POST /api/products (form-data: images[], name, category, price, ...)
router.post('/', protect, adminOnly, upload.array('images', 10), productController.createProduct);

// Xem chi tiết sản phẩm
// GET /api/products/:id
router.get('/:id', productController.getProductById);

// Cập nhật sản phẩm (không đổi ảnh)
// PUT /api/products/:id
router.put('/:id', protect, adminOnly, productController.updateProduct);

// Thêm ảnh sản phẩm
// POST /api/products/:id/images (form-data: images[])
router.post('/:id/images', protect, adminOnly, upload.array('images', 10), productController.addProductImages);

// Xóa ảnh sản phẩm
// DELETE /api/products/:id/images
// Body: { "imageUrl": "/uploads/xxxxx.jpg" }
router.delete('/:id/images', protect, adminOnly, productController.removeProductImage);

// Cập nhật tồn kho
// PATCH /api/products/:id/stock
// Body: { "stock": 50 } hoặc { "adjust": -5 }
router.patch('/:id/stock', protect, adminOnly, productController.updateStock);

// Xóa sản phẩm
// DELETE /api/products/:id
router.delete('/:id', protect, adminOnly, productController.deleteProduct);

module.exports = router;
