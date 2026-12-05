const AppError = require('../../shared/errors/AppError');
const { toCertificateDto } = require('../dto/learningDto');
const certificateNumber = require('../../domain/learning/certificateNumber');
const learningProgress = require('../../domain/learning/learningProgress');

class CertificationService {
  constructor({ certificateRepository, clock, idGenerator }) {
    this.certificateRepository = certificateRepository;
    this.clock = clock;
    this.idGenerator = idGenerator;
  }

  // Все репозитории здесь принадлежат одной Unit of Work вызывающего сценария.
  async completeIfEligible(repositories, enrollment) {
    const { userId, courseId } = enrollment;
    const course = await repositories.course.findById(courseId);
    const lessons = await repositories.lesson.findForCourse(courseId);
    const assessment = await repositories.assessment.findForCourse(courseId);
    const completed = await repositories.progress.findForUser(userId, lessons.map((lesson) => lesson.id));
    const attempts = assessment ? await repositories.attempt.findForUser(assessment.id, userId) : [];
    let certificate = await repositories.certificate.findForUserAndCourse(userId, courseId);
    const examPassed = assessment?.published && attempts.some((attempt) => attempt.passed);
    const eligible = lessons.length > 0 && completed.length === lessons.length
      && (examPassed || (!assessment && !course.certificateIssued));
    if (eligible) {
      if (enrollment.status !== 'completed') {
        await repositories.enrollment.updateById(enrollment.id, { status: 'completed' });
      }
      if (course.certificateIssued && !certificate) {
        const now = this.clock.now();
        const student = await repositories.user.findById(userId);
        certificate = await repositories.certificate.create({
          userId, courseId,
          number: certificateNumber(now, this.idGenerator.newId()), issuedAt: now,
          studentName: student.fullName,
          courseTitleSnapshot: course.title,
          durationHoursSnapshot: course.durationHours,
        });
      }
    }
    return {
      progress: learningProgress(completed.length, lessons.length),
      certificate: toCertificateDto(certificate),
      status: eligible || enrollment.status === 'completed' ? 'completed' : 'active',
    };
  }

  async listCertificates(userId) {
    return (await this.certificateRepository.findForUser(userId)).map(toCertificateDto);
  }

  async verifyCertificate(number) {
    const certificate = await this.certificateRepository.findByNumber(number.toUpperCase());
    if (!certificate) throw new AppError(404, 'CERTIFICATE_NOT_FOUND', 'Сертификат не найден');
    return { valid: true, ...toCertificateDto(certificate) };
  }
}

module.exports = CertificationService;
