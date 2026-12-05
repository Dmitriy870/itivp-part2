class LearningHistoryService {
  constructor({ repositories }) {
    this.repositories = repositories;
  }

  async hasHistory(courseId, repositories = this.repositories) {
    if (await repositories.enrollment.existsForCourse(courseId)) return true;
    if (await repositories.certificate.existsForCourse(courseId)) return true;
    const lessons = await repositories.lesson.findForCourse(courseId);
    if (await repositories.progress.existsForLessons(lessons.map((lesson) => lesson.id))) return true;
    const assessment = await repositories.assessment.findForCourse(courseId);
    return Boolean(assessment && await repositories.attempt.existsForAssessment(assessment.id));
  }
}

module.exports = LearningHistoryService;
