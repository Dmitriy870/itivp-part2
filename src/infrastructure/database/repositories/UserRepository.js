const BaseRepository = require('./BaseRepository');
const { User } = require('../models');
const { toRecord, toRecords } = require('./toRecord');

class UserRepository extends BaseRepository {
  constructor(transaction) {
    super(User, transaction);
  }

  async findRecent() {
    return toRecords(await User.findAll({ ...this.options, order: [['createdAt', 'DESC']] }));
  }

  async findByEmailWithSecrets(email) {
    return toRecord(await User.scope('withSecrets').findOne({
      ...this.options, where: { email: email.toLowerCase() },
    }));
  }

  async findByIdWithSecrets(id) {
    return toRecord(await User.scope('withSecrets').findByPk(id, this.options));
  }

  async updateLoginState(id, { failedAttempts, lockUntil }) {
    const user = await User.scope('withSecrets').findByPk(id, this.options);
    if (!user) return null;
    return toRecord(await user.update({ failedAttempts, lockUntil }, this.options));
  }
}

module.exports = UserRepository;
