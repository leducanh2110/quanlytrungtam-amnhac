import { useState, useEffect, useMemo } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { Button, Card, Skeleton, Input, Modal } from '../../components/ui';
import { courseService, learningPathService, enrollmentService, classService, userService } from '../../services';
import { Clock, DollarSign, User, CheckCircle, Video, Key, Users, CreditCard, Mail, CalendarClock, MapPin } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

const DAY_VI = {
  Monday: 'Thứ 2',
  Tuesday: 'Thứ 3',
  Wednesday: 'Thứ 4',
  Thursday: 'Thứ 5',
  Friday: 'Thứ 6',
  Saturday: 'Thứ 7',
  Sunday: 'Chủ nhật',
};

function formatSchedule(schedule) {
  if (!schedule?.length) return 'Lịch cụ thể trung tâm sẽ thông báo sau';
  return schedule
    .map((s) => {
      const day = DAY_VI[s.day] || s.day || '';
      const t = s.time ? ` ${s.time}` : '';
      const r = s.room ? ` · ${s.room}` : '';
      return `${day}${t}${r}`;
    })
    .join(' · ');
}

function spotsLeft(c) {
  const taken = c.students?.length ?? 0;
  const max = c.maxStudents ?? 10;
  return Math.max(0, max - taken);
}

const PAYMENT_METHODS = [
  { id: 'bank', label: 'Chuyển khoản ngân hàng' },
  { id: 'momo', label: 'Ví MoMo' },
  { id: 'card', label: 'Thẻ (QR cổng thanh toán)' },
];

function buildQrPayload({ courseId, courseTitle, amountVnd, orderRef, method }) {
  const title = (courseTitle || 'Khoa hoc').slice(0, 72);
  return `GUITAR-CENTER|${courseId}|${orderRef}|${amountVnd}VND|${method}|${title}`;
}

function qrCodeImageUrl(payload) {
  return `https://api.qrserver.com/v1/create-qr-code/?size=220x220&ecc=M&data=${encodeURIComponent(payload)}`;
}

function isValidEmail(s) {
  return /^\S+@\S+\.\S+$/.test(String(s).trim());
}

