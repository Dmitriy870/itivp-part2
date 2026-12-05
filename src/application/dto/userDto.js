const { toIsoDate } = require('./dateDto');

function toUserDto(value) {
  return {
    id: value.id,
    email: value.email,
    fullName: value.fullName,
    role: value.role,
    createdAt: toIsoDate(value.createdAt),
    updatedAt: toIsoDate(value.updatedAt),
  };
}

module.exports = { toUserDto };
