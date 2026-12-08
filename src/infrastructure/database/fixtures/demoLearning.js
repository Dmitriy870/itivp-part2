const { randomBytes, randomUUID } = require('node:crypto');
const { Op } = require('sequelize');
const { sequelize, User, Course, Lesson, Assessment, Enrollment, AssessmentAttempt, LessonProgress, Certificate } = require('../models');
const { DEMO_EMAIL_DOMAIN } = require('../../../domain/user/demoAccounts');
const { ROLES } = require('../../../domain/user/roles');
const { gradeAnswers } = require('../../../domain/learning/assessmentPolicy');
const certificateNumber = require('../../../domain/learning/certificateNumber');
const passwordHasher = require('../../security/passwordHasher');

const DAY = 86_400_000;
const COMPLETIONS = [3, 5, 4, 7, 6, 8];
const IN_PROGRESS = [1, 2, 1, 2, 2, 3];
const archivedCourses = [
  { id: '7c40ee7c-0450-4dd4-aeb4-5cce0d790001', title: 'Демо: разработка веб-приложений', category: 'Информационные технологии' },
  { id: '7c40ee7c-0450-4dd4-aeb4-5cce0d790002', title: 'Демо: управление проектами', category: 'Менеджмент' },
];

function planCohorts(throughMonth, now) {
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(throughMonth) || throughMonth > now.toISOString().slice(0, 7)) {
    throw new Error('Укажите месяц в формате YYYY-MM, не позже текущего месяца UTC');
  }
  const [year, lastMonth] = throughMonth.split('-').map(Number);
  return COMPLETIONS.flatMap((completed, monthIndex) => {
    const start = Date.UTC(year, lastMonth - 6 + monthIndex, 1, 12);
    const monthKey = new Date(start).toISOString().slice(0, 7);
    return Array.from({ length: completed + IN_PROGRESS[monthIndex] }, (_, index) => {
      const end = new Date(Math.min(start + (2 + 2 * index) * DAY, now.getTime()));
      const serial = String(index + 1).padStart(2, '0');
      return {
        email: `cohort-${throughMonth}-${monthKey}-${serial}@${DEMO_EMAIL_DOMAIN}`,
        fullName: `Демо-слушатель ${monthKey} / ${serial}`,
        courseIndex: (index + monthIndex) % archivedCourses.length,
        end,
        completed: index < completed,
        failed: index < completed ? index % 5 === 0 : index === completed,
      };
    });
  });
}

async function getCurriculum(template, owner, transaction) {
  const existing = await Course.findByPk(template.id, { transaction });
  if (existing && (existing.published || existing.title !== template.title)) {
    throw new Error('Архивный демо-курс изменён. Заполнение остановлено');
  }
  const course = existing ?? await Course.create({
    ...template,
    createdBy: owner.id,
    description: 'Архивная программа для демонстрации статистики обучения. Новые записи не принимаются.',
    format: 'online',
    durationHours: 120,
    price: 0,
    published: false,
    certificateIssued: true,
  }, { transaction });
  let lessons = await Lesson.findAll({ where: { courseId: course.id }, order: [['position', 'ASC']], transaction });
  let assessment = await Assessment.findOne({ where: { courseId: course.id }, transaction });

  if (!existing) {
    lessons = await Lesson.bulkCreate(['Постановка цели', 'План и оценка результата'].map((title, index) => ({
      courseId: course.id, title, position: index + 1, durationMinutes: 45,
      content: 'Демонстрационное занятие. Сформулируйте цель, шаги работы и критерий проверки результата.',
    })), { transaction });
    const correct = { id: randomUUID(), text: 'Измеримый результат, связанный с целью' };
    const incorrect = { id: randomUUID(), text: 'Количество действий без проверки результата' };
    assessment = await Assessment.create({
      courseId: course.id,
      title: 'Демо: итоговая проверка',
      questions: [{ id: randomUUID(), prompt: 'Что подтверждает достижение цели?', options: [correct, incorrect], correctOptionId: correct.id }],
      passingScore: 70, maxAttempts: 2, published: true,
    }, { transaction });
  }
  if (!assessment?.published || !lessons.length) throw new Error('Демо-программа не готова к обучению');
  return { course, lessons, assessment };
}

