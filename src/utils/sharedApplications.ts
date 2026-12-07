const applicationReaders = new Set([
  'SUPER_ADMIN',
  'BRANCH_ADMIN',
  'MANAGER',
  'ASSISTANT_MANAGER',
  'TEAM_LEADER',
  'CALLER',
]);

export async function loadSharedApplications<T>(
  role: string | undefined,
  listApplications: () => Promise<T[]>,
): Promise<T[]> {
  return role && applicationReaders.has(role) ? listApplications() : [];
}
