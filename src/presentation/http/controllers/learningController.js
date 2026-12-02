function createLearningController(learningService, certificateRenderer) {
  async function plan(req, res) {
    const result = await learningService.getPlan(req.user.id, req.validated.params.courseId);
    res.json({ data: result });
  }

  async function completeLesson(req, res) {
    const result = await learningService.completeLesson(
      req.user.id,
      req.validated.params.courseId,
      req.validated.params.lessonId,
    );
    res.json({ data: result });
  }

  async function certificates(req, res) {
    const result = await learningService.listCertificates(req.user.id);
    res.json({ data: result });
  }

  async function submitAssessment(req, res) {
    const result = await learningService.submitAssessment(
      req.user.id, req.validated.params.courseId, req.validated.body.answers,
    );
    res.status(201).json({ data: result });
  }

  async function verifyCertificate(req, res) {
    const result = await learningService.verifyCertificate(req.validated.params.number);
    res.json({ data: result });
  }

  async function downloadCertificate(req, res) {
    const certificate = await learningService.verifyCertificate(req.validated.params.number);
    const pdf = await certificateRenderer.render(certificate);
    res.set('Cache-Control', 'no-store');
    res.type('application/pdf').attachment(`${certificate.number}.pdf`).send(pdf);
  }

  return { plan, completeLesson, certificates, verifyCertificate, submitAssessment, downloadCertificate };
}

module.exports = createLearningController;
