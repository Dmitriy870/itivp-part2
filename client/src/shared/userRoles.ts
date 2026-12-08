import type { User } from '../api';

export const roleLabels = {
  user: 'Слушатель',
  moderator: 'Преподаватель',
  admin: 'Администратор',
} satisfies Record<User['role'], string>;

export const userRoles = Object.keys(roleLabels) as Array<User['role']>;
