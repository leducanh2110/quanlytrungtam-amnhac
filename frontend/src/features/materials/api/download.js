import { materialService } from './material.js';

export async function materialError(error, fallback = 'Không thể mở tài liệu. Vui lòng thử lại.') {
  let data = error.response?.data;
  if (data instanceof Blob) {
    try { data = JSON.parse(await data.text()); } catch { data = null; }
  }
  return { message: data?.message || fallback, paymentPath: data?.code === 'TUITION_OVERDUE' ? '/student/tuition' : null };
}

export async function downloadMaterial(material) {
  const { data } = await materialService.download(material._id);
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url; link.download = material.originalName || material.title || 'tai-lieu';
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
