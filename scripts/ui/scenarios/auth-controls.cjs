const assert = require('node:assert/strict');

module.exports = async function ({ send, evaluate, view, wait, fill, pass, courses }) {
    const visible = selector => `(() => {const element=document.querySelector(${JSON.stringify(selector)});return !!element && element.getBoundingClientRect().width>0})()`;
    const fits = async () => assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
    await evaluate('localStorage.clear(); sessionStorage.clear()');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await view('/courses'); await wait(`!!document.querySelector('header a[href="/login"]')`);
    assert.equal(await evaluate(visible('header a[href="/register"]')), true, 'Registration must be visible next to login');
    assert.equal(await evaluate(`document.querySelector('header a[href="/login"]').parentElement === document.querySelector('header a[href="/register"]').parentElement`), true);
    await evaluate(`document.querySelector('header a[href="/register"]').click()`);
    await wait('location.pathname === "/register" && !!document.querySelector("form")');
    await fill('input[name=password]', 'Fixture123!'); await fill('input[name=confirmPassword]', 'Fixture123!');
    await evaluate('window.__submitCount=0; document.querySelector("form").addEventListener("submit",()=>window.__submitCount++)');
    const switches = 'form button[aria-pressed]';
    assert.equal(await evaluate(`document.querySelectorAll('${switches}').length`), 2);
    await evaluate(`document.querySelectorAll('${switches}')[0].click()`);
    assert.equal(await evaluate('document.querySelector("input[name=password]").type'), 'text');
    assert.equal(await evaluate('document.querySelector("input[name=confirmPassword]").type'), 'password');
    await evaluate(`document.querySelectorAll('${switches}')[1].click()`);
    assert.equal(await evaluate('document.querySelector("input[name=confirmPassword]").type'), 'text');
    await evaluate(`document.querySelectorAll('${switches}').forEach(button=>button.click())`);
    assert.equal(await evaluate('document.querySelector("input[name=password]").type'), 'password');
    assert.equal(await evaluate('document.querySelector("input[name=confirmPassword]").type'), 'password');
    assert.equal(await evaluate('document.querySelector("input[name=password]").value === document.querySelector("input[name=confirmPassword]").value'), true);
    assert.equal(await evaluate('window.__submitCount'), 0);
    await view('/login'); await wait('!!document.querySelector("input[name=password]")');
    await fill('input[name=password]', 'Fixture123!');
    await evaluate('window.__submitCount=0; document.querySelector("form").addEventListener("submit",()=>window.__submitCount++)');
    await evaluate(`document.querySelector('${switches}').focus()`);
    await wait(`document.activeElement === document.querySelector('${switches}')`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r', unmodifiedText: '\r', windowsVirtualKeyCode: 13 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await wait('document.querySelector("input[name=password]").type === "text"');
    await evaluate(`document.querySelector('${switches}').click()`);
    assert.equal(await evaluate('document.querySelector("input[name=password]").type'), 'password');
    assert.equal(await evaluate('document.querySelector("input[name=password]").value.length'), 11);
    assert.equal(await evaluate('window.__submitCount'), 0);
    for (const width of [640, 1024, 1280, 1440]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
        await view('/courses'); await wait(visible('header a[href="/register"]')); await fits();
    }
    for (const width of [320, 390]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true });
        await view('/courses'); await wait('!!document.querySelector(\'button[aria-label="Mở menu"]\')');
        await evaluate('document.querySelector(\'button[aria-label="Mở menu"]\').click()');
        await wait('!!document.querySelector("#public-mobile-nav")'); await fits();
        assert.equal(await evaluate(`document.querySelector('#public-mobile-nav a[href="/login"]').parentElement === document.querySelector('#public-mobile-nav a[href="/register"]').parentElement`), true);
        await evaluate(`document.querySelector('#public-mobile-nav a[href="/register"]').click()`);
        await wait('location.pathname === "/register"'); await fits();
    }
    for (const course of courses) {
        await view('/courses'); const label = `Xem chi tiết khóa học ${course.title}`;
        const selector = `a[aria-label="${label}"]`;
        await wait(visible(selector));
        await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
        await wait(`location.pathname === ${JSON.stringify('/courses/' + (course.slug || course._id))}`);
        await wait(`document.querySelector('main h1')?.textContent.includes(${JSON.stringify(course.title)})`);
    }
    pass('signup links navigate on desktop/mobile; password controls toggle independently without submitting; course arrows open matching details');
};
