import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { monthlyFeeService } from '../api/monthlyFee.js';

export default function MonthlyFeeBanner() {
  const [summary, setSummary] = useState(null);
  useEffect(() => {
    let active = true;
    const update = async () => {
      if (document.hidden) return;
      try { const { data } = await monthlyFeeService.mine({ limit: 1 }); if (active) setSummary(data.summary); }
      catch { /* The tuition page exposes errors/retry without blocking navigation. */ }
    };
    update(); const timer = setInterval(update, 30000);
    window.addEventListener('focus', update); window.addEventListener('monthly-fees:update', update);
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', update); window.removeEventListener('monthly-fees:update', update); };
  }, []);
  if (!summary?.unpaidCount) return null;
  return <div className={`mb-6 rounded-xl p-4 text-sm flex flex-wrap gap-3 justify-between items-center ${summary.overdueCount ? 'bg-red-50 text-red-800 border border-red-100' : 'bg-amber-50 text-amber-800 border border-amber-100'}`} role="status"><p>{summary.overdueCount ? `Bạn có ${summary.overdueCount} khoản học phí quá hạn. Quyền học liên quan đang tạm dừng.` : `Bạn có ${summary.unpaidCount} thông báo học phí chưa thanh toán.`}</p><Link to="/student/tuition" className="font-bold underline">Xem & thanh toán học phí</Link></div>;
}
