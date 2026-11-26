import { useCallback, useEffect, useState } from 'react';
import useRemoteData from '../../../hooks/useRemoteData.js';
import { materialService } from '../api/material.js';

const initial = { search: '', category: '', page: 1 };
export default function useMaterials() {
  const [search, setSearch] = useState(''), [filters, setFilters] = useState(initial), [revision, setRevision] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => setFilters(current => current.search === search.trim() ? current : { ...current, search: search.trim(), page: 1 }), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const fetchMaterials = useCallback(async config => {
    const response = await materialService.getAll({ ...filters, limit: 24 }, config);
    const lastPage = Math.max(1, response.data.totalPages ?? 1);
    if (!config.signal.aborted && filters.page > lastPage) setFilters(current => current === filters ? { ...current, page: lastPage } : current);
    return response;
  }, [filters]);
  const result = useRemoteData(JSON.stringify([filters, revision]), fetchMaterials);
  const materials = result.data?.materials || (Array.isArray(result.data) ? result.data : []);
  const total = result.data?.total ?? materials.length, totalPages = result.data?.totalPages ?? 1;
  return { materials, total, totalPages, page: filters.page, loading: result.loading, error: result.error, search, setSearch, category: filters.category,
    setCategory: value => setFilters(current => ({ ...current, category: value, page: 1 })),
    setPage: page => setFilters(current => ({ ...current, page })),
    reset: () => { setSearch(''); setFilters(initial); }, reload: () => setRevision(value => value + 1) };
}
