export function assertInstructorCode(code: string): void {
  if (!code?.trim()) throw new Error('instructorCode required');
}
