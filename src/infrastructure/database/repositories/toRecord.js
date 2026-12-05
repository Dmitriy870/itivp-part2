// ORM-объекты не пересекают границу инфраструктуры. Даты и вложенные JSON сохраняются,
// но результат не связан с экземпляром модели и его change tracking.
function toRecord(model) {
  if (model === null || model === undefined) return model;
  return structuredClone(model.get({ plain: true }));
}

function toRecords(models) {
  return models.map(toRecord);
}

module.exports = { toRecord, toRecords };
