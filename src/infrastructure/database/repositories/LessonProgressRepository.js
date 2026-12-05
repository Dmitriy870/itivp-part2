const { Op } = require('sequelize');
const BaseRepository = require('./BaseRepository');
const { LessonProgress } = require('../models');
const { toRecord, toRecords } = require('./toRecord');

class LessonProgressRepository extends BaseRepository {
  constructor(transaction) {
    super(LessonProgress, transaction);
  }

  async findForUser(userId, lessonIds) {
    if (!lessonIds.length) return [];
    return toRecords(await LessonProgress.findAll({
      ...this.options, where: { userId, lessonId: { [Op.in]: lessonIds } },
    }));
  }

  async findForLessons(lessonIds) {
    if (!lessonIds.length) return [];
    return toRecords(await LessonProgress.findAll({
      ...this.options, where: { lessonId: { [Op.in]: lessonIds } },
    }));
  }

  async existsForLessons(lessonIds) {
    if (!lessonIds.length) return false;
    return await LessonProgress.count({
      ...this.options, where: { lessonId: { [Op.in]: lessonIds } },
    }) > 0;
  }

  async complete(userId, lessonId, completedAt) {
    // Записи выполняются под блокировкой курса в Unit of Work: параллельные
    // завершения сериализованы, повтор не создаёт дубликат прогресса.
    const existing = await LessonProgress.findOne({ ...this.options, where: { userId, lessonId } });
    return existing ? toRecord(existing) : this.create({ userId, lessonId, completedAt });
  }
}

module.exports = LessonProgressRepository;
