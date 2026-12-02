const AppError = require('../../shared/errors/AppError');

function gradeAnswers(assessment, answers) {
  const byQuestion = new Map(answers.map((answer) => [answer.questionId, answer.optionId]));
  if (!assessment.questions.length || answers.length !== assessment.questions.length
    || byQuestion.size !== answers.length || assessment.questions.some((question) => (
      !question.options.some((option) => option.id === byQuestion.get(question.id))
    ))) {
    throw new AppError(400, 'INVALID_ASSESSMENT_ANSWERS', 'Нужно выбрать один существующий вариант для каждого вопроса');
  }
  const correct = assessment.questions.filter((question) => (
    question.correctOptionId === byQuestion.get(question.id)
  )).length;
  const score = Math.round(correct * 100 / assessment.questions.length);
  return { score, passed: score >= assessment.passingScore };
}

module.exports = { gradeAnswers };
