export interface College {
  id: string;
  name: string;
  code: string;
  location: string;
  state: string;
  // Preserve the server's institution type even when the current form has no
  // dedicated option for a legacy or externally configured value.
  type: string;
  popularCourses: string[];
  intakeSeats: number;
  active: boolean;
  approval_status?: 'APPROVED' | 'PENDING_APPROVAL' | 'REJECTED' | string;
  rejection_reason?: string;
  activeWorkflowVersionId: string;
  updatedAt: string;
  updatedBy: string;
}

export const COLLEGES: College[] = [
  // 1. Kaveri University — 3 Stage Streamlined Workflow
  {
    id: 'COL-KAVERI',
    name: 'Kaveri University',
    code: 'KAVERI',
    location: 'Bengaluru / Hyderabad',
    state: 'Karnataka',
    type: 'Private University',
    popularCourses: ['B.Tech / Engineering', 'Nursing', 'Paramedical', 'MBA', 'Others'],
    intakeSeats: 1600,
    active: true,
    activeWorkflowVersionId: 'WF-KAV-V1',
    updatedAt: '2026-10-15T10:00:00Z',
    updatedBy: 'Rajesh Varma (Super Admin)',
  },

  // 2. NIAT — 11 Stage Comprehensive Workflow
  {
    id: 'COL-NIAT',
    name: 'National Institute of Advanced Technologies (NIAT)',
    code: 'NIAT',
    location: 'Srikakulam / Visakhapatnam',
    state: 'Andhra Pradesh',
    type: 'Autonomous Engineering',
    popularCourses: ['B.Tech / Engineering', 'Nursing', 'Paramedical', 'MBA', 'Others'],
    intakeSeats: 1200,
    active: true,
    activeWorkflowVersionId: 'WF-NIAT-V1',
    updatedAt: '2026-10-15T11:30:00Z',
    updatedBy: 'Rajesh Varma (Super Admin)',
  },

  // 3. GITAM Deemed to be University
  {
    id: 'COL-GITAM',
    name: 'GITAM Deemed to be University',
    code: 'GITAM-VIZAG',
    location: 'Visakhapatnam & Hyderabad',
    state: 'Andhra Pradesh',
    type: 'Deemed University',
    popularCourses: ['B.Tech / Engineering', 'Nursing', 'Paramedical', 'MBA', 'Others'],
    intakeSeats: 2400,
    active: true,
    activeWorkflowVersionId: 'WF-GITAM-V1',
    updatedAt: '2026-10-14T09:00:00Z',
    updatedBy: 'Rajesh Varma (Super Admin)',
  },

  // 4. K L University (KLEF)
  {
    id: 'COL-KLU',
    name: 'K L Deemed to be University (KLEF)',
    code: 'KLU-VJA',
    location: 'Vaddeswaram, Guntur/Vijayawada',
    state: 'Andhra Pradesh',
    type: 'Deemed University',
    popularCourses: ['B.Tech / Engineering', 'Nursing', 'Paramedical', 'MBA', 'Others'],
    intakeSeats: 3200,
    active: true,
    activeWorkflowVersionId: 'WF-KLU-V1',
    updatedAt: '2026-10-14T11:20:00Z',
    updatedBy: 'Rajesh Varma (Super Admin)',
  },

  // 5. Vignan University
  {
    id: 'COL-VIGNAN',
    name: "Vignan's Foundation for Science, Tech & Research",
    code: 'VFSTR-GNT',
    location: 'Vadlamudi, Guntur',
    state: 'Andhra Pradesh',
    type: 'Deemed University',
    popularCourses: ['B.Tech / Engineering', 'Nursing', 'Paramedical', 'MBA', 'Others'],
    intakeSeats: 1800,
    active: true,
    activeWorkflowVersionId: 'WF-GITAM-V1',
    updatedAt: '2026-10-12T14:00:00Z',
    updatedBy: 'Deepak Rao (Manager)',
  },

  // 6. Anurag University
  {
    id: 'COL-ANURAG',
    name: 'Anurag University',
    code: 'AU-HYD',
    location: 'Venkatapur, Hyderabad',
    state: 'Telangana',
    type: 'Private University',
    popularCourses: ['B.Tech / Engineering', 'Nursing', 'Paramedical', 'MBA', 'Others'],
    intakeSeats: 2100,
    active: true,
    activeWorkflowVersionId: 'WF-ANURAG-V1',
    updatedAt: '2026-10-13T16:15:00Z',
    updatedBy: 'Deepak Rao (Manager)',
  },

  // 7. SRM University AP
  {
    id: 'COL-SRMAP',
    name: 'SRM University - AP',
    code: 'SRM-AMR',
    location: 'Amaravati / Mangalagiri',
    state: 'Andhra Pradesh',
    type: 'Private University',
    popularCourses: ['B.Tech / Engineering', 'Nursing', 'Paramedical', 'MBA', 'Others'],
    intakeSeats: 1500,
    active: true,
    activeWorkflowVersionId: 'WF-SRMAP-V1',
    updatedAt: '2026-10-11T12:00:00Z',
    updatedBy: 'Rajesh Varma (Super Admin)',
  },

  // 8. Mahindra University
  {
    id: 'COL-MAHINDRA',
    name: 'Mahindra University Ecole Centrale',
    code: 'MU-HYD',
    location: 'Bahadurpally, Hyderabad',
    state: 'Telangana',
    type: 'Private University',
    popularCourses: ['B.Tech / Engineering', 'Nursing', 'Paramedical', 'MBA', 'Others'],
    intakeSeats: 1100,
    active: true,
    activeWorkflowVersionId: 'WF-GITAM-V1',
    updatedAt: '2026-10-10T10:00:00Z',
    updatedBy: 'Rajesh Varma (Super Admin)',
  },

  // 9. Amrita Vishwa Vidyapeetham
  {
    id: 'COL-AMRITA',
    name: 'Amrita Vishwa Vidyapeetham',
    code: 'AMRITA-AMR',
    location: 'Amaravati Campus',
    state: 'Andhra Pradesh',
    type: 'Deemed University',
    popularCourses: ['B.Tech / Engineering', 'Nursing', 'Paramedical', 'MBA', 'Others'],
    intakeSeats: 900,
    active: true,
    activeWorkflowVersionId: 'WF-GITAM-V1',
    updatedAt: '2026-10-09T14:30:00Z',
    updatedBy: 'Rajesh Varma (Super Admin)',
  },

  // 10. Chaitanya Deemed to be University
  {
    id: 'COL-CHAITANYA',
    name: 'Chaitanya Deemed to be University',
    code: 'CDU-HYD',
    location: 'Hyderabad / Warangal',
    state: 'Telangana',
    type: 'Deemed University',
    popularCourses: ['B.Tech / Engineering', 'Nursing', 'Paramedical', 'MBA', 'Others'],
    intakeSeats: 1400,
    active: true,
    activeWorkflowVersionId: 'WF-CHAITANYA-V1',
    updatedAt: '2026-10-13T10:00:00Z',
    updatedBy: 'Deepak Rao (Manager)',
  },

  // 11. Malla Reddy University (MRU)
  {
    id: 'COL-MRU',
    name: 'Malla Reddy University (MRU)',
    code: 'MRU-HYD',
    location: 'Maisammaguda, Dulapally, Hyderabad',
    state: 'Telangana',
    type: 'Private University',
    popularCourses: ['B.Tech / Engineering', 'Nursing', 'Paramedical', 'MBA', 'Others'],
    intakeSeats: 2200,
    active: true,
    activeWorkflowVersionId: 'WF-MRU-V1',
    updatedAt: '2026-10-15T10:00:00Z',
    updatedBy: 'Rajesh Varma (Super Admin)',
  },
];
