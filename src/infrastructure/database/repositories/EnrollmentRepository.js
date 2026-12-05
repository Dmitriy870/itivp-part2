const BaseRepository = require('./BaseRepository');
const { Enrollment, Course, User } = require('../models');
const { toRecord, toRecords } = require('./toRecord');

class EnrollmentRepository extends BaseRepository {
  constructor(transaction) {
    super(Enrollment, transaction);
  }

  async findForUser(userId) {
    return toRecords(await Enrollment.findAll({
      ...this.options,
      where: { userId },
      include: [{ model: Course, as: 'course' }],
      order: [['createdAt', 'DESC']],
    }));
  }

  async findForUserAndCourse(userId, courseId) {
    return toRecord(await Enrollment.findOne({ ...this.options, where: { userId, courseId } }));
  }

  async findDetailedById(id) {
    return toRecord(await Enrollment.findByPk(id, {
      ...this.options,
      include: [{ model: Course, as: 'course' }],
    }));
  }

  async existsForCourse(courseId) {
    return await Enrollment.count({ ...this.options, where: { courseId } }) > 0;
  }

  async findRoster(courseId) {
    return toRecords(await Enrollment.findAll({
      ...this.options, where: { courseId },
      include: [{ model: User, as: 'user', attributes: ['id', 'email', 'fullName'] }],
      order: [['createdAt', 'ASC']],
    }));
  }
}

module.exports = EnrollmentRepository;
