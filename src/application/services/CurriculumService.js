const AppError = require('../../shared/errors/AppError');
const { canManageCourse } = require('../../domain/course/coursePermissions');
const { toLessonDto, toAssessmentDto } = require('../dto/curriculumDto');
const { toIsoDate } = require('../dto/dateDto');

class CurriculumService {
  constructor({ learningRepository }) {
    this.repository = learningRepository;
  }

  async requireManager(repository, courseId, actor) {
    const course = await repository.findCourse(courseId);
    if (!course) throw new AppError(404, 'COURSE_NOT_FOUND', 'Курс не найден');
    if (!canManageCourse(course, actor)) {
      throw new AppError(403, 'COURSE_FORBIDDEN', 'Управлять программой может автор-преподаватель или администратор');
    }
    return course;
  }

  async requireEditable(repository, courseId, actor) {
    await this.requireManager(repository, courseId, actor);
    if (await repository.hasLearningHistory(courseId)) {
      throw new AppError(409, 'CURRICULUM_LOCKED', 'На курс уже записались слушатели. Для новой программы создайте отдельный курс');
    }
  }

  async get(courseId, actor) {
    const course = await this.requireManager(this.repository, courseId, actor);
    const [lessons, assessment, hasHistory] = await Promise.all([
      this.repository.findLessons(courseId),
      this.repository.findAssessment(courseId),
      this.repository.hasLearningHistory(courseId),
    ]);
    return {
      course: { id: course.id, title: course.title },
      editable: !hasHistory,
      lessons: lessons.map(toLessonDto),
      assessment: toAssessmentDto(assessment, true),
    };
  }

  async getLesson(courseId, lessonId, actor) {
    await this.requireManager(this.repository, courseId, actor);
    const lesson = await this.repository.findLesson(lessonId);
    if (!lesson || String(lesson.courseId) !== courseId) {
      throw new AppError(404, 'LESSON_NOT_FOUND', 'Занятие не найдено');
    }
    return toLessonDto(lesson);
  }

  saveLesson(courseId, lessonId, input, actor) {
    return this.repository.withCourseLock(courseId, async (repository) => {
      await this.requireEditable(repository, courseId, actor);
      const lessons = await repository.findLessons(courseId);
      const existing = lessonId && lessons.find((lesson) => String(lesson.id) === lessonId);
      if (lessonId && !existing) throw new AppError(404, 'LESSON_NOT_FOUND', 'Занятие не найдено');
      if (lessons.some((lesson) => lesson.position === input.position && lesson.id !== existing?.id)) {
        throw new AppError(409, 'LESSON_POSITION_CONFLICT', 'Этот номер уже занят другим занятием');
      }
      const lesson = existing ? await repository.updateLesson(existing, input)
        : await repository.createLesson({ ...input, courseId });
      return toLessonDto(lesson);
    });
  }

  removeLesson(courseId, lessonId, actor) {
    return this.repository.withCourseLock(courseId, async (repository) => {
      await this.requireEditable(repository, courseId, actor);
      const lesson = await repository.findLesson(lessonId);
      if (!lesson || String(lesson.courseId) !== courseId) {
        throw new AppError(404, 'LESSON_NOT_FOUND', 'Занятие не найдено');
      }
      await repository.deleteLesson(lesson);
    });
  }

  saveAssessment(courseId, input, actor) {
    return this.repository.withCourseLock(courseId, async (repository) => {
      await this.requireEditable(repository, courseId, actor);
      for (const question of input.questions) {
        if (!question.options.some((option) => option.id === question.correctOptionId)) {
          throw new AppError(400, 'INVALID_ANSWER_KEY', 'Правильный ответ должен быть одним из вариантов вопроса');
        }
      }
      return toAssessmentDto(await repository.saveAssessment(courseId, input), true);
    });
  }

  removeAssessment(courseId, actor) {
    return this.repository.withCourseLock(courseId, async (repository) => {
      await this.requireEditable(repository, courseId, actor);
      const assessment = await repository.findAssessment(courseId);
      if (!assessment) throw new AppError(404, 'ASSESSMENT_NOT_FOUND', 'Тест не найден');
      await repository.deleteAssessment(assessment);
    });
  }

  async roster(courseId, actor) {
    await this.requireManager(this.repository, courseId, actor);
    const [lessons, enrollments, assessment] = await Promise.all([
      this.repository.findLessons(courseId), this.repository.findRoster(courseId),
      this.repository.findAssessment(courseId),
    ]);
    const [progress, attempts] = await Promise.all([
      this.repository.findCourseProgress(lessons.map((lesson) => lesson.id)),
      assessment ? this.repository.findCourseAttempts(assessment.id) : [],
    ]);
    // Сводка без N+1 запросов: прогресс и попытки загружаются для курса целиком.
    return enrollments.map((enrollment) => {
      const ownProgress = progress.filter((item) => item.userId === enrollment.userId);
      const ownAttempts = attempts.filter((item) => item.userId === enrollment.userId);
      return {
        id: enrollment.id,
        email: enrollment.user.email,
        fullName: enrollment.user.fullName,
        status: enrollment.status,
        enrolledAt: toIsoDate(enrollment.createdAt),
        completedLessons: ownProgress.length,
        totalLessons: lessons.length,
        attempts: ownAttempts.length,
        bestScore: ownAttempts.length ? Math.max(...ownAttempts.map((item) => item.score)) : null,
        passed: ownAttempts.some((item) => item.passed),
      };
    });
  }
}

module.exports = CurriculumService;
