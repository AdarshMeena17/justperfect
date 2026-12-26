import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { v2 as cloud } from 'cloudinary';
import handler from '../api/studio.js';
import { Admin, connect, original } from '../server/db.js';

let db, server, base, cookie;
const creds = { email: 'test@studio.example', password: randomBytes(15).toString('hex') };
const origin = 'https://studio.example';
const secret = randomBytes(48).toString('hex');

async function api(action, data, session = '', suppliedOrigin = origin) {
  const response = await fetch(base + '?action=' + action, {
    headers: { origin: suppliedOrigin, cookie: session, 'content-type': 'application/json', 'x-jp-request': 'studio' },
    method: data === undefined ? 'GET' : 'POST', body: JSON.stringify(data),
  });
  return { status: response.status, body: await response.json(), headers: response.headers };
}
async function signIn() {
  const r = await api('login', creds);
  assert.equal(r.status, 200);
  const raw = r.headers.get('set-cookie');
  for (const word of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) assert.ok(raw.includes(word));
  return raw.split(';')[0];
}
before(async () => {
  db = await MongoMemoryServer.create({ binary: { version: '7.0.24' },
    instance: { ip: '127.0.0.1', args: process.platform === 'win32' ? [] : ['--nounixsocket'] } });
  Object.assign(process.env, { MONGODB_URI: db.getUri('unit'), NODE_ENV: 'production', JWT_SECRET: secret,
    CLOUDINARY_CLOUD_NAME: 'local-test', CLOUDINARY_API_KEY: '123', CLOUDINARY_API_SECRET: secret });
  await connect();
  await Admin.create({ email: creds.email, hash: await bcrypt.hash(creds.password, 10) });
  server = createServer((req, res) => { req.headers.host = 'studio.example'; return handler(req, res); });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  base = 'http://127.0.0.1:' + server.address().port + '/api/studio';
  cookie = await signIn();
});
after(async () => {
  server?.close(); await mongoose.disconnect(); await db?.stop();
});

