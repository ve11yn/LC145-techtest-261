import type { AssistantScope, UserRole } from './type';

interface WithRoleScopes {
  role?: UserRole | string;
  assistant_scopes?: AssistantScope[];
}

export function hasExamCoordinatorAccess(user?: WithRoleScopes | null): boolean {
  if (!user || !user.role) {
    return false;
  }
  if (user.role === 'exam_coordinator') {
    return true;
  }
  if (user.role === 'assistant') {
    return (user.assistant_scopes ?? []).includes('exam_coordinator');
  }
  return false;
}
