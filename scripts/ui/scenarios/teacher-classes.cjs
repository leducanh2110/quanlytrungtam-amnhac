const assert = require('node:assert/strict');

module.exports = async function ({ send, evaluate, view, wait, click, fill, closeTopModal, screenshot, pass, state }) {
    const card = '[data-teaching-class="0123456789abcdef01234801"]';
    const openRoster = async selector => {
        await evaluate(`document.querySelector(${JSON.stringify(selector + ' button')}).focus(); document.querySelector(${JSON.stringify(selector + ' button')}).click()`);
        await wait('document.activeElement?.getAttribute("role") === "dialog"');
    };
    await evaluate('localStorage.setItem("token", "test-teacher"); localStorage.setItem("user", JSON.stringify({id:"teacher",name:"Teacher",role:"teacher"}))');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await view('/teacher/classes'); await wait('document.querySelector("main")?.textContent.includes("Lớp Guitar tại trung tâm")');
    const text = await evaluate('document.querySelector("main").textContent');
    for (const expected of ['Phòng A1', 'Phòng B2', 'Thứ Hai', 'Thứ Tư', '19:00', '18:30', 'Chờ cập nhật phòng học', 'Chưa có lịch học']) assert.ok(text.includes(expected), expected);
    assert.ok(!text.includes('Monday'));
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify('main a[href="https://meet.example.test/teacher-room"]')})?.getAttribute("rel")`), 'noreferrer');
    // Personal contacts appear in the selected roster, rather than on every card.
    assert.equal(await evaluate('document.querySelector("main").textContent.includes("minhan@example.test")'), false);
    await screenshot('teacher-classes-desktop');
    await openRoster(card);
    for (const expected of ['Nguyễn Minh An', 'minhan@example.test', '0901234567', 'Trần Bình', 'Chưa có email', 'Chưa có số điện thoại']) {
        assert.ok((await evaluate('document.querySelector("[role=dialog]").textContent')).includes(expected), expected);
    }
    await fill('input[aria-label="Tìm học viên trong lớp"]', 'nguyen minh an');
    await wait('!document.querySelector("[role=dialog]").textContent.includes("Trần Bình")');
    await fill('input[aria-label="Tìm học viên trong lớp"]', '0901234567');
    await wait('document.querySelector("[role=dialog]").textContent.includes("Nguyễn Minh An")');
    await fill('input[aria-label="Tìm học viên trong lớp"]', 'nobody@example.test');
    await wait('document.querySelector("[role=dialog]").textContent.includes("Không tìm thấy học viên phù hợp.")');
    await fill('input[aria-label="Tìm học viên trong lớp"]', 'minhan@example.test');
    await wait('document.querySelector("[role=dialog]").textContent.includes("Nguyễn Minh An")');
    await fill('input[aria-label="Tìm học viên trong lớp"]', '');
    await wait('document.querySelector("[role=dialog]").textContent.includes("Trần Bình")'); await screenshot('teacher-roster-desktop');
    await closeTopModal(); await wait('!document.querySelector("[role=dialog]")');
    assert.equal(await evaluate('document.activeElement.textContent.trim()'), 'Danh sách học viên');
    await openRoster('[data-teaching-class="0123456789abcdef01234577"]');
    await wait('document.querySelector("[role=dialog]").textContent.includes("Lớp chưa có học viên.")');
    assert.equal(await evaluate('document.querySelector("[role=dialog]").textContent.includes("minhan@example.test")'), false);
    await closeTopModal();
    for (const width of [390, 320]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true });
        await screenshot(`teacher-classes-${width}`); await openRoster(card);
        assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'));
        assert.ok(await evaluate('(() => { const r = document.querySelector("[role=dialog]").getBoundingClientRect(); return r.left >= 8 && r.right <= innerWidth - 8; })()'));
        await screenshot(`teacher-roster-${width}`); await closeTopModal();
    }
    state.teachingUnavailable = true; await view('/teacher/classes');
    await wait('!!document.querySelector("[role=alert]")');
    assert.equal(await evaluate('document.querySelector("main").textContent.includes("Bạn chưa được phân công lớp nào.")'), false);
    state.teachingUnavailable = false; await click('Thử lại');
    await wait(`!!document.querySelector(${JSON.stringify(card)})`);
    state.teachingEmpty = true; await click('Tải lại danh sách');
    await wait('document.querySelector("main").textContent.includes("Bạn chưa được phân công lớp nào.")');
    state.teachingEmpty = false;
    pass('teacher classes show every session/room, online links and private searchable rosters; empty/error/retry and mobile dialogs work');
};
