const AuthService = require('../application/services/AuthService');
const CourseService = require('../application/services/CourseService');
const UserService = require('../application/services/UserService');
const EnrollmentService = require('../application/services/EnrollmentService');
const LearningService = require('../application/services/LearningService');
const WebinarService = require('../application/services/WebinarService');
const CurriculumService = require('../application/services/CurriculumService');
const AssessmentService = require('../application/services/AssessmentService');
const CertificationService = require('../application/services/CertificationService');
const LearningHistoryService = require('../application/services/LearningHistoryService');
const PlatformStatsService = require('../application/services/PlatformStatsService');
const createRepositoryContext = require('../infrastructure/database/repositories/createRepositoryContext');
const PlatformStatsRepository = require('../infrastructure/database/repositories/PlatformStatsRepository');
const SequelizeUnitOfWork = require('../infrastructure/database/SequelizeUnitOfWork');
const tokenProvider = require('../infrastructure/security/tokenProvider');
const passwordHasher = require('../infrastructure/security/passwordHasher');
const { securityLog } = require('../infrastructure/logging/securityLogger');
const { sequelize } = require('../infrastructure/database/models');
const clock = require('../shared/time/clock');
const idGenerator = require('../shared/ids/idGenerator');
const CertificateRenderer = require('../infrastructure/documents/CertificateRenderer');

function createContainer() {
  const repositories = createRepositoryContext();
  const unitOfWork = new SequelizeUnitOfWork({ sequelize, createRepositories: createRepositoryContext });
  const learningHistoryService = new LearningHistoryService({ repositories });
  const assessmentService = new AssessmentService({ clock });
  const certificationService = new CertificationService({
    certificateRepository: repositories.certificate, clock, idGenerator,
  });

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
    course: new CourseService({ courseRepository: repositories.course, unitOfWork, learningHistoryService }),
    user: new UserService({ userRepository: repositories.user }),
    platformStats: new PlatformStatsService({ platformStatsRepository: new PlatformStatsRepository(), clock }),
    enrollment: new EnrollmentService({
      enrollmentRepository: repositories.enrollment,
      unitOfWork,
    }),
    learning: new LearningService({
      repositories,
      unitOfWork,
      assessmentService,
      certificationService,
      clock,
    }),
    webinar: new WebinarService({
      webinarRepository: repositories.webinar,
      courseRepository: repositories.course,
      clock,
    }),
    curriculum: new CurriculumService({ repositories, unitOfWork, learningHistoryService }),
    assessment: assessmentService,
    certification: certificationService,
  };

  return {
    repositories,
    unitOfWork,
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

