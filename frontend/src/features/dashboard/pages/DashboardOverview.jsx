import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, GraduationCap, School, BookOpen, Wallet, RefreshCw } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { Button, Card, Select, Skeleton } from '../../../components/ui/index.jsx';
import { dashboardService } from '../api/dashboard.js';
import useRemoteData from '../../../hooks/useRemoteData.js';

const money = value => `${Number(value).toLocaleString('vi-VN')}đ`;
const count = value => Number(value).toLocaleString('vi-VN');
const shortMoney = value => value >= 1e9 ? `${count(Math.round(value / 1e8) / 10)} tỷ`
  : value >= 1e6 ? `${count(Math.round(value / 1e5) / 10)} tr`
    : value >= 1000 ? `${count(Math.round(value / 1000))} nghìn` : count(value);
const colors = ['#9a8056', '#3f5c4b', '#7d8e7d', '#888c85'];
const metrics = [
  { key: 'students', label: 'Học viên', icon: Users, color: '#3f5c4b', to: '/admin/users' },
  { key: 'teachers', label: 'Giảng viên', icon: GraduationCap, color: '#3f5c4b', to: '/admin/users' },
  { key: 'classes', label: 'Lớp học', icon: School, color: '#3f5c4b', to: '/admin/classes' },
  { key: 'courses', label: 'Khóa học', icon: BookOpen, color: '#3f5c4b', to: '/admin/courses' },
];

