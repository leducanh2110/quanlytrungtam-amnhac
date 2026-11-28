import { useState, useEffect, useCallback } from 'react';
import { Button, Card, Input, Select, Skeleton } from '../../../components/ui/index.jsx';
import { categoryService } from '../api/category.js';
import { courseService } from '../api/course.js';
import { Search, SlidersHorizontal } from 'lucide-react';
import CourseCard from '../components/CourseCard.jsx';
import useRemoteData from '../../../hooks/useRemoteData.js';
import SEO from '../../../components/SEO.jsx';
import Pagination from '../../../components/Pagination.jsx';

const initialFilters = { search: '', category: '', minPrice: '', maxPrice: '', sort: 'newest', page: 1 };
const loadCategories = config => categoryService.getAll(config);

export default function CourseList() {
  const [categoryRetry, setCategoryRetry] = useState(0);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(initialFilters);
  const [retry, setRetry] = useState(0);
  const [advanced, setAdvanced] = useState(false);
  const invalidPrice = [filters.minPrice, filters.maxPrice]
    .some(value => value !== '' && (!Number.isSafeInteger(Number(value)) || Number(value) < 0));
  const priceError = invalidPrice ? 'Giá phải là số nguyên không âm.'
    : filters.minPrice !== '' && filters.maxPrice !== '' && Number(filters.minPrice) > Number(filters.maxPrice)
      ? 'Giá tối đa phải lớn hơn hoặc bằng giá tối thiểu.' : '';
  const changeFilter = (field, value) => setFilters(current => ({ ...current, [field]: value, page: 1 }));
  const resetFilters = () => { setSearch(''); setFilters(initialFilters); };
  const categoryResult = useRemoteData(String(categoryRetry), loadCategories);
  const categories = categoryResult.data || [];
  const { loading: categoriesLoading, error: categoryError } = categoryResult;
  const fetchCourses = useCallback(config => courseService.getAll(Object.fromEntries(Object.entries({ ...filters, limit: 12 }).filter(([, value]) => value !== '')), config), [filters]);
  const result = useRemoteData(JSON.stringify([filters, retry]), fetchCourses, !priceError);
  const courses = result.data?.courses || (Array.isArray(result.data) ? result.data : []);
  const total = result.data?.total ?? courses.length, totalPages = result.data?.totalPages ?? 1;
  const { loading, error } = result;

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters(current => current.search === search.trim() ? current : { ...current, search: search.trim(), page: 1 });
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);


  return (
    <div className="page-shell">
      <SEO title="Tất cả khóa học | DAT music center" path="/courses" />
      <div className="mb-8">
        <p className="eyebrow">Học đàn theo cách của bạn</p>
        <h1 className="editorial-heading text-4xl sm:text-5xl">Tất cả khóa học</h1>
        <p className="page-intro">Tìm nội dung bạn yêu thích, chọn cách học phù hợp và bắt đầu hành trình với guitar.</p>
      </div>

      <div className="grid lg:grid-cols-[248px_minmax(0,1fr)] gap-7 lg:gap-10 items-start">
      <aside aria-label="Bộ lọc khóa học" className="lg:sticky lg:top-24"><Card className="p-5 space-y-5 !bg-surface-muted">
        <Input label="Tìm kiếm khóa học" aria-label="Tìm kiếm khóa học" type="search" icon={Search}
          placeholder="Nhập tên hoặc nội dung khóa học..." maxLength={200} value={search} onChange={e => setSearch(e.target.value)} />
        <fieldset disabled={categoriesLoading}>
          <legend className="text-sm font-medium text-gray-700 mb-2">Danh mục</legend>
          <div className="flex flex-wrap lg:flex-col lg:items-stretch gap-2">
            {[{ _id: '', name: 'Tất cả' }, ...categories].map(category => (
              <Button key={category._id} type="button" size="sm" aria-pressed={filters.category === category._id}
                variant={filters.category === category._id ? 'primary' : 'secondary'} onClick={() => changeFilter('category', category._id)}>
                {category.name}
              </Button>
            ))}
          </div>
        </fieldset>
        {categoriesLoading && <p role="status" className="text-sm text-gray-500">Đang tải danh mục...</p>}
        {categoryError && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-600">
          <p>{categoryError}</p><Button size="sm" variant="secondary" onClick={() => setCategoryRetry(value => value + 1)}>Tải lại danh mục</Button>
        </div>}
        <button type="button" className="sm:hidden text-sm font-semibold text-blue-700 flex gap-2 items-center" aria-expanded={advanced} aria-controls="course-advanced-filters" onClick={() => setAdvanced(value => !value)}><SlidersHorizontal className="w-4 h-4" />{advanced ? 'Ẩn bộ lọc nâng cao' : 'Lọc theo giá & sắp xếp'}</button>
        <div id="course-advanced-filters" className={`${advanced ? 'grid' : 'hidden'} sm:grid sm:grid-cols-3 lg:grid-cols-1 gap-4 items-end`}>
          <Input label="Giá từ (VNĐ)" aria-label="Giá từ (VNĐ)" type="number" min="0" step="1" max={Number.MAX_SAFE_INTEGER}
            placeholder="0" value={filters.minPrice} onChange={e => changeFilter('minPrice', e.target.value)} />
          <Input label="Giá đến (VNĐ)" aria-label="Giá đến (VNĐ)" type="number" min="0" step="1" max={Number.MAX_SAFE_INTEGER}
            placeholder="Không giới hạn" value={filters.maxPrice} onChange={e => changeFilter('maxPrice', e.target.value)} />
          <Select label="Sắp xếp" aria-label="Sắp xếp" value={filters.sort} onChange={e => changeFilter('sort', e.target.value)} options={[
            { value: 'newest', label: 'Mới nhất' },
            { value: 'price_asc', label: 'Giá tăng dần' },
            { value: 'price_desc', label: 'Giá giảm dần' },
          ]} />
          <Button variant="secondary" icon={SlidersHorizontal} onClick={resetFilters}>Xóa bộ lọc</Button>
        </div>
        {priceError && <p role="alert" className="text-sm text-red-600">{priceError}</p>}
      </Card></aside>
      <section aria-label="Danh sách khóa học" className="min-w-0">
      {priceError ? null : error ? (
        <Card className="p-8 text-center space-y-4">
          <p role="alert" className="text-red-600">{error}</p>
          <Button variant="secondary" onClick={() => setRetry(value => value + 1)}>Thử lại</Button>
        </Card>
      ) : loading ? (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="space-y-3">
              <Skeleton className="h-40 w-full" />
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          ))}
        </div>
      ) : courses.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <Search className="w-10 h-10 mx-auto mb-4" />
          <p className="text-lg font-medium text-gray-700">Không tìm thấy kết quả</p>
          <p className="mt-2 mb-4">Thử từ khóa, danh mục hoặc khoảng giá khác.</p>
          <Button variant="secondary" onClick={resetFilters}>Xóa bộ lọc</Button>
        </div>
      ) : (
        <div className="space-y-4">
          <p role="status" className="text-sm text-gray-500">Tìm thấy {total} khóa học</p>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {courses.map((course, index) => <CourseCard key={course._id} course={course} priority={index === 0} />)}
          </div>
          <Pagination page={filters.page} totalPages={totalPages} total={total} loading={loading} label="khóa học" onChange={page => setFilters(current => ({ ...current, page }))} />
        </div>
      )}
      </section></div>
    </div>
  );
}
