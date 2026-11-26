export default function DeliveryNotice({ order }) {
  if (order?.status !== 'paid') return null;
  if (order.emailDeliveryState === 'uncertain') return <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Thanh toán đã được ghi nhận. Email cần được admin kiểm tra kết quả gửi. Bạn có thể liên hệ admin kèm mã đơn; hãy kiểm tra cả thư mục Spam và không chuyển khoản lại.</p>;
  if (order.emailWarnings?.length) return <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Một số file đính kèm chưa sẵn sàng. Email vẫn có các liên kết tải tài liệu và xem video đã mua. Nếu liên kết cũng gặp lỗi, hãy liên hệ admin kèm mã đơn.</p>;
  if (!order.emailSentAt) return <p role="status" className="rounded-lg border border-border bg-surface-muted p-4 text-sm text-slate-600">Thanh toán đã thành công; email đang được xử lý. Kiểm tra cả thư mục Spam. Nếu chưa nhận được, nhắn admin kèm mã đơn; không thanh toán lại.</p>;
  return null;
}
