export default function LearningProgress({ progress }) {
  const count = progress?.completedCount || 0;
  const total = progress?.totalLessons || 0;
  const percent = progress?.percentage || 0;
  return <div className="space-y-2">
    <p className="text-sm text-gray-600">Tiến độ: {count}/{total} bài ({percent}%)</p>
    <div role="progressbar" aria-label="Tiến độ học tập" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-2 rounded-full bg-gray-100 overflow-hidden">
      <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${percent}%` }} />
    </div>
    {total > 0 && count === total && <p className="text-xs font-semibold text-green-700">✓ Hoàn thành 100%</p>}
  </div>;
}
