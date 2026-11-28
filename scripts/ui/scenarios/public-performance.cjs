const assert = require('node:assert/strict');
module.exports = async ({ send, evaluate, view, wait, pass, state, coursePhoto }) => {
    await evaluate('localStorage.clear(); sessionStorage.clear()');
    const image = '/uploads/about/11111111-1111-4111-8111-111111111111.png';
    state.aboutFiles.set(image, { type: 'image/jpeg', buffer: coursePhoto });
    state.about.photos = [{ _id: 'photo', image, caption: 'Center photo', isVisible: true, order: 0 }];
    state.about.instructors = [{ _id: 'teacher', image, name: 'Teacher fixture', biography: 'Biography', specialty: 'Guitar', isVisible: true, order: 0 }];
    state.aboutSlashHtml = true;
    for (const width of [390, 1440]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 768 });
        await view('/about'); await wait('!!document.querySelector("#about-center-heading") && document.querySelector("main img")?.naturalWidth > 0');
        assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
        const attributes = await evaluate('(() => { const image=document.querySelector("main img"); return { src:image.getAttribute("src"), srcset:image.srcset, decoding:image.decoding, priority:image.fetchPriority }; })()');
        assert.ok(attributes.src.includes('format=webp')); assert.ok(attributes.srcset.includes('320w'));
        assert.equal(attributes.decoding, 'async'); assert.equal(attributes.priority, 'high');
        assert.equal(await evaluate('document.querySelector("[data-about-instructor] img").loading'), 'lazy');
    }
    assert.equal(state.apiReads['/api/about/'] || 0, 0);
    pass('About deep links load on mobile/desktop despite trailing-slash HTML fallback; public images use responsive WebP and lazy decoding');

    state.aboutHtml = true; await view('/about');
    await wait('!!document.querySelector("main [role=alert]")');
    assert.equal(await evaluate('document.querySelector("main").textContent.includes("API")'), true);
    state.aboutHtml = false;
    await evaluate('document.querySelector("main button").click()');
    await wait('!!document.querySelector("#about-center-heading")');
    pass('unexpected HTML from the API shows an actionable retry state and recovers without a blank page');

    state.failImageVariants = true;
    await view('/about');
    await wait('document.querySelector("main img")?.naturalWidth > 0 && !document.querySelector("main img").src.includes("format=webp")');
    assert.equal(await evaluate('document.querySelector("main img").getAttribute("src")'), image);
    pass('original public image URLs remain a working fallback when an optimized derivative fails');
};
