const express = require('express');
const validate = require('../middleware/validate');
const requireJson = require('../middleware/requireJson');
const { ROLES } = require('../../../domain/user/roles');
const { courseParamSchema, lessonParamSchema } = require('../validation/learningSchemas');
const { lessonBodySchema, assessmentBodySchema } = require('../validation/curriculumSchemas');

function createCurriculumRoutes({ controller, authenticate, roleGuard, perUserWriteLimiter }) {
  const router = express.Router();
  router.use(authenticate, roleGuard(ROLES.MODERATOR));
  router.get('/:courseId', validate(courseParamSchema, 'params'), controller.get);
  router.get('/:courseId/students', validate(courseParamSchema, 'params'), controller.roster);
  router.get('/:courseId/lessons/:lessonId', validate(lessonParamSchema, 'params'), controller.getLesson);
  router.post('/:courseId/lessons', requireJson, perUserWriteLimiter,
    validate(courseParamSchema, 'params'), validate(lessonBodySchema), controller.saveLesson);
  router.put('/:courseId/lessons/:lessonId', requireJson, perUserWriteLimiter,
    validate(lessonParamSchema, 'params'), validate(lessonBodySchema), controller.saveLesson);
  router.delete('/:courseId/lessons/:lessonId', perUserWriteLimiter,
    validate(lessonParamSchema, 'params'), controller.removeLesson);
  router.put('/:courseId/assessment', requireJson, perUserWriteLimiter,
    validate(courseParamSchema, 'params'), validate(assessmentBodySchema), controller.saveAssessment);
  router.delete('/:courseId/assessment', perUserWriteLimiter,
    validate(courseParamSchema, 'params'), controller.removeAssessment);
  return router;
}

module.exports = createCurriculumRoutes;
