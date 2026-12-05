/**
 * Порт транзакции прикладного слоя. work получает контекст специализированных
 * репозиториев (course, enrollment, lesson, progress, assessment, attempt,
 * certificate, user, refreshToken, webinar), возвращающих обычные записи и Date.
 * Успех фиксирует ВСЕ изменения, исключение откатывает ВСЕ изменения.
 * ORM-транзакция и блокировки остаются внутри реализации инфраструктуры.
 */
class CourseUnitOfWork {
  async withCourseLock(_courseId, _work) {
    throw new Error('CourseUnitOfWork.withCourseLock must be implemented');
  }
}

module.exports = CourseUnitOfWork;
