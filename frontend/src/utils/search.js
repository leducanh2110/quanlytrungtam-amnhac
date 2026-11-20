const normalize = value => typeof value === 'string'
  ? value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('vi').replace(/đ/g, 'd').trim()
  : '';

// Lists are loaded in full; search only changes the displayed rows, keeping
// form options and the original data available when the query is cleared.
export function matchesSearch(values, query) {
  const text = normalize(query);
  return !text || values.some(value => normalize(value).includes(text));
}
