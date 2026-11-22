const assert = require('node:assert/strict');
module.exports = async ({ evaluate, view, wait, click, fill, pass, send, state, courses, user, tabOrders }) => {
    state.pendingOnly = true; state.tuitionBill = true;
    await evaluate(`localStorage.setItem('token','test-student');localStorage.setItem('user',JSON.stringify(${JSON.stringify(user)}))`);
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
};
