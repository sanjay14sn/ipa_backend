export interface AdminDashboardStatBucketDto {
  total: number;
  pending: number;
  active: number;
}

export interface AdminDashboardOverviewDto {
  franchises: AdminDashboardStatBucketDto;
  students: AdminDashboardStatBucketDto;
  courseInstructors: AdminDashboardStatBucketDto;
  orders: AdminDashboardStatBucketDto;
  certificates: AdminDashboardStatBucketDto;
}
