import { Link, useSearchParams } from 'react-router-dom';
import ManageCourses from './ManageCourses.jsx';
import ManageCategories from './ManageCategories.jsx';

export default function CourseManagement() {
  const [params] = useSearchParams();
  const categories = params.get('view') === 'categories';
  return <div className="space-y-6">
    <nav aria-label="Quản lý khóa học và danh mục" className="flex flex-wrap gap-6 border-b border-border">
      {[[false, 'Khóa học', '/admin/courses'], [true, 'Danh mục khóa học', '/admin/courses?view=categories']].map(([active, label, to]) => <Link key={to} to={to} aria-current={categories === active ? 'page' : undefined} className={`px-1 py-3 border-b-2 text-sm font-medium -mb-px ${categories === active ? 'border-primary text-primary' : 'border-transparent text-slate-500 hover:text-primary'}`}>{label}</Link>)}
    </nav>
    {categories ? <ManageCategories /> : <ManageCourses />}
  </div>;
}
