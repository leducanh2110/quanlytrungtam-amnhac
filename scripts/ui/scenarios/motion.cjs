const assert = require('node:assert/strict');

module.exports = async function ({ send, evaluate, view, wait, click, clickLabel, fill, closeTopModal, screenshot, pass, user }) {
    const media = value => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
    const settle = () => wait('!!document.querySelector("[data-page-transition]") && document.querySelector("[data-page-transition]").getAnimations().every(a => a.playState !== "running")');
    const point = selector => evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
    const hover = async selector => send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...await point(selector) });
    const link = async selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const go = async selector => {
        await evaluate(`(async () => { document.querySelector(${JSON.stringify(selector)}).click(); await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); })()`);
    };
    const authenticate = role => evaluate(`localStorage.setItem('token',${JSON.stringify('test-' + role)});localStorage.setItem('user',${JSON.stringify(JSON.stringify({ ...user, role }))})`);
    await media('no-preference');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await evaluate('localStorage.removeItem("token");localStorage.removeItem("user");window.__cartFixture.removeItem("guitar-center-cart")');
    await view('/'); await settle();
    await evaluate('window.motionHeader = document.querySelector("header"); true');
    // Observe animation creation across the lazy-route suspension. Sampling only
    // after two frames can miss a finished/cancelled animation or run before the
    // new chunk has loaded. The observer delegates unchanged to the native API.
    await evaluate(`window.motionEntries = []; window.motionNativeAnimate = Element.prototype.animate;
      Element.prototype.animate = function(frames, options) {
        const animation = window.motionNativeAnimate.call(this, frames, options);
        if (this.matches('[data-page-transition]')) window.motionEntries.push({ frames, duration: animation.effect.getTiming().duration });
        return animation;
      }; true`);
    let entries;
    try {
        await go('header nav a[href="/courses"]');
        await wait('location.pathname === "/courses" && document.querySelector("h1")?.textContent === "Tất cả khóa học"');
        await wait('document.querySelectorAll(".interactive-card").length >= 2');
        assert.equal(await evaluate('document.querySelector("header") === window.motionHeader'), true, 'Public navigation stays mounted');
        entries = await evaluate('window.motionEntries');
    } finally {
        await evaluate('Element.prototype.animate = window.motionNativeAnimate; delete window.motionNativeAnimate; delete window.motionEntries; true');
    }
    assert.ok(entries.length > 0, 'New route should create an entry animation');
    assert.ok(entries.every(entry => entry.duration > 0 && entry.frames[0].opacity < entry.frames.at(-1).opacity), 'Route entry visibly fades in');
    await settle();
    assert.equal(await evaluate('getComputedStyle(document.querySelector("[data-page-transition]")).transform'), 'none');
    await fill('input[type=search]', 'Guitar');
    assert.equal(await evaluate('document.querySelector("[data-page-transition]").getAnimations().length'), 0, 'Typing must not replay the route animation');
    assert.equal(await evaluate('document.querySelector("input[type=search]").value'), 'Guitar');
    await evaluate('new Promise(resolve => setTimeout(resolve, 450))');
    await wait('document.querySelectorAll(".interactive-card").length >= 2 && !document.querySelector("main .skeleton")');

    const card = '.interactive-card';
    await hover(card); await wait('getComputedStyle(document.querySelector(".interactive-card")).transform !== "none"');
    const button = '.interactive-card .motion-button';
    await evaluate(`document.querySelector(${JSON.stringify(button)}).scrollIntoView({block:'center'})`);
    await hover(button); await wait(`getComputedStyle(document.querySelector(${JSON.stringify(button)})).transform !== 'none'`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...await point(button) });
    await wait(`new DOMMatrixReadOnly(getComputedStyle(document.querySelector(${JSON.stringify(button)})).transform).a < 1`);
    assert.equal(await evaluate('!!document.querySelector("[role=dialog]")'), false, 'Press feedback does not execute actions early');
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...await point(button) });
    await wait('document.activeElement?.getAttribute("role") === "dialog"');
    assert.equal(await evaluate('document.querySelector("[data-modal-layer]").parentElement === document.body'), true);
    assert.equal(await evaluate('document.querySelector("[role=dialog] button[type=submit]").disabled'), true);
    await hover('[role=dialog] button[type=submit]');
    assert.equal(await evaluate('getComputedStyle(document.querySelector("[role=dialog] button[type=submit]")).transform'), 'none');
    await screenshot('motion-course-dialog'); await closeTopModal(); await wait('!document.querySelector("[role=dialog]")');
    assert.equal(await evaluate('document.activeElement.textContent.trim()'), 'Thêm vào giỏ hàng');

    await view('/login'); await settle();
    await fill('input[type=email]', 'motion@example.test'); await fill('input[type=password]', 'motion-password');
    await hover('button[type=submit]');
    assert.equal(await evaluate('document.querySelector("input[type=email]").value'), 'motion@example.test');
    assert.equal(await evaluate('document.querySelector("input[type=password]").value'), 'motion-password');
    await authenticate('admin'); await view('/admin/courses'); await wait(`!!document.querySelector('nav[aria-label="Quản lý khóa học và danh mục"]')`); await settle();
    await evaluate('window.motionSidebar = document.querySelector("aside"); window.motionSurface = document.querySelector("[data-page-transition]"); true');
    await go('a[href="/admin/courses?view=categories"]');
    await wait('location.search.includes("categories")');
    assert.equal(await evaluate('window.motionSurface === document.querySelector("[data-page-transition]")'), true);
    assert.equal(await evaluate('document.querySelector("[data-page-transition]").getAnimations().length'), 0, 'Changing tabs/query must not animate or remount the page surface');
    await link('aside a[href="/admin/classes"]'); await wait('location.pathname === "/admin/classes" && !!document.querySelector("h1")');
    assert.equal(await evaluate('window.motionSidebar === document.querySelector("aside")'), true, 'Dashboard sidebar stays mounted');
    await settle(); await screenshot('motion-dashboard-desktop');
    await clickLabel('Mở menu tài khoản'); await click('Đăng xuất');
    await wait('document.activeElement?.getAttribute("role") === "dialog"');
    await closeTopModal(); await wait('!document.querySelector("[role=dialog]")');
    assert.equal(await evaluate('localStorage.getItem("token")'), 'test-admin');

    // A preference change must also stop an already running animation.
    await evaluate('localStorage.removeItem("token");localStorage.removeItem("user")'); await view('/courses'); await settle();
    await go('header nav a[href="/tabs"]');
    await media('reduce'); await wait('document.querySelector("[data-page-transition]")?.getAnimations().length === 0');
    assert.equal(await evaluate('getComputedStyle(document.querySelector("[data-page-transition]")).opacity'), '1');
    await view('/courses'); await wait('!!document.querySelector(".interactive-card .motion-button")');
    assert.equal(await evaluate('document.querySelector("[data-page-transition]").getAnimations().length'), 0);
    await hover('.interactive-card .motion-button');
    assert.equal(await evaluate('getComputedStyle(document.querySelector(".interactive-card .motion-button")).transform'), 'none');
    await click('Thêm vào giỏ hàng'); await wait('!!document.querySelector("[role=dialog]")');
    assert.equal(await evaluate('getComputedStyle(document.querySelector("[role=dialog]")).animationName'), 'none');
    await wait('document.activeElement?.getAttribute("role") === "dialog"'); await closeTopModal();
    await media('no-preference');

    for (const width of [768, 390, 320]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: width < 768 });
        await view('/courses'); await wait('!!document.querySelector(".interactive-card")'); await settle();
        assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'));
        if (width < 768) {
            await clickLabel('Mở menu'); await wait('!!document.querySelector("#public-mobile-nav")');
            await link('#public-mobile-nav a[href="/tabs"]');
            await wait('location.pathname === "/tabs" && !document.querySelector("#public-mobile-nav")'); await settle();
        }
        await screenshot(`motion-public-${width}`);
        await authenticate('teacher'); await view('/teacher/classes'); await wait('document.querySelector("main").textContent.includes("Lớp Guitar tại trung tâm")'); await settle();
        assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'));
        await evaluate('localStorage.removeItem("token");localStorage.removeItem("user")');
    }
    await media('no-preference');
    pass('route motion preserves navigation/layouts, forms and query state; hover/press, disabled controls, modal focus, reduced motion and mobile layouts work');
};
