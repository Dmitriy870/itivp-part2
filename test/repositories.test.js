process.env.NODE_ENV = 'test';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { sequelize } = require('../src/infrastructure/database/models');
const createRepositories = require('../src/infrastructure/database/repositories/createRepositoryContext');
const SequelizeUnitOfWork = require('../src/infrastructure/database/SequelizeUnitOfWork');
const { toRecord } = require('../src/infrastructure/database/repositories/toRecord');

const repositories = createRepositories();
const unitOfWork = new SequelizeUnitOfWork({ sequelize, createRepositories });
const now = new Date('2026-12-05T10:00:00Z');
let user;
let course;
let lesson;
let assessment;
let enrollment;

before(async () => {
  await sequelize.sync({ force: true });
  user = await repositories.user.create({ email: 'contracts@example.com', passwordHash: 'test-hash', fullName: 'Иван Иванов' });
  course = await repositories.course.create({ title: 'Проверка репозиториев', description: 'Учебная программа',
    category: 'Обучение', format: 'online', durationHours: 100, price: 0,
    certificateIssued: true, published: true, createdBy: user.id });
  lesson = await repositories.lesson.create({ courseId: course.id, title: 'Введение',
    position: 1, durationMinutes: 45, content: 'Учебный материал' });
  assessment = await repositories.assessment.saveForCourse(course.id, { title: 'Тест', published: true,
    questions: [{ id: 'q1', text: 'Вопрос', options: [{ id: 'a', text: 'Ответ' }], correctOptionId: 'a' }] });
  enrollment = await repositories.enrollment.create({ userId: user.id, courseId: course.id });
});

after(() => sequelize.close());

test('маппер отделяет вложенные JSON и даты от экземпляра модели', () => {
  const source = { createdAt: new Date(now), nested: { answers: ['a'] } };
  const record = toRecord({ get: () => source });
  assertPlain(record);
  record.createdAt.setUTCFullYear(2000);
  record.nested.answers.push('b');
  assert.equal(source.createdAt.getUTCFullYear(), 2026);
  assert.deepEqual(source.nested.answers, ['a']);
  assert.equal(toRecord(null), null);
});

test('все репозитории возвращают обычные записи, включая связи, JSON и результаты записи', async () => {
  const token = await repositories.refreshToken.create({ id: randomUUID(), userId: user.id,
    tokenHash: 'a'.repeat(64), expiresAt: new Date('2030-01-01T10:00:00Z') });
  const webinar = await repositories.webinar.create({ courseId: course.id, title: 'Вебинар',
    scheduledAt: new Date('2030-01-01T10:00:00Z'), durationMinutes: 60, meetingUrl: 'https://example.com/webinar' });
  const progress = await unitOfWork.withCourseLock(course.id, async (context) => {
    // Все десять специализированных репозиториев используют одну и ту же транзакцию.
    const transaction = context.course.options.transaction;
    assert.ok(transaction);
    for (const repository of Object.values(context)) assert.equal(repository.options.transaction, transaction);
    return context.progress.complete(user.id, lesson.id, now);
  });
  const attempt = await repositories.attempt.create({ assessmentId: assessment.id, userId: user.id,
    answers: [{ questionId: 'q1', optionId: 'a' }], score: 100, passed: true, submittedAt: now });
  const certificate = await repositories.certificate.create({ userId: user.id, courseId: course.id,
    number: 'CERT-CONTRACT', issuedAt: now });
  for (const record of [user, course, lesson, assessment, enrollment, token, webinar, progress, attempt, certificate]) {
    assertPlain(record);
    assert.ok(record.createdAt instanceof Date);
  }
  const checks = [
    repositories.user.findRecent(), repositories.user.findByEmailWithSecrets(user.email),
    repositories.user.findByIdWithSecrets(user.id),
    repositories.user.updateLoginState(user.id, { failedAttempts: 1, lockUntil: now }),
    repositories.course.findPage({ page: 1, limit: 10 }), repositories.course.findDetailedById(course.id),
    repositories.enrollment.findForUser(user.id), repositories.enrollment.findForUserAndCourse(user.id, course.id),
    repositories.enrollment.findDetailedById(enrollment.id), repositories.enrollment.findRoster(course.id),
    repositories.lesson.findForCourse(course.id), repositories.assessment.findForCourse(course.id),
    repositories.assessment.saveForCourse(course.id, { title: 'Обновлённый тест' }),
    repositories.progress.findForUser(user.id, [lesson.id]), repositories.progress.findForLessons([lesson.id]),
    unitOfWork.withCourseLock(course.id, (context) => context.progress.complete(user.id, lesson.id, now)),
    repositories.attempt.findForUser(assessment.id, user.id), repositories.attempt.findForAssessment(assessment.id),
    repositories.certificate.findForUserAndCourse(user.id, course.id), repositories.certificate.findForUser(user.id),
    repositories.certificate.findByNumber(certificate.number), repositories.refreshToken.findByTokenId(token.id),
    repositories.refreshToken.revokeById(token.id, now), repositories.webinar.findUpcoming(now),
    repositories.webinar.findPublicById(webinar.id), repositories.webinar.findForCourse(course.id),
    repositories.webinar.findCourseWebinar(course.id, webinar.id),
  ];
  for (const result of await Promise.all(checks)) assertPlain(result);
  const ids = { user: user.id, course: course.id, lesson: lesson.id, assessment: assessment.id,
    enrollment: enrollment.id, refreshToken: token.id, webinar: webinar.id, progress: progress.id,
    attempt: attempt.id, certificate: certificate.id };
  for (const [name, repository] of Object.entries(repositories)) {
    assertPlain(await repository.findAll());
    assertPlain(await repository.findById(ids[name]));
    assertPlain(await repository.updateById(ids[name], {}));
    assert.equal(await repository.findById(randomUUID()), null);
    assert.equal(await repository.updateById(randomUUID(), {}), null);
    assert.equal(await repository.deleteById(randomUUID()), false);
  }
  const detailed = await repositories.course.findDetailedById(course.id);
  assert.equal(detailed.author.email, user.email);
  const saved = await repositories.assessment.findForCourse(course.id);
  saved.questions[0].options[0].text = 'Изменение только в памяти';
  assert.equal((await repositories.assessment.findForCourse(course.id)).questions[0].options[0].text, 'Ответ');
  assert.equal(await repositories.enrollment.existsForCourse(course.id), true);
  assert.equal(await repositories.certificate.existsForCourse(course.id), true);
  assert.equal(await repositories.attempt.existsForAssessment(assessment.id), true);
  assert.equal(await repositories.progress.existsForLessons([lesson.id]), true);
  assert.deepEqual(await repositories.progress.findForLessons([]), []);
  assert.deepEqual(await repositories.progress.findForUser(user.id, []), []);
  assert.equal(await repositories.progress.existsForLessons([]), false);
  assert.equal(typeof await repositories.refreshToken.revokeAllForUser(user.id, now), 'number');
  assert.equal(await repositories.webinar.deleteById(webinar.id), true);
  assert.equal(await repositories.webinar.findById(webinar.id), null);
});

