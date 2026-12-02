require('dotenv').config({ quiet: true });
const { sequelize } = require('../infrastructure/database/models');
const initializeSchema = require('../infrastructure/database/initializeSchema');

initializeSchema().then(() => console.log('Схема базы данных обновлена без удаления записей.'))
  .catch((error) => { console.error('Ошибка обновления схемы:', error.message); process.exitCode = 1; })
  .finally(() => sequelize.close());
