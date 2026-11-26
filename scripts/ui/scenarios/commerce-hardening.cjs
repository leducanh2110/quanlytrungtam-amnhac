const assert = require('node:assert/strict');
module.exports = async ({ evaluate, view, wait, click, fill, pass, send, state, courses, user, tabOrders, enrollmentIds, advising }) => {
    state.pendingOnly = true; state.tuitionBill = true;
    await evaluate(`localStorage.setItem('token','test-student');localStorage.setItem('user',JSON.stringify(${JSON.stringify(user)}))`);
    advising.student = { _id: user.id, name: user.name, email: user.email };
    await view(`/consultations?view=classes&enrollment=${enrollmentIds[0]}`);
    await wait('!!document.querySelector(\'input[placeholder="Nhập tin nhắn..."]\')');
    assert.equal(await evaluate('location.pathname'), '/consultations');
    await fill('input[placeholder="Nhập tin nhắn..."]', 'Tư vấn lớp đầu tiên khi chưa thanh toán'); await click('Gửi');
    await wait('document.querySelector("main").textContent.includes("Tư vấn lớp đầu tiên khi chưa thanh toán")');
    assert.equal(advising.messages.at(-1).role, 'student');
    pass('a first-time live student can open their advising thread and message admin without paid learning access');
    await view('/student/tuition'); await wait('document.querySelector("h1")?.textContent.includes("Học phí hàng tháng")');
    assert.equal(await evaluate('location.pathname'), '/student/tuition');
    assert.equal(await evaluate('!!document.querySelector(\'aside a[href="/student/tuition"]\')'), true);
    for (const route of ['/student/lectures', '/student/materials', '/student/assignments']) {
        assert.equal(await evaluate(`!!document.querySelector('aside a[href="${route}"]')`), false);
    }
    const order = { _id: '0123456789abcdef01234602', kind: 'digital', reference: 'GC12345678901234567890',
        amount: 1000, status: 'pending', accountOwner: 'test-student', customerEmail: user.email,
        productTitle: 'Tab kiểm thử', items: [{ productId: '0123456789abcdef01234601', title: 'Tab kiểm thử', price: 1000 }] };
    state.digitalHistory = [order]; tabOrders.push(order);
    await view('/student/orders'); await wait('document.querySelector("tbody")?.textContent.includes("Tiếp tục thanh toán")');
    assert.equal(await evaluate(`document.querySelector('tbody a[href="/tabs/orders/${order._id}"]')?.textContent`), 'Tiếp tục thanh toán');
    await evaluate(`document.querySelector('tbody a[href="/tabs/orders/${order._id}"]').click()`);
    await wait('document.querySelector("h1")?.textContent.includes("Đơn mua tab")');
    assert.equal(await evaluate('location.pathname'), `/tabs/orders/${order._id}`);
    pass('first tuition bill is reachable without enabling unpaid learning; digital history reopens the owned payment page');

    await evaluate(`localStorage.setItem('token','test-admin');localStorage.setItem('user',JSON.stringify(${JSON.stringify({ ...user, role: 'admin' })}))`);
    await view('/admin/payment-operations'); await wait('document.querySelector("tbody")?.textContent.includes("Sai số tiền")');
    assert.equal(await evaluate('!!document.querySelector(\'aside a[href="/admin/payment-operations"]\')'), true);
    await click('Đối chiếu lại'); await wait('document.querySelector("main")?.textContent.includes("Đã đối chiếu lại giao dịch")');
    assert.equal(state.operationRetries, 1);
    await click('Yêu cầu gửi lại'); await wait('!!document.querySelector("[role=dialog]")');
    assert.equal(state.operationResends || 0, 0);
    await click('Xác nhận gửi lại'); await wait('!document.querySelector("[role=dialog]")');
    assert.equal(state.operationResends, 1);
    await fill('input[placeholder="GC..."]', 'GC12345678901234567890'); await click('Tìm kiếm');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
    await wait('document.documentElement.scrollWidth <= innerWidth + 1');
    pass('admin can review mismatches, retry matching, confirm an intentional email resend, search orders and use the page on mobile');

    const cancelled = { _id: '0123456789abcdef01234606', kind: 'digital', productTitle: 'Cancelled tab fixture', customerEmail: 'buyer@example.test',
        reference: 'GC' + 'F'.repeat(20), amount: 30000, status: 'cancelled', paymentState: 'cancelled', expiresAt: new Date(0).toISOString(), qrUrl: null };
    tabOrders.push(cancelled);
    await evaluate(`localStorage.removeItem('token');localStorage.removeItem('user');sessionStorage.clear();sessionStorage.setItem('tab-purchase-owner','guest');sessionStorage.setItem('tab-purchases',JSON.stringify([{id:'${cancelled._id}',token:'${'f'.repeat(64)}'}]))`);
    await view(`/tabs/orders/${cancelled._id}`); await wait('document.body.textContent.includes("Đơn đã hủy do quá 30 phút")');
    assert.equal(await evaluate('!!document.querySelector("main img[alt*=QR]")'), false);
    assert.equal(await evaluate('document.querySelector("main").textContent.includes("Gửi lại tài liệu")'), false);
    assert.equal(await evaluate('document.querySelector("main").textContent.includes("Gia hạn QR")'), false);
    await evaluate('Array.from(document.querySelectorAll("a")).find(a => a.textContent.includes("Chọn tab và tạo đơn mới")).click()');
    await wait('document.querySelector("h1")?.textContent.includes("Chọn bản nhạc")');
    await click('Mua ngay bằng QR'); await wait('!!document.querySelector("[role=dialog]")');
    await fill('input[aria-label="Email nhận tài liệu"]', 'buyer@example.test'); await fill('input[aria-label="Nhập lại email"]', 'buyer@example.test');
    await click('Tiếp tục thanh toán QR');
    await wait(`location.pathname.startsWith('/tabs/orders/') && location.pathname !== '/tabs/orders/${cancelled._id}'`);
    assert.equal(cancelled.status, 'cancelled'); assert.equal(tabOrders.at(-1).status, 'pending');
    pass('cancelled guest orders hide QR and paid delivery, keep their history, and allow a separate new purchase');
};
