import { useState, useEffect } from 'react';
import { Card, Badge, Button } from '../../components/ui';
import { materialService } from '../../services';
import { FileText, Download, Music, Video, List } from 'lucide-react';

const categoryIcons = {
  sheet_nhac: <FileText className="w-5 h-5 text-blue-500" />,
  file_nhac: <Music className="w-5 h-5 text-purple-500" />,
  video_huong_dan: <Video className="w-5 h-5 text-red-500" />,
  tai_lieu_ly_thuyet: <FileText className="w-5 h-5 text-green-500" />,
  backing_track: <Music className="w-5 h-5 text-orange-500" />,
  khac: <List className="w-5 h-5 text-gray-500" />
};

const categoryLabels = {
  sheet_nhac: 'Sheet nhạc',
  file_nhac: 'File âm thanh',
  video_huong_dan: 'Video hướng dẫn',
  tai_lieu_ly_thuyet: 'Lý thuyết',
  backing_track: 'Backing track',
  khac: 'Khác'
};

export default function MaterialLibrary() {
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await materialService.getAll();
      setMaterials(res.data.materials || res.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const handleDownload = (fileUrl) => {
    window.open(`http://localhost:5000${fileUrl}`, '_blank');
  };

  const filteredMaterials = filter === 'all' ? materials : materials.filter(m => m.category === filter);

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Thư viện Tài liệu</h1>
        <p className="text-gray-500 mt-1">Khám phá các sheet nhạc, lý thuyết và backing tracks</p>
      </div>

      <div className="flex gap-2 mb-6 overflow-x-auto pb-2">
        <button 
          onClick={() => setFilter('all')}
          className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${filter === 'all' ? 'bg-primary text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
        >
          Tất cả
        </button>
        {Object.entries(categoryLabels).map(([key, label]) => (
          <button 
            key={key}
            onClick={() => setFilter(key)}
            className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${filter === key ? 'bg-primary text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-center py-10 opacity-50">Đang tải tài liệu...</div>
      ) : filteredMaterials.length === 0 ? (
        <div className="text-center py-12 bg-gray-50 rounded-xl border border-dashed border-gray-200">
           <FileText className="w-12 h-12 text-gray-300 mx-auto mb-3" />
           <p className="text-gray-500">Chưa có tài liệu nào trong danh mục này.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredMaterials.map((mat) => (
            <Card key={mat._id} className="hover:shadow-md transition-shadow group flex flex-col h-full">
              <div className="flex items-start gap-4 p-5 flex-1">
                <div className="w-12 h-12 rounded-xl bg-gray-50 border border-gray-100 flex items-center justify-center shrink-0">
                  {categoryIcons[mat.category] || categoryIcons['khac']}
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="font-semibold text-gray-900 truncate" title={mat.title}>{mat.title}</h3>
                  <p className="text-sm text-gray-500 mt-1 mb-2 line-clamp-2">{mat.description || 'Không có mô tả'}</p>
                  
                  <div className="flex flex-wrap gap-2 mt-auto">
                    <Badge variant="default" className="text-xs bg-gray-100 text-gray-700">
                      {mat.fileSize ? `${(mat.fileSize/1024/1024).toFixed(2)} MB` : ''}
                    </Badge>
                  </div>
                </div>
              </div>
              
              <div className="px-5 py-3 border-t border-gray-50 bg-gray-50/50 flex justify-between items-center rounded-b-xl">
                 <span className="text-xs text-gray-400">
                    Bởi {mat.uploadedBy?.name || 'Admin'}
                 </span>
                 <Button size="sm" onClick={() => handleDownload(mat.fileUrl)} className="flex items-center gap-1.5 opacity-90 group-hover:opacity-100">
                   <Download className="w-3.5 h-3.5" />
                   Tải xuống
                 </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