test('Unit of Work откатывает изменения обучения, аттестации и сертификата вместе', {
  skip: !process.env.TEST_DATABASE_URL && 'Настоящий rollback требует npm run test:postgres',
}, async () => {
  const secondCourse = await repositories.course.create({ ...course, id: randomUUID(), title: 'Откат транзакции' });
  const secondLesson = await repositories.lesson.create({ ...lesson, id: randomUUID(), courseId: secondCourse.id });
  const secondAssessment = await repositories.assessment.saveForCourse(secondCourse.id, {
    title: 'Тест отката', questions: assessment.questions,
  });
  const secondEnrollment = await repositories.enrollment.create({ userId: user.id, courseId: secondCourse.id });
  await assert.rejects(unitOfWork.withCourseLock(secondCourse.id, async (context) => {
    await context.progress.complete(user.id, secondLesson.id, now);
    await context.attempt.create({ assessmentId: secondAssessment.id, userId: user.id,
      answers: [], score: 100, passed: true, submittedAt: now });
    await context.enrollment.updateById(secondEnrollment.id, { status: 'completed' });
    await context.certificate.create({ userId: user.id, courseId: secondCourse.id, number: 'CERT-ROLLBACK', issuedAt: now });
    throw new Error('test-rollback');
  }), /test-rollback/);
  assert.deepEqual(await repositories.progress.findForLessons([secondLesson.id]), []);
  assert.deepEqual(await repositories.attempt.findForAssessment(secondAssessment.id), []);
  assert.equal(await repositories.certificate.findForUserAndCourse(user.id, secondCourse.id), null);
  assert.equal((await repositories.enrollment.findById(secondEnrollment.id)).status, 'active');
  const committed = await unitOfWork.withCourseLock(secondCourse.id,
    (context) => context.progress.complete(user.id, secondLesson.id, now));
  assertPlain(committed);
  assert.equal((await repositories.progress.findForLessons([secondLesson.id])).length, 1);
});

function assertPlain(value) {
  if (value === null || typeof value !== 'object') {
    assert.notEqual(typeof value, 'function');
    return;
  }
  if (value instanceof Date) return;
  if (!Array.isArray(value)) assert.equal(Object.getPrototypeOf(value), Object.prototype);
  for (const item of Object.values(value)) assertPlain(item);
}
