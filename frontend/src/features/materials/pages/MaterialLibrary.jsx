import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useState, useEffect } from 'react';
import { Card, Badge, Button, Input } from '../../../components/ui/index.jsx';
import { materialService } from '../api/material.js';
import { FileText, Music, Video, List, Search } from 'lucide-react';
import { matchesSearch } from '../../../utils/search.js';
import MaterialActions from '../components/MaterialActions.jsx';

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
  const [search, setSearch] = useState('');
  const [loadError, setLoadError] = useState('');

  const loadData = async () => {
    setLoading(true); setLoadError('');
    try {
      const res = await materialService.getAll();
      setMaterials(res.data.materials || res.data || []);
    } catch (err) {
      setLoadError(err.response?.data?.message || 'Không thể tải tài liệu. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const filteredMaterials = materials.filter(material => (filter === 'all' || material.category === filter) && matchesSearch([
    material.title, material.description, material.originalName, material.course?.title,
    material.uploadedBy?.name, ...(material.tags || []),
  ], search));

  return (
    <div>
      <PageHeader title={<>Thư viện Tài liệu</>} description={<>Khám phá các sheet nhạc, lý thuyết và backing tracks</>} />

      <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 mb-5 flex flex-col sm:flex-row gap-4 sm:items-end">
        <Input label="Tìm kiếm tài liệu" aria-label="Tìm kiếm tài liệu" type="search" icon={Search} containerClassName="flex-1 min-w-0" maxLength={200} placeholder="Tên tài liệu, tên file, mô tả, khóa học hoặc người tải lên..." value={search} onChange={e => setSearch(e.target.value)} />
        <Button variant="secondary" disabled={!search} onClick={() => setSearch('')}>Xóa tìm kiếm</Button>
      </div>
      <div className="flex gap-2 mb-6 overflow-x-auto pb-2" role="group" aria-label="Loại tài liệu">
        <button
          onClick={() => setFilter('all')}
          aria-pressed={filter === 'all'}
          className={`px-4 py-2 rounded-md text-sm font-medium whitespace-nowrap transition-colors ${filter === 'all' ? 'bg-primary text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
        >
          Tất cả
        </button>
        {Object.entries(categoryLabels).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            aria-pressed={filter === key}
            className={`px-4 py-2 rounded-md text-sm font-medium whitespace-nowrap transition-colors ${filter === key ? 'bg-primary text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {loadError ? <div role="alert" className="bg-red-50 text-red-700 rounded-xl p-4"><p>{loadError}</p><Button className="mt-3" variant="secondary" onClick={loadData}>Tải lại tài liệu</Button></div> : loading ? (
        <div className="text-center py-10 opacity-50">Đang tải tài liệu...</div>
      ) : filteredMaterials.length === 0 ? (
        <div className="text-center py-12 bg-gray-50 rounded-xl border border-dashed border-gray-200">
           <FileText className="w-12 h-12 text-gray-300 mx-auto mb-3" />
           <p className="text-gray-500">{search.trim() ? 'Không tìm thấy tài liệu phù hợp trong danh mục này.' : 'Chưa có tài liệu nào trong danh mục này.'}</p>
        </div>
      ) : (
        <div><p role="status" className="text-sm text-slate-500 mb-3">Tìm thấy {filteredMaterials.length}/{materials.length} tài liệu</p><div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredMaterials.map((mat) => (
            <Card key={mat._id} className="hover:shadow-none transition-shadow group flex flex-col h-full">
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

              <div className="px-5 py-3 border-t border-gray-50 bg-gray-50/50 flex flex-wrap gap-3 justify-between items-center rounded-b-xl">
                 <span className="text-xs text-gray-400">
                    Bởi {mat.uploadedBy?.name || 'Admin'}
                 </span>
                 <MaterialActions material={mat} />
              </div>
            </Card>
          ))}
        </div></div>
      )}
    </div>
  );
}
