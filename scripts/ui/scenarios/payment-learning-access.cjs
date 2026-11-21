const assert = require('node:assert/strict');

module.exports = async ({ evaluate, view, wait, pass, state, courses, enrollmentIds, user }) => {
    state.studentGroup = 'self'; state.paid = false; state.hasEnrollment = true;
    state.order = { _id: '0123456789abcdef01234568', kind: 'cart', enrollments: enrollmentIds,
        amount: 240000, originalAmount: 300000, discountAmount: 60000,
        reference: 'GC12345678901234567890', bank: 'Test Bank', accountNumber: '123456',
        lineItems: courses.map((course, index) => ({ course: course._id, enrollment: enrollmentIds[index], title: course.title, price: course.price })) };
    await evaluate(`localStorage.setItem('token','test-student');localStorage.setItem('user',JSON.stringify(${JSON.stringify(user)}))`);
    await view('/student/orders');
    await wait('document.querySelector("tbody")?.textContent.includes("GC12345678901234567890")');
    const lectureLinks = `document.querySelectorAll('tbody a[href^="/student/lectures"]')`;
    assert.equal(await evaluate(`${lectureLinks}.length`), 0,
        'A pending order must not link to lectures even when another purchase enables self-paced navigation');

    state.pendingOnly = true;
    await view('/student/orders');
    await wait('document.querySelector("tbody")?.textContent.includes("GC12345678901234567890")');
    for (const route of ['/student/lectures', '/student/materials']) {
        assert.equal(await evaluate(`document.querySelectorAll('aside a[href="${route}"]').length`), 0);
    }
    await wait(`document.querySelector('section[aria-label="Thanh toán khóa tự học"]')?.textContent.includes('Thanh toán QR')`);
    for (const route of ['/student/lectures', '/student/materials']) {
        await view(route); await wait('location.pathname === "/student/orders"');
        assert.equal(await evaluate(`${lectureLinks}.length`), 0);
    }

    state.paid = true; state.pendingOnly = false;
    await evaluate('window.dispatchEvent(new Event("focus"))');
    await wait(`!!document.querySelector('aside a[href="/student/lectures"]') && !!document.querySelector('aside a[href="/student/materials"]')`);
    await wait(`${lectureLinks}.length > 0`);
    assert.equal(await evaluate(`${lectureLinks}[0].getAttribute('href')`), `/student/lectures?course=${courses[0]._id}`);
    state.lectureNeedsActivation = true;
    await view('/student/lectures');
    await wait('document.querySelector("main")?.textContent.includes("Đã thanh toán · Kích hoạt khóa học")');
    assert.equal(await evaluate(`!!document.querySelector('main a[href="/activate"]')`), true);
    state.lectureNeedsActivation = false;
    await view('/student/lectures');
    await wait('document.querySelector("main")?.textContent.includes("Đã kích hoạt · Sẵn sàng vào học")');
    pass('pending purchases hide learning menus and lecture links, keep QR payment usable, block direct page visits, and enable navigation after payment');
};
