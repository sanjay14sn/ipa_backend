export { Student } from './student.model';
export { StudentLevelProgression } from './student-level-progression.model';

export const studentsModels = [
  require('./student.model').Student,
  require('./student-level-progression.model').StudentLevelProgression,
];
