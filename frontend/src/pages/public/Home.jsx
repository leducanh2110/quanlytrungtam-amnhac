import { Link } from 'react-router-dom';
import { Button, Card } from '../../components/ui';
import { Guitar, Music, Users, BookOpen, ArrowRight, Star } from 'lucide-react';
import { useState, useEffect } from 'react';
import { courseService } from '../../services';

export default function Home() {
  const [courses, setCourses] = useState([]);

  useEffect(() => {
    courseService.getAll().then((res) => setCourses(res.data.slice(0, 3))).catch(() => {});
  }, []);

  return (
    <div>
      {/* Hero */}
      <section className="bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-20 md:py-28">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 text-primary text-sm font-medium mb-6">
              <Music className="w-4 h-4" />
              <span>Đào tạo chuyên nghiệp</span>
            </div>
            <h1 className="text-4xl md:text-5xl font-bold text-gray-900 leading-tight mb-6">
              Trung tâm Guitar
              <span className="text-primary"> chuyên nghiệp</span>
            </h1>
            <p className="text-lg text-gray-500 mb-8 leading-relaxed">
              Khám phá đam mê âm nhạc với các khóa học Guitar Acoustic, Classic, Fingerstyle 
              và Electric từ đội ngũ giảng viên giàu kinh nghiệm.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link to="/courses">
                <Button size="lg">
                  Xem khóa học
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
              <Link to="/register">
                <Button variant="outline" size="lg">Đăng ký ngay</Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="border-y border-gray-200 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
            {[
              { icon: Users, value: '500+', label: 'Học viên' },
              { icon: BookOpen, value: '20+', label: 'Khóa học' },
              { icon: Guitar, value: '10+', label: 'Giảng viên' },
              { icon: Star, value: '4.9', label: 'Đánh giá' },
            ].map((stat) => (
              <div key={stat.label} className="text-center">
                <stat.icon className="w-6 h-6 text-primary mx-auto mb-2" />
                <p className="text-2xl font-bold text-gray-900">{stat.value}</p>
                <p className="text-sm text-gray-500">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Featured Courses */}
      {courses.length > 0 && (
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-16">
          <div className="flex items-center justify-between mb-8">
            <div>
              <h2 className="text-2xl font-bold text-gray-900">Khóa học nổi bật</h2>
              <p className="text-gray-500 mt-1">Bắt đầu hành trình âm nhạc của bạn</p>
            </div>
            <Link to="/courses" className="text-sm text-primary font-medium hover:underline hidden md:block">
              Xem tất cả →
            </Link>
          </div>
          <div className="grid md:grid-cols-3 gap-6">
            {courses.map((course) => (
              <Card key={course._id} hover className="overflow-hidden">
                <div className="h-2 bg-gradient-to-r from-primary to-blue-400" />
                <div className="p-6">
                  <h3 className="font-semibold text-gray-900 mb-2">{course.title}</h3>
                  <p className="text-sm text-gray-500 mb-4 line-clamp-2">{course.description || 'Khóa học guitar chuyên nghiệp'}</p>
                  <div className="flex items-center justify-between">
                    <span className="text-lg font-bold text-primary">
                      {course.price ? `${course.price.toLocaleString()}đ` : 'Liên hệ'}
                    </span>
                    <Link to={`/courses/${course._id}`}>
                      <Button size="sm" variant="ghost">Chi tiết →</Button>
                    </Link>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* CTA */}
      <section className="bg-gray-900 text-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 text-center">
          <h2 className="text-2xl md:text-3xl font-bold mb-4">Sẵn sàng bắt đầu?</h2>
          <p className="text-gray-400 mb-8 max-w-md mx-auto">
            Đăng ký ngay hôm nay để nhận tư vấn miễn phí và ưu đãi đặc biệt cho học viên mới.
          </p>
          <Link to="/register">
            <Button size="lg" className="bg-white !text-gray-900 hover:bg-gray-100">
              Đăng ký miễn phí
            </Button>
          </Link>
        </div>
      </section>
    </div>
  );
}
