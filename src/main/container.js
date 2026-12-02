const AuthService = require('../application/services/AuthService');
const CourseService = require('../application/services/CourseService');
const UserService = require('../application/services/UserService');
const EnrollmentService = require('../application/services/EnrollmentService');
const LearningService = require('../application/services/LearningService');
const WebinarService = require('../application/services/WebinarService');
const CurriculumService = require('../application/services/CurriculumService');
const UserRepository = require('../infrastructure/database/repositories/UserRepository');
const CourseRepository = require('../infrastructure/database/repositories/CourseRepository');
const RefreshTokenRepository = require('../infrastructure/database/repositories/RefreshTokenRepository');
const EnrollmentRepository = require('../infrastructure/database/repositories/EnrollmentRepository');
const LearningRepository = require('../infrastructure/database/repositories/LearningRepository');
const WebinarRepository = require('../infrastructure/database/repositories/WebinarRepository');
const tokenProvider = require('../infrastructure/security/tokenProvider');
const passwordHasher = require('../infrastructure/security/passwordHasher');
const { securityLog } = require('../infrastructure/logging/securityLogger');
const { sequelize } = require('../infrastructure/database/models');
const clock = require('../shared/time/clock');
const idGenerator = require('../shared/ids/idGenerator');
const CertificateRenderer = require('../infrastructure/documents/CertificateRenderer');

function createContainer() {
  const repositories = {
    user: new UserRepository(),
    course: new CourseRepository(),
    refreshToken: new RefreshTokenRepository(),
    enrollment: new EnrollmentRepository(),
    learning: new LearningRepository(),
    webinar: new WebinarRepository(),
  };

  const services = {
    auth: new AuthService({
      userRepository: repositories.user,
      refreshTokenRepository: repositories.refreshToken,
      passwordHasher,
      tokenProvider,
      securityLog,
      clock,
      idGenerator,
    }),
    course: new CourseService({ courseRepository: repositories.course, learningRepository: repositories.learning }),
    user: new UserService({ userRepository: repositories.user }),
    enrollment: new EnrollmentService({
      enrollmentRepository: repositories.enrollment,
      courseRepository: repositories.course,
      learningRepository: repositories.learning,
    }),
    learning: new LearningService({
      learningRepository: repositories.learning,
      courseRepository: repositories.course,
      clock,
      idGenerator,
    }),
    webinar: new WebinarService({
      webinarRepository: repositories.webinar,
      courseRepository: repositories.course,
      clock,
    }),
    curriculum: new CurriculumService({ learningRepository: repositories.learning }),
  };

  return {
    repositories,
    services,
    security: { tokenProvider, passwordHasher, securityLog },
    infrastructure: {
      certificateRenderer: new CertificateRenderer({ publicWebUrl: process.env.PUBLIC_WEB_URL }),
      async checkDatabase() {
        await sequelize.authenticate();
      },
    },
    clock,
  };
}

module.exports = { createContainer };

