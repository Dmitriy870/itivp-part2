function createCurriculumController(service) {
  return {
    async get(req, res) {
      res.json({ data: await service.get(req.validated.params.courseId, req.user) });
    },
    async saveLesson(req, res) {
      const { courseId, lessonId } = req.validated.params;
      const result = await service.saveLesson(courseId, lessonId, req.validated.body, req.user);
      res.status(lessonId ? 200 : 201).json({ data: result });
    },
    async getLesson(req, res) {
      const { courseId, lessonId } = req.validated.params;
      res.json({ data: await service.getLesson(courseId, lessonId, req.user) });
    },
    async removeLesson(req, res) {
      const { courseId, lessonId } = req.validated.params;
      await service.removeLesson(courseId, lessonId, req.user);
      res.status(204).send();
    },
    async saveAssessment(req, res) {
      res.json({ data: await service.saveAssessment(req.validated.params.courseId, req.validated.body, req.user) });
    },
    async removeAssessment(req, res) {
      await service.removeAssessment(req.validated.params.courseId, req.user);
      res.status(204).send();
    },
    async roster(req, res) {
      res.json({ data: await service.roster(req.validated.params.courseId, req.user) });
    },
  };
}

module.exports = createCurriculumController;
