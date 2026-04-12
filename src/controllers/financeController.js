const Payment = require('../models/Payment');

// ================================================================
// TỔNG QUAN TÀI CHÍNH (Dashboard)
// GET /api/finance/overview
// Query: ?from=2026-01-01&to=2026-12-31 (mặc định: tháng hiện tại)
// Quyền: admin
// ================================================================
exports.getOverview = async (req, res) => {
    try {
        let { from, to } = req.query;

        // Mặc định: tháng hiện tại
        if (!from || !to) {
            const now = new Date();
            from = new Date(now.getFullYear(), now.getMonth(), 1);
            to = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
        } else {
            from = new Date(from);
            to = new Date(to + 'T23:59:59.999Z');
        }

        const dateFilter = {
            paymentDate: { $gte: from, $lte: to },
            status: 'completed',
        };

        // Tổng thu
        const totalIncome = await Payment.aggregate([
            { $match: { ...dateFilter, type: 'income' } },
            { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
        ]);

        // Tổng chi
        const totalExpense = await Payment.aggregate([
            { $match: { ...dateFilter, type: 'expense' } },
            { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
        ]);

        const income = totalIncome[0]?.total || 0;
        const expense = totalExpense[0]?.total || 0;

        res.json({
            period: { from, to },
            totalIncome: income,
            totalExpense: expense,
            profit: income - expense,
            incomeCount: totalIncome[0]?.count || 0,
            expenseCount: totalExpense[0]?.count || 0,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// DOANH THU THEO DANH MỤC
// GET /api/finance/by-category
// Query: ?from=2026-01-01&to=2026-12-31&type=income
// Quyền: admin
// ================================================================
exports.getByCategory = async (req, res) => {
    try {
        let { from, to, type } = req.query;

        // Mặc định: tháng hiện tại
        if (!from || !to) {
            const now = new Date();
            from = new Date(now.getFullYear(), now.getMonth(), 1);
            to = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
        } else {
            from = new Date(from);
            to = new Date(to + 'T23:59:59.999Z');
        }

        let filter = {
            paymentDate: { $gte: from, $lte: to },
            status: 'completed',
        };
        if (type) filter.type = type;

        const categoryStats = await Payment.aggregate([
            { $match: filter },
            {
                $group: {
                    _id: { type: '$type', category: '$category' },
                    total: { $sum: '$amount' },
                    count: { $sum: 1 },
                },
            },
            { $sort: { '_id.type': 1, total: -1 } },
        ]);

        // Format kết quả
        const result = categoryStats.map((item) => ({
            type: item._id.type,
            category: item._id.category,
            total: item.total,
            count: item.count,
        }));

        res.json({
            period: { from, to },
            categories: result,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// DOANH THU THEO THÁNG (12 tháng trong năm)
// GET /api/finance/monthly
// Query: ?year=2026
// Quyền: admin
// ================================================================
exports.getMonthlyRevenue = async (req, res) => {
    try {
        const year = parseInt(req.query.year) || new Date().getFullYear();

        const monthlyStats = await Payment.aggregate([
            {
                $match: {
                    paymentDate: {
                        $gte: new Date(`${year}-01-01`),
                        $lte: new Date(`${year}-12-31T23:59:59.999Z`),
                    },
                    status: 'completed',
                },
            },
            {
                $group: {
                    _id: {
                        month: { $month: '$paymentDate' },
                        type: '$type',
                    },
                    total: { $sum: '$amount' },
                    count: { $sum: 1 },
                },
            },
            { $sort: { '_id.month': 1 } },
        ]);

        // Build 12-month structure
        const months = [];
        for (let m = 1; m <= 12; m++) {
            const incomeData = monthlyStats.find(
                (s) => s._id.month === m && s._id.type === 'income'
            );
            const expenseData = monthlyStats.find(
                (s) => s._id.month === m && s._id.type === 'expense'
            );

            const income = incomeData?.total || 0;
            const expense = expenseData?.total || 0;

            months.push({
                month: m,
                income,
                expense,
                profit: income - expense,
                incomeCount: incomeData?.count || 0,
                expenseCount: expenseData?.count || 0,
            });
        }

        // Tổng năm
        const yearIncome = months.reduce((sum, m) => sum + m.income, 0);
        const yearExpense = months.reduce((sum, m) => sum + m.expense, 0);

        res.json({
            year,
            yearTotal: {
                income: yearIncome,
                expense: yearExpense,
                profit: yearIncome - yearExpense,
            },
            months,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// DOANH THU THEO NGÀY (trong 1 tháng)
// GET /api/finance/daily
// Query: ?year=2026&month=4
// Quyền: admin
// ================================================================
exports.getDailyRevenue = async (req, res) => {
    try {
        const now = new Date();
        const year = parseInt(req.query.year) || now.getFullYear();
        const month = parseInt(req.query.month) || (now.getMonth() + 1);

        const startDate = new Date(`${year}-${String(month).padStart(2, '0')}-01`);
        const endDate = new Date(year, month, 0, 23, 59, 59, 999); // Ngày cuối tháng

        const dailyStats = await Payment.aggregate([
            {
                $match: {
                    paymentDate: { $gte: startDate, $lte: endDate },
                    status: 'completed',
                },
            },
            {
                $group: {
                    _id: {
                        day: { $dayOfMonth: '$paymentDate' },
                        type: '$type',
                    },
                    total: { $sum: '$amount' },
                    count: { $sum: 1 },
                },
            },
            { $sort: { '_id.day': 1 } },
        ]);

        // Build structure cho mỗi ngày trong tháng
        const daysInMonth = new Date(year, month, 0).getDate();
        const days = [];
        for (let d = 1; d <= daysInMonth; d++) {
            const incomeData = dailyStats.find(
                (s) => s._id.day === d && s._id.type === 'income'
            );
            const expenseData = dailyStats.find(
                (s) => s._id.day === d && s._id.type === 'expense'
            );

            const income = incomeData?.total || 0;
            const expense = expenseData?.total || 0;

            days.push({
                day: d,
                income,
                expense,
                profit: income - expense,
            });
        }

        res.json({
            year,
            month,
            days,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// THỐNG KÊ PHƯƠNG THỨC THANH TOÁN
// GET /api/finance/by-payment-method
// Query: ?from=2026-01-01&to=2026-12-31
// Quyền: admin
// ================================================================
exports.getByPaymentMethod = async (req, res) => {
    try {
        let { from, to } = req.query;

        if (!from || !to) {
            const now = new Date();
            from = new Date(now.getFullYear(), now.getMonth(), 1);
            to = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
        } else {
            from = new Date(from);
            to = new Date(to + 'T23:59:59.999Z');
        }

        const stats = await Payment.aggregate([
            {
                $match: {
                    paymentDate: { $gte: from, $lte: to },
                    status: 'completed',
                    type: 'income',
                },
            },
            {
                $group: {
                    _id: '$paymentMethod',
                    total: { $sum: '$amount' },
                    count: { $sum: 1 },
                },
            },
            { $sort: { total: -1 } },
        ]);

        const result = stats.map((item) => ({
            paymentMethod: item._id,
            total: item.total,
            count: item.count,
        }));

        res.json({
            period: { from, to },
            paymentMethods: result,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// DOANH THU HỌC PHÍ THEO KHÓA HỌC
// GET /api/finance/tuition-by-course
// Query: ?from=2026-01-01&to=2026-12-31
// Quyền: admin
// ================================================================
exports.getTuitionByCourse = async (req, res) => {
    try {
        let { from, to } = req.query;

        if (!from || !to) {
            const now = new Date();
            from = new Date(now.getFullYear(), now.getMonth(), 1);
            to = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
        } else {
            from = new Date(from);
            to = new Date(to + 'T23:59:59.999Z');
        }

        const stats = await Payment.aggregate([
            {
                $match: {
                    paymentDate: { $gte: from, $lte: to },
                    status: 'completed',
                    category: 'hoc_phi',
                    relatedCourse: { $ne: null },
                },
            },
            {
                $group: {
                    _id: '$relatedCourse',
                    total: { $sum: '$amount' },
                    count: { $sum: 1 },
                },
            },
            { $sort: { total: -1 } },
            {
                $lookup: {
                    from: 'courses',
                    localField: '_id',
                    foreignField: '_id',
                    as: 'course',
                },
            },
            { $unwind: '$course' },
            {
                $project: {
                    _id: 0,
                    courseId: '$_id',
                    courseName: '$course.title',
                    total: 1,
                    count: 1,
                },
            },
        ]);

        res.json({
            period: { from, to },
            courses: stats,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// SO SÁNH DOANH THU 2 KHOẢNG THỜI GIAN
// GET /api/finance/compare
// Query: ?from1=2026-01-01&to1=2026-01-31&from2=2026-02-01&to2=2026-02-28
// Quyền: admin
// ================================================================
exports.compareRevenue = async (req, res) => {
    try {
        const { from1, to1, from2, to2 } = req.query;

        if (!from1 || !to1 || !from2 || !to2) {
            return res.status(400).json({
                message: 'Vui lòng cung cấp đầy đủ: from1, to1, from2, to2!',
            });
        }

        const getStats = async (from, to) => {
            const dateFilter = {
                paymentDate: { $gte: new Date(from), $lte: new Date(to + 'T23:59:59.999Z') },
                status: 'completed',
            };

            const income = await Payment.aggregate([
                { $match: { ...dateFilter, type: 'income' } },
                { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
            ]);

            const expense = await Payment.aggregate([
                { $match: { ...dateFilter, type: 'expense' } },
                { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
            ]);

            const inc = income[0]?.total || 0;
            const exp = expense[0]?.total || 0;

            return {
                income: inc,
                expense: exp,
                profit: inc - exp,
                incomeCount: income[0]?.count || 0,
                expenseCount: expense[0]?.count || 0,
            };
        };

        const period1 = await getStats(from1, to1);
        const period2 = await getStats(from2, to2);

        // Tính phần trăm thay đổi
        const incomeChange = period1.income > 0
            ? (((period2.income - period1.income) / period1.income) * 100).toFixed(1)
            : null;
        const expenseChange = period1.expense > 0
            ? (((period2.expense - period1.expense) / period1.expense) * 100).toFixed(1)
            : null;
        const profitChange = period1.profit !== 0
            ? (((period2.profit - period1.profit) / Math.abs(period1.profit)) * 100).toFixed(1)
            : null;

        res.json({
            period1: { from: from1, to: to1, ...period1 },
            period2: { from: from2, to: to2, ...period2 },
            changes: {
                incomeChangePercent: incomeChange ? Number(incomeChange) : null,
                expenseChangePercent: expenseChange ? Number(expenseChange) : null,
                profitChangePercent: profitChange ? Number(profitChange) : null,
            },
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};
