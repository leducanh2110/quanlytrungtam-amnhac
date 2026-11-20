const assert = require('node:assert/strict');

module.exports = async function ({ send, evaluate, view, wait, screenshot, pass, state, courses, teacherAccounts, coursePhoto }) {
    const previous = { profiles: state.about.instructors, courses: courses.slice(0, 2).map(course => ({ ...course })), names: teacherAccounts.map(item => item.name) };
    const image = '/uploads/about/01234567-89ab-cdef-0123-456789abcdea.jpg';
    const profile = { _id: '0123456789abcdef01234901', teacherId: teacherAccounts[0]._id, name: teacherAccounts[0].name,
        specialty: 'Guitar Acoustic & Fingerstyle', biography: 'Đồng hành cùng học viên từ hợp âm đầu tiên.\nTập trung vào nhịp điệu, kỹ thuật và cách thể hiện bài hát.', image, isVisible: true, order: 0 };
    const other = { ...profile, _id: '0123456789abcdef01234902', teacherId: teacherAccounts[1]._id, biography: 'Giới thiệu riêng của giảng viên khóa nâng cao.', order: 1 };
    state.about.instructors = [profile, other]; state.aboutFiles.set(image, { buffer: coursePhoto, type: 'image/jpeg' });
    courses[0].teacherId = teacherAccounts[0]._id; courses[1].teacherId = teacherAccounts[1]._id;
    // Same display name must never mix the two profiles.
    teacherAccounts[1].name = teacherAccounts[0].name; other.name = profile.name;
    const adminRequests = state.aboutAdminRequests;
    await evaluate('localStorage.removeItem("token"); localStorage.removeItem("user")');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await view('/courses');
    const detailLink = `main a[href="/courses/${courses[0].slug}"]`;
    await wait(`!!document.querySelector(${JSON.stringify(detailLink)})`); await evaluate(`document.querySelector(${JSON.stringify(detailLink)}).click()`);
    await wait('!!document.querySelector("[data-course-instructor]")');
    const text = await evaluate('document.querySelector("[data-course-instructor]").textContent');
    assert.ok(text.includes(profile.name)); assert.ok(text.includes(profile.specialty));
    for (const line of profile.biography.split('\n')) assert.ok(text.includes(line));
    assert.ok(!text.includes(other.biography)); assert.equal(await evaluate('localStorage.getItem("token")'), null);
    await wait('document.querySelector("[data-course-instructor] img")?.naturalWidth > 0');
    assert.equal(await evaluate('document.querySelector("[data-course-instructor] img").getAttribute("src")'), image);
    for (const width of [1440, 390, 320]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: width < 768 ? 844 : 1000, deviceScaleFactor: 1, mobile: width < 768 });
        await evaluate('document.querySelector("#course-instructor").scrollIntoView({block:"start"})');
        assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'));
        await screenshot(`course-instructor-${width}`);
    }
    await evaluate('document.querySelector("[data-course-instructor] a").click()');
    await wait('location.pathname === "/about" && document.querySelectorAll("[data-about-instructor]").length === 2');
    assert.ok((await evaluate('document.querySelector("[data-about-instructor]").textContent')).includes(profile.biography));
    profile.biography = 'Giới thiệu mới từ About us. Nội dung khóa học tự dùng chung bản cập nhật này.';
    profile.specialty = 'Guitar đệm hát & biểu diễn';
    await view(`/courses/${courses[0].slug}`); await wait('document.querySelector("[data-course-instructor]")?.textContent.includes("Giới thiệu mới từ About us")');
    assert.ok((await evaluate('document.querySelector("[data-course-instructor]").textContent')).includes(profile.specialty));
    profile.isVisible = false;
    await view(`/courses/${courses[0].slug}`); await wait('document.querySelector("[data-course-instructor]")?.textContent.includes("đang được cập nhật")');
    assert.ok(!(await evaluate('document.querySelector("[data-course-instructor]").textContent')).includes(profile.biography));
    assert.equal(await evaluate('document.querySelector("[data-course-instructor] img")'), null);
    await view(`/courses/${courses[1].slug}`); await wait(`document.querySelector('[data-course-instructor]')?.textContent.includes(${JSON.stringify(other.biography)})`);
    courses[1].teacherId = null; courses[1].teacherName = '';
    await view(`/courses/${courses[1].slug}`); await wait('!!document.querySelector("#study-formats")');
    assert.equal(await evaluate('!!document.querySelector("[data-course-instructor]")'), false);
    assert.equal(state.aboutAdminRequests, adminRequests, 'Public course reads must not request About administration APIs');
    state.about.instructors = previous.profiles; state.aboutFiles.delete(image);
    for (let index = 0; index < 2; index++) {
        for (const key of ['teacherId', 'teacherName']) {
            if (Object.hasOwn(previous.courses[index], key)) courses[index][key] = previous.courses[index][key]; else delete courses[index][key];
        }
    }
    teacherAccounts.forEach((teacher, index) => { teacher.name = previous.names[index]; });
    pass('course details display the assigned About instructor photo/bio, stay correct with duplicate names, reflect edits/visibility and fit mobile screens without login');
};
