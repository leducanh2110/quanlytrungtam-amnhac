// Courses predating the format field are self-paced. Retired formats stay off sale.
const publicCourseFilter = { onlineFormats: { $in: ['self_paced', null] } };
const isPublicCourse = course => (course.onlineFormats ?? ['self_paced']).includes('self_paced');

module.exports = { publicCourseFilter, isPublicCourse };
