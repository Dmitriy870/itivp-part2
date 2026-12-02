const { DataTypes } = require('sequelize');
const { baseFields, baseOptions } = require('./baseModel');

module.exports = (sequelize) => sequelize.define('Assessment', {
  ...baseFields(),
  courseId: { type: DataTypes.UUID, allowNull: false, unique: true },
  title: { type: DataTypes.STRING(180), allowNull: false },
  passingScore: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 70 },
  maxAttempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 3 },
  published: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  // Вопросы и ключ ответов составляют один атомарно обновляемый документ теста.
  questions: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
}, baseOptions());
