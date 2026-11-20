const assert = require('node:assert/strict');
module.exports = async function ({ send, evaluate, view, wait, click, clickLabel, closeTopModal, screenshot, pass }) {
        // Logout uses the same accessible confirmation in the avatar menu and sidebar.
        await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
        await evaluate('localStorage.setItem("token", "test-admin"); localStorage.setItem("user", JSON.stringify({id:"admin",name:"Admin",role:"admin"}))');
        await view('/'); await wait(`!!document.querySelector(${JSON.stringify('button[aria-label="Mở menu tài khoản"]')})`);
        await evaluate('window.confirm = () => { throw new Error("Native confirm must not be used for logout"); }');
        await clickLabel('Mở menu tài khoản'); await click('Đăng xuất'); await wait('!!document.querySelector("[data-logout-confirmation]")');
        assert.equal(await evaluate('localStorage.getItem("token")'), 'test-admin');
        await click('Ở lại'); await wait('!document.querySelector("[data-logout-confirmation]")');
        assert.equal(await evaluate('document.activeElement.getAttribute("aria-label")'), 'Mở menu tài khoản');
        await clickLabel('Mở menu tài khoản'); await click('Đăng xuất'); await wait('!!document.querySelector("[data-logout-confirmation]")');
        await screenshot('logout-confirmation-desktop');
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: 8 });
        assert.equal(await evaluate('!!document.activeElement.closest("[role=dialog]")'), true);
        await closeTopModal(); await wait('!document.querySelector("[data-logout-confirmation]")');
        assert.equal(await evaluate('localStorage.getItem("token")'), 'test-admin');
        for (const width of [390, 320]) {
            await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: false });
            await clickLabel('Mở menu tài khoản'); await click('Đăng xuất'); await wait('!!document.querySelector("[data-logout-confirmation]")');
            await screenshot(`logout-confirmation-${width}`);
            const logoutBounds = await evaluate('(() => { const r=document.querySelector("[role=dialog]").getBoundingClientRect(); return { left:r.left, right:r.right, bottom:r.bottom, width:innerWidth, height:innerHeight, pageWidth:document.documentElement.scrollWidth }; })()');
            assert.ok(logoutBounds.left >= 0 && logoutBounds.right <= logoutBounds.width && logoutBounds.bottom <= logoutBounds.height, JSON.stringify(logoutBounds));
            await click('Ở lại');
        }
        await clickLabel('Mở menu tài khoản'); await click('Đăng xuất'); await wait('!!document.querySelector("[data-logout-confirmation]")');
        await evaluate('[...document.querySelectorAll("[data-logout-confirmation] button")].at(-1).click()');
        await wait('localStorage.getItem("token") === null && !document.querySelector("[role=dialog]")');
        await evaluate('localStorage.setItem("token", "test-admin"); localStorage.setItem("user", JSON.stringify({id:"admin",name:"Admin",role:"admin"}))');
        await view('/dashboard'); await wait(`!!document.querySelector(${JSON.stringify('button[aria-label="Mở menu điều hướng"]')})`);
        await clickLabel('Mở menu điều hướng'); await wait('document.querySelector("aside").getBoundingClientRect().left >= 0');
        await click('Đăng xuất'); await wait('!!document.querySelector("[data-logout-confirmation]")');
        await wait('!!document.activeElement.closest("[role=dialog]")'); await closeTopModal();
        await wait('!document.querySelector("[data-logout-confirmation]")');
        assert.equal(await evaluate('document.activeElement.getAttribute("aria-label")'), 'Mở menu điều hướng');
        assert.equal(await evaluate('document.body.style.overflow'), '');
        await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
        await click('Đăng xuất'); await wait('!!document.querySelector("[data-logout-confirmation]")');
        await evaluate('[...document.querySelectorAll("[data-logout-confirmation] button")].at(-1).click()');
        await wait('location.pathname === "/login" && localStorage.getItem("token") === null');
        pass('styled logout confirmation cancels without clearing the session, restores focus, supports Escape/keyboard/mobile, and confirms logout from both avatar and sidebar');


};
