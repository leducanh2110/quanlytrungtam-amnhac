import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Card, Skeleton, Badge } from '../../components/ui';
import { courseService } from '../../services';

export default function CourseList() {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    courseService.getAll()
      .then((res) => setCourses(res.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Tất cả khóa học</h1>
        <p className="text-gray-500 mt-1">Chọn khóa học phù hợp với bạn</p>
      </div>

      {loading ? (
        <div className="grid md:grid-cols-3 gap-6">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="space-y-3">
              <Skeleton className="h-40 w-full" />
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          ))}
        </div>
      ) : courses.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <p>Chưa có khóa học nào.</p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {courses.map((course, i) => (
            <Card key={course._id} hover className="overflow-hidden animate-fadeIn" style={{ animationDelay: `${i * 50}ms` }}>
              <div className="h-2 bg-gradient-to-r from-primary to-blue-400" />
              <div className="p-6">
                <div className="flex items-start justify-between mb-3">
                  <h3 className="font-semibold text-gray-900 text-lg">{course.title}</h3>
                  {course.duration && <Badge variant="primary">{course.duration}</Badge>}
                </div>
                <p className="text-sm text-gray-500 mb-2 line-clamp-2">
                  {course.description || 'Khóa học guitar chuyên nghiệp tại trung tâm'}
                </p>
                {course.teacherName && (
                  <p className="text-xs text-gray-400 mb-4">GV: {course.teacherName}</p>
                )}
                <div className="flex items-center justify-between pt-4 border-t border-gray-100">
                  <span className="text-xl font-bold text-primary">
                    {course.price ? `${course.price.toLocaleString()}đ` : 'Miễn phí'}
                  </span>
                  <Link to={`/courses/${course._id}`}>
                    <button className="text-sm text-primary font-medium hover:underline cursor-pointer">Xem chi tiết →</button>
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
