const CourseUnitOfWork = require('../../application/ports/CourseUnitOfWork');

class SequelizeUnitOfWork extends CourseUnitOfWork {
  constructor({ sequelize, createRepositories }) {
    super();
    this.sequelize = sequelize;
    this.createRepositories = createRepositories;
  }

  withCourseLock(courseId, work) {
    return this.sequelize.transaction(async (transaction) => {
      const repositories = this.createRepositories(transaction);
      await repositories.course.lockById(courseId);
      return work(repositories);
    });
  }
}

module.exports = SequelizeUnitOfWork;
