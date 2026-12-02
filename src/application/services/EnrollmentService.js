const AppError = require('../../shared/errors/AppError');
const { toEnrollmentDto } = require('../dto/enrollmentDto');
const { assertReadyForEnrollment } = require('../../domain/learning/curriculumPolicy');

class EnrollmentService {
  constructor({ enrollmentRepository, courseRepository, learningRepository }) {
    this.enrollmentRepository = enrollmentRepository;
    this.courseRepository = courseRepository;
    this.learningRepository = learningRepository;
  }

  async listForUser(userId) {
    const enrollments = await this.enrollmentRepository.findForUser(userId);
    return enrollments.map(toEnrollmentDto);
  }

  async enroll(userId, courseId) {
    const enrollment = await this.learningRepository.withCourseLock(courseId, async (repository) => {
      const course = await repository.findCourse(courseId);
      if (!course || !course.published) {
        throw new AppError(404, 'COURSE_NOT_FOUND', 'Курс не найден');
      }
      if (await repository.findEnrollment(userId, courseId)) {
        throw new AppError(409, 'ALREADY_ENROLLED', 'Вы уже записаны на этот курс');
      }
      assertReadyForEnrollment(await repository.findLessons(courseId),
        await repository.findAssessment(courseId), course.certificateIssued);
      return repository.createEnrollment({ userId, courseId });
    });
    const detailedEnrollment = await this.enrollmentRepository.findDetailedById(enrollment.id);
    return toEnrollmentDto(detailedEnrollment);
  }

  async cancel(userId, courseId) {
    return this.learningRepository.withCourseLock(courseId, async (repository) => {
      const enrollment = await repository.findEnrollment(userId, courseId);
      if (!enrollment) throw new AppError(404, 'ENROLLMENT_NOT_FOUND', 'Запись на курс не найдена');
      if (enrollment.status === 'completed') {
        throw new AppError(409, 'COURSE_ALREADY_COMPLETED', 'Завершённую программу нельзя отменить');
      }
      await repository.deleteEnrollment(enrollment);
    });
  }
}

module.exports = EnrollmentService;
