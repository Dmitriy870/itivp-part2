const { DataTypes } = require('sequelize');
const { baseFields, baseOptions } = require('./baseModel');

module.exports = (sequelize) => sequelize.define('AssessmentAttempt', {
  ...baseFields(),
  assessmentId: { type: DataTypes.UUID, allowNull: false },
  userId: { type: DataTypes.UUID, allowNull: false },
  score: { type: DataTypes.INTEGER, allowNull: false },
  passed: { type: DataTypes.BOOLEAN, allowNull: false },
  answers: { type: DataTypes.JSONB, allowNull: false },
  submittedAt: { type: DataTypes.DATE, allowNull: false },
}, baseOptions({ indexes: [{ fields: ['assessment_id', 'user_id'] }] }));
