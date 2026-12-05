const { Op } = require('sequelize');
const BaseRepository = require('./BaseRepository');
const { Course, User } = require('../models');
const { toRecord, toRecords } = require('./toRecord');

class CourseRepository extends BaseRepository {
  constructor(transaction) {
    super(Course, transaction);
  }

  async findPage({ page, limit, category, search, format, published, createdBy }) {
    const where = {};
    if (category) where.category = { [Op.iLike]: `%${category}%` };
    if (search) where.title = { [Op.iLike]: `%${search}%` };
    if (format) where.format = format;
    if (published !== undefined) where.published = published;
    if (createdBy) where.createdBy = createdBy;

    const result = await Course.findAndCountAll({
      ...this.options,
      where,
      limit,
      offset: (page - 1) * limit,
      order: [['createdAt', 'DESC'], ['id', 'ASC']],
      include: [{ model: User, as: 'author', attributes: ['id', 'email'] }],
    });
    return { items: toRecords(result.rows), total: result.count };
  }

  async findDetailedById(id) {
    return toRecord(await Course.findByPk(id, {
      ...this.options,
      include: [{ model: User, as: 'author', attributes: ['id', 'email'] }],
    }));
  }

  async lockById(id) {
    const { transaction } = this.options;
    if (!transaction) throw new Error('Course lock requires a unit of work');
    return toRecord(await Course.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE }));
  }
}

module.exports = CourseRepository;
