const AppError = require('../../shared/errors/AppError');
const { toCertificateDto } = require('../dto/learningDto');
const { toLessonDto } = require('../dto/curriculumDto');
const learningProgress = require('../../domain/learning/learningProgress');

class LearningService {
  constructor({ repositories, unitOfWork, assessmentService, certificationService, clock }) {
    this.repositories = repositories;
    this.unitOfWork = unitOfWork;
    this.assessmentService = assessmentService;
    this.certificationService = certificationService;
    this.clock = clock;
  }

  async getPlan(userId, courseId) {
    const repositories = this.repositories;
    const enrollment = await this.requireEnrollment(userId, courseId, repositories);
    const course = await repositories.course.findById(courseId);
    const lessons = await repositories.lesson.findForCourse(courseId);
    const completed = await repositories.progress.findForUser(userId, lessons.map((item) => item.id));
    const completedIds = new Set(completed.map((item) => item.lessonId));
    const certificate = await repositories.certificate.findForUserAndCourse(userId, courseId);
    const student = await repositories.user.findById(userId);
    return {
      course: { id: course.id, title: course.title, certificateIssued: course.certificateIssued },
      status: enrollment.status,
      lessons: lessons.map((lesson) => ({ ...toLessonDto(lesson), completed: completedIds.has(lesson.id) })),
      progress: learningProgress(completedIds.size, lessons.length),
      certificate: toCertificateDto(certificate),
      studentName: student.fullName,
      assessment: await this.assessmentService.getState(repositories, userId, courseId,
        lessons.length > 0 && completedIds.size === lessons.length),
    };
  }

  completeLesson(userId, courseId, lessonId) {
    return this.unitOfWork.withCourseLock(courseId, async (repositories) => {
      const enrollment = await this.requireEnrollment(userId, courseId, repositories);
      const lesson = await repositories.lesson.findById(lessonId);
      if (!lesson || String(lesson.courseId) !== String(courseId)) {
        throw new AppError(404, 'LESSON_NOT_FOUND', 'Занятие не найдено');
      }
      if (!lesson.content.trim()) {
        throw new AppError(409, 'MATERIAL_NOT_READY', 'Преподаватель ещё не добавил материал занятия');
      }
      await repositories.progress.complete(userId, lessonId, this.clock.now());
      return this.certificationService.completeIfEligible(repositories, enrollment);
    });
  }

  submitAssessment(userId, courseId, answers) {
    // Оценивание, попытка и выдача сертификата — один атомарный сценарий.
    return this.unitOfWork.withCourseLock(courseId, async (repositories) => {
      const enrollment = await this.requireEnrollment(userId, courseId, repositories);
      const attempt = await this.assessmentService.submit(repositories, userId, courseId, answers);
      const result = await this.certificationService.completeIfEligible(repositories, enrollment);
      return { attempt, ...result };
    });
  }

  listCertificates(userId) {
    return this.certificationService.listCertificates(userId);
  }

  verifyCertificate(number) {
    return this.certificationService.verifyCertificate(number);
  }

  async requireEnrollment(userId, courseId, repositories) {
    const enrollment = await repositories.enrollment.findForUserAndCourse(userId, courseId);
    if (!enrollment || enrollment.status === 'cancelled') {
      throw new AppError(403, 'ENROLLMENT_REQUIRED', 'Сначала запишитесь на курс');
    }
    return enrollment;
  }
}

module.exports = LearningService;
