const AppError = require('../../shared/errors/AppError');
const { toCourseDto } = require('../dto/courseDto');
const { canManageCourse } = require('../../domain/course/coursePermissions');

class CourseService {
  constructor({ courseRepository, unitOfWork, learningHistoryService }) {
    this.courseRepository = courseRepository;
    this.unitOfWork = unitOfWork;
    this.learningHistoryService = learningHistoryService;
  }

  async list(filters) {
    const result = await this.courseRepository.findPage(filters);
    return {
      items: result.items.map(toCourseDto),
      pagination: {
        page: filters.page,
        limit: filters.limit,
        total: result.total,
        pages: Math.ceil(result.total / filters.limit),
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
    return this.unitOfWork.withCourseLock(id, async (repositories) => {
      const course = await repositories.course.findById(id);
      if (!course) throw new AppError(404, 'COURSE_NOT_FOUND', 'Курс не найден');
      if (!canManageCourse(course, actor)) {
        throw new AppError(403, 'COURSE_UPDATE_FORBIDDEN', 'Изменять курс может только автор-преподаватель или администратор');
      }
      if (course.certificateIssued !== input.certificateIssued && await this.learningHistoryService.hasHistory(id, repositories)) {
        throw new AppError(409, 'CERTIFICATION_POLICY_LOCKED', 'Нельзя менять условия сертификации после записи слушателей');
      }
      return toCourseDto(await repositories.course.updateById(course.id, input));
    });
  }

  async remove(id) {
    return this.unitOfWork.withCourseLock(id, async (repositories) => {
      const course = await repositories.course.findById(id);
      if (!course) throw new AppError(404, 'COURSE_NOT_FOUND', 'Курс не найден');
      if (await this.learningHistoryService.hasHistory(id, repositories)) {
        throw new AppError(409, 'COURSE_HAS_HISTORY', 'Курс с историей обучения нельзя удалить. Вместо удаления снимите его с публикации');
      }
      await repositories.course.deleteById(course.id);
    });
  }
}

module.exports = CourseService;
