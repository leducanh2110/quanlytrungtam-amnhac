export const cartItemKey = item => item.type === 'tab' ? `tab:${item.productId}` : `course:${item.courseId}`;

// Keep existing course carts while adding a separate ID namespace for tabs.
export const parseCart = value => {
  try {
    const data = JSON.parse(value || '[]');
    if (!Array.isArray(data)) return [];
    const seen = new Set();
    return data.flatMap(item => {
      if (!item || typeof item !== 'object') return [];
      const isTab = item.type === 'tab';
      const id = isTab ? item.productId : item.courseId;
      if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id)) return [];
      const normalized = { ...(isTab ? { type: 'tab', productId: id.toLowerCase() } : { courseId: id.toLowerCase(), format: item.format === 'self_paced' ? item.format : '' }),
        title: String(item.title || (isTab ? 'Tab / bản nhạc' : 'Khóa học')),
        price: Number.isSafeInteger(item.price) && item.price >= 0 ? item.price : 0, quantity: 1 };
      const key = cartItemKey(normalized);
      if (seen.has(key)) return [];
      seen.add(key); return [normalized];
    }).slice(0, 30);
  } catch { return []; }
};
