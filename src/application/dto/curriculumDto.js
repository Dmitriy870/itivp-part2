const { toIsoDate } = require('./dateDto');

function toLessonDto(lesson) {
  return {
    id: lesson.id,
    title: lesson.title,
    position: lesson.position,
    durationMinutes: lesson.durationMinutes,
    content: lesson.content,
    resourceUrl: lesson.resourceUrl,
  };
}

function toAssessmentDto(assessment, includeAnswers = false) {
  if (!assessment) return null;
  return {
    id: assessment.id,
    title: assessment.title,
    passingScore: assessment.passingScore,
    maxAttempts: assessment.maxAttempts,
    published: assessment.published,
    questions: assessment.questions.map((question) => ({
      id: question.id,
      prompt: question.prompt,
      options: question.options.map(({ id, text }) => ({ id, text })),
      ...(includeAnswers ? { correctOptionId: question.correctOptionId } : {}),
    })),
  };
}

function toAttemptDto(attempt) {
  return {
    id: attempt.id,
    score: attempt.score,
    passed: attempt.passed,
    submittedAt: toIsoDate(attempt.submittedAt),
  };
}

module.exports = { toLessonDto, toAssessmentDto, toAttemptDto };
