const { DataTypes } = require('sequelize');
const { sequelize } = require('./models');

// Только добавочные изменения: существующие занятия, прогресс и сертификаты не удаляются.
async function initializeSchema() {
  await sequelize.transaction(async (transaction) => {
    if (process.env.NODE_ENV !== 'test') {
      await sequelize.query('SELECT pg_advisory_xact_lock(12894101)', { transaction });
    }
    await sequelize.sync({ transaction });
    const query = sequelize.getQueryInterface();
    const columns = await query.describeTable('lessons', { transaction });
    if (!columns.content) {
      await query.addColumn('lessons', 'content', {
        type: DataTypes.TEXT, allowNull: false, defaultValue: '',
      }, { transaction });
    }
    if (!columns.resource_url) {
      await query.addColumn('lessons', 'resource_url', {
        type: DataTypes.STRING(2048), allowNull: true,
      }, { transaction });
    }
    const additions = [
      ['users', 'full_name', DataTypes.STRING(160)],
      ['certificates', 'student_name', DataTypes.STRING(160)],
      ['certificates', 'course_title_snapshot', DataTypes.STRING(160)],
      ['certificates', 'duration_hours_snapshot', DataTypes.INTEGER],
    ];
    for (const [table, column, type] of additions) {
      const existing = await query.describeTable(table, { transaction });
      if (!existing[column]) await query.addColumn(table, column, { type, allowNull: true }, { transaction });
    }
  });
}

module.exports = initializeSchema;
