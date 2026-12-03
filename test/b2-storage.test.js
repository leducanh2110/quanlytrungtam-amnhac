const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { S3Client } = require('@aws-sdk/client-s3');
const store = require('../src/shared/storage/objects.js');
const paths = require('../src/config/paths.js');
const env = { ...process.env };
const file = path.join(paths.private, 'course-videos', '11111111-1111-4111-8111-111111111111.mp4');
beforeEach(() => Object.assign(process.env, { FILE_STORAGE: 'b2', B2_KEY_ID: 'fixture-key', B2_APPLICATION_KEY: 'fixture-secret',
    B2_BUCKET_NAME: 'fixture-bucket', B2_REGION: 'us-east-005', B2_ENDPOINT: 'https://s3.us-east-005.backblazeb2.com' }));
afterEach(() => { mock.restoreAll(); process.env = { ...env }; });
test('private object upload uses stable keys, supplied content type and no public ACL', async () => {
    let input;
    mock.method(S3Client.prototype, 'send', async command => { input = command.input; return {}; });
    await store.put(file, Buffer.from('fixture'), 7, 'video/mp4');
    assert.equal(input.Key, 'private/course-videos/' + path.basename(file));
    assert.equal(input.ContentType, 'video/mp4'); assert.equal(input.ACL, undefined);
    assert.equal(JSON.stringify(input).includes('fixture-secret'), false);
});
test('production requires B2 settings while local development uses disk unless explicitly selected', () => {
    delete process.env.FILE_STORAGE; process.env.NODE_ENV = 'development'; assert.equal(store.enabled(), false);
    process.env.NODE_ENV = 'production'; delete process.env.B2_KEY_ID;
    assert.throws(store.validate, e => e.configNames.includes('B2_KEY_ID') && !e.message.includes('fixture-secret'));
});
test('storage keys cannot traverse outside managed upload areas or expose maintenance files', () => {
    for (const value of [path.join(paths.root, '.env'), path.join(paths.private, 'maintenance', 'backup.json'), path.join(paths.root, '..', 'secret')]) assert.throws(() => store.key(value));
});
test('B2 errors fail closed with safe messages; only missing objects allow local fallback', async () => {
    mock.method(S3Client.prototype, 'send', async () => { throw Object.assign(new Error('fixture-secret credential response'), { $metadata: { httpStatusCode: 403 } }); });
    await assert.rejects(store.remote(file), e => e.status === 503 && !e.message.includes('fixture-secret'));
    mock.method(S3Client.prototype, 'send', async () => { throw Object.assign(new Error('missing'), { name: 'NotFound' }); });
    assert.equal(await store.remote(file), null);
});
test('signed download URLs expire after 60 seconds and preserve inline/range-compatible GET semantics', async () => {
    let command, options;
    mock.method(S3Client.prototype, 'send', async () => ({ ContentLength: 12 }));
    mock.method(require('@aws-sdk/s3-request-presigner'), 'getSignedUrl', async (client, value, config) => { command = value.input; options = config; return 'https://fixture.example/signed'; });
    const headers = new Map([['Content-Disposition', 'inline'], ['Content-Type', 'video/mp4']]);
    const res = { get: key => headers.get(key), removeHeader: key => headers.delete(key), set: values => { for (const [k,v] of Object.entries(values)) headers.set(k,v); }, redirect(status,url) { this.status=status; this.url=url; } };
    assert.equal(await store.redirect({}, res, file), true);
    assert.equal(options.expiresIn, 60); assert.equal(command.ResponseContentDisposition, 'inline');
    assert.equal(command.ResponseCacheControl, 'private, no-store');
    assert.equal(res.status, 307); assert.equal(headers.get('Cache-Control'), 'private, no-store');
});
test('denied course access never reaches the B2 signer or object API', async () => {
    const UserEnrollment = require('../src/modules/enrollments/model.js');
    mock.method(UserEnrollment, 'findOne', async () => null);
    mock.method(S3Client.prototype, 'send', () => assert.fail('Unauthorized storage access'));
    let error;
    await require('../src/modules/lectures/controller.js').video({ user: { role:'student', id:'1'.repeat(24) }, params:{courseId:'2'.repeat(24)} }, { set(){}, headersSent:false }, e => { error=e; });
    assert.equal(error.status, 403);
});
test('remote email attachments are bounded and included as content without filesystem paths', async () => {
    mock.method(S3Client.prototype, 'send', async command => command.constructor.name === 'HeadObjectCommand'
        ? { ContentLength: 4 } : { Body: { transformToByteArray: async () => Buffer.from('test') } });
    const result = await store.attachment(file, 'lesson.pdf', 100);
    assert.equal(result.attachment.content.toString(), 'test'); assert.equal(result.attachment.path, undefined);
    assert.equal((await store.attachment(file,'lesson.pdf',2)).attachment, null);
});
test('invalid media is rejected before object upload', async () => {
    mock.method(S3Client.prototype, 'send', () => assert.fail('Invalid content must not upload'));
    await assert.rejects(require('../src/shared/storage/images.js')('course-images','Image').save({buffer:Buffer.from('invalid'),mimetype:'image/png'}), e=>e.status===400);
});
test('B2 retention does not remove local legacy files or issue object deletes', async () => {
    mock.method(S3Client.prototype,'send',()=>assert.fail('Retention must not issue storage deletes'));
    mock.method(fs,'unlink',()=>assert.fail('Existing files must remain'));
    await require('../src/modules/lectures/storage.js').remove(path.basename(file));
    await require('../src/modules/materials/storage.js').remove('/private/material-files/fixture.pdf');
    await require('../src/shared/storage/images.js')('about','Image').remove('/uploads/about/11111111-1111-4111-8111-111111111111.png');
});

