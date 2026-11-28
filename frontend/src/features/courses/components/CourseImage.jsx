import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import ResponsiveImage from '../../../components/ResponsiveImage.jsx';

export default function CourseImage({ src, title, className = '', compact = false, loading = 'lazy', sizes }) {
  const [failed, setFailed] = useState('');
  return <div className={`overflow-hidden bg-surface-muted ${className}`}>
    {src && failed !== src ? <ResponsiveImage src={src} alt={`Ảnh khóa học ${title || ''}`} loading={loading} sizes={sizes} className="h-full w-full object-cover" onError={() => setFailed(src)} />
      : <div role="img" aria-label={`Chưa có ảnh khóa học ${title || ''}`} className="h-full w-full flex flex-col items-center justify-center gap-2 text-slate-500"><ImageOff size={compact ? 18 : 28} strokeWidth={1.3} aria-hidden="true" />{!compact && <span className="text-xs">Chưa có ảnh khóa học</span>}</div>}
  </div>;
}
