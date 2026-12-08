process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-at-least-32-characters-long';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-different-and-32-characters';
process.env.CORS_ORIGINS = 'http://allowed.example';
process.env.GLOBAL_RATE_LIMIT = '1000';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';

const { after, before, beforeEach, test } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const createApp = require('../src/presentation/http/app');
const { createContainer } = require('../src/main/container');
const {
  sequelize,
  User,
  Course,
  RefreshToken,
  Enrollment,
  Lesson,
  LessonProgress,
  Certificate,
  Webinar,
  Assessment,
  AssessmentAttempt,
} = require('../src/infrastructure/database/models');
const { ROLES } = require('../src/domain/user/roles');
const idGenerator = require('../src/shared/ids/idGenerator');
const { populateDemoLearning } = require('../src/infrastructure/database/fixtures/demoLearning');

const container = createContainer();
const app = createApp(container);

let server;
let baseUrl;
let users;

before(async () => {
  await sequelize.sync({ force: true });
  await new Promise((resolve, reject) => {
    server = app.listen(0, '127.0.0.1', (error) => (error ? reject(error) : resolve()));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(async () => {
  await RefreshToken.destroy({ where: {}, force: true });
  await AssessmentAttempt.destroy({ where: {}, force: true });
  await Assessment.destroy({ where: {}, force: true });
  await LessonProgress.destroy({ where: {}, force: true });
  await Certificate.destroy({ where: {}, force: true });
  await Webinar.destroy({ where: {}, force: true });
  await Enrollment.destroy({ where: {}, force: true });
  await Lesson.destroy({ where: {}, force: true });
  await Course.destroy({ where: {}, force: true });
  await User.destroy({ where: {}, force: true });
  users = {
    user: await createUser('user@example.com', 'User123!', ROLES.USER),
    moderator: await createUser('moderator@example.com', 'Moderator123!', ROLES.MODERATOR),
    admin: await createUser('admin@example.com', 'Admin123!', ROLES.ADMIN),
  };
});

after(async () => {
  if (server?.listening) {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
  await sequelize.close();
});

test('Helmet устанавливает CSP и X-Frame-Options DENY', async () => {
  const response = await fetch(`${baseUrl}/health`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.equal(response.headers.get('x-powered-by'), null);
});

test('/metrics экспортирует uptime, память и счётчик HTTP-запросов', async () => {
  await fetch(`${baseUrl}/health`);
  const response = await fetch(`${baseUrl}/metrics`);
  const body = await response.text();

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/plain/);
  assert.match(body, /training_platform_process_start_time_seconds/);
  assert.match(body, /training_platform_process_resident_memory_bytes/);
  assert.match(body, /training_platform_http_requests_total/);
});

test('регистрация создаёт только user и блокирует mass assignment роли', async () => {
  const attackResponse = await jsonRequest('/auth/register', {
    method: 'POST',
    body: { email: 'attacker@example.com', password: 'Strong123!', role: 'admin' },
  });
  assert.equal(attackResponse.status, 400);

  const response = await jsonRequest('/auth/register', {
    method: 'POST',
    body: { email: 'student@example.com', password: 'Strong123!' },
  });
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.data.role, 'user');
  assert.equal(body.data.passwordHash, undefined);
  assert.match(body.data.id, /^[0-9a-f-]{36}$/i);
  assert.match(body.data.createdAt, /^\d{4}-\d{2}-\d{2}T/);
});

test('слабый пароль и неверный Content-Type возвращают 400 и 415', async () => {
  const weakPassword = await jsonRequest('/auth/register', {
    method: 'POST',
    body: { email: 'weak@example.com', password: 'password' },
  });
  assert.equal(weakPassword.status, 400);
  const weakPasswordBody = await weakPassword.json();
  assert.equal(weakPasswordBody.error.code, 'VALIDATION_ERROR');
  assert.ok(weakPasswordBody.error.details.some((detail) => detail.field === 'password'));

  const wrongType = await fetch(`${baseUrl}/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: '{}',
  });
  assert.equal(wrongType.status, 415);
});

test('login выдаёт access JWT, refresh cookie и открывает /auth/me', async () => {
  const login = await loginAs('user@example.com', 'User123!');
  assert.equal(login.response.status, 200);
  assert.ok(login.accessToken);
  assert.match(login.cookie, /HttpOnly/i);
  assert.match(login.cookie, /SameSite=Strict/i);

  const me = await fetch(`${baseUrl}/auth/me`, {
    headers: { authorization: `Bearer ${login.accessToken}` },
  });
  const body = await me.json();
  assert.equal(me.status, 200);
  assert.equal(body.data.email, 'user@example.com');
});

test('refresh-токен ротируется, повторное использование отзывает сессию', async () => {
  const login = await loginAs('user@example.com', 'User123!');
  const oldCookie = cookiePair(login.cookie);

  const refresh = await fetch(`${baseUrl}/auth/refresh`, {
    method: 'POST',
    headers: { cookie: oldCookie },
  });
  assert.equal(refresh.status, 200);
  assert.notEqual(cookiePair(refresh.headers.get('set-cookie')), oldCookie);

  const reuse = await fetch(`${baseUrl}/auth/refresh`, {
    method: 'POST',
    headers: { cookie: oldCookie },
  });
  assert.equal(reuse.status, 401);
  assert.equal((await reuse.json()).error.code, 'REFRESH_TOKEN_REUSED');
});

test('пять неверных паролей блокируют аккаунт на 15 минут', async () => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await jsonRequest('/auth/login', {
      method: 'POST',
      body: { email: 'user@example.com', password: 'Wrong123!' },
    });
    assert.equal(response.status, 401);
  }

  const blocked = await jsonRequest('/auth/login', {
    method: 'POST',
    body: { email: 'user@example.com', password: 'User123!' },
  });
  assert.equal(blocked.status, 423);
  assert.equal((await blocked.json()).error.code, 'ACCOUNT_LOCKED');

  // После истечения блокировки сервис работает с новой обычной записью,
  // а не рассчитывает на побочную мутацию экземпляра Sequelize.
  await container.repositories.user.updateLoginState(users.user.id, {
    failedAttempts: 5, lockUntil: new Date(Date.now() - 1000),
  });
  const retry = await jsonRequest('/auth/login', {
    method: 'POST', body: { email: 'user@example.com', password: 'Wrong123!' },
  });
  assert.equal(retry.status, 401);
  const state = await container.repositories.user.findByIdWithSecrets(users.user.id);
  assert.equal(state.failedAttempts, 1);
  assert.equal(state.lockUntil, null);
  assert.equal((await loginAs('user@example.com', 'User123!')).response.status, 200);
  assert.equal((await container.repositories.user.findByIdWithSecrets(users.user.id)).failedAttempts, 0);
});

test('user не создаёт курсы, преподаватель создаёт, удаляет только admin', async () => {
  const userLogin = await loginAs('user@example.com', 'User123!');
  const denied = await jsonRequest('/courses', { method: 'POST', token: userLogin.accessToken, body: coursePayload() });
  assert.equal(denied.status, 403);
  const teacherLogin = await loginAs('moderator@example.com', 'Moderator123!');
  const created = await jsonRequest('/courses', {
    method: 'POST',
    token: teacherLogin.accessToken,
    body: coursePayload(),
  });
  const createdBody = await created.json();
  assert.equal(created.status, 201);
  assert.equal(createdBody.data.createdBy, users.moderator.id);

  const moderatorLogin = await loginAs('moderator@example.com', 'Moderator123!');
  const moderatorDelete = await fetch(`${baseUrl}/courses/${createdBody.data.id}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${moderatorLogin.accessToken}` },
  });
  assert.equal(moderatorDelete.status, 403);

  const adminLogin = await loginAs('admin@example.com', 'Admin123!');
  const removed = await fetch(`${baseUrl}/courses/${createdBody.data.id}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${adminLogin.accessToken}` },
  });
  assert.equal(removed.status, 204);
});

test('обновить курс может только его автор или admin', async () => {
  const userLogin = await loginAs('moderator@example.com', 'Moderator123!');
  const created = await jsonRequest('/courses', {
    method: 'POST',
    token: userLogin.accessToken,
    body: coursePayload(),
  });
  const course = (await created.json()).data;

  await createUser('another-teacher@example.com', 'Another123!', ROLES.MODERATOR);
  const moderatorLogin = await loginAs('another-teacher@example.com', 'Another123!');
  const foreignUpdate = await jsonRequest(`/courses/${course.id}`, {
    method: 'PUT',
    token: moderatorLogin.accessToken,
    body: { ...coursePayload(), title: 'Чужое изменение' },
  });
  assert.equal(foreignUpdate.status, 403);
  assert.equal((await foreignUpdate.json()).error.code, 'COURSE_UPDATE_FORBIDDEN');

  const authorUpdate = await jsonRequest(`/courses/${course.id}`, {
    method: 'PUT',
    token: userLogin.accessToken,
    body: { ...coursePayload(), title: 'Изменение автора' },
  });
  assert.equal(authorUpdate.status, 200);
  assert.equal((await authorUpdate.json()).data.title, 'Изменение автора');

  const adminLogin = await loginAs('admin@example.com', 'Admin123!');
  const adminUpdate = await jsonRequest(`/courses/${course.id}`, {
    method: 'PUT',
    token: adminLogin.accessToken,
    body: { ...coursePayload(), title: 'Изменение администратора' },
  });
  assert.equal(adminUpdate.status, 200);
  assert.equal((await adminUpdate.json()).data.title, 'Изменение администратора');
});

test('CRUD курсов валидирует UUID, query и входные поля', async () => {
  const userLogin = await loginAs('moderator@example.com', 'Moderator123!');
  const created = await jsonRequest('/courses', {
    method: 'POST',
    token: userLogin.accessToken,
    body: coursePayload(),
  });
  const course = (await created.json()).data;

  const list = await fetch(`${baseUrl}/courses?page=1&limit=10&format=online&published=true`);
  assert.equal(list.status, 200);
  assert.equal((await list.json()).pagination.total, 1);

  const search = await fetch(`${baseUrl}/courses?search=${encodeURIComponent('безопасная разработка')}`);
  assert.equal(search.status, 200);
  assert.equal((await search.json()).pagination.total, 1);

  const injection = encodeURIComponent("%' OR 1=1 --");
  const injectionAttempt = await fetch(`${baseUrl}/courses?category=${injection}`);
  assert.equal(injectionAttempt.status, 200);
  assert.equal((await injectionAttempt.json()).pagination.total, 0);

  const detail = await fetch(`${baseUrl}/courses/${course.id}`);
  assert.equal(detail.status, 200);

  const updated = await jsonRequest(`/courses/${course.id}`, {
    method: 'PUT',
    token: userLogin.accessToken,
    body: { ...coursePayload(), title: 'Обновлённый безопасный REST API' },
  });
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).data.title, 'Обновлённый безопасный REST API');

  const invalidId = await fetch(`${baseUrl}/courses/1`);
  assert.equal(invalidId.status, 400);

  const htmlInput = await jsonRequest('/courses', {
    method: 'POST',
    token: userLogin.accessToken,
    body: { ...coursePayload(), title: '<script>alert(1)</script>' },
  });
  assert.equal(htmlInput.status, 400);
});

test('черновики скрыты из публичного каталога, но доступны автору и администратору', async () => {
  const draft = await Course.create({ ...coursePayload(), published: false, createdBy: users.moderator.id });
  await Course.create({ ...coursePayload(), title: 'Чужой черновик', published: false, createdBy: users.admin.id });
  const publicCatalog = await fetch(`${baseUrl}/courses`);
  assert.deepEqual((await publicCatalog.json()).data, []);
  const readDraft = (headers) => fetch(`${baseUrl}/courses/${draft.id}`, { headers });
  const authorize = async (email, password) => ({ authorization: `Bearer ${(await loginAs(email, password)).accessToken}` });
  const author = await authorize('moderator@example.com', 'Moderator123!');
  const moderator = await authorize('user@example.com', 'User123!');
  const admin = await authorize('admin@example.com', 'Admin123!');

  assert.equal((await readDraft()).status, 404);
  assert.equal((await readDraft(moderator)).status, 404);
  assert.equal((await readDraft(author)).status, 200);
  assert.equal((await readDraft(admin)).status, 200);
  assert.equal((await fetch(`${baseUrl}/courses/mine`)).status, 401);
  const mine = await fetch(`${baseUrl}/courses/mine`, { headers: author });
  assert.deepEqual((await mine.json()).data.map(({ id }) => id), [draft.id]);
});

test('автор планирует и отменяет вебинар, ссылка открывается только в окно эфира', async () => {
  const author = await loginAs('moderator@example.com', 'Moderator123!');
  const foreign = await loginAs('user@example.com', 'User123!');
  const course = await Course.create({ ...coursePayload(), createdBy: users.moderator.id });
  const otherCourse = await Course.create({ ...coursePayload(), createdBy: users.moderator.id });
  const path = `/webinars/manage/${course.id}`;
  const webinar = {
    title: 'Введение в программу',
    scheduledAt: new Date(Date.now() + 60 * 60_000).toISOString(),
    durationMinutes: 45,
    meetingUrl: 'https://example.com/live',
  };
  const create = (token, body) => jsonRequest(path, { method: 'POST', token, body });
  assert.equal((await create(foreign.accessToken, webinar)).status, 403);
  assert.equal((await create(author.accessToken, { ...webinar, scheduledAt: '2020-01-01T10:00:00Z' })).status, 400);
  const created = await create(author.accessToken, webinar);
  assert.equal(created.status, 201);
  const { id } = (await created.json()).data;
  const publicPath = `${baseUrl}/webinars/${id}`;
  const list = await fetch(`${baseUrl}/webinars?courseId=${course.id}`);
  assert.equal((await list.json()).data[0].meetingUrl, null);
  const before = await fetch(publicPath);
  assert.equal((await before.json()).data.meetingUrl, null);

  const updated = await jsonRequest(`${path}/${id}`, {
    method: 'PUT',
    token: author.accessToken,
    body: { ...webinar, scheduledAt: new Date(Date.now() + 5 * 60_000).toISOString() },
  });
  assert.equal(updated.status, 200);
  const live = await fetch(publicPath);
  assert.equal((await live.json()).data.meetingUrl, webinar.meetingUrl);

  const headers = { authorization: `Bearer ${author.accessToken}` };
  await course.update({ published: false });
  assert.equal((await fetch(publicPath)).status, 404);
  const managed = await fetch(`${baseUrl}${path}`, { headers });
  assert.equal((await managed.json()).data[0].id, id);
  assert.equal((await fetch(`${baseUrl}/webinars/manage/${otherCourse.id}/${id}`, { method: 'DELETE', headers })).status, 404);
  assert.equal((await fetch(`${baseUrl}${path}/${id}`, { method: 'DELETE', headers })).status, 204);
  await course.update({ published: true });
  assert.equal((await fetch(publicPath)).status, 404);
});

test('пользователь записывается на курс, видит его в кабинете и отменяет запись', async () => {
  const userLogin = await loginAs('user@example.com', 'User123!');
  const course = await Course.create({ ...coursePayload(), createdBy: users.admin.id });
  await Lesson.create({ courseId: course.id, title: 'Введение', position: 1, durationMinutes: 45, content: 'Учебный материал вводного занятия.' });
  await Assessment.create({ ...assessmentPayload(), courseId: course.id });

  const enrolled = await fetch(`${baseUrl}/enrollments/${course.id}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${userLogin.accessToken}` },
  });
  const enrolledBody = await enrolled.json();
  assert.equal(enrolled.status, 201);
  assert.equal(enrolledBody.data.courseId, course.id);
  assert.equal(enrolledBody.data.course.title, course.title);

  const duplicate = await fetch(`${baseUrl}/enrollments/${course.id}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${userLogin.accessToken}` },
  });
  assert.equal(duplicate.status, 409);

  const list = await fetch(`${baseUrl}/enrollments/me`, {
    headers: { authorization: `Bearer ${userLogin.accessToken}` },
  });
  const listBody = await list.json();
  assert.equal(list.status, 200);
  assert.equal(listBody.data.length, 1);
  assert.equal(listBody.data[0].course.id, course.id);

  const cancelled = await fetch(`${baseUrl}/enrollments/${course.id}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${userLogin.accessToken}` },
  });
  assert.equal(cancelled.status, 204);
  assert.equal(await Enrollment.count(), 0);
});

test('сертификат выдаётся только после занятий и успешного итогового теста', async () => {
  const userLogin = await loginAs('user@example.com', 'User123!');
  const course = await Course.create({ ...coursePayload(), createdBy: users.admin.id });
  const lessons = await Lesson.bulkCreate([
    { courseId: course.id, title: 'Введение', position: 1, durationMinutes: 45, content: 'Учебный материал вводного занятия.' },
    { courseId: course.id, title: 'Практика', position: 2, durationMinutes: 90, content: 'Практические задания для слушателя.' },
  ]);
  const exam = assessmentPayload();
  await Assessment.create({ ...exam, courseId: course.id });
  await Enrollment.create({ userId: users.user.id, courseId: course.id });

  const initialPlan = await fetch(`${baseUrl}/learning/${course.id}`, {
    headers: { authorization: `Bearer ${userLogin.accessToken}` },
  });
  const initialBody = await initialPlan.json();
  assert.equal(initialPlan.status, 200);
  assert.equal(initialBody.data.progress.percent, 0);

  for (const lesson of lessons) {
    const completed = await fetch(
      `${baseUrl}/learning/${course.id}/lessons/${lesson.id}/complete`,
      { method: 'POST', headers: { authorization: `Bearer ${userLogin.accessToken}` } },
    );
    assert.equal(completed.status, 200);
  }
  assert.equal(await Certificate.count(), 0);
  assert.equal((await Enrollment.findOne()).status, 'active');
  const submitted = await jsonRequest(`/learning/${course.id}/assessment/attempts`, {
    method: 'POST', token: userLogin.accessToken,
    body: { answers: exam.questions.map((question) => ({ questionId: question.id, optionId: question.correctOptionId })) },
  });
  assert.equal(submitted.status, 201);
  assert.equal((await submitted.json()).data.attempt.score, 100);

  const certificates = await fetch(`${baseUrl}/certificates/me`, {
    headers: { authorization: `Bearer ${userLogin.accessToken}` },
  });
  const certificate = (await certificates.json()).data[0];
  assert.match(certificate.number, /^CERT-\d{4}-[A-F0-9]{10}$/);

  const completedEnrollment = await Enrollment.findOne({
    where: { userId: users.user.id, courseId: course.id },
  });
  assert.equal(completedEnrollment.status, 'completed');

  const cancelCompleted = await fetch(`${baseUrl}/enrollments/${course.id}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${userLogin.accessToken}` },
  });
  assert.equal(cancelCompleted.status, 409);

  const verification = await fetch(`${baseUrl}/certificates/verify/${certificate.number}`);
  const verificationBody = await verification.json();
  assert.equal(verification.status, 200);
  assert.equal(verificationBody.data.valid, true);
  assert.equal(verificationBody.data.studentName, users.user.fullName);
  assert.equal(verificationBody.data.studentEmail, undefined);
  const downloaded = await fetch(`${baseUrl}/certificates/verify/${certificate.number}/download`);
  assert.equal(downloaded.status, 200);
  assert.match(downloaded.headers.get('content-type'), /application\/pdf/);
  assert.equal(Buffer.from(await downloaded.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
});

test('только admin управляет пользователями, секретные поля не выдаются', async () => {
  const userLogin = await loginAs('user@example.com', 'User123!');
  const denied = await fetch(`${baseUrl}/users`, {
    headers: { authorization: `Bearer ${userLogin.accessToken}` },
  });
  assert.equal(denied.status, 403);
  const deniedChange = await jsonRequest(`/users/${users.moderator.id}/role`, {
    method: 'PUT', token: userLogin.accessToken, body: { role: 'admin' },
  });
  assert.equal(deniedChange.status, 403);

  const adminLogin = await loginAs('admin@example.com', 'Admin123!');
  const list = await fetch(`${baseUrl}/users`, {
    headers: { authorization: `Bearer ${adminLogin.accessToken}` },
  });
  const listBody = await list.json();
  assert.equal(list.status, 200);
  assert.equal(listBody.data.length, 3);
  assert.equal(listBody.data[0].passwordHash, undefined);
  const selfChange = await jsonRequest(`/users/${users.admin.id}/role`, {
    method: 'PUT', token: adminLogin.accessToken, body: { role: 'user' },
  });
  assert.equal((await selfChange.json()).error.code, 'SELF_ROLE_CHANGE');

  const changed = await jsonRequest(`/users/${users.user.id}/role`, {
    method: 'PUT',
    token: adminLogin.accessToken,
    body: { role: 'moderator' },
  });
  assert.equal(changed.status, 200);
  assert.equal((await changed.json()).data.role, 'moderator');
});

test('публичная статистика возвращает нули и шесть месяцев для пустой истории', async () => {
  const response = await fetch(`${baseUrl}/stats`);
  assert.equal(response.status, 200);
  const { data } = await response.json();
  assert.equal(data.includesDemoData, false);
  assert.deepEqual({
    publishedCourses: data.publishedCourses, learners: data.learners, activeEnrollments: data.activeEnrollments,
    completedEnrollments: data.completedEnrollments, testAttempts: data.testAttempts, passedAttempts: data.passedAttempts,
    issuedCertificates: data.issuedCertificates,
  }, {
    publishedCourses: 0, learners: 0, activeEnrollments: 0,
    completedEnrollments: 0, testAttempts: 0, passedAttempts: 0, issuedCertificates: 0,
  });
  assert.equal(data.certificatesByMonth.length, 6);
  assert.ok(data.certificatesByMonth.every(({ count }) => count === 0));
});

test('демо-история учитывается в статистике, выдерживает повторный запуск и не изменяет существующее обучение', async () => {
  const course = await Course.create({ ...coursePayload(), createdBy: users.moderator.id });
  const original = await Enrollment.create({ userId: users.user.id, courseId: course.id, status: 'active' });
  const now = new Date();
  const options = { throughMonth: now.toISOString().slice(0, 7), now, ownerEmail: users.moderator.email };
  const created = await populateDemoLearning(options);
  assert.deepEqual(created, { accounts: 44, enrollments: 44, attempts: 48, certificates: 33 });
  assert.deepEqual(await populateDemoLearning(options), { accounts: 0, enrollments: 0, attempts: 0, certificates: 0 });
  assert.equal((await Enrollment.findByPk(original.id)).status, 'active');
  assert.equal((await Course.findByPk(course.id)).published, true);
  assert.equal(await Course.count({ where: { published: false } }), 2);

  const demo = await Certificate.findOne();
  assert.match(demo.studentName, /^Демо-слушатель /);
  const verification = await fetch(`${baseUrl}/certificates/verify/${demo.number}`);
  assert.equal(verification.status, 200);
  const demoEnrollment = await Enrollment.findOne({ where: { userId: demo.userId, courseId: demo.courseId } });
  assert.equal(demoEnrollment.status, 'completed');
  assert.ok(demoEnrollment.createdAt < demo.issuedAt);
  assert.equal(await LessonProgress.count({ where: { userId: demo.userId } }), 2);

  const stats = await fetch(`${baseUrl}/stats`);
  assert.equal(stats.status, 200);
  const { data } = await stats.json();
  assert.equal(data.includesDemoData, true);
  assert.equal(data.publishedCourses, 1);
  assert.equal(data.activeEnrollments, 12);
  assert.equal(data.completedEnrollments, 33);
  assert.equal(data.passedAttempts, 33);
  assert.equal(data.testAttempts, 48);
  assert.deepEqual(data.certificatesByMonth.map(({ count }) => count), [3, 5, 4, 7, 6, 8]);

  const admin = await loginAs('admin@example.com', 'Admin123!');
  const accounts = await fetch(`${baseUrl}/users`, { headers: { authorization: `Bearer ${admin.accessToken}` } });
  assert.equal(accounts.status, 200);
  const { data: roster } = await accounts.json();
  assert.equal(roster.filter(({ isDemo }) => isDemo).length, 44);
});

test('публичная статистика не дублирует слушателей, не учитывает отмены и скрывает личные данные', async () => {
  const first = await Course.create({ ...coursePayload(), createdBy: users.moderator.id });
  const second = await Course.create({ ...coursePayload(), createdBy: users.moderator.id, published: false });
  await Enrollment.bulkCreate([
    { userId: users.user.id, courseId: first.id, status: 'completed' },
    { userId: users.user.id, courseId: second.id, status: 'active' },
    { userId: users.admin.id, courseId: first.id, status: 'completed' },
    { userId: users.moderator.id, courseId: first.id, status: 'cancelled' },
  ]);
  const assessment = await Assessment.create({ ...assessmentPayload(), courseId: first.id });
  const now = new Date();
  const firstDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const monthBefore = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const older = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 6, 1));
  await Certificate.bulkCreate([
    { userId: users.user.id, courseId: first.id, number: 'CERT-TEST-1', issuedAt: firstDay },
    { userId: users.admin.id, courseId: first.id, number: 'CERT-TEST-2', issuedAt: monthBefore },
    { userId: users.user.id, courseId: second.id, number: 'CERT-TEST-3', issuedAt: older },
  ]);
  await AssessmentAttempt.bulkCreate([
    { assessmentId: assessment.id, userId: users.user.id, score: 0, passed: false, answers: [], submittedAt: now },
    { assessmentId: assessment.id, userId: users.user.id, score: 100, passed: true, answers: [], submittedAt: now },
    { assessmentId: assessment.id, userId: users.admin.id, score: 100, passed: true, answers: [], submittedAt: now },
  ]);

  const response = await fetch(`${baseUrl}/stats`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /max-age=60/);
  const payload = await response.text();
  assert.doesNotMatch(payload, /@example\.com|CERT-TEST|userId|courseId|passwordHash/);
  const { data } = JSON.parse(payload);
  assert.equal(data.publishedCourses, 1);
  assert.equal(data.learners, 2);
  assert.equal(data.activeEnrollments, 1);
  assert.equal(data.completedEnrollments, 2);
  assert.equal(data.testAttempts, 3);
  assert.equal(data.passedAttempts, 2);
  assert.equal(data.issuedCertificates, 3);
  assert.deepEqual(data.certificatesByMonth.map(({ count }) => count), [0, 0, 0, 0, 1, 1]);
  assert.equal(data.certificatesByMonth.at(-1).month, firstDay.toISOString().slice(0, 7));
});

test('CRUD занятий проверяет владельца, порядок, содержимое и сохраняет изменения', async () => {
  const teacher = await loginAs('moderator@example.com', 'Moderator123!');
  const student = await loginAs('user@example.com', 'User123!');
  const course = await Course.create({ ...coursePayload(), createdBy: users.moderator.id });
  const foreign = await Course.create({ ...coursePayload(), createdBy: users.admin.id });
  const path = `/curriculum/${course.id}`;
  const input = { title: 'Введение в безопасность', position: 1, durationMinutes: 45,
    content: 'Учебный материал: работа с конфиденциальными данными.', resourceUrl: 'https://example.com/material' };
  assert.equal((await fetch(`${baseUrl}${path}`)).status, 401);
  assert.equal((await fetch(`${baseUrl}${path}`, { headers: { authorization: `Bearer ${student.accessToken}` } })).status, 403);
  assert.equal((await jsonRequest(`/curriculum/${foreign.id}/lessons`, { method: 'POST', token: teacher.accessToken, body: input })).status, 403);
  assert.equal((await jsonRequest(`${path}/lessons`, { method: 'POST', token: teacher.accessToken, body: { ...input, content: '<script>bad</script>' } })).status, 400);
  assert.equal((await jsonRequest(`${path}/lessons`, { method: 'POST', token: teacher.accessToken, body: { ...input, resourceUrl: 'javascript:alert(1)' } })).status, 400);
  assert.equal((await jsonRequest(`${path}/lessons`, { method: 'POST', token: teacher.accessToken, body: { ...input, courseId: foreign.id } })).status, 400);
  const created = await jsonRequest(`${path}/lessons`, { method: 'POST', token: teacher.accessToken, body: input });
  assert.equal(created.status, 201);
  const lesson = (await created.json()).data;
  const detail = await fetch(`${baseUrl}${path}/lessons/${lesson.id}`, { headers: { authorization: `Bearer ${teacher.accessToken}` } });
  assert.equal(detail.status, 200);
  assert.equal((await detail.json()).data.content, input.content);
  assert.equal((await jsonRequest(`${path}/lessons`, { method: 'POST', token: teacher.accessToken, body: input })).status, 409);
  const updated = await jsonRequest(`${path}/lessons/${lesson.id}`, { method: 'PUT', token: teacher.accessToken,
    body: { ...input, title: 'Обновлённое вводное занятие', position: 2 } });
  assert.equal(updated.status, 200);
  const plan = await fetch(`${baseUrl}${path}`, { headers: { authorization: `Bearer ${teacher.accessToken}` } });
  assert.equal((await plan.json()).data.lessons[0].position, 2);
  const removed = await fetch(`${baseUrl}${path}/lessons/${lesson.id}`, { method: 'DELETE', headers: { authorization: `Bearer ${teacher.accessToken}` } });
  assert.equal(removed.status, 204);
  assert.equal(await Lesson.count(), 0);
});

test('тест редактируется до записи слушателей, ключ ответа проходит проверку', async () => {
  const teacher = await loginAs('moderator@example.com', 'Moderator123!');
  const course = await Course.create({ ...coursePayload(), createdBy: users.moderator.id });
  const path = `/curriculum/${course.id}/assessment`;
  const exam = assessmentPayload();
  const save = (body) => jsonRequest(path, { method: 'PUT', token: teacher.accessToken, body });
  const invalid = { ...exam, questions: [{ ...exam.questions[0], correctOptionId: idGenerator.newId() }] };
  assert.equal((await save(invalid)).status, 400);
  assert.equal((await save({ ...exam, maxAttempts: 0 })).status, 400);
  assert.equal((await save({ ...exam, questions: [exam.questions[0], exam.questions[0]] })).status, 400);
  assert.equal((await save(exam)).status, 200);
  assert.equal((await save({ ...exam, title: 'Обновлённая проверка' })).status, 200);
  assert.equal(await Assessment.count(), 1);
  const removed = await fetch(`${baseUrl}${path}`, { method: 'DELETE', headers: { authorization: `Bearer ${teacher.accessToken}` } });
  assert.equal(removed.status, 204);
  assert.equal(await Assessment.count(), 0);
});

test('программа с историей обучения не меняется даже после отмены записи', async () => {
  const teacher = await loginAs('moderator@example.com', 'Moderator123!');
  const course = await Course.create({ ...coursePayload(), createdBy: users.moderator.id });
  const lesson = await Lesson.create({ courseId: course.id, title: 'Введение', position: 1, durationMinutes: 45, content: 'Полный учебный материал занятия.' });
  const enrollment = await Enrollment.create({ userId: users.user.id, courseId: course.id });
  const input = { title: 'Новое занятие', position: 2, durationMinutes: 60, content: 'Учебный материал следующего занятия.' };
  const path = `/curriculum/${course.id}`;
  assert.equal((await jsonRequest(`${path}/lessons`, { method: 'POST', token: teacher.accessToken, body: input })).status, 409);
  assert.equal((await jsonRequest(`${path}/assessment`, { method: 'PUT', token: teacher.accessToken, body: assessmentPayload() })).status, 409);
  const removed = await fetch(`${baseUrl}${path}/lessons/${lesson.id}`, { method: 'DELETE', headers: { authorization: `Bearer ${teacher.accessToken}` } });
  assert.equal(removed.status, 409);
  await LessonProgress.create({ userId: users.user.id, lessonId: lesson.id, completedAt: new Date() });
  await enrollment.destroy();
  const afterCancellation = await jsonRequest(`${path}/lessons`, { method: 'POST', token: teacher.accessToken, body: input });
  assert.equal(afterCancellation.status, 409);
});

test('итоговый тест закрыт до занятий, чужой курс не раскрывает материалы и ключ', async () => {
  const student = await loginAs('user@example.com', 'User123!');
  const course = await Course.create({ ...coursePayload(), createdBy: users.moderator.id });
  const lesson = await Lesson.create({ courseId: course.id, title: 'Введение', position: 1, durationMinutes: 45, content: 'Изучите принципы защиты веб-приложений.' });
  const exam = assessmentPayload();
  await Assessment.create({ ...exam, courseId: course.id });
  const headers = { authorization: `Bearer ${student.accessToken}` };
  assert.equal((await fetch(`${baseUrl}/learning/${course.id}`, { headers })).status, 403);
  await Enrollment.create({ userId: users.user.id, courseId: course.id });
  const before = (await (await fetch(`${baseUrl}/learning/${course.id}`, { headers })).json()).data;
  assert.deepEqual(before.assessment.questions, []);
  const submit = () => jsonRequest(`/learning/${course.id}/assessment/attempts`, { method: 'POST', token: student.accessToken,
    body: { answers: [{ questionId: exam.questions[0].id, optionId: exam.questions[0].correctOptionId }] } });
  assert.equal((await submit()).status, 409);
  await LessonProgress.create({ userId: users.user.id, lessonId: lesson.id, completedAt: new Date() });
  const after = (await (await fetch(`${baseUrl}/learning/${course.id}`, { headers })).json()).data;
  assert.equal(after.assessment.unlocked, true);
  assert.equal(after.assessment.questions.length, 1);
  assert.equal(after.assessment.questions[0].correctOptionId, undefined);
  assert.equal(JSON.stringify(after).includes('correctOptionId'), false);
});

test('подмена ответов и баллов не расходует попытки; неверные ответы исчерпывают лимит', async () => {
  const student = await loginAs('user@example.com', 'User123!');
  const course = await Course.create({ ...coursePayload(), createdBy: users.moderator.id });
  const lesson = await Lesson.create({ courseId: course.id, title: 'Введение', position: 1, durationMinutes: 45, content: 'Изучите принципы защиты веб-приложений.' });
  const exam = assessmentPayload({ maxAttempts: 2 });
  await Assessment.create({ ...exam, courseId: course.id });
  await Enrollment.create({ userId: users.user.id, courseId: course.id });
  await LessonProgress.create({ userId: users.user.id, lessonId: lesson.id, completedAt: new Date() });
  const submit = (body) => jsonRequest(`/learning/${course.id}/assessment/attempts`, { method: 'POST', token: student.accessToken, body });
  assert.equal((await submit({ answers: [{ questionId: idGenerator.newId(), optionId: idGenerator.newId() }] })).status, 400);
  const wrongAnswer = { questionId: exam.questions[0].id, optionId: exam.questions[0].options[1].id };
  assert.equal((await submit({ answers: [wrongAnswer], score: 100, passed: true })).status, 400);
  assert.equal((await submit({ answers: [wrongAnswer, wrongAnswer] })).status, 400);
  assert.equal(await AssessmentAttempt.count(), 0);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await submit({ answers: [wrongAnswer] });
    assert.equal(response.status, 201);
    assert.equal((await response.json()).data.attempt.score, 0);
  }
  const exhausted = await submit({ answers: [{ ...wrongAnswer, optionId: exam.questions[0].correctOptionId }] });
  assert.equal(exhausted.status, 409);
  assert.equal((await exhausted.json()).error.code, 'ATTEMPTS_EXHAUSTED');
  assert.equal(await AssessmentAttempt.count(), 2);
  assert.equal(await Certificate.count(), 0);
  assert.equal((await Enrollment.findOne()).status, 'active');
});

test('профиль не позволяет изменить роль, сертификат сохраняет снимок данных и не дублируется', async () => {
  const student = await loginAs('user@example.com', 'User123!');
  const token = student.accessToken;
  const profile = (body) => jsonRequest('/auth/profile', { method: 'PUT', token, body });
  assert.equal((await profile({ fullName: 'Иванов Иван', role: 'admin' })).status, 400);
  assert.equal((await profile({ fullName: '<script>alert(1)</script>' })).status, 400);
  assert.equal((await profile({ fullName: 'Иванов Иван Иванович' })).status, 200);
  const course = await Course.create({ ...coursePayload(), createdBy: users.moderator.id });
  const lesson = await Lesson.create({ courseId: course.id, title: 'Введение', position: 1, durationMinutes: 45, content: 'Изучите принципы защиты веб-приложений.' });
  const exam = assessmentPayload();
  await Assessment.create({ ...exam, courseId: course.id });
  await Enrollment.create({ userId: users.user.id, courseId: course.id });
  await LessonProgress.create({ userId: users.user.id, lessonId: lesson.id, completedAt: new Date() });
  await users.user.update({ fullName: null });
  const submit = () => jsonRequest(`/learning/${course.id}/assessment/attempts`, { method: 'POST', token,
    body: { answers: [{ questionId: exam.questions[0].id, optionId: exam.questions[0].correctOptionId }] } });
  assert.equal((await submit()).status, 409);
  assert.equal(await AssessmentAttempt.count(), 0);
  await profile({ fullName: 'Иванов Иван Иванович' });
  const result = await submit();
  assert.equal(result.status, 201);
  const certificate = (await result.json()).data.certificate;
  assert.equal((await submit()).status, 409);
  const complete = await fetch(`${baseUrl}/learning/${course.id}/lessons/${lesson.id}/complete`, { method: 'POST', headers: { authorization: `Bearer ${token}` } });
  assert.equal(complete.status, 200);
  assert.equal(await Certificate.count(), 1);
  await profile({ fullName: 'Петров Пётр Петрович' });
  await course.update({ title: 'Новое название программы', durationHours: 99 });
  const verified = await fetch(`${baseUrl}/certificates/verify/${certificate.number}`);
  const data = (await verified.json()).data;
  assert.equal(data.studentName, 'Иванов Иван Иванович');
  assert.equal(data.courseTitle, coursePayload().title);
  assert.equal(data.durationHours, coursePayload().durationHours);
});

test('курс без сертификата завершается без его выдачи, пустое занятие завершить нельзя', async () => {
  const student = await loginAs('user@example.com', 'User123!');
  const course = await Course.create({ ...coursePayload(), certificateIssued: false, createdBy: users.moderator.id });
  const lesson = await Lesson.create({ courseId: course.id, title: 'Введение', position: 1, durationMinutes: 45 });
  await Enrollment.create({ userId: users.user.id, courseId: course.id });
  const complete = () => fetch(`${baseUrl}/learning/${course.id}/lessons/${lesson.id}/complete`, {
    method: 'POST', headers: { authorization: `Bearer ${student.accessToken}` },
  });
  assert.equal((await complete()).status, 409);
  await lesson.update({ content: 'Учебный материал вводного занятия.' });
  assert.equal((await complete()).status, 200);
  assert.equal((await Enrollment.findOne()).status, 'completed');
  assert.equal(await Certificate.count(), 0);
});

test('список слушателей доступен только автору-преподавателю и администратору', async () => {
  const teacher = await loginAs('moderator@example.com', 'Moderator123!');
  const student = await loginAs('user@example.com', 'User123!');
  const course = await Course.create({ ...coursePayload(), createdBy: users.moderator.id });
  const lesson = await Lesson.create({ courseId: course.id, title: 'Введение', position: 1, durationMinutes: 45 });
  await Enrollment.create({ userId: users.user.id, courseId: course.id });
  await LessonProgress.create({ userId: users.user.id, lessonId: lesson.id, completedAt: new Date() });
  const path = `${baseUrl}/curriculum/${course.id}/students`;
  assert.equal((await fetch(path)).status, 401);
  assert.equal((await fetch(path, { headers: { authorization: `Bearer ${student.accessToken}` } })).status, 403);
  const response = await fetch(path, { headers: { authorization: `Bearer ${teacher.accessToken}` } });
  assert.equal(response.status, 200);
  const data = (await response.json()).data[0];
  assert.equal(data.completedLessons, 1);
  assert.equal(data.email, users.user.email);
  assert.equal(data.passwordHash, undefined);
});

test('нельзя удалить курс с историей или поменять правила сертификации', async () => {
  const admin = await loginAs('admin@example.com', 'Admin123!');
  const course = await Course.create({ ...coursePayload(), createdBy: users.moderator.id });
  await Enrollment.create({ userId: users.user.id, courseId: course.id });
  const update = await jsonRequest(`/courses/${course.id}`, { method: 'PUT', token: admin.accessToken,
    body: { ...coursePayload(), certificateIssued: false } });
  assert.equal(update.status, 409);
  const remove = await fetch(`${baseUrl}/courses/${course.id}`, { method: 'DELETE', headers: { authorization: `Bearer ${admin.accessToken}` } });
  assert.equal(remove.status, 409);
  assert.equal(await Course.count(), 1);
  const archive = await jsonRequest(`/courses/${course.id}`, { method: 'PUT', token: admin.accessToken,
    body: { ...coursePayload(), published: false } });
  assert.equal(archive.status, 200);
});

test('запись на пустой или неготовый к сертификации курс отклоняется', async () => {
  const student = await loginAs('user@example.com', 'User123!');
  const course = await Course.create({ ...coursePayload(), createdBy: users.moderator.id });
  const enroll = () => fetch(`${baseUrl}/enrollments/${course.id}`, { method: 'POST', headers: { authorization: `Bearer ${student.accessToken}` } });
  assert.equal((await enroll()).status, 409);
  await Lesson.create({ courseId: course.id, title: 'Введение', position: 1, durationMinutes: 45, content: 'Учебный материал вводного занятия.' });
  assert.equal((await enroll()).status, 409);
  const assessment = await Assessment.create({ ...assessmentPayload(), courseId: course.id, published: false });
  assert.equal((await enroll()).status, 409);
  assert.equal(await Enrollment.count(), 0);
  await assessment.update({ published: true });
  assert.equal((await enroll()).status, 201);
});

test('параллельная сдача теста создаёт ровно одну попытку и один сертификат', {
  skip: !process.env.TEST_DATABASE_URL && 'Блокировки строк проверяются на PostgreSQL: npm run test:postgres',
}, async () => {
  const student = await loginAs('user@example.com', 'User123!');
  const course = await Course.create({ ...coursePayload(), createdBy: users.moderator.id });
  const lesson = await Lesson.create({ courseId: course.id, title: 'Введение', position: 1, durationMinutes: 45, content: 'Учебный материал вводного занятия.' });
  const exam = assessmentPayload({ maxAttempts: 1 });
  await Assessment.create({ ...exam, courseId: course.id });
  await Enrollment.create({ userId: users.user.id, courseId: course.id });
  await LessonProgress.create({ userId: users.user.id, lessonId: lesson.id, completedAt: new Date() });
  const responses = await Promise.all(Array.from({ length: 5 }, () => jsonRequest(`/learning/${course.id}/assessment/attempts`, {
    method: 'POST', token: student.accessToken,
    body: { answers: [{ questionId: exam.questions[0].id, optionId: exam.questions[0].correctOptionId }] },
  })));
  assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409, 409, 409, 409]);
  assert.equal(await AssessmentAttempt.count(), 1);
  assert.equal(await Certificate.count(), 1);
  assert.equal((await Enrollment.findOne()).status, 'completed');
});

test('параллельные неверные ответы не обходят лимит попыток', {
  skip: !process.env.TEST_DATABASE_URL && 'Блокировки строк проверяются на PostgreSQL: npm run test:postgres',
}, async () => {
  const student = await loginAs('user@example.com', 'User123!');
  const course = await Course.create({ ...coursePayload(), createdBy: users.moderator.id });
  const lesson = await Lesson.create({ courseId: course.id, title: 'Введение', position: 1, durationMinutes: 45, content: 'Учебный материал вводного занятия.' });
  const exam = assessmentPayload({ maxAttempts: 2 });
  await Assessment.create({ ...exam, courseId: course.id });
  await Enrollment.create({ userId: users.user.id, courseId: course.id });
  await LessonProgress.create({ userId: users.user.id, lessonId: lesson.id, completedAt: new Date() });
  const responses = await Promise.all(Array.from({ length: 5 }, () => jsonRequest(`/learning/${course.id}/assessment/attempts`, {
    method: 'POST', token: student.accessToken,
    body: { answers: [{ questionId: exam.questions[0].id, optionId: exam.questions[0].options[1].id }] },
  })));
  assert.deepEqual(responses.map((response) => response.status).sort(), [201, 201, 409, 409, 409]);
  assert.equal(await AssessmentAttempt.count(), 2);
  assert.equal(await Certificate.count(), 0);
});

test('ошибка выдачи сертификата откатывает успешную попытку и завершение курса', {
  skip: !process.env.TEST_DATABASE_URL && 'Настоящий rollback проверяется на PostgreSQL: npm run test:postgres',
}, async () => {
  const student = await loginAs('user@example.com', 'User123!');
  const course = await Course.create({ ...coursePayload(), createdBy: users.moderator.id });
  const otherCourse = await Course.create({ ...coursePayload(), createdBy: users.moderator.id });
  const lesson = await Lesson.create({ courseId: course.id, title: 'Введение', position: 1, durationMinutes: 45, content: 'Учебный материал вводного занятия.' });
  const exam = assessmentPayload();
  await Assessment.create({ ...exam, courseId: course.id });
  await Enrollment.create({ userId: users.user.id, courseId: course.id });
  await LessonProgress.create({ userId: users.user.id, lessonId: lesson.id, completedAt: new Date() });
  await Certificate.create({ userId: users.user.id, courseId: otherCourse.id,
    number: 'CERT-2026-AAAAAAAAAA', issuedAt: new Date('2026-12-02T10:00:00Z') });
  const service = container.services.certification;
  const originalIds = service.idGenerator;
  const originalClock = service.clock;
  try {
    service.idGenerator = { newId: () => 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' };
    service.clock = { now: () => new Date('2026-12-02T10:00:00Z') };
    const response = await jsonRequest(`/learning/${course.id}/assessment/attempts`, {
      method: 'POST', token: student.accessToken,
      body: { answers: [{ questionId: exam.questions[0].id, optionId: exam.questions[0].correctOptionId }] },
    });
    assert.equal(response.status, 409);
    assert.equal(await AssessmentAttempt.count(), 0);
    assert.equal((await Enrollment.findOne()).status, 'active');
    assert.equal(await Certificate.count({ where: { courseId: course.id } }), 0);
  } finally {
    service.idGenerator = originalIds;
    service.clock = originalClock;
  }
});

test('CORS отклоняет origin вне белого списка', async () => {
  const allowed = await fetch(`${baseUrl}/health`, { headers: { origin: 'http://allowed.example' } });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://allowed.example');

  const denied = await fetch(`${baseUrl}/health`, { headers: { origin: 'http://evil.example' } });
  assert.equal(denied.status, 403);
});

async function createUser(email, password, role) {
  return User.scope('withSecrets').create({
    email,
    fullName: 'Иванов Иван Иванович',
    passwordHash: await bcrypt.hash(password, 4),
    role,
  });
}

async function loginAs(email, password) {
  const response = await jsonRequest('/auth/login', { method: 'POST', body: { email, password } });
  const body = await response.json();
  return {
    response,
    accessToken: body.data?.accessToken,
    cookie: response.headers.get('set-cookie'),
  };
}

function jsonRequest(path, { method, body, token }) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  return fetch(`${baseUrl}${path}`, { method, headers, body: JSON.stringify(body) });
}

function cookiePair(setCookie) {
  return setCookie.split(';', 1)[0];
}

function coursePayload() {
  return {
    title: 'Безопасная разработка REST API',
    description: 'Программа профессиональной переподготовки по безопасности серверных приложений.',
    category: 'Информационные технологии',
    format: 'online',
    durationHours: 420,
    price: 1750,
    certificateIssued: true,
    webinarUrl: 'https://webinars.example.com/secure-api',
    published: true,
  };
}

function assessmentPayload({ maxAttempts = 3 } = {}) {
  const questionId = idGenerator.newId();
  const correct = idGenerator.newId();
  const wrong = idGenerator.newId();
  return {
    title: 'Итоговая проверка знаний', passingScore: 70, maxAttempts, published: true,
    questions: [{ id: questionId, prompt: 'Где хранится секрет подписи JWT?',
      options: [{ id: correct, text: 'Только на сервере' }, { id: wrong, text: 'В коде браузера' }], correctOptionId: correct }],
  };
}
