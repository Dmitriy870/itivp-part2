process.env.NODE_ENV = 'test';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { sequelize, User, Course, Lesson } = require('../src/infrastructure/database/models');
const initializeSchema = require('../src/infrastructure/database/initializeSchema');

after(() => sequelize.close());

test('добавочная миграция старой схемы сохраняет данные и повторяется безопасно', {
  skip: !process.env.TEST_DATABASE_URL && 'Изменение реальной схемы проверяется командой test:postgres',
}, async () => {
  await sequelize.sync({ force: true });
  const user = await User.create({ email: 'legacy@example.com', passwordHash: 'test-hash' });
  const course = await Course.create({ title: 'Существующий курс', description: 'Существующее описание курса',
    category: 'Обучение', format: 'online', durationHours: 100, price: 0, certificateIssued: true, published: true, createdBy: user.id });
  const lesson = await Lesson.create({ title: 'Существующее занятие', courseId: course.id, position: 1, durationMinutes: 45 });
  const query = sequelize.getQueryInterface();
  await query.removeColumn('lessons', 'content');
  await query.removeColumn('lessons', 'resource_url');
  await query.removeColumn('users', 'full_name');
  await query.removeColumn('certificates', 'student_name');
  await query.removeColumn('certificates', 'course_title_snapshot');
  await query.removeColumn('certificates', 'duration_hours_snapshot');
  const originalEnvironment = process.env.NODE_ENV;
  try {
    // Проверяем и advisory lock рабочего запуска, но на изолированной тестовой БД.
    process.env.NODE_ENV = 'production';
    await initializeSchema();
    await initializeSchema();
  } finally {
    process.env.NODE_ENV = originalEnvironment;
  }
  const saved = await Lesson.findByPk(lesson.id);
  assert.equal(saved.title, 'Существующее занятие');
  assert.equal(saved.content, '');
  assert.equal(await Course.count(), 1);
  assert.equal(await User.count(), 1);
});
