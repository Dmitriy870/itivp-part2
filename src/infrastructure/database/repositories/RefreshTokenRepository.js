const BaseRepository = require('./BaseRepository');
const { RefreshToken } = require('../models');

class RefreshTokenRepository extends BaseRepository {
  constructor(transaction) {
    super(RefreshToken, transaction);
  }

  findByTokenId(id) {
    return this.findById(id);
  }

  revokeById(id, revokedAt) {
    return this.updateById(id, { revokedAt });
  }

  async revokeAllForUser(userId, revokedAt) {
    const [count] = await RefreshToken.update(
      { revokedAt },
      { ...this.options, where: { userId, revokedAt: null } },
    );
    return count;
  }
}

module.exports = RefreshTokenRepository;
