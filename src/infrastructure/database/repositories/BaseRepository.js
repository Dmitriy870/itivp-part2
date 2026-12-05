const { toRecord, toRecords } = require('./toRecord');

class BaseRepository {
  constructor(model, transaction) {
    this.model = model;
    this.options = transaction ? { transaction } : {};
  }

  async findById(id) {
    return toRecord(await this.model.findByPk(id, this.options));
  }

  async findAll() {
    return toRecords(await this.model.findAll(this.options));
  }

  async create(values) {
    return toRecord(await this.model.create(values, this.options));
  }

  async updateById(id, values) {
    const entity = await this.model.findByPk(id, this.options);
    if (!entity) return null;
    return toRecord(await entity.update(values, this.options));
  }

  async deleteById(id) {
    const entity = await this.model.findByPk(id, this.options);
    if (!entity) return false;
    await entity.destroy(this.options);
    return true;
  }
}

module.exports = BaseRepository;

