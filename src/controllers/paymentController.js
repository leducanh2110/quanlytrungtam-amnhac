const Payment = require('../models/Payment');

// ================================================================
// TẠO GIAO DỊCH MỚI
// POST /api/payments
// Quyền: admin
// ================================================================
exports.createPayment = async (req, res) => {
    try {
        const {
            type, category, amount, description,
            paymentDate, paymentMethod,
            relatedStudent, relatedCourse, relatedProduct, relatedEnrollment,
            status, receiptNumber, note,
        } = req.body;

        if (!type || !category || amount === undefined) {
            return res.status(400).json({
                message: 'Vui lòng nhập loại giao dịch, danh mục và số tiền!',
            });
        }

        const newPayment = new Payment({
            type,
            category,
            amount: Number(amount),
            description: description || '',
            paymentDate: paymentDate || new Date(),
            paymentMethod: paymentMethod || 'cash',
            relatedStudent: relatedStudent || null,
            relatedCourse: relatedCourse || null,
            relatedProduct: relatedProduct || null,
            relatedEnrollment: relatedEnrollment || null,
            status: status || 'completed',
            receiptNumber: receiptNumber || '',
            note: note || '',
            createdBy: req.user.id,
        });

        await newPayment.save();

        const populated = await Payment.findById(newPayment._id)
            .populate('relatedStudent', 'name email')
            .populate('relatedCourse', 'title')
            .populate('relatedProduct', 'name')
            .populate('createdBy', 'name email');

        res.status(201).json({
            message: 'Tạo giao dịch thành công!',
            payment: populated,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// LẤY TẤT CẢ GIAO DỊCH (lọc, phân trang)
// GET /api/payments
// Query: ?type=income&category=hoc_phi&status=completed
//        &from=2026-01-01&to=2026-12-31
//        &paymentMethod=cash&page=1&limit=20
// Quyền: admin
// ================================================================
exports.getAllPayments = async (req, res) => {
    try {
        const {
            type, category, status, paymentMethod,
            from, to, page, limit,
        } = req.query;

        let filter = {};

        if (type) filter.type = type;
        if (category) filter.category = category;
        if (status) filter.status = status;
        if (paymentMethod) filter.paymentMethod = paymentMethod;

        // Lọc theo khoảng thời gian
        if (from || to) {
            filter.paymentDate = {};
            if (from) filter.paymentDate.$gte = new Date(from);
            if (to) filter.paymentDate.$lte = new Date(to + 'T23:59:59.999Z');
        }

        const pageNum = parseInt(page) || 1;
        const limitNum = parseInt(limit) || 20;
        const skip = (pageNum - 1) * limitNum;

        const total = await Payment.countDocuments(filter);

        const payments = await Payment.find(filter)
            .populate('relatedStudent', 'name email')
            .populate('relatedCourse', 'title')
            .populate('relatedProduct', 'name')
            .populate('createdBy', 'name')
            .sort({ paymentDate: -1 })
            .skip(skip)
            .limit(limitNum);

        // Tính tổng nhanh
        const totalAmount = await Payment.aggregate([
            { $match: filter },
            { $group: { _id: null, total: { $sum: '$amount' } } },
        ]);

        res.json({
            total,
            page: pageNum,
            totalPages: Math.ceil(total / limitNum),
            totalAmount: totalAmount[0]?.total || 0,
            payments,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// XEM CHI TIẾT GIAO DỊCH
// GET /api/payments/:id
// Quyền: admin
// ================================================================
exports.getPaymentById = async (req, res) => {
    try {
        const payment = await Payment.findById(req.params.id)
            .populate('relatedStudent', 'name email phoneNumber')
            .populate('relatedCourse', 'title price')
            .populate('relatedProduct', 'name price')
            .populate('relatedEnrollment')
            .populate('createdBy', 'name email');

        if (!payment) {
            return res.status(404).json({ message: 'Không tìm thấy giao dịch!' });
        }

        res.json(payment);
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// CẬP NHẬT GIAO DỊCH
// PUT /api/payments/:id
// Quyền: admin
// ================================================================
exports.updatePayment = async (req, res) => {
    try {
        const updateData = req.body;
        if (updateData.amount) updateData.amount = Number(updateData.amount);

        const updatedPayment = await Payment.findByIdAndUpdate(
            req.params.id,
            updateData,
            { new: true, runValidators: true }
        )
            .populate('relatedStudent', 'name email')
            .populate('relatedCourse', 'title')
            .populate('createdBy', 'name');

        if (!updatedPayment) {
            return res.status(404).json({ message: 'Không tìm thấy giao dịch!' });
        }

        res.json({
            message: 'Cập nhật giao dịch thành công!',
            payment: updatedPayment,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// XÓA GIAO DỊCH
// DELETE /api/payments/:id
// Quyền: admin
// ================================================================
exports.deletePayment = async (req, res) => {
    try {
        const payment = await Payment.findByIdAndDelete(req.params.id);
        if (!payment) {
            return res.status(404).json({ message: 'Không tìm thấy giao dịch!' });
        }

        res.json({ message: 'Xóa giao dịch thành công!' });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};
