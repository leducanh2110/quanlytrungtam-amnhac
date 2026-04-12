import { useState, useEffect } from 'react';
import { Card, Badge, Skeleton } from '../../components/ui';
import { classService } from '../../services';
import { Clock, MapPin, User } from 'lucide-react';

export default function StudentCourses() {
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    classService.getMy()
      .then((res) => setClasses(res.data.classes || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const statusMap = { active: { label: 'Đang học', variant: 'success' }, upcoming: { label: 'Sắp bắt đầu', variant: 'warning' }, finished: { label: 'Đã kết thúc', variant: 'default' } };

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Khóa học của tôi</h1>
        <p className="text-gray-500 mt-1">Các lớp bạn đang tham gia</p>
      </div>

      {loading ? (
        <div className="grid sm:grid-cols-2 gap-4">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-40" />)}</div>
      ) : classes.length === 0 ? (
        <Card className="p-8 text-center text-gray-400">Bạn chưa tham gia lớp học nào.</Card>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {classes.map((cls) => (
            <Card key={cls._id} className="p-5">
              <div className="flex items-start justify-between mb-3">
                <h3 className="font-semibold text-gray-900">{cls.name}</h3>
                <Badge variant={statusMap[cls.status]?.variant}>{statusMap[cls.status]?.label}</Badge>
              </div>
              {cls.course && <p className="text-sm text-primary font-medium mb-2">{cls.course.title}</p>}
              <div className="space-y-1.5 text-sm text-gray-500">
                {cls.teacher && <p className="flex items-center gap-1.5"><User className="w-3.5 h-3.5" /> GV: {cls.teacher.name}</p>}
                {cls.schedule?.map((s, i) => (
                  <p key={i} className="flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" /> {s.day} - {s.time} {s.room && `(${s.room})`}</p>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
