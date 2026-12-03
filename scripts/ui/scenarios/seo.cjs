const assert = require('node:assert/strict');

module.exports = async ({ evaluate, view, wait, pass, courses, state, user }) => {
    const origin = 'https://dat-music-center.vercel.app';
    const head = () => evaluate(`({
      title: document.title,
      titles: document.querySelectorAll('title').length,
      canonical: [...document.querySelectorAll('link[rel=canonical]')].map(tag => tag.href),
      robots: [...document.querySelectorAll('meta[name=robots]')].map(tag => tag.content),
      description: [...document.querySelectorAll('meta[name=description]')].map(tag => tag.content),
      ogUrl: [...document.querySelectorAll('meta[property="og:url"]')].map(tag => tag.content),
      ogImage: [...document.querySelectorAll('meta[property="og:image"]')].map(tag => tag.content),
      data: [...document.querySelectorAll('script[type="application/ld+json"]')].map(tag => JSON.parse(tag.textContent))
    })`);
    const indexed = async (route, title) => {
        await wait(`document.querySelector('link[rel=canonical]')?.href === ${JSON.stringify(origin + route)}`);
        if (title) await wait(`document.title === ${JSON.stringify(title)}`);
        const meta = await head();
        assert.equal(meta.titles, 1);
        assert.deepEqual(meta.canonical, [origin + route]); assert.deepEqual(meta.ogUrl, meta.canonical);
        assert.equal(meta.robots.length, 1); assert.match(meta.robots[0], /^index,/);
        assert.equal(meta.description.length, 1); assert.ok(meta.description[0].length > 20 && meta.description[0].length <= 160);
        assert.equal(meta.ogImage.length, 1); assert.ok(meta.ogImage[0].startsWith(origin + '/'));
        return meta;
    };
    await view('/?utm_source=fixture#public-fragment');
    const home = await indexed('/');
    assert.equal(home.data.length, 1); assert.equal(home.data[0]['@graph'].length, 2);
    for (const route of ['/courses', '/tabs', '/about']) {
        // Real React Router navigation, without replacing the document.
        await evaluate(`document.querySelector('header a[href="${route}"]').click()`);
        const meta = await indexed(route); assert.equal(meta.data.length, 0);
    }
    pass('public routes keep one canonical, description and robots tag across SPA navigation; homepage structured data is removed on other pages');

    await view(`/courses/${courses[0]._id}?format=self_paced&utm_source=fixture#trial`);
    const course = await indexed(`/courses/${courses[0].slug}`, `${courses[0].title} | DAT Music Center`);
    assert.equal(course.description[0], courses[0].description);
    assert.deepEqual(course.ogImage, [origin + courses[0].image]);
    assert.equal(course.data.length, 1); assert.equal(course.data[0]['@type'], 'Course');
    assert.equal(course.data[0].name, courses[0].title);
    assert.ok(!JSON.stringify(course).includes('utm_source'));
    pass('course metadata uses real content, stable image, canonical slug and Course JSON-LD, excluding query strings and fragments');

    for (const route of ['/login', '/register', '/reset-password#token=fixture-private-token', '/cart', '/activate', '/contact']) {
        await view(route); await wait('document.querySelector("meta[name=robots]")?.content === "noindex, nofollow"');
        const meta = await head();
        assert.deepEqual(meta.canonical, [], route); assert.deepEqual(meta.ogUrl, [], route);
        assert.deepEqual(meta.ogImage, [], route); assert.deepEqual(meta.data, [], route);
        assert.ok(!JSON.stringify(meta).includes('fixture-private-token'));
    }
    await evaluate(`localStorage.setItem('token','test-student');localStorage.setItem('user',JSON.stringify(${JSON.stringify(user)}))`);
    await view('/student/orders'); await wait('document.title === "Lịch sử mua hàng | DAT Music Center"');
    const privatePage = await head(); assert.deepEqual(privatePage.robots, ['noindex, nofollow']); assert.deepEqual(privatePage.canonical, []);
    pass('authentication, payment, activation, chat and protected account pages stay noindex and expose no canonical, social URL or structured data');

    state.missingCourse = 'course-that-does-not-exist'; await view('/courses/course-that-does-not-exist');
    await wait('document.title === "Không thể tải khóa học | DAT Music Center"');
    let failed = await head(); assert.deepEqual(failed.robots, ['noindex, nofollow']); assert.deepEqual(failed.canonical, []);
    state.failAbout = true; await view('/about'); await wait('document.querySelector("[role=alert]") !== null');
    failed = await head(); assert.deepEqual(failed.robots, ['noindex, nofollow']); assert.deepEqual(failed.canonical, []);
    state.failAbout = false;
    await evaluate('[...document.querySelectorAll("button")].find(button => button.textContent.trim() === "Tải lại giới thiệu").click()');
    await indexed('/about', 'Giới thiệu trung tâm âm nhạc | DAT Music Center');
    await evaluate('document.querySelector(\'header a[href="/courses"]\').click()');
    await indexed('/courses', 'Khóa học âm nhạc online | DAT Music Center');
    pass('missing courses and failed public data are noindex; successful public navigation restores indexable metadata');
};
