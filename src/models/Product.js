const mongoose = require('mongoose');

const productSchema = new mongoose.Schema(
    {
        // Tên sản phẩm: "Đàn Guitar Acoustic Yamaha F310"
        name: {
            type: String,
            required: [true, 'Tên sản phẩm không được trống!'],
            trim: true,
        },

        // Mô tả chi tiết sản phẩm
        description: {
            type: String,
            default: '',
        },

        // Danh mục sản phẩm
        category: {
            type: String,
            enum: [
                'guitar_acoustic',
                'guitar_classic',
                'guitar_electric',
                'guitar_bass',
                'ukulele',
                'day_dan',          // Dây đàn
                'pick',             // Phím gảy
                'capo',
                'tuner',            // Máy lên dây
                'bao_dan',          // Bao đàn / case
                'day_deo',          // Dây đeo
                'ampli',            // Ampli
                'phu_kien_khac',    // Phụ kiện khác
            ],
            required: [true, 'Phải chọn danh mục sản phẩm!'],
        },

        // Thương hiệu
        brand: {
            type: String,
            trim: true,
            default: '',
        },

        // Giá bán (VNĐ)
        price: {
            type: Number,
            required: [true, 'Phải nhập giá bán!'],
            min: [0, 'Giá không được âm!'],
        },

        // Giá gốc (nếu có khuyến mãi)
        originalPrice: {
            type: Number,
            default: null,
        },

        // Số lượng tồn kho
        stock: {
            type: Number,
            default: 0,
            min: [0, 'Tồn kho không được âm!'],
        },

        // Ảnh sản phẩm (mảng URL — có thể nhiều ảnh)
        images: [
            {
                type: String,
            },
        ],

        // Thông số kỹ thuật (linh hoạt, mỗi sản phẩm có thông số khác nhau)
        // VD: { "topWood": "Spruce", "sideWood": "Mahogany", "size": "41 inch" }
        specifications: {
            type: Map,
            of: String,
            default: {},
        },

        // Tình trạng: mới / cũ (second hand)
        condition: {
            type: String,
            enum: ['new', 'used'],
            default: 'new',
        },

        // Trạng thái hiển thị
        status: {
            type: String,
            enum: ['active', 'out_of_stock', 'discontinued', 'hidden'],
            default: 'active',
        },

        // Nổi bật / Featured
        isFeatured: {
            type: Boolean,
            default: false,
        },

        // Người tạo sản phẩm
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },
    },
    {
        timestamps: true,
    }
);

// Index tìm nhanh
productSchema.index({ category: 1 });
productSchema.index({ brand: 1 });
productSchema.index({ price: 1 });
productSchema.index({ status: 1 });
productSchema.index({ name: 'text', description: 'text', brand: 'text' });

module.exports = mongoose.model('Product', productSchema);
