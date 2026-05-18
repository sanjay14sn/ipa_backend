export type DispatchOrderItemAdminDto = {
  id: number;
  itemType: string;
  studentId: number;
  studentName: string;
  rollNo: string;
  levelId: number | null;
  progressionId: number | null;
  levelCode: string | null;
  levelName: string | null;
  marksDisplay: string | null;
  instructorName: string | null;
  instructorCode: string | null;
};