export default function CourseDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuth();

  const [course, setCourse] = useState(null);
  const [learningPath, setLearningPath] = useState(null);
  const [classes, setClasses] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [redeemCode, setRedeemCode] = useState('');
  const [isRedeeming, setIsRedeeming] = useState(false);

  const [showOnlineModal, setShowOnlineModal] = useState(false);
  /** method: chọn cách + email | qr: quét mã | done: đã có mã */
  const [onlineStep, setOnlineStep] = useState('method');
  const [paymentMethod, setPaymentMethod] = useState('bank');
  const [notifyEmail, setNotifyEmail] = useState('');
  const [paymentOrderRef, setPaymentOrderRef] = useState('');
  const [isBuying, setIsBuying] = useState(false);
  const [buyResult, setBuyResult] = useState(null);

  const [showAuthGate, setShowAuthGate] = useState(false);
  const [authGateFor, setAuthGateFor] = useState('online');

  const [showOfflineModal, setShowOfflineModal] = useState(false);
  const [offlineType, setOfflineType] = useState('offline_class');
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedTeacher, setSelectedTeacher] = useState('');
  const [preferredSlot, setPreferredSlot] = useState('');
  const [preferredNote, setPreferredNote] = useState('');
  const [isRegisteringOffline, setIsRegisteringOffline] = useState(false);

  const availableClasses = useMemo(
    () => classes.filter((c) => spotsLeft(c) > 0),
    [classes]
  );

  const amountVnd = course?.price != null ? Number(course.price) : 0;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      courseService.getById(id),
      learningPathService.getByCourse(id).catch(() => ({ data: { learningPaths: [] } })),
      classService.getByCourse(id).catch(() => ({ data: { classes: [] } })),
      userService.getTeachersPublic().catch(() => ({ data: { teachers: [] } })),
    ])
      .then(([courseRes, lpRes, classRes, teacherRes]) => {
        if (cancelled) return;
        setCourse(courseRes.data);
        if (lpRes.data.learningPaths?.length > 0) {
          setLearningPath(lpRes.data.learningPaths[0]);
        } else {
          setLearningPath(null);
        }
        setClasses(classRes.data.classes || []);
        setTeachers(teacherRes.data.teachers || []);
      })
      .catch(() => {
        if (!cancelled) setCourse(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    if (user?.email) setNotifyEmail(user.email);
  }, [user?.email]);

  const resetOnlineModal = () => {
    setOnlineStep('method');
    setPaymentMethod('bank');
    setBuyResult(null);
    setPaymentOrderRef('');
    if (user?.email) setNotifyEmail(user.email);
    else setNotifyEmail('');
  };

  const openAuthGate = (forWhat) => {
    setAuthGateFor(forWhat);
    setShowAuthGate(true);
  };

  const openOnlineModal = () => {
    if (!isAuthenticated) {
      openAuthGate('online');
      return;
    }
    resetOnlineModal();
    setShowOnlineModal(true);
  };

  const closeOnlineModal = () => {
    setShowOnlineModal(false);
    resetOnlineModal();
  };

  const goToAuthRegister = () => {
    setShowAuthGate(false);
    navigate('/register', { state: { from: `/courses/${id}` } });
  };

  const goToAuthLogin = () => {
    setShowAuthGate(false);
    navigate('/login', { state: { from: `/courses/${id}` } });
  };

  const issueCodeAfterPayment = async () => {
    if (!notifyEmail.trim()) {
      alert('Vui lòng nhập email nhận mã khóa học.');
      return;
    }
    if (!isValidEmail(notifyEmail)) {
      alert('Email không hợp lệ.');
      return;
    }
    setIsBuying(true);
    try {
      const res = await enrollmentService.buyOnline({ courseId: id, email: notifyEmail.trim() });
      setBuyResult(res.data);
      setOnlineStep('done');
    } catch (error) {
      alert(error.response?.data?.message || 'Không tạo được mã. Vui lòng thử lại.');
    } finally {
      setIsBuying(false);
    }
  };

  /** Từ bước chọn phương thức: khóa trả phí → QR; miễn phí → gửi mã luôn */
  const proceedFromMethodStep = async () => {
    if (!notifyEmail.trim() || !isValidEmail(notifyEmail)) {
      alert('Vui lòng nhập email hợp lệ để nhận mã sau khi thanh toán.');
      return;
    }
    if (amountVnd <= 0) {
      await issueCodeAfterPayment();
      return;
    }
    const ref = `GC-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`.toUpperCase();
    setPaymentOrderRef(ref);
    setOnlineStep('qr');
  };

  const handleRedeemCode = async () => {
    if (!isAuthenticated) {
      openAuthGate('redeem');
      return;
    }
    if (!redeemCode.trim()) {
      alert('Vui lòng nhập mã kích hoạt!');
      return;
    }

    setIsRedeeming(true);
    try {
      await enrollmentService.redeemCode({ code: redeemCode.trim() });
      alert('Bạn đã kích hoạt quyền truy cập khóa học online này!');
      setRedeemCode('');
    } catch (error) {
      alert(error.response?.data?.message || 'Mã không hợp lệ hoặc đã dùng.');
    } finally {
      setIsRedeeming(false);
    }
  };

  const openOfflineModal = () => {
    if (!isAuthenticated) {
      openAuthGate('offline');
      return;
    }
    setOfflineType('offline_class');
    setSelectedClass('');
    setSelectedTeacher('');
    setPreferredSlot('');
    setPreferredNote('');
    setShowOfflineModal(true);
  };

  const handleRegisterOffline = async (e) => {
    e.preventDefault();

    if (offlineType === 'offline_class' && !selectedClass) {
      alert('Vui lòng chọn lớp học.');
      return;
    }
    let preferredTime = '';
    if (offlineType === 'offline_1v1') {
      if (!selectedTeacher) {
        alert('Vui lòng chọn giảng viên.');
        return;
      }
      const slotPart = preferredSlot ? `Buổi đề xuất: ${preferredSlot}` : '';
      const notePart = preferredNote.trim() ? `Ghi chú khung giờ: ${preferredNote.trim()}` : '';
      preferredTime = [slotPart, notePart].filter(Boolean).join(' | ');
      if (!preferredTime) {
        alert('Vui lòng chọn thời gian buổi học hoặc mô tả lịch rảnh của bạn.');
        return;
      }
    }

    setIsRegisteringOffline(true);
    try {
      await enrollmentService.registerOffline({
        courseId: id,
        type: offlineType,
        classId: offlineType === 'offline_class' ? selectedClass : null,
        teacherId: offlineType === 'offline_1v1' ? selectedTeacher : null,
        preferredTime,
      });
      alert('Đăng ký đã gửi! Trung tâm sẽ liên hệ xác nhận lịch và học phí offline.');
      setShowOfflineModal(false);
    } catch (error) {
      alert(error.response?.data?.message || 'Gửi đăng ký thất bại.');
    } finally {
      setIsRegisteringOffline(false);
    }
  };

  const priceLabel = course?.price != null ? `${Number(course.price).toLocaleString('vi-VN')}đ` : 'Miễn phí';

  const qrPayload =
    course && paymentOrderRef
      ? buildQrPayload({
          courseId: id,
          courseTitle: course.title,
          amountVnd,
          orderRef: paymentOrderRef,
          method: paymentMethod,
        })
      : '';

  const onlineModalTitle =
    onlineStep === 'method'
      ? 'Mua khóa học online'
      : onlineStep === 'qr'
        ? 'Quét mã QR thanh toán'
        : 'Đã gửi mã khóa học';

  const authGateCopy = {
    online: {
      title: 'Cần tài khoản để mua khóa online',
      body: 'Khách vãng lai vui lòng đăng ký tài khoản (hoặc đăng nhập). Sau đó bạn có thể thanh toán qua mã QR và nhận mã khóa học qua email.',
    },
    offline: {
      title: 'Cần tài khoản để đăng ký học offline',
      body: 'Vui lòng đăng ký hoặc đăng nhập để gửi yêu cầu học tại trung tâm.',
    },
    redeem: {
      title: 'Đăng nhập để kích hoạt mã',
      body: 'Nhập mã kích hoạt cần tài khoản học viên. Vui lòng đăng nhập hoặc đăng ký nếu bạn chưa có tài khoản.',
    },
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-4">
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (!course) {
    return <div className="text-center py-20 text-gray-500">Không tìm thấy khóa học.</div>;
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12">
      <div className="flex items-center gap-2 text-sm text-gray-400 mb-6">
        <Link to="/courses" className="hover:text-gray-600">
          Khóa học
        </Link>
        <span>/</span>
        <span className="text-gray-700">{course.title}</span>
      </div>

      <div className="mb-8">
        <h1 className="text-4xl font-extrabold text-gray-900 mb-4">{course.title}</h1>
        <div className="flex flex-wrap gap-4 text-sm text-gray-600 bg-white p-3 inline-flex rounded-xl shadow-sm border">
          <span className="flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-primary" /> {course.duration || 'N/A'}
          </span>
          <span className="flex items-center gap-1.5">
            <DollarSign className="w-4 h-4 text-green-600" /> {priceLabel}
          </span>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-8">
          <Card className="p-6">
            <h2 className="text-xl font-bold text-gray-900 mb-4">Mô tả chi tiết</h2>
            <p className="text-gray-700 leading-relaxed whitespace-pre-wrap">
              {course.description || 'Chưa có mô tả chi tiết cho khóa học này.'}
            </p>
          </Card>

          {learningPath && learningPath.topics?.length > 0 && (
            <Card className="p-6">
              <h2 className="text-xl font-bold text-gray-900 mb-6">Lộ trình đào tạo</h2>
              <div className="space-y-4 border-l-2 border-blue-100 ml-3 pl-5">
                {learningPath.topics.map((topic, i) => (
                  <div key={i} className="relative">
                    <div className="absolute -left-[30px] top-1 w-5 h-5 rounded-full bg-blue-500 text-white flex items-center justify-center text-xs font-bold ring-4 ring-white">
                      {topic.weekNumber}
                    </div>
                    <h3 className="font-semibold text-gray-900">{topic.title}</h3>
                    <p className="text-sm text-gray-600 mt-1">{topic.description}</p>
                    {topic.objectives?.length > 0 && (
                      <ul className="mt-2 space-y-1">
                        {topic.objectives.map((obj, j) => (
                          <li key={j} className="flex items-center gap-2 text-sm text-gray-600">
                            <CheckCircle className="w-4 h-4 text-green-500 shrink-0" /> {obj}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card className="p-5 border-blue-100 shadow-blue-50">
            <div className="flex items-center gap-2 text-blue-700 font-bold mb-3 bg-blue-50 p-2 rounded-lg">
              <Video className="w-5 h-5 shrink-0" /> Học online
            </div>
            <p className="text-sm text-gray-600 mb-4">
              Xem khóa học không cần đăng nhập. Để mua: tạo tài khoản → chọn hình thức thanh toán → quét QR → sau khi thanh toán xong hệ thống gửi mã về email (demo hiển thị trên màn hình).
            </p>
            <Button className="w-full text-base h-11 mb-4 bg-blue-600 hover:bg-blue-700" onClick={openOnlineModal}>
              Đăng ký khóa học online
            </Button>

            <div className="relative flex py-3 items-center">
              <div className="flex-grow border-t border-gray-200" />
              <span className="flex-shrink-0 mx-3 text-gray-400 text-xs text-center">Đã có mã? Nhập bên dưới</span>
              <div className="flex-grow border-t border-gray-200" />
            </div>

            <Input
              placeholder="VD: ONLINE-AB12CD34"
              value={redeemCode}
              onChange={(e) => setRedeemCode(e.target.value)}
              className="mb-2"
            />
            <Button className="w-full" variant="outline" loading={isRedeeming} onClick={handleRedeemCode}>
              <Key className="w-4 h-4 mr-2 shrink-0" /> Nhập mã để tham gia khóa online
            </Button>
          </Card>

          <Card className="p-5 border-orange-100 shadow-orange-50">
            <div className="flex items-center gap-2 text-orange-700 font-bold mb-3 bg-orange-50 p-2 rounded-lg">
              <Users className="w-5 h-5 shrink-0" /> Học offline tại trung tâm
            </div>
            <p className="text-sm text-gray-600 mb-4">
              Theo lớp đã mở (có lịch cố định) hoặc học 1 kèm 1 — chọn giảng viên và thời gian phù hợp.
            </p>
            <Button
              className="w-full text-base h-11 bg-orange-600 hover:bg-orange-700 text-white border-0"
              onClick={openOfflineModal}
            >
              Đăng ký học offline
            </Button>
          </Card>
        </div>
      </div>

      <Modal isOpen={showOnlineModal} onClose={closeOnlineModal} title={onlineModalTitle} size="md">
        {onlineStep === 'method' && (
          <div className="space-y-5">
            <p className="text-sm text-gray-600">
              {amountVnd > 0 ? (
                <>
                  Chọn cách thanh toán và nhập email nhận mã. Bước tiếp theo hiển thị <strong>mã QR</strong>; chỉ sau khi
                  bạn xác nhận đã thanh toán, hệ thống mới tạo và gửi mã (tích hợp thật sẽ bắt sự kiện từ ngân hàng /
                  ví).
                </>
              ) : (
                <>Khóa miễn phí — nhập email để nhận mã kích hoạt.</>
              )}
            </p>
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 flex justify-between items-center gap-3">
              <span className="text-gray-700 font-medium text-sm min-w-0">{course.title}</span>
              <span className="text-lg font-bold text-gray-900 shrink-0">{priceLabel}</span>
            </div>

            <Input
              label="Email nhận mã khóa học"
              type="email"
              placeholder="ban@email.com"
              value={notifyEmail}
              onChange={(e) => setNotifyEmail(e.target.value)}
              required
            />

            {amountVnd > 0 && (
              <div className="space-y-2">
                <span className="text-sm font-medium text-gray-700 flex items-center gap-2">
                  <CreditCard className="w-4 h-4" /> Hình thức thanh toán
                </span>
                <div className="space-y-2">
                  {PAYMENT_METHODS.map((m) => (
                    <label
                      key={m.id}
                      className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                        paymentMethod === m.id ? 'border-primary bg-primary/5' : 'border-gray-200 hover:bg-gray-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="pay"
                        className="text-primary"
                        checked={paymentMethod === m.id}
                        onChange={() => setPaymentMethod(m.id)}
                      />
                      <span className="text-sm text-gray-800">{m.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-lg p-3">
              Demo: QR chứa thông tin đơn giản để quét thử. Kết nối VietQR / MoMo / webhook ngân hàng sẽ xác nhận thanh
              toán tự động thay cho nút &quot;Đã thanh toán&quot;.
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={closeOnlineModal}>
                Hủy
              </Button>
              <Button type="button" onClick={proceedFromMethodStep} loading={isBuying}>
                {amountVnd > 0 ? 'Tiếp tục — hiện mã QR' : 'Gửi mã về email'}
              </Button>
            </div>
          </div>
        )}

        {onlineStep === 'qr' && (
          <div className="space-y-5">
            <p className="text-sm text-gray-600">
              Quét mã bằng app ngân hàng hoặc ví. Nội dung chuyển khoản ghi đúng mã đơn <strong>{paymentOrderRef}</strong>{' '}
              để trung tâm đối soát.
            </p>
            <div className="flex flex-col items-center gap-3">
              <div className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
                <img
                  src={qrCodeImageUrl(qrPayload)}
                  alt="Mã QR thanh toán"
                  className="w-[220px] h-[220px]"
                  width={220}
                  height={220}
                />
              </div>
              <div className="text-xs text-gray-600 text-center max-w-sm font-mono break-all">{qrPayload}</div>
            </div>
            <ul className="text-sm text-gray-600 space-y-1 list-disc pl-5">
              <li>Số tiền: {priceLabel}</li>
              <li>Mã tham chiếu: {paymentOrderRef}</li>
              <li>Email nhận mã: {notifyEmail}</li>
            </ul>
            <div className="flex flex-col sm:flex-row justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setOnlineStep('method')}>
                Quay lại
              </Button>
              <Button type="button" onClick={issueCodeAfterPayment} loading={isBuying}>
                <Mail className="w-4 h-4 mr-2" />
                Tôi đã thanh toán xong — gửi mã
              </Button>
            </div>
          </div>
        )}

        {onlineStep === 'done' && buyResult?.mockEmailData && (
          <div className="space-y-4">
            <p className="text-sm text-green-700 font-medium">
              Sau khi thanh toán được xác nhận, mã đã được tạo. Nội dung email (demo):
            </p>
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm space-y-2 font-mono break-all">
              <div>
                <span className="text-gray-500">To: </span>
                {buyResult.mockEmailData.to}
              </div>
              <div>
                <span className="text-gray-500">Tiêu đề: </span>
                {buyResult.mockEmailData.subject}
              </div>
              <div className="pt-2 border-t border-gray-200">
                <span className="text-gray-500 block mb-1">Mã kích hoạt</span>
                <span className="text-lg font-bold text-primary">{buyResult.mockEmailData.code}</span>
              </div>
              {buyResult.mockEmailData.body && (
                <pre className="whitespace-pre-wrap text-xs text-gray-700 mt-2 font-sans">{buyResult.mockEmailData.body}</pre>
              )}
            </div>
            <p className="text-xs text-gray-500">
              Khi tích hợp email thật, mã sẽ được gửi tự động tới hộp thư sau webhook thanh toán.
            </p>
            <Button className="w-full" onClick={closeOnlineModal}>
              Đóng
            </Button>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={showAuthGate}
        onClose={() => setShowAuthGate(false)}
        title={authGateCopy[authGateFor]?.title || 'Cần tài khoản'}
        size="sm"
      >
        <p className="text-sm text-gray-600 mb-6">{authGateCopy[authGateFor]?.body}</p>
        <div className="flex flex-col sm:flex-row gap-2 justify-end">
          <Button variant="outline" className="w-full sm:w-auto" onClick={goToAuthLogin}>
            Đăng nhập
          </Button>
          <Button className="w-full sm:w-auto" onClick={goToAuthRegister}>
            Đăng ký tài khoản
          </Button>
        </div>
      </Modal>

      {showOfflineModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setShowOfflineModal(false)} />
          <div className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl p-6 animate-fadeIn max-h-[90vh] overflow-y-auto">
            <h2 className="text-2xl font-bold text-gray-900 mb-2">Đăng ký học offline</h2>
            <p className="text-sm text-gray-500 mb-6">Trung tâm duyệt đơn và liên hệ xác nhận lịch / học phí.</p>
            <form onSubmit={handleRegisterOffline} className="space-y-5">
              <div className="flex gap-3">
                <label
                  className={`flex-1 flex flex-col items-center justify-center border-2 rounded-xl p-4 cursor-pointer transition-all ${
                    offlineType === 'offline_class' ? 'border-primary bg-primary/5 text-primary' : 'border-gray-200'
                  }`}
                >
                  <input
                    type="radio"
                    name="otype"
                    className="hidden"
                    checked={offlineType === 'offline_class'}
                    onChange={() => setOfflineType('offline_class')}
                  />
                  <Users className="w-6 h-6 mb-2" />
                  <span className="font-semibold text-sm text-center">Học theo lớp</span>
                  <span className="text-xs text-gray-500 text-center mt-1">Lịch cố định do trung tâm mở</span>
                </label>
                <label
                  className={`flex-1 flex flex-col items-center justify-center border-2 rounded-xl p-4 cursor-pointer transition-all ${
                    offlineType === 'offline_1v1' ? 'border-primary bg-primary/5 text-primary' : 'border-gray-200'
                  }`}
                >
                  <input
                    type="radio"
                    name="otype"
                    className="hidden"
                    checked={offlineType === 'offline_1v1'}
                    onChange={() => setOfflineType('offline_1v1')}
                  />
                  <User className="w-6 h-6 mb-2" />
                  <span className="font-semibold text-sm text-center">Học 1 kèm 1</span>
                  <span className="text-xs text-gray-500 text-center mt-1">Chọn GV & thời gian linh hoạt</span>
                </label>
              </div>

              {offlineType === 'offline_class' ? (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Chọn lớp còn chỗ</label>
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {availableClasses.length === 0 ? (
                      <p className="text-sm text-amber-700 bg-amber-50 border border-amber-100 rounded-lg p-3">
                        Hiện không có lớp nào còn chỗ cho khóa này. Bạn có thể chọn học 1 kèm 1 hoặc quay lại sau.
                      </p>
                    ) : (
                      availableClasses.map((c) => (
                        <label
                          key={c._id}
                          className={`flex gap-3 p-3 rounded-xl border cursor-pointer text-sm ${
                            selectedClass === c._id ? 'border-primary bg-primary/5' : 'border-gray-200 hover:bg-gray-50'
                          }`}
                        >
                          <input
                            type="radio"
                            name="cls"
                            className="mt-1"
                            checked={selectedClass === c._id}
                            onChange={() => setSelectedClass(c._id)}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-gray-900">{c.name}</div>
                            <div className="text-gray-600 mt-1 flex items-start gap-1">
                              <CalendarClock className="w-4 h-4 shrink-0 mt-0.5 text-gray-400" />
                              <span>{formatSchedule(c.schedule)}</span>
                            </div>
                            {c.teacher?.name && (
                              <div className="text-gray-600 mt-1 flex items-center gap-1">
                                <User className="w-4 h-4 text-gray-400 shrink-0" />
                                {c.teacher.name}
                              </div>
                            )}
                            <div className="text-xs text-gray-500 mt-1 flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5" />
                              Còn {spotsLeft(c)} / {c.maxStudents ?? 10} chỗ
                            </div>
                          </div>
                        </label>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Giảng viên</label>
                    <select
                      className="w-full border-gray-300 rounded-lg shadow-sm p-2.5 text-sm border"
                      value={selectedTeacher}
                      onChange={(e) => setSelectedTeacher(e.target.value)}
                      required
                    >
                      <option value="">— Chọn giảng viên —</option>
                      {teachers.map((t) => (
                        <option key={t._id} value={t._id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Thời gian buổi học đề xuất</label>
                    <Input
                      type="datetime-local"
                      value={preferredSlot}
                      onChange={(e) => setPreferredSlot(e.target.value)}
                    />
                    <p className="text-xs text-gray-500 mt-1">Chọn một mốc cụ thể hoặc để trống và mô tả bên dưới.</p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Khung giờ / lịch rảnh của bạn</label>
                    <textarea
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm min-h-[88px] focus:outline-none focus:ring-2 focus:ring-primary/20"
                      placeholder="VD: Tối thứ 3, thứ 5 sau 19h; cuối tuần sáng 9–11h..."
                      value={preferredNote}
                      onChange={(e) => setPreferredNote(e.target.value)}
                    />
                  </div>
                </>
              )}

              <div className="flex justify-end gap-3 pt-2 border-t border-gray-100">
                <Button type="button" variant="ghost" onClick={() => setShowOfflineModal(false)}>
                  Hủy
                </Button>
                <Button
                  type="submit"
                  loading={isRegisteringOffline}
                  disabled={offlineType === 'offline_class' && availableClasses.length === 0}
                >
                  Gửi đăng ký
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