async function populateDemoLearning({ throughMonth, now = new Date(), ownerEmail }) {
  const plan = planCohorts(throughMonth, now);
  return sequelize.transaction(async (transaction) => {
    const existing = await User.findAll({
      attributes: ['email'], where: { email: { [Op.in]: plan.map(({ email }) => email) } }, transaction,
    });
    const existingEmails = new Set(existing.map(({ email }) => email));
    const pending = plan.filter(({ email }) => !existingEmails.has(email));
    const counts = { accounts: pending.length, enrollments: pending.length, attempts: 0, certificates: 0 };
    if (!pending.length) return counts;

    const owner = await User.findOne({ where: { email: ownerEmail, role: ROLES.MODERATOR }, transaction });
    if (!owner) throw new Error('Не найдена учётная запись преподавателя стенда');
    const curriculum = [];
    for (const template of archivedCourses) curriculum.push(await getCurriculum(template, owner, transaction));
    // У синтетических аккаунтов нет выдаваемого пользователю пароля.
    const passwordHash = await passwordHasher.hash(randomBytes(32).toString('base64url'));
    const rows = { users: [], enrollments: [], progress: [], attempts: [], certificates: [] };
    for (const entry of pending) {
      const { course, lessons, assessment } = curriculum[entry.courseIndex];
      const userId = randomUUID();
      const courseId = course.id;
      const enrolledAt = new Date(entry.end.getTime() - 6 * DAY);
      rows.users.push({ id: userId, email: entry.email, fullName: entry.fullName, role: ROLES.USER,
        passwordHash, createdAt: enrolledAt, updatedAt: enrolledAt });
      rows.enrollments.push({ userId, courseId, status: entry.completed ? 'completed' : 'active',
        createdAt: enrolledAt, updatedAt: entry.end });
      const covered = entry.completed || entry.failed ? lessons : lessons.slice(0, Math.floor(lessons.length / 2));
      for (const [index, lesson] of covered.entries()) {
        const completedAt = new Date(entry.end.getTime() - 2 * DAY + index * 60_000);
        rows.progress.push({ userId, lessonId: lesson.id, completedAt, createdAt: completedAt, updatedAt: completedAt });
      }

      for (const passed of [...(entry.failed ? [false] : []), ...(entry.completed ? [true] : [])]) {
        const answers = assessment.questions.map((question) => ({
          questionId: question.id,
          optionId: passed ? question.correctOptionId : question.options.find(({ id }) => id !== question.correctOptionId)?.id,
        }));
        const result = gradeAnswers(assessment, answers);
        if (result.passed !== passed) throw new Error('Демо-ответы не соответствуют результату теста');
        const submittedAt = !passed && entry.completed ? new Date(entry.end.getTime() - DAY) : entry.end;
        rows.attempts.push({ assessmentId: assessment.id, userId, answers, ...result,
          submittedAt, createdAt: submittedAt, updatedAt: submittedAt });
      }
      if (entry.completed) {
        rows.certificates.push({ userId, courseId, number: certificateNumber(entry.end, randomUUID()),
          issuedAt: entry.end, studentName: entry.fullName, courseTitleSnapshot: course.title,
          durationHoursSnapshot: course.durationHours, createdAt: entry.end, updatedAt: entry.end });
      }
    }

    await User.bulkCreate(rows.users, { validate: true, transaction });
    await Enrollment.bulkCreate(rows.enrollments, { validate: true, transaction });
    await LessonProgress.bulkCreate(rows.progress, { validate: true, transaction });
    await AssessmentAttempt.bulkCreate(rows.attempts, { validate: true, transaction });
    await Certificate.bulkCreate(rows.certificates, { validate: true, transaction });
    return { ...counts, attempts: rows.attempts.length, certificates: rows.certificates.length };
  });
}

module.exports = { populateDemoLearning };
