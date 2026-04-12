const Product = require('../models/Product');
const path = require('path');
const fs = require('fs');

// ================================================================
// TẠO SẢN PHẨM MỚI
// POST /api/products
// Quyền: admin
// Form-data: images (nhiều file), name, description, category, brand, price, ...
// ================================================================
exports.createProduct = async (req, res) => {
    try {
        const {
            name, description, category, brand,
            price, originalPrice, stock,
            specifications, condition, isFeatured,
        } = req.body;

        if (!name || !category || price === undefined) {
            return res.status(400).json({
                message: 'Vui lòng nhập tên, danh mục và giá sản phẩm!',
            });
        }

        // Xử lý ảnh upload (nhiều ảnh)
        let images = [];
        if (req.files && req.files.length > 0) {
            images = req.files.map((file) => `/uploads/${file.filename}`);
        }

        // Parse specifications nếu gửi dạng JSON string
        let parsedSpecs = {};
        if (specifications) {
            parsedSpecs = typeof specifications === 'string'
                ? JSON.parse(specifications)
                : specifications;
        }

        const newProduct = new Product({
            name,
            description: description || '',
            category,
            brand: brand || '',
            price: Number(price),
            originalPrice: originalPrice ? Number(originalPrice) : null,
            stock: stock ? Number(stock) : 0,
            images,
            specifications: parsedSpecs,
            condition: condition || 'new',
            isFeatured: isFeatured === 'true' || isFeatured === true,
            createdBy: req.user.id,
        });

        await newProduct.save();

        const populated = await Product.findById(newProduct._id)
            .populate('createdBy', 'name email');

        res.status(201).json({
            message: 'Tạo sản phẩm thành công!',
            product: populated,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// LẤY TẤT CẢ SẢN PHẨM (có lọc, tìm kiếm, sắp xếp, phân trang)
// GET /api/products
// Query: ?category=guitar_acoustic&brand=Yamaha&search=F310
//        &minPrice=1000000&maxPrice=5000000
//        &condition=new&status=active&featured=true
//        &sort=price_asc | price_desc | newest | oldest
//        &page=1&limit=12
// Quyền: public (không cần login)
// ================================================================
exports.getAllProducts = async (req, res) => {
    try {
        const {
            category, brand, search, condition, status,
            featured, minPrice, maxPrice,
            sort, page, limit,
        } = req.query;

        let filter = {};

        // Mặc định chỉ hiện sản phẩm active
        filter.status = status || 'active';

        if (category) filter.category = category;
        if (brand) filter.brand = { $regex: brand, $options: 'i' };
        if (condition) filter.condition = condition;
        if (featured === 'true') filter.isFeatured = true;

        // Lọc theo giá
        if (minPrice || maxPrice) {
            filter.price = {};
            if (minPrice) filter.price.$gte = Number(minPrice);
            if (maxPrice) filter.price.$lte = Number(maxPrice);
        }

        // Tìm kiếm theo tên/mô tả
        if (search) {
            filter.$or = [
                { name: { $regex: search, $options: 'i' } },
                { description: { $regex: search, $options: 'i' } },
                { brand: { $regex: search, $options: 'i' } },
            ];
        }

        // Sắp xếp
        let sortOption = { createdAt: -1 }; // Mặc định: mới nhất
        if (sort === 'price_asc') sortOption = { price: 1 };
        else if (sort === 'price_desc') sortOption = { price: -1 };
        else if (sort === 'oldest') sortOption = { createdAt: 1 };
        else if (sort === 'name_asc') sortOption = { name: 1 };

        // Phân trang
        const pageNum = parseInt(page) || 1;
        const limitNum = parseInt(limit) || 12;
        const skip = (pageNum - 1) * limitNum;

        const total = await Product.countDocuments(filter);

        const products = await Product.find(filter)
            .populate('createdBy', 'name')
            .sort(sortOption)
            .skip(skip)
            .limit(limitNum);

        res.json({
            total,
            page: pageNum,
            totalPages: Math.ceil(total / limitNum),
            products,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// XEM CHI TIẾT SẢN PHẨM
// GET /api/products/:id
// Quyền: public
// ================================================================
exports.getProductById = async (req, res) => {
    try {
        const product = await Product.findById(req.params.id)
            .populate('createdBy', 'name email');

        if (!product) {
            return res.status(404).json({ message: 'Không tìm thấy sản phẩm!' });
        }

        res.json(product);
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// LẤY SẢN PHẨM THEO DANH MỤC
// GET /api/products/category/:category
// Quyền: public
// ================================================================
exports.getProductsByCategory = async (req, res) => {
    try {
        const products = await Product.find({
            category: req.params.category,
            status: 'active',
        })
            .populate('createdBy', 'name')
            .sort({ createdAt: -1 });

        res.json({
            total: products.length,
            category: req.params.category,
            products,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// LẤY SẢN PHẨM NỔI BẬT
// GET /api/products/featured/list
// Quyền: public
// ================================================================
exports.getFeaturedProducts = async (req, res) => {
    try {
        const products = await Product.find({
            isFeatured: true,
            status: 'active',
        })
            .populate('createdBy', 'name')
            .sort({ createdAt: -1 })
            .limit(10);

        res.json({
            total: products.length,
            products,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// CẬP NHẬT SẢN PHẨM
// PUT /api/products/:id
// Quyền: admin
// ================================================================
exports.updateProduct = async (req, res) => {
    try {
        const product = await Product.findById(req.params.id);
        if (!product) {
            return res.status(404).json({ message: 'Không tìm thấy sản phẩm!' });
        }

        const {
            name, description, category, brand,
            price, originalPrice, stock,
            specifications, condition, status, isFeatured,
        } = req.body;

        // Parse specifications
        let parsedSpecs;
        if (specifications) {
            parsedSpecs = typeof specifications === 'string'
                ? JSON.parse(specifications)
                : specifications;
        }

        const updateData = {};
        if (name !== undefined) updateData.name = name;
        if (description !== undefined) updateData.description = description;
        if (category !== undefined) updateData.category = category;
        if (brand !== undefined) updateData.brand = brand;
        if (price !== undefined) updateData.price = Number(price);
        if (originalPrice !== undefined) updateData.originalPrice = originalPrice ? Number(originalPrice) : null;
        if (stock !== undefined) updateData.stock = Number(stock);
        if (parsedSpecs !== undefined) updateData.specifications = parsedSpecs;
        if (condition !== undefined) updateData.condition = condition;
        if (status !== undefined) updateData.status = status;
        if (isFeatured !== undefined) updateData.isFeatured = isFeatured === 'true' || isFeatured === true;

        const updatedProduct = await Product.findByIdAndUpdate(
            req.params.id,
            updateData,
            { new: true, runValidators: true }
        ).populate('createdBy', 'name email');

        res.json({
            message: 'Cập nhật sản phẩm thành công!',
            product: updatedProduct,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// THÊM ẢNH SẢN PHẨM
// POST /api/products/:id/images
// Quyền: admin
// Form-data: images (nhiều file)
// ================================================================
exports.addProductImages = async (req, res) => {
    try {
        if (!req.files || req.files.length === 0) {
            return res.status(400).json({ message: 'Vui lòng chọn ảnh!' });
        }

        const product = await Product.findById(req.params.id);
        if (!product) {
            return res.status(404).json({ message: 'Không tìm thấy sản phẩm!' });
        }

        const newImages = req.files.map((file) => `/uploads/${file.filename}`);
        product.images.push(...newImages);
        await product.save();

        res.json({
            message: `Đã thêm ${newImages.length} ảnh thành công!`,
            images: product.images,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// XÓA ẢNH SẢN PHẨM
// DELETE /api/products/:id/images
// Quyền: admin
// Body: { "imageUrl": "/uploads/xxxxx.jpg" }
// ================================================================
exports.removeProductImage = async (req, res) => {
    try {
        const { imageUrl } = req.body;
        if (!imageUrl) {
            return res.status(400).json({ message: 'Vui lòng cung cấp imageUrl cần xóa!' });
        }

        const product = await Product.findById(req.params.id);
        if (!product) {
            return res.status(404).json({ message: 'Không tìm thấy sản phẩm!' });
        }

        // Xóa khỏi mảng images
        const index = product.images.indexOf(imageUrl);
        if (index === -1) {
            return res.status(404).json({ message: 'Không tìm thấy ảnh này trong sản phẩm!' });
        }

        product.images.splice(index, 1);
        await product.save();

        // Xóa file trên disk
        const filePath = path.join(__dirname, '../../', imageUrl);
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }

        res.json({
            message: 'Xóa ảnh thành công!',
            images: product.images,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// CẬP NHẬT TỒN KHO
// PATCH /api/products/:id/stock
// Quyền: admin
// Body: { "stock": 50 } hoặc { "adjust": -5 } (giảm 5)
// ================================================================
exports.updateStock = async (req, res) => {
    try {
        const { stock, adjust } = req.body;

        const product = await Product.findById(req.params.id);
        if (!product) {
            return res.status(404).json({ message: 'Không tìm thấy sản phẩm!' });
        }

        if (stock !== undefined) {
            // Đặt số lượng cụ thể
            product.stock = Number(stock);
        } else if (adjust !== undefined) {
            // Tăng/giảm số lượng
            product.stock += Number(adjust);
            if (product.stock < 0) product.stock = 0;
        } else {
            return res.status(400).json({ message: 'Vui lòng cung cấp stock hoặc adjust!' });
        }

        // Tự cập nhật trạng thái
        if (product.stock === 0 && product.status === 'active') {
            product.status = 'out_of_stock';
        } else if (product.stock > 0 && product.status === 'out_of_stock') {
            product.status = 'active';
        }

        await product.save();

        res.json({
            message: 'Cập nhật tồn kho thành công!',
            product: {
                _id: product._id,
                name: product.name,
                stock: product.stock,
                status: product.status,
            },
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// XÓA SẢN PHẨM
// DELETE /api/products/:id
// Quyền: admin
// ================================================================
exports.deleteProduct = async (req, res) => {
    try {
        const product = await Product.findById(req.params.id);
        if (!product) {
            return res.status(404).json({ message: 'Không tìm thấy sản phẩm!' });
        }

        // Xóa tất cả ảnh sản phẩm trên disk
        product.images.forEach((imageUrl) => {
            const filePath = path.join(__dirname, '../../', imageUrl);
            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
            }
        });

        await Product.findByIdAndDelete(req.params.id);

        res.json({ message: 'Xóa sản phẩm thành công!' });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};
