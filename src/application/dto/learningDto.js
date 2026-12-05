const { toIsoDate } = require('./dateDto');

function toCertificateDto(value) {
  if (!value) return null;
  return {
    id: value.id,
    number: value.number,
    issuedAt: toIsoDate(value.issuedAt),
    courseId: value.courseId,
    courseTitle: value.courseTitleSnapshot || value.course?.title,
    studentName: value.studentName || null,
    durationHours: value.durationHoursSnapshot ?? value.course?.durationHours,
  };
}

function toWebinarDto(value) {
  return {
    id: value.id,
    title: value.title,
    courseId: value.courseId,
    courseTitle: value.course?.title,
    scheduledAt: toIsoDate(value.scheduledAt),
    durationMinutes: value.durationMinutes,
    meetingUrl: value.meetingUrl,
  };
}

module.exports = { toCertificateDto, toWebinarDto };
