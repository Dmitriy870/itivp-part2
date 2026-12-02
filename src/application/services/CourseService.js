const AppError = require('../../shared/errors/AppError');
const { toCourseDto } = require('../dto/courseDto');
const { canManageCourse } = require('../../domain/course/coursePermissions');

class CourseService {
  constructor({ courseRepository, learningRepository }) {
    this.courseRepository = courseRepository;
    this.learningRepository = learningRepository;
  }

  async list(filters) {
    const result = await this.courseRepository.findPage(filters);
    return {
      items: result.rows.map(toCourseDto),
      pagination: {
        page: filters.page,
        limit: filters.limit,
        total: result.count,
        pages: Math.ceil(result.count / filters.limit),
      },
    };
  }

  async getById(id, actor) {
    const course = await this.courseRepository.findDetailedById(id);
    if (!course || (!course.published && !canManageCourse(course, actor))) {
      throw new AppError(404, 'COURSE_NOT_FOUND', 'Курс не найден');
    }
    return toCourseDto(course);
  }

  async create(input, userId) {
    const course = await this.courseRepository.create({ ...input, createdBy: userId });
    return toCourseDto(course);
  }

  async update(id, input, actor) {
    return this.learningRepository.withCourseLock(id, async (repository) => {
      const course = await repository.findCourse(id);
      if (!course) throw new AppError(404, 'COURSE_NOT_FOUND', 'Курс не найден');
      if (!canManageCourse(course, actor)) {
        throw new AppError(403, 'COURSE_UPDATE_FORBIDDEN', 'Изменять курс может только автор-преподаватель или администратор');
      }
      if (course.certificateIssued !== input.certificateIssued && await repository.hasLearningHistory(id)) {
        throw new AppError(409, 'CERTIFICATION_POLICY_LOCKED', 'Нельзя менять условия сертификации после записи слушателей');
      }
      return toCourseDto(await repository.updateCourse(course, input));
    });
  }

  async remove(id) {
    return this.learningRepository.withCourseLock(id, async (repository) => {
      const course = await repository.findCourse(id);
      if (!course) throw new AppError(404, 'COURSE_NOT_FOUND', 'Курс не найден');
      if (await repository.hasLearningHistory(id)) {
        throw new AppError(409, 'COURSE_HAS_HISTORY', 'Курс с историей обучения нельзя удалить. Вместо удаления снимите его с публикации');
      }
      await repository.deleteCourse(course);
    });
  }
}

module.exports = CourseService;