test('failed video upload cannot commit a database reference and only its new staging file is cleaned', async () => {
    const filename = require('node:crypto').randomUUID()+'.mp4';
    const temporary = path.join(paths.private,'course-videos',filename);
    await fs.mkdir(path.dirname(temporary),{recursive:true}); await fs.writeFile(temporary,'fixture-video',{flag:'wx'});
    mock.method(S3Client.prototype,'send',async()=>{throw new Error('fixture-secret');});
    let saved=false, error;
    try {
        await require('../src/modules/lectures/controller.js').uploadLesson({
            body:{title:'Fixture'}, params:{chapterId:'1'.repeat(24)}, lectureCourse:{lessons:[],async save(){saved=true;}},
            file:{path:temporary,filename,originalname:'fixture.mp4',mimetype:'video/mp4',size:13},
        },{set(){},headersSent:false},e=>{error=e;});
        assert.equal(saved,false); assert.equal(error.status,503); assert.equal(error.message.includes('fixture-secret'),false);
    } finally { await fs.unlink(temporary).catch(e=>{if(e.code!=='ENOENT')throw e;}); }
});

test('unpaid tab delivery and denied material access cannot sign a storage URL', async () => {
    mock.method(S3Client.prototype,'send',()=>assert.fail('Unauthorized object access'));
    mock.method(require('../src/modules/payments/checkout.model.js'),'findOne',()=>({select:async()=>null}));
    const res={status(code){this.code=code;return this;},json(){},set(){},vary(){}};
    await require('../src/modules/tabs/controller.js').download({params:{id:'1'.repeat(24),asset:'tab'},query:{token:'a'.repeat(64)}},res,e=>{throw e;});
    assert.equal(res.code,404);
    mock.method(require('../src/modules/materials/model.js'),'findById',async()=>({course:'1'.repeat(24)}));
    mock.method(require('../src/modules/enrollments/access.js'),'courseAccess',async()=>false);
    await require('../src/modules/materials/files.js').preview({params:{id:'2'.repeat(24)},user:{role:'student'}},res,e=>{throw e;});
});

test('an activated course owner streams a video range after enrollment checks', async t => {
    const courseId='1'.repeat(24), lessonId='2'.repeat(24), studentId='3'.repeat(24);
    mock.method(require('../src/modules/enrollments/model.js'),'findOne',async filter=>{
        assert.equal(filter.student,studentId);assert.equal(filter.course,courseId);
        assert.equal(filter.status,'confirmed');assert.deepEqual(filter.activatedAt,{$ne:null});return {_id:'enrollment'};
    });
    mock.method(require('../src/modules/courses/model.js'),'findById',()=>({select:async()=>({lessons:[{_id:lessonId,videoFile:{filename:path.basename(file),mimeType:'video/mp4'}}]})}));
    mock.method(S3Client.prototype,'send',async command=>command.constructor.name==='HeadObjectCommand'?{ContentLength:100}:
        (assert.equal(command.input.Range,'bytes=0-3'),{ContentLength:4,ContentRange:'bytes 0-3/100',Body:require('node:stream').Readable.from(['test'])}));
    const app=require('express')();app.get('/',(req,res,next)=>{req.user={id:studentId,role:'student'};req.params={courseId,lessonId};require('../src/modules/lectures/controller.js').video(req,res,next);});
    const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
    t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
    const response=await fetch(`http://127.0.0.1:${server.address().port}`,{headers:{Range:'bytes=0-3'}});
    assert.equal(response.status,206);assert.equal(response.headers.get('content-range'),'bytes 0-3/100');assert.equal(await response.text(),'test');
});
