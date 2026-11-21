const assert = require('node:assert/strict');

module.exports = async function ({ evaluate, view, wait, click, fill, pass, tabOrders, user }) {
    await view('/tabs'); await wait('document.body.textContent.includes("Mua ngay bằng QR")');
    const legacyId = '9'.repeat(24), privateEmail = 'previous-account@example.test';
    tabOrders.push({ _id: legacyId, productTitle: 'PRIVATE PREVIOUS PURCHASE', customerEmail: privateEmail,
        amount: 1000, reference: 'PRIVATE-REFERENCE', status: 'paid', emailSentAt: new Date().toISOString() });
    await evaluate(`localStorage.removeItem('token'); localStorage.removeItem('user');
        localStorage.setItem('tab-purchases', JSON.stringify([{id:'${legacyId}',title:'PRIVATE PREVIOUS PURCHASE',token:'${'a'.repeat(64)}'}]));
        localStorage.setItem('tab-draft:previous', '${'b'.repeat(64)}');`);
    await view('/tabs'); await wait('document.body.textContent.includes("Mua ngay bằng QR")');
    assert.equal(await evaluate('document.body.textContent.includes("Đơn gần đây") || document.body.textContent.includes("PRIVATE PREVIOUS PURCHASE")'), false);
    assert.equal(await evaluate('localStorage.getItem("tab-purchases")'), null);
    assert.equal(await evaluate('localStorage.getItem("tab-draft:previous")'), null);
    await view(`/tabs/orders/${legacyId}`); await wait('document.body.textContent.includes("Bạn cần đăng nhập đúng tài khoản")');
    assert.equal(await evaluate(`document.body.textContent.includes('${privateEmail}')`), false);

    await view('/tabs'); await wait('document.body.textContent.includes("Mua ngay bằng QR")');
    await click('Mua ngay bằng QR'); await wait('!!document.querySelector("[role=dialog]")');
    await fill('input[aria-label="Email nhận tài liệu"]', 'current-guest@example.test');
    await fill('input[aria-label="Nhập lại email"]', 'current-guest@example.test'); await click('Tiếp tục thanh toán QR');
    await wait('location.pathname.includes("/tabs/orders/") && document.body.textContent.includes("current-guest@example.test")');
    const guestPath = await evaluate('location.pathname');
    assert.equal(await evaluate('localStorage.getItem("tab-purchases")'), null);
    assert.ok(await evaluate('sessionStorage.getItem("tab-purchases")'));
    await view(guestPath); await wait('document.body.textContent.includes("current-guest@example.test")');

    await evaluate(`localStorage.setItem('token','test-student'); localStorage.setItem('user',${JSON.stringify(JSON.stringify({ ...user, role: 'student' }))})`);
    await view('/tabs'); await wait('document.body.textContent.includes("Mua ngay bằng QR")');
    assert.equal(await evaluate('sessionStorage.getItem("tab-purchases")'), null);
    await click('Mua ngay bằng QR'); await wait('!!document.querySelector("[role=dialog]")');
    await fill('input[aria-label="Email nhận tài liệu"]', 'current-account@example.test');
    await fill('input[aria-label="Nhập lại email"]', 'current-account@example.test'); await click('Tiếp tục thanh toán QR');
    await wait('location.pathname.includes("/tabs/orders/") && document.body.textContent.includes("current-account@example.test")');
    const accountPath = await evaluate('location.pathname');
    assert.equal(await evaluate('sessionStorage.getItem("tab-purchases")'), null);
    await view('/profile'); await wait('document.body.textContent.includes("Đăng xuất")');
    await click('Đăng xuất'); await wait('!!document.querySelector("[role=dialog]")');
    await evaluate(`[...document.querySelectorAll('[role="dialog"] button')].find(button => button.textContent.trim() === 'Đăng xuất').click()`);
    await wait('localStorage.getItem("token") === null');
    for (const path of [accountPath, guestPath]) {
        await view(path); await wait('document.body.textContent.includes("Bạn cần đăng nhập đúng tài khoản")');
        assert.equal(await evaluate('document.body.textContent.includes("current-account@example.test") || document.body.textContent.includes("current-guest@example.test")'), false);
    }
    pass('legacy shared order links are removed; guests can buy/reload in their tab; login/logout clears checkout sessions; account orders leave no anonymous token or private data');
};
