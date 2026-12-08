const { Op, QueryTypes } = require('sequelize');
const { sequelize, AssessmentAttempt, Course, Enrollment, User } = require('../models');
const { DEMO_EMAIL_DOMAIN } = require('../../../domain/user/demoAccounts');

class PlatformStatsRepository {
  async overview(periods) {
    const [publishedCourses, learners, enrollments, attempts, certificates, demoAccounts] = await Promise.all([
      Course.count({ where: { published: true } }),
      Enrollment.count({ where: { status: ['active', 'completed'] }, distinct: true, col: 'user_id' }),
      Enrollment.count({ group: ['status'] }),
      AssessmentAttempt.count({ group: ['passed'] }),
      this.countCertificates(periods),
      User.count({ where: { email: { [Op.like]: `%@${DEMO_EMAIL_DOMAIN}` } } }),
    ]);

    return {
      publishedCourses,
      includesDemoData: demoAccounts > 0,
      learners,
      activeEnrollments: enrollments.find(({ status }) => status === 'active')?.count ?? 0,
      completedEnrollments: enrollments.find(({ status }) => status === 'completed')?.count ?? 0,
      testAttempts: attempts.reduce((total, { count }) => total + count, 0),
      passedAttempts: attempts.find(({ passed }) => passed === true)?.count ?? 0,
      issuedCertificates: certificates.total,
      certificatesByMonth: periods.map(({ month }, index) => ({ month, count: certificates.months[index] })),
    };
  }

  async countCertificates(periods) {
    const replacements = {};
    const columns = periods.map(({ start, end }, index) => {
      replacements[`start${index}`] = start.toISOString();
      replacements[`end${index}`] = end.toISOString();
      return `COUNT(CASE WHEN issued_at >= CAST(:start${index} AS timestamptz)
        AND issued_at < CAST(:end${index} AS timestamptz) THEN 1 END) AS month${index}`;
    });
    const counts = await sequelize.query(
      `SELECT COUNT(*) AS total, ${columns.join(', ')} FROM certificates`,
      { type: QueryTypes.SELECT, replacements, plain: true },
    );
    return {
      total: Number(counts.total),
      months: periods.map((_, index) => Number(counts[`month${index}`])),
    };
  }
}

module.exports = PlatformStatsRepository;