test('the catalog is seeded once and the public endpoint has no inbox or credentials', async () => {
  const {body, headers} = await api('public');
  assert.equal(body.videos.length, 25);
  assert.equal(body.categories.length, 5);
  assert.equal(body.featured.length, 10);
  assert.equal(new Set(body.videos.map(v => v.id)).size, 25);
  assert.doesNotMatch(JSON.stringify(body), /wedding|sessions|password|messages/i);
  assert.match(headers.get('cache-control'), /no-store/);
});
test('authorization, same-origin validation and revocable logout', async () => {
  assert.equal((await api('dashboard')).status,401);
  assert.equal((await api('inbox')).status,401);
  assert.equal((await api('sign',{kind:'video'})).status,401);
  assert.equal((await api('login',{...creds,password:'incorrect'})).status,401);
  assert.equal((await api('category',{},cookie,'https://unrelated.example')).status,403);
  const second = await signIn();
  assert.equal((await api('logout',{},second)).status,200);
  assert.equal((await api('dashboard',undefined,second)).status,401);
  assert.equal((await api('dashboard',undefined,cookie)).status,200);
});
const dash = async () => (await api('dashboard',undefined,cookie)).body;
async function edit(action, input, revision) {
  return api(action,{input,revision:revision ?? (await dash()).catalog.revision},cookie);
}
function resource(id, { resource_type, media_metadata }) {
  const format = resource_type === 'image' ? 'jpg' : 'mp4';
  return {
    resource_type, public_id: id, width: 720, height: 1280, type: 'upload', bytes: 3000, version: 10,
    ...(resource_type === 'video' && media_metadata ? { duration: 2 } : {}),
    format, secure_url: 'https://res.cloudinary.com/local-test/' + resource_type + '/upload/v10/' + id + '.' + format,
  };
}
test('drafts leave the public gallery and reel, edits persist and stale saves fail', async () => {
  const { id, description, orientation, category } = original().videos[0];
  const input = { id, description, orientation, category, title:'A local film', featured:true, published:false };
  const first = (await dash()).catalog.revision;
  assert.equal((await edit('video',input,first)).status,200);
  const {body} = await api('public');
  assert.equal(body.videos.length,24);
  assert.ok(!body.featured.includes(id));
  assert.equal((await edit('remove',id,first)).status,409);
  assert.equal((await edit('video',{...input,published:true})).status,200);
  assert.equal((await api('public')).body.videos[0].title,input.title);
  assert.equal((await edit('video',{...input,src:'https://untrusted.example'})).status,400);
});
test('category integrity and both orderings', async () => {
  assert.equal((await edit('category',{current:'Events'})).status,400);
  assert.equal((await edit('category',{name:'Sports'})).status,200);
  assert.equal((await edit('category',{name:'sports'})).status,400);
  assert.equal((await edit('category',{current:'Sports'})).status,200);
  assert.equal((await edit('category',{current:'Events',name:'Shows'})).status,200);
  const {catalog} = await dash();
  assert.equal(catalog.videos[0].category,'Shows');
  assert.equal((await edit('order',{reel:true,ids:[]})).status,400);
  for (const reel of [false,true]) {
    const ids = (reel ? catalog.featured : catalog.videos.map(v=>v.id)).reverse();
    assert.equal((await edit('order',{reel,ids})).status,200);
    const live = (await api('public')).body;
    assert.deepEqual(reel ? live.featured : live.videos.map(v=>v.id),ids);
  }
});
test('signed video and thumbnail metadata are verified using a simulated Cloudinary response', async (t) => {
  const ids = {};
  for (const kind of ['video','image']) {
    const {body} = await api('sign',{kind},cookie);
    assert.ok(body.params.signature && !JSON.stringify(body).includes(secret));
    ids[kind] = body.params.public_id;
  }
  // Cloudinary only includes video duration when media metadata is requested.
  t.mock.method(cloud.api, 'resource', async (id, options) => resource(id, options));
  const input = {upload:ids.video,cover:ids.image,title:'Upload test',description:'',published:true,
    category:'Business',featured:true,orientation:'square'};
  assert.equal((await edit('video',{...input,upload:'outside/' + randomUUID()})).status,400);
  const response = await edit('video',input);
  assert.equal(response.status,200);
  assert.equal(response.body.catalog.videos.length,26);
  const item = response.body.catalog.videos[0];
  assert.equal(item.orientation,'portrait');
  assert.ok(item.poster.includes(ids.image));
  const refreshed = (await dash()).catalog;
  assert.equal(refreshed.videos.length,26);
  assert.equal(refreshed.videos[0].cloudId,ids.video);
  assert.equal((await api('public')).body.videos.length,26);
  assert.equal((await edit('remove',item.id)).status,200);
  assert.equal((await api('public')).body.videos.length,25);
});
test('existing Cloudinary video IDs cannot be linked twice, even by concurrent requests', async (t) => {
  const {body} = await api('sign', {kind:'video'}, cookie);
  const upload = body.params.public_id;
  const input = {upload, title:'Concurrent draft', description:'', category:'Business', orientation:'square',
    featured:false, published:false};
  let arrivals = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const timer = setTimeout(release, 5000);
  t.after(() => clearTimeout(timer));
  t.mock.method(cloud.api, 'resource', async (id, options) => {
    if (++arrivals === 2) release();
    if (arrivals <= 2) await gate;
    return resource(id, options);
  });
  const before = (await dash()).catalog;
  const results = await Promise.all([
    edit('video', input, before.revision),
    edit('video', {...input, title:'Concurrent second request'}, before.revision),
  ]);
  assert.equal(arrivals, 2);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const after = (await dash()).catalog;
  assert.equal(after.videos.length, before.videos.length + 1);
  assert.equal(after.videos.filter(v => v.cloudId === upload).length, 1);
  assert.equal(after.revision, before.revision + 1);
  const video = after.videos.find(v => v.cloudId === upload);
  assert.equal((await edit('video', input)).status, 409);
  const other = after.videos.find(v => v.id !== video.id);
  assert.equal((await edit('video', {...input, id:other.id})).status, 409);
  assert.equal((await edit('video', {...input, id:video.id, title:'Edited original draft'})).status, 200);
  assert.equal((await dash()).catalog.videos.filter(v => v.cloudId === upload).length, 1);
  assert.equal((await edit('remove', video.id)).status, 200);
});
test('invalid Cloudinary metadata and delivery URLs never change the catalog', async (t) => {
  const upload = (await api('sign', {kind:'video'}, cookie)).body.params.public_id;
  const cover = (await api('sign', {kind:'image'}, cookie)).body.params.public_id;
  const input = {upload, title:'Metadata validation', description:'', category:'Business',
    orientation:'square', featured:false, published:true};
  const before = (await dash()).catalog;
  let override = {};
  let invalidKind = 'video';
  t.mock.method(cloud.api, 'resource', async (id, options) => ({
    ...resource(id, options), ...(options.resource_type === invalidKind ? override : {}),
  }));
  const url = resource(upload, {resource_type:'video', media_metadata:true}).secure_url;
  const invalid = [
    [{resource_type:'image'},400], [{type:'private'},400], [{public_id:'another-id'},400],
    [{format:'mov'},400], [{bytes:0},400], [{bytes:'3000'},400], [{bytes:100000001},400],
    [{width:0},400], [{height:Infinity},400], [{height:12.5},400], [{width:'720'},400],
    [{duration:undefined},422], [{duration:0},422], [{duration:Infinity},422], [{duration:'2'},422],
    [{secure_url:undefined},422], [{secure_url:''},422], [{secure_url:'invalid'},422],
    [{secure_url:url.replace('https:', 'http:')},422],
    [{secure_url:url.replace('res.cloudinary.com', 'untrusted.example')},422],
    [{secure_url:url.replace('/local-test/', '/different-cloud/')},422],
    [{secure_url:url.replace('/video/upload/', '/image/upload/')},422],
    [{secure_url:url.replace('/v10/', '/v10/other/')},422],
    [{secure_url:url.replace('.mp4', '.jpg')},422],
    [{secure_url:url.replace('https://', 'https://user:password@')},422],
    [{secure_url:url + '?unexpected=true'},422],
  ];
  for (const [values,status] of invalid) {
    override = values;
    assert.equal((await edit('video', input, before.revision)).status, status, JSON.stringify(values));
  }
  invalidKind = 'image';
  for (const [values,status] of [[{format:'gif'},400], [{bytes:10000001},400], [{secure_url:undefined},422]]) {
    override = values;
    assert.equal((await edit('video', {...input,cover}, before.revision)).status, status);
  }
  assert.deepEqual((await dash()).catalog, before);
  override = {};
  const valid = await edit('video', {...input,cover}, before.revision);
  assert.equal(valid.status,200);
  assert.equal(valid.body.catalog.videos.length,before.videos.length+1);
  assert.equal((await edit('remove',valid.body.catalog.videos[0].id)).status,200);
});
test('settings update public details and restrict social handles', async () => {
  const profile = {email:'studio@example.org',phone:'+919999999999', founders:original().profile.founders.map(
    ({name,treatment})=>({name,treatment,instagram:'@example'}))};
  assert.equal((await edit('profile',profile)).status,200);
  assert.equal((await api('public')).body.profile.email, profile.email);
  profile.founders[0].instagram='https://other.example';
  assert.equal((await edit('profile',profile)).status,400);
});
test('enquiries require confirmation, reject past dates, and stay private', async () => {
  const fields = {name:'Local example',phone:'9999999999',instagram:'',type:'Editing only',date:'',location:'',budget:'',brief:'A test project for the studio'};
  assert.equal((await api('enquire',{consent:false,fields})).status,400);
  assert.equal((await api('enquire',{consent:true,fields:{...fields,date:'2020-01-01'}})).status,400);
  assert.equal((await api('enquire',{consent:true,fields})).status,200);
  assert.ok(!JSON.stringify((await api('public')).body).includes(fields.brief));
  const { messages } = await dash();
  assert.equal(messages.fresh,1);
  const id = messages.items[0]._id;
  assert.equal((await api('stage',{id,status:'Booked'},cookie)).status,200);
  assert.equal((await dash()).messages.items[0].status,'Booked');
  assert.equal((await api('erase',{id},cookie)).status,200);
  assert.equal((await dash()).messages.total,0);
});