export default function DashboardOverview() {
  const [year, setYear] = useState(() => Number(new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())));
  const [revision, setRevision] = useState(0);
  const fetchStats = useCallback(config => dashboardService.get(year, config), [year]);
  const result = useRemoteData(JSON.stringify([year, revision]), fetchStats, true, 'Không thể tải thống kê. Vui lòng thử lại.');
  const { data, loading, error } = result;
  const refresh = () => setRevision(value => value + 1);
  return <section aria-label="Thống kê trung tâm" className="space-y-6 mb-8 min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-xl font-semibold text-slate-900">Tổng quan trung tâm</h2><p className="text-sm text-slate-500 mt-1">Số lượng hiện tại và doanh thu đã được xác nhận.</p></div>
      <Button variant="secondary" size="sm" icon={RefreshCw} disabled={loading} onClick={refresh}>Cập nhật số liệu</Button>
    </div>
    {loading ? <div role="status" aria-label="Đang tải thống kê" className="space-y-5"><div className="grid grid-cols-2 xl:grid-cols-5 gap-0 divide-x divide-border border-y border-border bg-white rounded-lg overflow-hidden">{Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-32 rounded-lg" />)}</div><Skeleton className="h-80 rounded-lg" /><span className="sr-only">Đang tải thống kê...</span></div>
      : error ? <div role="alert" className="rounded-lg bg-red-50 p-5 text-red-700"><p>{error}</p><Button className="mt-3" variant="secondary" onClick={refresh}>Thử lại thống kê</Button></div>
        : data && <>
          <div className="grid grid-cols-2 xl:grid-cols-5 gap-0 divide-x divide-border border-y border-border bg-white rounded-lg overflow-hidden">
            {metrics.map(item => <Link key={item.key} to={item.to} aria-label={`Quản lý ${item.label.toLocaleLowerCase('vi')}`} className="min-w-0">
              <div className="h-full p-5 hover:bg-surface-muted transition-colors"><item.icon className="h-4 w-4 mb-3" style={{ color: item.color }} /><p className="text-3xl font-semibold text-slate-900" data-stat={item.key}>{count(data.totals[item.key])}</p><h3 className="text-sm font-medium text-slate-500 mt-1">{item.label}</h3></div>
            </Link>)}
            <Card className="!border-0 !rounded-none p-5 min-w-0 col-span-2 xl:col-span-1 !bg-surface-muted"><Wallet className="h-4 w-4 text-primary mb-3" /><p className="text-xl font-semibold text-blue-700 break-words" data-stat="revenue">{money(data.totals.revenue)}</p><h3 className="text-sm font-medium text-slate-600 mt-1">Doanh thu đã thu</h3><p className="text-xs text-slate-500 mt-1">Toàn bộ thời gian · {count(data.totals.paidOrders)} đơn đã thanh toán</p></Card>
          </div>
          <Card className="p-4 sm:p-6 min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-4 mb-5"><div><h3 className="font-semibold text-lg text-slate-900">Doanh thu theo tháng</h3><p className="text-sm text-slate-500 mt-1">Năm {data.year}: <strong className="text-blue-700" data-stat="year-revenue">{money(data.revenue.total)}</strong> · {count(data.revenue.orders)} đơn đã thanh toán</p></div>
              <Select label="Năm thống kê" aria-label="Năm thống kê doanh thu" containerClassName="w-36" value={year} onChange={event => setYear(Number(event.target.value))} options={data.availableYears.map(value => ({ value, label: String(value) }))} />
            </div>
            <div className="flex flex-wrap gap-4 text-sm text-slate-600 mb-4"><span className="flex items-center gap-2"><span className="w-3 h-3 rounded bg-blue-600" />Khóa học & học phí</span><span className="flex items-center gap-2"><span className="w-3 h-3 rounded bg-[#7d947e]" />Tab & bản nhạc</span></div>
            {!data.revenue.total && <p role="status" className="text-sm text-slate-500 mb-3">Chưa có doanh thu trong năm {data.year}.</p>}
            <div className="h-72 sm:h-80 min-w-0" role="img" aria-label={`Biểu đồ doanh thu 12 tháng năm ${data.year}`}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={data.revenue.months} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="2 4" vertical={false} stroke="#e5e5e0" />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} minTickGap={12} />
                  <YAxis tickFormatter={shortMoney} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={64} allowDecimals={false} />
                  <Tooltip formatter={(value, name) => [money(value), name]} labelFormatter={label => `Tháng ${String(label).slice(1)}/${data.year}`} contentStyle={{ borderRadius: 7, borderColor: '#e5e5e0' }} />
                  <Bar dataKey="courses" name="Khóa học & học phí" stackId="revenue" fill="#3f5c4b" maxBarSize={42} isAnimationActive={false} />
                  <Bar dataKey="digital" name="Tab & bản nhạc" stackId="revenue" fill="#7d947e" radius={[4, 4, 0, 0]} maxBarSize={42} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="text-xs text-slate-500 mt-4">Tính theo ngày xác nhận thanh toán (giờ Việt Nam), số tiền sau giảm giá. Giỏ nhiều khóa học được tính một lần theo đơn.</p>
            {data.revenue.undated.orders > 0 && <p className="text-sm text-amber-700 mt-3">Có {count(data.revenue.undated.orders)} đơn đã thanh toán ({money(data.revenue.undated.amount)}) chưa có ngày xác nhận: đã tính vào tổng doanh thu, chưa phân bổ vào biểu đồ tháng.</p>}
            <details className="mt-4 border-t border-slate-100 pt-4"><summary className="cursor-pointer text-sm font-semibold text-blue-700">Xem số liệu theo tháng</summary><div className="overflow-x-auto mt-3"><table aria-label="Số liệu doanh thu theo tháng" className="w-full text-sm text-left"><thead><tr className="text-slate-500 border-b"><th className="p-3">Tháng</th><th className="p-3 whitespace-nowrap">Khóa học & học phí</th><th className="p-3 whitespace-nowrap">Tab & bản nhạc</th><th className="p-3">Tổng</th></tr></thead><tbody>{data.revenue.months.map(item => <tr key={item.month} className="border-b border-slate-100"><td className="p-3">{item.month}/{data.year}</td><td className="p-3 whitespace-nowrap">{money(item.courses)}</td><td className="p-3 whitespace-nowrap">{money(item.digital)}</td><td className="p-3 whitespace-nowrap font-semibold">{money(item.total)}</td></tr>)}</tbody></table></div></details>
          </Card>
          <div className="grid lg:grid-cols-2 gap-5">
            <Card className="p-4 sm:p-6 min-w-0"><h3 className="font-semibold text-lg text-slate-900">Số lượng hiện tại</h3><p className="text-sm text-slate-500 mt-1 mb-5">Học viên được đếm theo từng người, có đăng ký khóa học hoặc thuộc lớp.</p>
              <div className="h-64 min-w-0" role="img" aria-label="Biểu đồ số lượng học viên, giảng viên, lớp học và khóa học"><ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={metrics.map(item => ({ name: item.label, value: data.totals[item.key], color: item.color }))} layout="vertical" margin={{ top: 0, right: 24, bottom: 0, left: 0 }}>
                  <CartesianGrid strokeDasharray="2 4" horizontal={false} stroke="#e5e5e0" /><XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} /><YAxis type="category" dataKey="name" width={82} tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={value => [count(value), 'Số lượng']} contentStyle={{ borderRadius: 7, borderColor: '#e5e5e0' }} />
                  <Bar dataKey="value" radius={[0, 5, 5, 0]} maxBarSize={28} isAnimationActive={false}>{metrics.map(item => <Cell key={item.key} fill={item.color} />)}</Bar>
                </BarChart>
              </ResponsiveContainer></div>
            </Card>
            <Card className="p-4 sm:p-6 min-w-0"><h3 className="font-semibold text-lg text-slate-900">Trạng thái lớp học</h3><p className="text-sm text-slate-500 mt-1">Tổng cộng {count(data.totals.classes)} lớp học.</p>
              {data.totals.classes ? <div className="h-56 min-w-0" role="img" aria-label="Biểu đồ cơ cấu trạng thái lớp học"><ResponsiveContainer width="100%" height="100%" minWidth={0}><PieChart><Pie data={data.classStatus.filter(item => item.value > 0)} dataKey="value" nameKey="label" innerRadius={56} outerRadius={86} paddingAngle={3} isAnimationActive={false}>{data.classStatus.filter(item => item.value > 0).map(item => <Cell key={item.key} fill={colors[data.classStatus.indexOf(item)] || colors[3]} />)}</Pie><Tooltip formatter={value => [`${count(value)} lớp`, 'Số lượng']} contentStyle={{ borderRadius: 7 }} /></PieChart></ResponsiveContainer></div> : <div className="h-56 flex items-center justify-center text-sm text-slate-500">Chưa có lớp học để thống kê.</div>}
              <ul className="space-y-2 mt-3">{data.classStatus.map((item, index) => <li key={item.key} className="flex items-center gap-2 text-sm text-slate-600"><span className="w-3 h-3 rounded-full" style={{ background: colors[index] || colors[3] }} /><span className="flex-1">{item.label}</span><strong className="text-slate-900">{count(item.value)}</strong></li>)}</ul>
            </Card>
          </div>
          <p className="text-xs text-slate-400">Cập nhật lúc {new Date(data.generatedAt).toLocaleString('vi-VN', { timeZone: data.timeZone })}. Số lượng phản ánh dữ liệu hiện tại; bộ chọn năm áp dụng cho doanh thu.</p>
        </>}
  </section>;
}
