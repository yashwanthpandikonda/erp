export function getChangedCourse(current: string, revised: string): { courseOfInterest: string } | null {
  const value = revised.trim();
  return value && value !== current.trim() ? { courseOfInterest: value } : null;
}
