import { useState } from 'react';
import { FileMusic } from 'lucide-react';
import ResponsiveImage from '../../../components/ResponsiveImage.jsx';

export default function ProductImage({ src, title, className = '', loading = 'lazy' }) {
  const [failed, setFailed] = useState('');
  return <div className={`overflow-hidden bg-surface-muted flex items-center justify-center ${className}`}>
    {src && failed !== src ? <ResponsiveImage src={src} alt={`Ảnh tab / bản nhạc ${title || ''}`} loading={loading} className="h-full w-full object-cover" onError={() => setFailed(src)} />
      : <div className="p-4 text-center text-slate-500"><FileMusic aria-hidden="true" className="w-7 h-7 mx-auto mb-2" /><span className="text-xs">Ảnh sản phẩm đang được cập nhật</span></div>}
  </div>;
}
