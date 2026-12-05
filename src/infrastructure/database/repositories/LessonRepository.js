const BaseRepository = require('./BaseRepository');
const { Lesson } = require('../models');
const { toRecords } = require('./toRecord');

class LessonRepository extends BaseRepository {
  constructor(transaction) {
    super(Lesson, transaction);
  }

  async findForCourse(courseId) {
    return toRecords(await Lesson.findAll({
      ...this.options, where: { courseId }, order: [['position', 'ASC']],
    }));
  }
}

module.exports = LessonRepository;
