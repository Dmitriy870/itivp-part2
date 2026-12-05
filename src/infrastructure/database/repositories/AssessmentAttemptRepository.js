const BaseRepository = require('./BaseRepository');
const { AssessmentAttempt } = require('../models');
const { toRecords } = require('./toRecord');

class AssessmentAttemptRepository extends BaseRepository {
  constructor(transaction) {
    super(AssessmentAttempt, transaction);
  }

  async findForUser(assessmentId, userId) {
    return toRecords(await AssessmentAttempt.findAll({
      ...this.options, where: { assessmentId, userId }, order: [['submittedAt', 'DESC']],
    }));
  }

  async findForAssessment(assessmentId) {
    return toRecords(await AssessmentAttempt.findAll({ ...this.options, where: { assessmentId } }));
  }

  async existsForAssessment(assessmentId) {
    return await AssessmentAttempt.count({ ...this.options, where: { assessmentId } }) > 0;
  }
}

module.exports = AssessmentAttemptRepository;
