const assert = require('node:assert/strict');

module.exports = async ({ send, evaluate, view, wait, pass, state, user, courses, enrollmentIds }) => {
    state.customerRole = 'guest'; state.hasEnrollment = true; state.pendingOnly = true; state.paid = false;
    state.order = { _id: '0123456789abcdef01234568', kind: 'cart', enrollments: enrollmentIds,
        amount: 1000, reference: 'GC12345678901234567890', bank: 'Fixture', accountNumber: '1000',
        lineItems: [{ course: courses[0]._id, enrollment: enrollmentIds[0], title: courses[0].title, price: 1000 }] };
    const login = async (role, token = 'test-student') => {
        await evaluate(`localStorage.setItem('token',${JSON.stringify(token)});localStorage.setItem('user',JSON.stringify(${JSON.stringify({ ...user, role })}))`);
    };
    await login('guest'); await view('/student/orders');
    await wait(`document.querySelector('header')?.textContent.includes('Khách') && !!document.querySelector('tbody')`);
    assert.equal(await evaluate(`document.querySelectorAll('aside a[href="/student/lectures"],aside a[href="/student/materials"],aside a[href="/teacher/classes"]').length`), 0);
    for (const route of ['/student/lectures', '/student/materials']) {
        await view(route); await wait('location.pathname === "/student/orders"');
    }
    await view('/profile');
    await wait(`Array.from(document.querySelectorAll('input')).some(input=>input.value==='Khách')`);
    for (const width of [390, 1440]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 768 });
        await view('/student/orders'); await wait('!!document.querySelector("tbody")');
        assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
    }
    pass('guest role: unpaid orders keep guest label and block learning routes on desktop/mobile');

    state.tuitionBill = true;
    await evaluate('window.dispatchEvent(new Event("focus"))');
    await wait(`!!document.querySelector('aside a[href="/student/tuition"]')`);
    await view('/student/tuition'); await wait('location.pathname === "/student/tuition" && !document.body.textContent.includes("Đang kiểm tra")');
    assert.equal(await evaluate(`document.querySelector('header').textContent.includes('Khách')`), true);
    pass('guest role: first monthly tuition remains accessible without granting learning access');

    await view('/student/orders'); await wait('!!document.querySelector("tbody")');
    await evaluate('window.__roleNoReload=true');
    state.customerRole = 'student'; state.pendingOnly = false; state.paid = true; state.studentGroup = 'self';
    await evaluate('window.dispatchEvent(new Event("focus"))');
    await wait(`document.querySelector('header')?.textContent.includes('Học viên') && !!document.querySelector('aside a[href="/student/lectures"]')`);
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('user')).role`), 'student');
    assert.equal(await evaluate('window.__roleNoReload'), true);
    pass('confirmed course payment updates the guest role and learning navigation without signing in again');

    for (const [role, token, label] of [['teacher', 'test-teacher', 'Giảng viên'], ['admin', 'test-admin', 'Admin']]) {
        await login(role, token); await view('/dashboard');
        await wait(`document.querySelector('header')?.textContent.includes(${JSON.stringify(label)})`);
        assert.equal(await evaluate(`document.querySelectorAll('aside a[href="/student/lectures"]').length`), 0);
    }
    await view('/admin/users');
    await wait(`document.querySelector('section[aria-label="Danh sách Khách"]')?.textContent.includes('Khách mới')`);
    await evaluate(`document.querySelector('button[aria-label="Sửa người dùng Khách mới"]').click()`);
    await wait(`!!document.querySelector('[role=dialog] select')`);
    assert.deepEqual(await evaluate(`Array.from(document.querySelector('[role=dialog] select').options).map(option=>[option.value,option.textContent])`),
        [['guest', 'Khách'], ['student', 'Học viên'], ['teacher', 'Giảng viên'], ['admin', 'Admin']]);
    pass('staff keep distinct roles and admin user editor offers four separate role names');
};
