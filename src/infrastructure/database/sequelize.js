const { Sequelize } = require('sequelize');

function createSequelize() {
  if (process.env.NODE_ENV === 'test') {
    if (process.env.TEST_DATABASE_URL) {
      const target = new URL(process.env.TEST_DATABASE_URL);
      if (!['postgres:', 'postgresql:'].includes(target.protocol)
        || !['127.0.0.1', 'localhost'].includes(target.hostname)
        || !/^\/training_platform_test_[a-z0-9_]+$/.test(target.pathname)) {
        throw new Error('Тесты разрешены только на локальной БД с именем training_platform_test_*');
      }
      return new Sequelize(process.env.TEST_DATABASE_URL, { dialect: 'postgres', logging: false });
    }
    require('moment').suppressDeprecationWarnings = true;
    const { newDb, DataType } = require('pg-mem');
    const memoryDb = newDb({ noAstCoverageCheck: true });
    memoryDb.public.registerFunction({
      name: 'current_database',
      returns: DataType.text,
      implementation: () => 'training_platform_test',
    });
    memoryDb.public.registerFunction({
      name: 'version',
      returns: DataType.text,
      implementation: () => 'PostgreSQL 16.0',
    });

    return new Sequelize('postgres://postgres:postgres@localhost:5432/training_platform_test', {
      dialect: 'postgres',
      dialectModule: memoryDb.adapters.createPg(),
      logging: false,
    });
  }

  const databaseUrl = process.env.DATABASE_URL
    || 'postgres://postgres:postgres@localhost:5432/training_platform';

  return new Sequelize(databaseUrl, {
    dialect: 'postgres',
    logging: process.env.NODE_ENV === 'development' ? console.log : false,
    define: {
      underscored: true,
    },
  });
}

module.exports = createSequelize();
