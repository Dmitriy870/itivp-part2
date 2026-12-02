const { Op, UniqueConstraintError } = require('sequelize');
const {
  Enrollment,
  Lesson,
  LessonProgress,
  Certificate,
  Course,
  User,
  Assessment,
  AssessmentAttempt,
  sequelize,
} = require('../models');

class LearningRepository {
  constructor(transaction) {
    this.options = transaction ? { transaction } : {};
  }

  // Общая блокировка курса сериализует изменение программы, запись и сдачу теста.
  withCourseLock(courseId, work) {
    return sequelize.transaction(async (transaction) => {
      await Course.findByPk(courseId, { transaction, lock: transaction.LOCK.UPDATE });
      return work(new LearningRepository(transaction));
    });
  }

  findCourse(id) {
    return Course.findByPk(id, this.options);
  }

  updateCourse(course, values) {
    return course.update(values, this.options);
  }

  deleteCourse(course) {
    return course.destroy(this.options);
  }

  findStudent(id) {
    return User.findByPk(id, this.options);
  }

  findEnrollment(userId, courseId) {
    return Enrollment.findOne({ ...this.options, where: { userId, courseId } });
  }

  completeEnrollment(enrollment) {
    if (enrollment.status === 'completed') return enrollment;
    return enrollment.update({ status: 'completed' }, this.options);
  }

  findLessons(courseId) {
    return Lesson.findAll({ ...this.options, where: { courseId }, order: [['position', 'ASC']] });
  }

  findLesson(id) {
    return Lesson.findByPk(id, this.options);
  }

  findCompleted(userId, lessonIds) {
    if (lessonIds.length === 0) return [];
    return LessonProgress.findAll({
      ...this.options,
      where: { userId, lessonId: { [Op.in]: lessonIds } },
    });
  }

  async completeLesson(userId, lessonId, completedAt) {
    const existing = await LessonProgress.findOne({ ...this.options, where: { userId, lessonId } });
    if (existing) return existing;
    try {
      return await LessonProgress.create({ userId, lessonId, completedAt }, this.options);
    } catch (error) {
      if (error instanceof UniqueConstraintError) {
        return LessonProgress.findOne({ ...this.options, where: { userId, lessonId } });
      }
      throw error;
    }
  }

  findCertificate(userId, courseId) {
    return Certificate.findOne({ ...this.options, where: { userId, courseId } });
  }

  createCertificate(values) {
    return Certificate.create(values, this.options);
  }

  findCertificatesForUser(userId) {
    return Certificate.findAll({
      ...this.options,
      where: { userId },
      include: [{ model: Course, as: 'course' }],
      order: [['issuedAt', 'DESC']],
    });
  }

  findCertificateByNumber(number) {
    return Certificate.findOne({
      ...this.options,
      where: { number },
      include: [
        { model: Course, as: 'course' },
      ],
    });
  }

  countEnrollments(courseId) {
    return Enrollment.count({ ...this.options, where: { courseId } });
  }

  async hasLearningHistory(courseId) {
    if (await this.countEnrollments(courseId)) return true;
    if (await Certificate.count({ ...this.options, where: { courseId } })) return true;
    const lessons = await this.findLessons(courseId);
    if ((await this.findCourseProgress(lessons.map((lesson) => lesson.id))).length) return true;
    const assessment = await this.findAssessment(courseId);
    return Boolean(assessment && (await this.findCourseAttempts(assessment.id)).length);
  }

  createEnrollment(values) {
    return Enrollment.create(values, this.options);
  }

  deleteEnrollment(enrollment) {
    return enrollment.destroy(this.options);
  }

  createLesson(values) {
    return Lesson.create(values, this.options);
  }

  updateLesson(lesson, values) {
    return lesson.update(values, this.options);
  }

  deleteLesson(lesson) {
    return lesson.destroy(this.options);
  }

  findAssessment(courseId) {
    return Assessment.findOne({ ...this.options, where: { courseId } });
  }

  async saveAssessment(courseId, values) {
    const existing = await this.findAssessment(courseId);
    return existing ? existing.update(values, this.options)
      : Assessment.create({ ...values, courseId }, this.options);
  }

  deleteAssessment(assessment) {
    return assessment.destroy(this.options);
  }

  findAttempts(assessmentId, userId) {
    return AssessmentAttempt.findAll({
      ...this.options, where: { assessmentId, userId }, order: [['submittedAt', 'DESC']],
    });
  }

  createAttempt(values) {
    return AssessmentAttempt.create(values, this.options);
  }

  findRoster(courseId) {
    return Enrollment.findAll({
      ...this.options,
      where: { courseId },
      include: [{ model: User, as: 'user', attributes: ['id', 'email', 'fullName'] }],
      order: [['createdAt', 'ASC']],
    });
  }

  findCourseProgress(lessonIds) {
    if (!lessonIds.length) return [];
    return LessonProgress.findAll({ ...this.options, where: { lessonId: { [Op.in]: lessonIds } } });
  }

  findCourseAttempts(assessmentId) {
    return AssessmentAttempt.findAll({ ...this.options, where: { assessmentId } });
  }
}

module.exports = LearningRepository;
