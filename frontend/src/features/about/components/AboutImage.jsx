import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import ResponsiveImage from '../../../components/ResponsiveImage.jsx';

export default function AboutImage({ src, alt, className = '', loading = 'lazy', sizes, emptyMessage = 'Ảnh đang được cập nhật' }) {
  const [failed, setFailed] = useState('');
  return <div className={`overflow-hidden bg-surface-muted ${className}`}>
    {src && failed !== src ? <ResponsiveImage src={src} alt={alt} loading={loading} sizes={sizes} className="w-full h-full object-cover" onError={() => setFailed(src)} />
      : <div role="img" aria-label={emptyMessage} className="h-full w-full min-h-24 flex flex-col justify-center items-center gap-3 text-center p-5 text-slate-500"><ImageOff size={26} strokeWidth={1.2} aria-hidden="true" /><span className="text-xs max-w-48">{emptyMessage}</span></div>}
  </div>;
}
