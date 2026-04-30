export interface IReceivableDraftTemplateReadFacade {
  getApprovalReadiness(input: {
    sourceDraftId: string;
    franchiseeId: number;
    franchiseFeePrincipal: number;
  }): Promise<{
    ready: boolean;
    templateId: number | null;
  }>;
}

