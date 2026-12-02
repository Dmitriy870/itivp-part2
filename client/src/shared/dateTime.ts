const date = new Intl.DateTimeFormat('ru-RU');
const dateTime = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
const certificateDate = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});

export const formatDate = (value: string) => date.format(new Date(value));
export const formatDateTime = (value: string) => dateTime.format(new Date(value));
// В реестре и PDF сертификата показываем одну и ту же календарную дату UTC.
export const formatCertificateDate = (value: string) => certificateDate.format(new Date(value));
