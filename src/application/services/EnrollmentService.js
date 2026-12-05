const AppError = require('../../shared/errors/AppError');
const { toEnrollmentDto } = require('../dto/enrollmentDto');
const { assertReadyForEnrollment } = require('../../domain/learning/curriculumPolicy');

class EnrollmentService {
  constructor({ enrollmentRepository, unitOfWork }) {
    this.enrollmentRepository = enrollmentRepository;
    this.unitOfWork = unitOfWork;
  }

  async listForUser(userId) {
    const enrollments = await this.enrollmentRepository.findForUser(userId);
    return enrollments.map(toEnrollmentDto);
  }

  async enroll(userId, courseId) {
    return this.unitOfWork.withCourseLock(courseId, async (repositories) => {
      const course = await repositories.course.findById(courseId);
      if (!course || !course.published) {
        throw new AppError(404, 'COURSE_NOT_FOUND', 'Курс не найден');
      }
      if (await repositories.enrollment.findForUserAndCourse(userId, courseId)) {
        throw new AppError(409, 'ALREADY_ENROLLED', 'Вы уже записаны на этот курс');
      }
      assertReadyForEnrollment(await repositories.lesson.findForCourse(courseId),
        await repositories.assessment.findForCourse(courseId), course.certificateIssued);
      const enrollment = await repositories.enrollment.create({ userId, courseId });
      return toEnrollmentDto(await repositories.enrollment.findDetailedById(enrollment.id));
    });
  }

  async cancel(userId, courseId) {
    return this.unitOfWork.withCourseLock(courseId, async (repositories) => {
      const enrollment = await repositories.enrollment.findForUserAndCourse(userId, courseId);
      if (!enrollment) throw new AppError(404, 'ENROLLMENT_NOT_FOUND', 'Запись на курс не найдена');
      if (enrollment.status === 'completed') {
        throw new AppError(409, 'COURSE_ALREADY_COMPLETED', 'Завершённую программу нельзя отменить');
      }
      await repositories.enrollment.deleteById(enrollment.id);
    });
  }
}

module.exports = EnrollmentService;
