import { useState, useEffect } from 'react';
import { Card, Badge, Skeleton } from '../../components/ui';
import { classService } from '../../services';
import { Users, Clock } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function TeacherClasses() {
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    classService.getTeaching()
      .then((res) => setClasses(res.data.classes || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const statusMap = { active: { label: 'Đang dạy', v: 'success' }, upcoming: { label: 'Sắp tới', v: 'warning' }, finished: { label: 'Kết thúc', v: 'default' } };

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Lớp đang dạy</h1>
        <p className="text-gray-500 mt-1">{classes.length} lớp</p>
      </div>

      {loading ? (
        <div className="grid sm:grid-cols-2 gap-4">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-36" />)}</div>
      ) : classes.length === 0 ? (
        <Card className="p-8 text-center text-gray-400">Bạn chưa được phân công lớp nào.</Card>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {classes.map((cls) => (
            <Card key={cls._id} hover className="p-5">
              <div className="flex items-start justify-between mb-3">
                <h3 className="font-semibold text-gray-900">{cls.name}</h3>
                <Badge variant={statusMap[cls.status]?.v}>{statusMap[cls.status]?.label}</Badge>
              </div>
              {cls.course && <p className="text-sm text-primary font-medium mb-2">{cls.course.title}</p>}
              <div className="flex items-center gap-4 text-sm text-gray-500">
                <span className="flex items-center gap-1"><Users className="w-3.5 h-3.5" /> {cls.students?.length || 0} học viên</span>
                {cls.schedule?.[0] && (
                  <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {cls.schedule[0].day} {cls.schedule[0].time}</span>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
