const BaseRepository = require('./BaseRepository');
const { Certificate, Course } = require('../models');
const { toRecord, toRecords } = require('./toRecord');

class CertificateRepository extends BaseRepository {
  constructor(transaction) {
    super(Certificate, transaction);
  }

  async findForUserAndCourse(userId, courseId) {
    return toRecord(await Certificate.findOne({ ...this.options, where: { userId, courseId } }));
  }

  async findForUser(userId) {
    return toRecords(await Certificate.findAll({
      ...this.options, where: { userId }, include: [{ model: Course, as: 'course' }],
      order: [['issuedAt', 'DESC']],
    }));
  }

  async findByNumber(number) {
    return toRecord(await Certificate.findOne({
      ...this.options, where: { number }, include: [{ model: Course, as: 'course' }],
    }));
  }

  async existsForCourse(courseId) {
    return await Certificate.count({ ...this.options, where: { courseId } }) > 0;
  }
}

module.exports = CertificateRepository;
