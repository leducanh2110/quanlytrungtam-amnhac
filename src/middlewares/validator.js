const { body, param, query, validationResult } = require('express-validator');

// ================================================================
// MIDDLEWARE XỬ LÝ KẾT QUẢ VALIDATION
// Gọi sau các rule, trả lỗi 400 nếu có field không hợp lệ
// ================================================================
const handleValidation = (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            message: 'Dữ liệu không hợp lệ!',
            errors: errors.array().map((err) => ({
                field: err.path,
                message: err.msg,
                value: err.value,
            })),
        });
    }
    next();
};

// ================================================================
// VALIDATION RULES — ĐĂNG KÝ
// ================================================================
const registerRules = [
    body('name')
        .trim()
        .notEmpty().withMessage('Tên không được trống!')
        .isLength({ min: 2, max: 50 }).withMessage('Tên phải từ 2-50 ký tự!'),

    body('email')
        .trim()
        .notEmpty().withMessage('Email không được trống!')
        .isEmail().withMessage('Email không hợp lệ!')
        .normalizeEmail(),

    body('password')
        .notEmpty().withMessage('Mật khẩu không được trống!')
        .isLength({ min: 6 }).withMessage('Mật khẩu phải ít nhất 6 ký tự!'),

    body('role')
        .optional()
        .isIn(['student', 'teacher', 'admin']).withMessage('Role phải là student, teacher hoặc admin!'),

    body('phoneNumber')
        .optional({ checkFalsy: true })
        .trim()
        .matches(/^(0|\+84)[0-9]{9,10}$/).withMessage('Số điện thoại không hợp lệ! (VD: 0901234567)'),
];

// ================================================================
// VALIDATION RULES — ĐĂNG NHẬP
// ================================================================
const loginRules = [
    body('email')
        .trim()
        .notEmpty().withMessage('Email không được trống!')
        .isEmail().withMessage('Email không hợp lệ!'),

    body('password')
        .notEmpty().withMessage('Mật khẩu không được trống!'),
];

// ================================================================
// VALIDATION RULES — KHÓA HỌC
// ================================================================
const courseRules = [
    body('title')
        .trim()
        .notEmpty().withMessage('Tên khóa học không được trống!')
        .isLength({ max: 200 }).withMessage('Tên khóa học tối đa 200 ký tự!'),

    body('price')
        .optional()
        .isNumeric().withMessage('Giá phải là số!')
        .custom((value) => value >= 0).withMessage('Giá không được âm!'),

    body('duration')
        .optional()
        .trim()
        .isLength({ max: 50 }).withMessage('Thời lượng tối đa 50 ký tự!'),
];

// ================================================================
// VALIDATION RULES — BÀI TẬP
// ================================================================
const assignmentRules = [
    body('title')
        .trim()
        .notEmpty().withMessage('Tên bài tập không được trống!')
        .isLength({ max: 300 }).withMessage('Tên bài tập tối đa 300 ký tự!'),

    body('class')
        .notEmpty().withMessage('Phải chọn lớp!')
        .isMongoId().withMessage('ID lớp không hợp lệ!'),

    body('dueDate')
        .notEmpty().withMessage('Phải có hạn nộp!')
        .isISO8601().withMessage('Ngày không hợp lệ! (Định dạng: YYYY-MM-DD)')
        .custom((value) => {
            if (new Date(value) <= new Date()) {
                throw new Error('Hạn nộp phải sau thời điểm hiện tại!');
            }
            return true;
        }),

    body('attachmentLinks')
        .optional()
        .isArray().withMessage('attachmentLinks phải là mảng!'),

    body('attachmentLinks.*')
        .optional()
        .isURL().withMessage('Link đính kèm không hợp lệ!'),
];

// ================================================================
// VALIDATION RULES — GIAO DỊCH THANH TOÁN
// ================================================================
const paymentRules = [
    body('type')
        .notEmpty().withMessage('Phải chọn loại giao dịch!')
        .isIn(['income', 'expense']).withMessage('Loại giao dịch phải là income hoặc expense!'),

    body('category')
        .notEmpty().withMessage('Phải chọn danh mục!')
        .isIn([
            'hoc_phi', 'ban_san_pham', 'ban_khoa_hoc', 'thu_khac',
            'luong_giang_vien', 'thue_mat_bang', 'dien_nuoc',
            'mua_thiet_bi', 'marketing', 'bao_tri', 'chi_khac',
        ]).withMessage('Danh mục không hợp lệ!'),

    body('amount')
        .notEmpty().withMessage('Phải nhập số tiền!')
        .isNumeric().withMessage('Số tiền phải là số!')
        .custom((value) => value > 0).withMessage('Số tiền phải lớn hơn 0!'),

    body('paymentDate')
        .optional()
        .isISO8601().withMessage('Ngày giao dịch không hợp lệ!'),

    body('paymentMethod')
        .optional()
        .isIn(['cash', 'bank_transfer', 'momo', 'zalopay', 'credit_card', 'other'])
        .withMessage('Phương thức thanh toán không hợp lệ!'),

    body('relatedStudent')
        .optional()
        .isMongoId().withMessage('ID học viên không hợp lệ!'),

    body('relatedCourse')
        .optional()
        .isMongoId().withMessage('ID khóa học không hợp lệ!'),
];

// ================================================================
// VALIDATION RULES — SẢN PHẨM
// ================================================================
const productRules = [
    body('name')
        .trim()
        .notEmpty().withMessage('Tên sản phẩm không được trống!')
        .isLength({ max: 300 }).withMessage('Tên sản phẩm tối đa 300 ký tự!'),

    body('category')
        .notEmpty().withMessage('Phải chọn danh mục!')
        .isIn([
            'guitar_acoustic', 'guitar_classic', 'guitar_electric', 'guitar_bass',
            'ukulele', 'day_dan', 'pick', 'capo', 'tuner',
            'bao_dan', 'day_deo', 'ampli', 'phu_kien_khac',
        ]).withMessage('Danh mục sản phẩm không hợp lệ!'),

    body('price')
        .notEmpty().withMessage('Phải nhập giá!')
        .isNumeric().withMessage('Giá phải là số!')
        .custom((value) => value >= 0).withMessage('Giá không được âm!'),

    body('stock')
        .optional()
        .isInt({ min: 0 }).withMessage('Tồn kho phải là số nguyên >= 0!'),

    body('condition')
        .optional()
        .isIn(['new', 'used']).withMessage('Tình trạng phải là new hoặc used!'),
];

// ================================================================
// VALIDATION RULES — MONGO ID (dùng cho params)
// ================================================================
const mongoIdParam = (paramName = 'id') => [
    param(paramName)
        .isMongoId().withMessage(`${paramName} không phải ObjectId hợp lệ!`),
];

// ================================================================
// VALIDATION — chấm điểm
// ================================================================
const gradeRules = [
    body('grade')
        .notEmpty().withMessage('Phải nhập điểm!')
        .isFloat({ min: 0, max: 10 }).withMessage('Điểm phải từ 0 đến 10!'),

    body('feedback')
        .optional()
        .trim()
        .isLength({ max: 1000 }).withMessage('Nhận xét tối đa 1000 ký tự!'),
];

module.exports = {
    handleValidation,
    registerRules,
    loginRules,
    courseRules,
    assignmentRules,
    paymentRules,
    productRules,
    mongoIdParam,
    gradeRules,
};
