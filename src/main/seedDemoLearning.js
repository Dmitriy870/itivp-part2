const { populateDemoLearning } = require('../infrastructure/database/fixtures/demoLearning');
const { sequelize } = require('../infrastructure/database/models');

async function run() {
  const location = new URL(process.env.DATABASE_URL || 'postgres://localhost');
  if (process.env.NODE_ENV !== 'production' || location.hostname !== 'postgres'
    || location.username !== 'coursework' || location.pathname !== '/coursework'
    || !process.env.MODERATOR_EMAIL || process.argv.length !== 3) {
    throw new Error('Демо-заполнение разрешено только для контейнера seed из Compose курсовой');
  }
  const counts = await populateDemoLearning({
    throughMonth: process.argv[2],
    ownerEmail: process.env.MODERATOR_EMAIL,
  });
  console.log('Демо-история обучения:', counts);
}

run().catch((error) => {
  // Ошибка драйвера может содержать значения SQL; выводим только тип ошибки.
  console.error('Ошибка добавления демо-истории:', error.name);
  process.exitCode = 1;
}).finally(() => sequelize.close());
