const AppError = require('../../shared/errors/AppError');

function assertReadyForEnrollment(lessons, assessment, certificateIssued) {
  if (!lessons.length || lessons.some((lesson) => !lesson.content.trim())
    || (certificateIssued && !assessment)
    || (assessment && (!assessment.published || !assessment.questions.length))) {
    throw new AppError(409, 'COURSE_NOT_READY', 'Программа ещё не готова к обучению: преподавателю нужно заполнить занятия и опубликовать итоговый тест');
  }
}

module.exports = { assertReadyForEnrollment };
