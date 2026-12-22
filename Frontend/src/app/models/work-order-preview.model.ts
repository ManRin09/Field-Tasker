export interface WorkOrderChecklistItem {
  readonly id: string;
  readonly label: string;
  readonly photoCount: number;
  readonly completed: boolean;
}

export interface WorkOrderSignature {
  readonly clientName: string;
  readonly signedNote: string;
}

export interface WorkOrderPreview {
  readonly documentLabel: string;
  readonly code: string;
  readonly projectLabel: string;
  readonly projectName: string;
  readonly crewLabel: string;
  readonly crewName: string;
  readonly checklistLabel: string;
  readonly checklistItems: readonly WorkOrderChecklistItem[];
  readonly signatureLabel: string;
  readonly signature: WorkOrderSignature;
}
