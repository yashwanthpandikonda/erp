import { WorkflowVersion, WorkflowStage } from '../types/workflow';

/**
 * Standard 3-stage admissions workflow template
 * Exactly matches the enterprise standard:
 * 1. Application Creation and Application Fee (APPLICATION, Sequence 1, Mandatory: Yes)
 * 2. Seat Reservation Amount (INITIAL_ADMISSION, Sequence 2, Mandatory: Yes)
 * 3. Final Amount (FINAL_ENROLLMENT, Sequence 3, Mandatory: Yes)
 */
export function makeStandard3Stages(prefix: string): WorkflowStage[] {
  return [
    {
      id: `STG-${prefix}-01`,
      name: 'Application Creation and Application Fee',
      description: 'Submission of candidate credentials and application processing payment.',
      order: 1,
      isRequired: true,
      canSkip: false,
      active: true,
      stageType: 'APPLICATION',
      completionRequirements: 'Completed online application form and payment receipt.',
    },
    {
      id: `STG-${prefix}-02`,
      name: 'Seat Reservation Amount',
      description: 'Advance seat booking deposit to lock preferred engineering/management stream.',
      order: 2,
      isRequired: true,
      canSkip: false,
      active: true,
      stageType: 'INITIAL_ADMISSION',
      completionRequirements: 'Seat reservation fee transaction ID and provisional offer receipt.',
    },
    {
      id: `STG-${prefix}-03`,
      name: 'Final Amount',
      description: 'Clearance of remaining semester/annual tuition fee and formal enrollment confirmation.',
      order: 3,
      isRequired: true,
      canSkip: false,
      active: true,
      stageType: 'FINAL_ENROLLMENT',
      completionRequirements: 'Full fee clearance voucher and institutional admission number.',
    },
  ];
}

/**
 * System-Wide Global Default Admission Workflow Template (WF-DEFAULT-V1)
 */
export const DEFAULT_WORKFLOW_TEMPLATE: Omit<WorkflowVersion, 'collegeId'> = {
  id: 'WF-DEFAULT-V1',
  versionNumber: 1,
  title: 'Default Admission Workflow',
  isActive: true,
  createdAt: '2026-08-01T10:00:00Z',
  createdBy: 'System (Super Admin)',
  stages: makeStandard3Stages('DEF'),
};

export function createDefaultWorkflowForCollege(
  collegeId: string,
  collegeName: string,
  collegeCode: string
): WorkflowVersion {
  const prefix = (collegeCode || collegeId.replace('COL-', '')).toUpperCase().replace(/[^A-Z0-9]/g, '');
  return {
    id: `WF-${prefix}-V1`,
    collegeId,
    versionNumber: 1,
    title: `${collegeName} Direct Admission Workflow (3 Stages)`,
    isActive: true,
    createdAt: new Date().toISOString(),
    createdBy: 'System (Super Admin)',
    stages: makeStandard3Stages(prefix),
  };
}

export const INITIAL_WORKFLOWS: WorkflowVersion[] = [
  // 1. Kaveri University
  {
    id: 'WF-KAV-V1',
    collegeId: 'COL-KAVERI',
    versionNumber: 1,
    title: 'Kaveri Direct Streamlined Admission Workflow (3 Stages)',
    isActive: true,
    createdAt: '2026-09-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    activatedAt: '2026-09-01T10:00:00Z',
    activatedBy: 'Rajesh Varma (Super Admin)',
    changeNotes: 'Initial 3-stage streamlined workflow configuration.',
    stages: makeStandard3Stages('KAV'),
  },

  // 2. NIAT
  {
    id: 'WF-NIAT-V1',
    collegeId: 'COL-NIAT',
    versionNumber: 1,
    title: 'NIAT Direct Admission Workflow (3 Stages)',
    isActive: true,
    createdAt: '2026-08-15T09:30:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    activatedAt: '2026-08-15T09:30:00Z',
    activatedBy: 'Rajesh Varma (Super Admin)',
    changeNotes: 'Standard 3-stage streamlined admission progression.',
    stages: makeStandard3Stages('NIAT'),
  },

  // 3. GITAM Deemed to be University
  {
    id: 'WF-GITAM-V1',
    collegeId: 'COL-GITAM',
    versionNumber: 1,
    title: 'GITAM Admission Workflow (3 Stages)',
    isActive: true,
    createdAt: '2026-08-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    stages: makeStandard3Stages('GITAM'),
  },

  // 4. KL University (KLEF)
  {
    id: 'WF-KLU-V1',
    collegeId: 'COL-KLU',
    versionNumber: 1,
    title: 'KLU Admission Workflow (3 Stages)',
    isActive: true,
    createdAt: '2026-08-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    stages: makeStandard3Stages('KLU'),
  },

  // 5. Anurag University
  {
    id: 'WF-ANURAG-V1',
    collegeId: 'COL-ANURAG',
    versionNumber: 1,
    title: 'Anurag University Admission Workflow (3 Stages)',
    isActive: true,
    createdAt: '2026-08-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    stages: makeStandard3Stages('ANURAG'),
  },

  // 6. SRM University AP
  {
    id: 'WF-SRMAP-V1',
    collegeId: 'COL-SRMAP',
    versionNumber: 1,
    title: 'SRM University AP Admission Workflow (3 Stages)',
    isActive: true,
    createdAt: '2026-08-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    stages: makeStandard3Stages('SRM'),
  },

  // 7. Chaitanya University
  {
    id: 'WF-CHAITANYA-V1',
    collegeId: 'COL-CHAITANYA',
    versionNumber: 1,
    title: 'Chaitanya University Fast-Track Workflow (3 Stages)',
    isActive: true,
    createdAt: '2026-08-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    stages: makeStandard3Stages('CDU'),
  },

  // 8. Malla Reddy University (MRU)
  {
    id: 'WF-MRU-V1',
    collegeId: 'COL-MRU',
    versionNumber: 1,
    title: 'Malla Reddy University (MRU) Admission Workflow (3 Stages)',
    isActive: true,
    createdAt: '2026-08-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    stages: makeStandard3Stages('MRU'),
  },

  // 9. Vignan University
  {
    id: 'WF-VIGNAN-V1',
    collegeId: 'COL-VIGNAN',
    versionNumber: 1,
    title: 'Vignan University Admission Workflow (3 Stages)',
    isActive: true,
    createdAt: '2026-08-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    stages: makeStandard3Stages('VIGNAN'),
  },

  // 10. Mahindra University
  {
    id: 'WF-MAHINDRA-V1',
    collegeId: 'COL-MAHINDRA',
    versionNumber: 1,
    title: 'Mahindra University Admission Workflow (3 Stages)',
    isActive: true,
    createdAt: '2026-08-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    stages: makeStandard3Stages('MU'),
  },

  // 11. Amrita University
  {
    id: 'WF-AMRITA-V1',
    collegeId: 'COL-AMRITA',
    versionNumber: 1,
    title: 'Amrita Vishwa Vidyapeetham Admission Workflow (3 Stages)',
    isActive: true,
    createdAt: '2026-08-01T10:00:00Z',
    createdBy: 'Rajesh Varma (Super Admin)',
    stages: makeStandard3Stages('AMRITA'),
  },
];
