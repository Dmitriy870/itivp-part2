const { Op } = require('sequelize');
const { Webinar, Course } = require('../models');
const BaseRepository = require('./BaseRepository');
const { toRecord, toRecords } = require('./toRecord');

const publishedCourse = { model: Course, as: 'course', where: { published: true }, required: true };

class WebinarRepository extends BaseRepository {
  constructor(transaction) {
    super(Webinar, transaction);
  }

  async findUpcoming(from, courseId) {
    const where = { scheduledAt: { [Op.gte]: from } };
    if (courseId) where.courseId = courseId;
    return toRecords(await Webinar.findAll({
      ...this.options,
      where,
      include: [publishedCourse],
      order: [['scheduledAt', 'ASC']],
      limit: 20,
    }));
  }

  async findPublicById(id) {
    return toRecord(await Webinar.findByPk(id, { ...this.options, include: [publishedCourse] }));
  }

  async findForCourse(courseId) {
    return toRecords(await Webinar.findAll({
      ...this.options, where: { courseId }, order: [['scheduledAt', 'ASC'], ['id', 'ASC']],
    }));
  }

  async findCourseWebinar(courseId, id) {
    return toRecord(await Webinar.findOne({ ...this.options, where: { courseId, id } }));
  }
}

module.exports = WebinarRepository;
