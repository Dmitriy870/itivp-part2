const AppError = require('../../shared/errors/AppError');
const { toAssessmentDto, toAttemptDto } = require('../dto/curriculumDto');
const { gradeAnswers } = require('../../domain/learning/assessmentPolicy');

class AssessmentService {
  constructor({ clock }) {
    this.clock = clock;
  }

  async getState(repositories, userId, courseId, unlocked) {
    const assessment = await repositories.assessment.findForCourse(courseId);
    if (!assessment?.published) return null;
    const attempts = await repositories.attempt.findForUser(assessment.id, userId);
    const dto = toAssessmentDto(assessment);
    return {
      ...dto,
      // Ключ ответа никогда не входит в DTO слушателя; вопросы открываются после занятий.
      questions: unlocked ? dto.questions : [],
      unlocked,
      attempts: attempts.map(toAttemptDto),
      attemptsRemaining: Math.max(0, assessment.maxAttempts - attempts.length),
      passed: attempts.some((attempt) => attempt.passed),
    };
  }

  // Транзакцией владеет вызывающий сценарий обучения, а не сервис аттестации.
  async submit(repositories, userId, courseId, answers) {
    const lessons = await repositories.lesson.findForCourse(courseId);
    const completed = await repositories.progress.findForUser(userId, lessons.map((lesson) => lesson.id));
    if (!lessons.length || completed.length !== lessons.length) {
      throw new AppError(409, 'LESSONS_INCOMPLETE', 'Сначала изучите все занятия');
    }
    const assessment = await repositories.assessment.findForCourse(courseId);
    if (!assessment?.published) throw new AppError(404, 'ASSESSMENT_NOT_FOUND', 'Итоговый тест ещё не опубликован');
    const course = await repositories.course.findById(courseId);
    const student = await repositories.user.findById(userId);
    if (course.certificateIssued && !student.fullName) {
      throw new AppError(409, 'PROFILE_REQUIRED', 'Перед итоговым тестом укажите ФИО в профиле для именного сертификата');
    }
    const attempts = await repositories.attempt.findForUser(assessment.id, userId);
    if (attempts.some((attempt) => attempt.passed)) {
      throw new AppError(409, 'ASSESSMENT_PASSED', 'Тест уже успешно сдан');
    }
    if (attempts.length >= assessment.maxAttempts) {
      throw new AppError(409, 'ATTEMPTS_EXHAUSTED', 'Все попытки использованы. Обратитесь к преподавателю');
    }
    const { score, passed } = gradeAnswers(assessment, answers);
    return toAttemptDto(await repositories.attempt.create({
      assessmentId: assessment.id, userId, answers, score, passed, submittedAt: this.clock.now(),
    }));
  }
}

module.exports = AssessmentService;
