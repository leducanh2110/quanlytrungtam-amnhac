const Order = require('../models/Order');
const Product = require('../models/Product');
const Payment = require('../models/Payment');

exports.createOrder = async (req, res) => {
    try {
        const { items, shippingAddress, paymentMethod, totalAmount } = req.body;

        if (!items || items.length === 0) {
            return res.status(400).json({ message: 'Giỏ hàng trống!' });
        }

        // Verify stock and deduction
        for (const item of items) {
            const product = await Product.findById(item.product);
            if (!product) return res.status(404).json({ message: `Không tìm thấy sản phẩm ${item.name}` });
            if (product.stock < item.quantity) {
                return res.status(400).json({ message: `Sản phẩm ${product.name} chỉ còn ${product.stock} cái` });
            }
        }

        // Create Order
        const order = new Order({
            user: req.user?.id || undefined,
            items,
            shippingAddress,
            paymentMethod,
            totalAmount,
            status: 'pending',
            paymentStatus: 'unpaid'
        });

        await order.save();

        // Deduct Stock
        for (const item of items) {
           await Product.findByIdAndUpdate(item.product, { $inc: { stock: -Math.abs(item.quantity) } });
        }

        res.status(201).json({ message: 'Đặt hàng thành công!', order });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi tạo đơn hàng', error: error.message });
    }
};

exports.getMyOrders = async (req, res) => {
    try {
        const orders = await Order.find({ user: req.user.id }).sort({ createdAt: -1 });
        res.json({ orders });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

exports.getAllOrders = async (req, res) => {
    try {
        const orders = await Order.find()
            .populate('user', 'name email')
            .sort({ createdAt: -1 });
        res.json({ orders });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

exports.updateOrderStatus = async (req, res) => {
    try {
        const { status, paymentStatus } = req.body;
        const order = await Order.findById(req.params.id);

        if (!order) return res.status(404).json({ message: 'Không tìm thấy đơn hàng' });

        const oldStatus = order.status; // Lưu lại trạng thái cũ trước khi ghi đè

        // Hoàn kho nếu hủy đơn (kiểm tra trạng thái CŨ)
        if (status === 'cancelled' && oldStatus !== 'cancelled') {
           for (const item of order.items) {
               await Product.findByIdAndUpdate(item.product, { $inc: { stock: item.quantity } });
           }
        }

        if (status) order.status = status;
        if (paymentStatus) {
           order.paymentStatus = paymentStatus;
           
           // If just paid, log income
           if (paymentStatus === 'paid') {
              const checkPayment = await Payment.findOne({ receiptNumber: `ORDER-${order._id}` });
              if (!checkPayment) {
                 await Payment.create({
                     type: 'income',
                     category: 'ban_san_pham',
                     amount: order.totalAmount,
                     description: `Thanh toán cho đơn hàng ${order._id}`,
                     receiptNumber: `ORDER-${order._id}`,
                     createdBy: req.user.id,
                     relatedStudent: order.user
                 });
              }
           }
        }

        await order.save();
        res.json({ message: 'Cập nhật thành công', order });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};
