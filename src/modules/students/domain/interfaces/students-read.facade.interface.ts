export interface StudentView {
  id: number;
  franchiseId: string;
  programId: number;
  levelId: number;
  name: string;
  rollNo: string;
  email: string | null;
  isActive: boolean;
}

export interface IStudentsReadFacade {
  findById(id: number): Promise<StudentView | null>;
  findByIdForFranchise(
    id: number,
    franchiseId: string,
  ): Promise<StudentView | null>;
  findManyByIdForFranchise(
    ids: number[],
    franchiseId: string,
  ): Promise<StudentView[]>;
  listByProgramAndLevel(
    franchiseId: string,
    programId: number,
    levelId: number,
  ): Promise<StudentView[]>;
}
