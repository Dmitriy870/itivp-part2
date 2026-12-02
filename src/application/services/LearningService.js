const AppError = require('../../shared/errors/AppError');
const { toCertificateDto } = require('../dto/learningDto');
const { toLessonDto, toAssessmentDto, toAttemptDto } = require('../dto/curriculumDto');
const { gradeAnswers } = require('../../domain/learning/assessmentPolicy');
const certificateNumber = require('../../domain/learning/certificateNumber');

class LearningService {
  constructor({ learningRepository, courseRepository, clock, idGenerator }) {
    this.learningRepository = learningRepository;
    this.courseRepository = courseRepository;
    this.clock = clock;
    this.idGenerator = idGenerator;
  }

  async getPlan(userId, courseId) {
    const enrollment = await this.requireEnrollment(userId, courseId);
    const course = await this.courseRepository.findById(courseId);
    const lessons = await this.learningRepository.findLessons(courseId);
    const completed = await this.learningRepository.findCompleted(userId, lessons.map((item) => item.id));
    const completedIds = new Set(completed.map((item) => item.lessonId));
    const certificate = await this.learningRepository.findCertificate(userId, courseId);
    const student = await this.learningRepository.findStudent(userId);

    return {
      course: { id: course.id, title: course.title, certificateIssued: course.certificateIssued },
      status: enrollment.status,
      lessons: lessons.map((lesson) => ({
        ...toLessonDto(lesson),
        completed: completedIds.has(lesson.id),
      })),
      progress: progressDto(completedIds.size, lessons.length),
      certificate: toCertificateDto(certificate),
      studentName: student.fullName,
      assessment: await this.assessmentState(this.learningRepository, userId, courseId,
        lessons.length > 0 && completedIds.size === lessons.length),
    };
  }

  async completeLesson(userId, courseId, lessonId) {
    return this.learningRepository.withCourseLock(courseId, async (repository) => {
      const enrollment = await this.requireEnrollment(userId, courseId, repository);
      const lesson = await repository.findLesson(lessonId);
      if (!lesson || String(lesson.courseId) !== String(courseId)) {
        throw new AppError(404, 'LESSON_NOT_FOUND', 'Занятие не найдено');
      }
      if (!lesson.content.trim()) {
        throw new AppError(409, 'MATERIAL_NOT_READY', 'Преподаватель ещё не добавил материал занятия');
      }
      await repository.completeLesson(userId, lessonId, this.clock.now());
      return this.finishIfEligible(repository, enrollment);
    });
  }

  async assessmentState(repository, userId, courseId, unlocked) {
    const assessment = await repository.findAssessment(courseId);
    if (!assessment?.published) return null;
    const attempts = await repository.findAttempts(assessment.id, userId);
    return {
      ...toAssessmentDto(assessment),
      // Не раскрываем даже вопросы до завершения учебных материалов.
      questions: unlocked ? toAssessmentDto(assessment).questions : [],
      unlocked,
      attempts: attempts.map(toAttemptDto),
      attemptsRemaining: Math.max(0, assessment.maxAttempts - attempts.length),
      passed: attempts.some((attempt) => attempt.passed),
    };
  }

  async submitAssessment(userId, courseId, answers) {
    return this.learningRepository.withCourseLock(courseId, async (repository) => {
      const enrollment = await this.requireEnrollment(userId, courseId, repository);
      const lessons = await repository.findLessons(courseId);
      const completed = await repository.findCompleted(userId, lessons.map((lesson) => lesson.id));
      if (!lessons.length || completed.length !== lessons.length) {
        throw new AppError(409, 'LESSONS_INCOMPLETE', 'Сначала изучите все занятия');
      }
      const assessment = await repository.findAssessment(courseId);
      if (!assessment?.published) throw new AppError(404, 'ASSESSMENT_NOT_FOUND', 'Итоговый тест ещё не опубликован');
      const course = await repository.findCourse(courseId);
      const student = await repository.findStudent(userId);
      if (course.certificateIssued && !student.fullName) {
        throw new AppError(409, 'PROFILE_REQUIRED', 'Перед итоговым тестом укажите ФИО в профиле для именного сертификата');
      }
      const attempts = await repository.findAttempts(assessment.id, userId);
      if (attempts.some((attempt) => attempt.passed)) {
        throw new AppError(409, 'ASSESSMENT_PASSED', 'Тест уже успешно сдан');
      }
      if (attempts.length >= assessment.maxAttempts) {
        throw new AppError(409, 'ATTEMPTS_EXHAUSTED', 'Все попытки использованы. Обратитесь к преподавателю');
      }
      const { score, passed } = gradeAnswers(assessment, answers);
      const attempt = await repository.createAttempt({
        assessmentId: assessment.id, userId, answers, score,
        passed, submittedAt: this.clock.now(),
      });
      return { attempt: toAttemptDto(attempt), ...await this.finishIfEligible(repository, enrollment) };
    });
  }

  async finishIfEligible(repository, enrollment) {
    const { userId, courseId } = enrollment;
    // В транзакции запросы идут последовательно через одно соединение PostgreSQL.
    const course = await repository.findCourse(courseId);
    const lessons = await repository.findLessons(courseId);
    const assessment = await repository.findAssessment(courseId);
    const completed = await repository.findCompleted(userId, lessons.map((lesson) => lesson.id));
    const attempts = assessment ? await repository.findAttempts(assessment.id, userId) : [];
    let certificate = await repository.findCertificate(userId, courseId);
    const examPassed = assessment?.published && attempts.some((attempt) => attempt.passed);
    const eligible = lessons.length > 0 && completed.length === lessons.length
      && (examPassed || (!assessment && !course.certificateIssued));
    if (eligible) {
      await repository.completeEnrollment(enrollment);
      if (course.certificateIssued && !certificate) {
        const now = this.clock.now();
        const student = await repository.findStudent(userId);
        certificate = await repository.createCertificate({
          userId, courseId,
          number: certificateNumber(now, this.idGenerator.newId()), issuedAt: now,
          studentName: student.fullName,
          courseTitleSnapshot: course.title,
          durationHoursSnapshot: course.durationHours,
        });
      }
    }
    return {
      progress: progressDto(completed.length, lessons.length),
      certificate: toCertificateDto(certificate),
      status: eligible || enrollment.status === 'completed' ? 'completed' : 'active',
    };
  }

  async listCertificates(userId) {
    const certificates = await this.learningRepository.findCertificatesForUser(userId);
    return certificates.map(toCertificateDto);
  }

  async verifyCertificate(number) {
    const certificate = await this.learningRepository.findCertificateByNumber(number.toUpperCase());
    if (!certificate) throw new AppError(404, 'CERTIFICATE_NOT_FOUND', 'Сертификат не найден');
    return { valid: true, ...toCertificateDto(certificate) };
  }

  async requireEnrollment(userId, courseId, repository = this.learningRepository) {
    const enrollment = await repository.findEnrollment(userId, courseId);
    if (!enrollment || enrollment.status === 'cancelled') {
      throw new AppError(403, 'ENROLLMENT_REQUIRED', 'Сначала запишитесь на курс');
    }
    return enrollment;
  }
}

function progressDto(completed, total) {
  return { completed, total, percent: total === 0 ? 0 : Math.round((completed / total) * 100) };
}

module.exports = LearningService;
