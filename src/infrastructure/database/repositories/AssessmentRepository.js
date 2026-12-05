const BaseRepository = require('./BaseRepository');
const { Assessment } = require('../models');
const { toRecord } = require('./toRecord');

class AssessmentRepository extends BaseRepository {
  constructor(transaction) {
    super(Assessment, transaction);
  }

  async findForCourse(courseId) {
    return toRecord(await Assessment.findOne({ ...this.options, where: { courseId } }));
  }

  async saveForCourse(courseId, values) {
    const existing = await Assessment.findOne({ ...this.options, where: { courseId } });
    return existing ? toRecord(await existing.update(values, this.options))
      : this.create({ ...values, courseId });
  }
}

module.exports = AssessmentRepository;
