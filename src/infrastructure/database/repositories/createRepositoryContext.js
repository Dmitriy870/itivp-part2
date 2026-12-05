const UserRepository = require('./UserRepository');
const CourseRepository = require('./CourseRepository');
const EnrollmentRepository = require('./EnrollmentRepository');
const LessonRepository = require('./LessonRepository');
const LessonProgressRepository = require('./LessonProgressRepository');
const AssessmentRepository = require('./AssessmentRepository');
const AssessmentAttemptRepository = require('./AssessmentAttemptRepository');
const CertificateRepository = require('./CertificateRepository');
const RefreshTokenRepository = require('./RefreshTokenRepository');
const WebinarRepository = require('./WebinarRepository');

function createRepositoryContext(transaction) {
  return {
    user: new UserRepository(transaction),
    course: new CourseRepository(transaction),
    enrollment: new EnrollmentRepository(transaction),
    lesson: new LessonRepository(transaction),
    progress: new LessonProgressRepository(transaction),
    assessment: new AssessmentRepository(transaction),
    attempt: new AssessmentAttemptRepository(transaction),
    certificate: new CertificateRepository(transaction),
    refreshToken: new RefreshTokenRepository(transaction),
    webinar: new WebinarRepository(transaction),
  };
}

module.exports = createRepositoryContext;
