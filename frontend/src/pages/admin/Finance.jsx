import { useState, useEffect } from 'react';
import { Card, Skeleton } from '../../components/ui';
import { financeService } from '../../services';
import { TrendingUp, TrendingDown, DollarSign } from 'lucide-react';
import { 
  BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer, 
  AreaChart, Area
} from 'recharts';

export default function Finance() {
  const [overview, setOverview] = useState(null);
  const [monthly, setMonthly] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      financeService.getOverview(),
      financeService.getMonthly({ year: new Date().getFullYear() }),
    ]).then(([ovRes, mRes]) => {
      setOverview(ovRes.data);
      setMonthly(mRes.data);
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const fmt = (n) => (n || 0).toLocaleString() + 'đ';

  const CustomTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-white p-3 border border-gray-100 shadow-lg rounded-xl">
          <p className="font-semibold text-gray-900 mb-2">Tháng {label}</p>
          {payload.map((entry, index) => (
            <p key={index} className="text-sm font-medium" style={{ color: entry.color }}>
              {entry.name}: {fmt(entry.value)}
            </p>
          ))}
        </div>
      );
    }
    return null;
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid sm:grid-cols-3 gap-6">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-28" />)}</div>
        <Skeleton className="h-[400px]" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Thống kê & Tài chính</h1>
          <p className="text-gray-500 mt-1">Tổng quan hoạt động kinh doanh và học phí</p>
        </div>
        <div className="text-right">
           <p className="text-sm text-gray-500">Năm tài chính</p>
           <p className="text-lg font-bold text-gray-900">{monthly?.year || new Date().getFullYear()}</p>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid sm:grid-cols-3 gap-6 mb-8">
        <Card className="p-6 bg-gradient-to-br from-white to-green-50/50 border-green-100">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500 mb-1">Tổng Thu (Tháng này)</p>
              <p className="text-3xl font-black text-gray-900">{fmt(overview?.totalIncome)}</p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-green-100 flex items-center justify-center shrink-0">
               <TrendingUp className="w-6 h-6 text-green-600" />
            </div>
          </div>
        </Card>
        
        <Card className="p-6 bg-gradient-to-br from-white to-red-50/50 border-red-100">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500 mb-1">Tổng Chi (Tháng này)</p>
              <p className="text-3xl font-black text-gray-900">{fmt(overview?.totalExpense)}</p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-red-100 flex items-center justify-center shrink-0">
               <TrendingDown className="w-6 h-6 text-red-600" />
            </div>
          </div>
        </Card>

        <Card className="p-6 bg-gradient-to-br from-white to-blue-50/50 border-blue-100 relative overflow-hidden">
          <div className="relative z-10 flex items-start justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500 mb-1">Lợi Nhuận</p>
              <p className={`text-3xl font-black ${(overview?.profit || 0) >= 0 ? 'text-primary' : 'text-red-600'}`}>{fmt(overview?.profit)}</p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-blue-100 flex items-center justify-center shrink-0">
               <DollarSign className="w-6 h-6 text-primary" />
            </div>
          </div>
        </Card>
      </div>

      {/* Charts */}
      {monthly && monthly.months && (
        <div className="grid lg:grid-cols-2 gap-6">
          <Card className="p-6">
            <h3 className="font-semibold text-gray-900 mb-6 text-lg">Biểu đồ Lợi nhuận & Doanh thu</h3>
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={monthly.months} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorIncome" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563eb" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#2563eb" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                  <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#6B7280' }} dy={10} />
                  <YAxis tickFormatter={(v) => (v / 1000000) + 'M'} axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#6B7280' }} dx={-10} />
                  <Tooltip content={<CustomTooltip />} />
                  <Area type="monotone" name="Doanh thu" dataKey="income" stroke="#2563eb" strokeWidth={3} fillOpacity={1} fill="url(#colorIncome)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-6">
            <h3 className="font-semibold text-gray-900 mb-6 text-lg">So sánh Thu / Chi</h3>
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly.months} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                  <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#6B7280' }} dy={10} />
                  <YAxis tickFormatter={(v) => (v / 1000000) + 'M'} axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#6B7280' }} dx={-10} />
                  <Tooltip content={<CustomTooltip />} cursor={{ fill: '#F3F4F6' }} />
                  <Bar dataKey="income" name="Thu" fill="#10B981" radius={[4, 4, 0, 0]} maxBarSize={40} />
                  <Bar dataKey="expense" name="Chi" fill="#EF4444" radius={[4, 4, 0, 0]} maxBarSize={40} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
