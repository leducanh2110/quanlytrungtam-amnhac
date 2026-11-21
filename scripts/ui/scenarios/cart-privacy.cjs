const assert = require('node:assert/strict');

module.exports = async function ({ evaluate, view, wait, click, fill, pass, tabProducts }) {
    const count = () => evaluate(`document.querySelector('a[aria-label^="Giỏ hàng:"] span')?.textContent || "0"`);
    const login = async email => {
        await view('/login'); await fill('input[type=email]', email); await fill('input[type=password]', 'secret123');
        await click('Đăng nhập'); await wait('!!localStorage.getItem("token") && location.pathname !== "/login"');
    };
    const logout = async () => {
        await view('/tabs'); await wait('!!document.querySelector(\'button[aria-label="Mở menu tài khoản"]\')');
        await evaluate('document.querySelector(\'button[aria-label="Mở menu tài khoản"]\').click()');
        await click('Đăng xuất'); await wait('!!document.querySelector("[data-logout-confirmation]")');
        await evaluate('[...document.querySelectorAll("[data-logout-confirmation] button")].find(button => button.textContent.trim() === "Đăng xuất").click()');
        await wait('localStorage.getItem("token") === null');
    };
    const add = async product => {
        await view('/tabs'); await wait(`!!document.querySelector('[data-tab-product="${product._id}"] button')`);
        await evaluate(`document.querySelector('[data-tab-product="${product._id}"] button').click()`);
        await wait('document.querySelector(\'a[aria-label^="Giỏ hàng:"] span\')?.textContent === "1"');
    };
    await evaluate('localStorage.clear(); sessionStorage.clear()');
    await login('student@example.com'); await add(tabProducts[0]);
    assert.equal(await count(), '1');
    await logout();
    assert.equal(await count(), '0', 'Logout must remove the previous account cart badge immediately');
    await view('/cart'); await wait('document.querySelector("main").textContent.includes("Giỏ hàng của bạn đang trống")');
    await login('empty@example.com'); await view('/cart');
    await wait('document.querySelector("main").textContent.includes("Giỏ hàng của bạn đang trống")');
    assert.equal(await count(), '0');
    await add(tabProducts[1]); await logout();
    await login('student@example.com'); await view('/cart');
    await wait('document.querySelector("main").textContent.includes("Giỏ hàng của bạn đang trống")');
    assert.equal(await count(), '0', 'Returning to A must not inherit B or the logged-out A cart');
    await add(tabProducts[0]);
    // Simulate the browser's storage event after another tab signs in as B.
    await evaluate(`localStorage.setItem('token','test-empty'); localStorage.setItem('user',JSON.stringify({id:'999999999999999999999999',name:'Other account',role:'student'})); window.dispatchEvent(new StorageEvent('storage',{key:'token',newValue:'test-empty'}))`);
    await wait(`location.pathname === '/tabs' && localStorage.getItem('token') === 'test-empty' && !document.querySelector('a[aria-label^="Giỏ hàng:"] span')`);
    await view('/cart'); await wait('document.querySelector("main").textContent.includes("Giỏ hàng của bạn đang trống")');
    await evaluate(`localStorage.setItem('guitar-center-cart',JSON.stringify([{type:'tab',productId:'${tabProducts[0]._id}',title:'OLD SHARED CART',price:1000}]))`);
    await view('/cart'); await wait('document.querySelector("main").textContent.includes("Giỏ hàng của bạn đang trống")');
    assert.equal(await evaluate('localStorage.getItem("guitar-center-cart")'), null);
    pass('cart badge and contents clear on logout; accounts A/B never inherit each other carts');
};
