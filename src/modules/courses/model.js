const mongoose = require('mongoose');
const httpsUrl = require('../../shared/utils/httpsUrl.js');
const courseSchema = new mongoose.Schema({
    title: { type: String, required: true },
    slug: { type: String, unique: true, sparse: true },
    description: String,
    // Optional for legacy courses; the create endpoint requires an uploaded image.
    image: { type: String, default: '', match: /^\/uploads\/course-images\/[a-f0-9-]{36}\.(jpg|png|webp)$/ },
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category' },
    teacherName: String,
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    price: { type: Number, min: 0, default: 0, validate: Number.isSafeInteger },
    onlineFormats: {
        type: [String], enum: ['self_paced', 'one_to_one', 'group'],
        default: ['self_paced', 'one_to_one', 'group'],
    },
    // Public preview is independent of paid lessons and their playback grants.
    trialVideo: { type: new mongoose.Schema({
        title: { type: String, required: true, trim: true, maxlength: 150 },
        filename: { type: String, required: true },
        originalName: String,
        mimeType: { type: String, enum: ['video/mp4', 'video/webm', 'video/quicktime'], required: true },
        size: { type: Number, required: true, min: 1 },
        updatedAt: { type: Date, required: true },
    }, { _id: false }), select: false, default: undefined },
    chapters: { type: [{ title: { type: String, required: true, trim: true, maxlength: 150 } }], select: false, default: [] },
    lessons: { type: [{
        title: { type: String, required: true },
        chapterId: { type: mongoose.Schema.Types.ObjectId, default: null },
        videoFile: { type: new mongoose.Schema({
            filename: { type: String, required: true }, originalName: String,
            mimeType: { type: String, enum: ['video/mp4', 'video/webm', 'video/quicktime'], required: true },
            size: Number,
        }, { _id: false }), default: undefined },
        videoUrl: { type: String, validate: httpsUrl },
        resources: [{ title: String, url: { type: String, required: true, validate: httpsUrl } }],
    }], select: false, default: [] },
    duration: String, // ví dụ: 3 tháng
}, { timestamps: true, optimisticConcurrency: true });
courseSchema.pre('validate', function () {
    if (!this.slug && this.title) this.slug = require('../../shared/utils/slugify.js')(this.title) || 'khoa-hoc';
});
module.exports = mongoose.model('Course', courseSchema);
