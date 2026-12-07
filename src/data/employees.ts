import { Employee } from '../types/team';

export const INITIAL_EMPLOYEES: Employee[] = import.meta.env.DEV ? [
  // 1. Super Admin / Founder
  {
    id: 'USR-SA-01',
    name: 'QA Person 066',
    phone: '7009100026',
    email: 'qa-contact-060@example.invalid',
    role: 'SUPER_ADMIN',
    branchId: 'HYD',
    branchName: 'All Branches (Enterprise HQ)',
    designation: 'Founder & Super Admin',
    active: true,
    joinedDate: '2023-01-15',
    activeApplicationsCount: 45,
    totalConversions: 92,
  },

  // 2. Branch Admins (Hyderabad: Priya & Madan)
  {
    id: 'USR-BA-PRIYA',
    name: 'QA Person 062',
    phone: '7009100027',
    email: 'qa-contact-058@example.invalid',
    role: 'BRANCH_ADMIN',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    designation: 'Branch Administrator - Hyderabad (Priya Scope)',
    active: true,
    joinedDate: '2023-04-10',
    activeApplicationsCount: 140,
    totalConversions: 84,
  },
  {
    id: 'USR-BA-MADAN',
    name: 'QA Person 038',
    phone: '7009100028',
    email: 'qa-contact-038@example.invalid',
    role: 'BRANCH_ADMIN',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    designation: 'Branch Administrator - Hyderabad (Madan Scope)',
    active: true,
    joinedDate: '2023-05-15',
    activeApplicationsCount: 55,
    totalConversions: 32,
  },

  // 3. Branch Admins (Vijayawada: Phani & Akhil)
  {
    id: 'USR-BA-PHANI',
    name: 'QA Person 056',
    phone: '7009100029',
    email: 'qa-contact-052@example.invalid',
    role: 'BRANCH_ADMIN',
    branchId: 'BZA',
    branchName: 'Vijayawada Branch',
    designation: 'Branch Administrator - Vijayawada (Core Scope)',
    active: true,
    joinedDate: '2023-06-01',
    activeApplicationsCount: 95,
    totalConversions: 58,
  },
  {
    id: 'USR-BA-AKHIL',
    name: 'QA Person 001',
    phone: '7009100030',
    email: 'qa-contact-001@example.invalid',
    role: 'BRANCH_ADMIN',
    branchId: 'BZA',
    branchName: 'Vijayawada Branch',
    designation: 'Branch Administrator - Vijayawada (Outreach Scope)',
    active: true,
    joinedDate: '2023-06-15',
    activeApplicationsCount: 65,
    totalConversions: 38,
  },

  // 4. Branch Admin Tirupati (Sai)
  {
    id: 'USR-BA-SAI',
    name: 'QA Person 079',
    phone: '7009100031',
    email: 'qa-contact-069@example.invalid',
    role: 'BRANCH_ADMIN',
    branchId: 'TPT',
    branchName: 'Tirupati Branch',
    designation: 'Branch Administrator - Tirupati',
    active: true,
    joinedDate: '2023-07-01',
    activeApplicationsCount: 45,
    totalConversions: 25,
  },

  // 5. Branch Admin Kakinada (Rajeev)
  {
    id: 'USR-BA-RAJEEV',
    name: 'QA Person 067',
    phone: '7009100032',
    email: 'qa-contact-061@example.invalid',
    role: 'BRANCH_ADMIN',
    branchId: 'KKD',
    branchName: 'Kakinada Branch',
    designation: 'Branch Administrator - Kakinada',
    active: true,
    joinedDate: '2023-07-15',
    activeApplicationsCount: 40,
    totalConversions: 22,
  },

  // 6. Managers
  {
    id: 'USR-MGR-MADHU',
    name: 'QA Person 039',
    phone: '7009100033',
    email: 'qa-contact-039@example.invalid',
    role: 'MANAGER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    branchAdminId: 'USR-BA-PRIYA',
    branchAdminName: 'QA Person 062',
    teamId: 'TEAM-HYD-NIAT',
    teamName: 'HYD NIAT Admissions Team',
    designation: 'Senior Admissions Manager',
    active: true,
    joinedDate: '2023-08-15',
    activeApplicationsCount: 120,
    totalConversions: 78,
  },
  {
    id: 'USR-MGR-SURESH',
    name: 'QA Person 095',
    phone: '7009100034',
    email: 'qa-contact-082@example.invalid',
    role: 'MANAGER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    branchAdminId: 'USR-BA-MADAN',
    branchAdminName: 'QA Person 038',
    teamId: 'TEAM-HYD-MADAN-01',
    teamName: 'HYD Madan Special Admissions Team',
    designation: 'Admissions Manager - Madan Scope',
    active: true,
    joinedDate: '2023-08-20',
    activeApplicationsCount: 48,
    totalConversions: 28,
  },
  {
    id: 'USR-MGR-BZA',
    name: 'QA Person 041',
    phone: '7009100035',
    email: 'qa-contact-041@example.invalid',
    role: 'MANAGER',
    branchId: 'BZA',
    branchName: 'Vijayawada Branch',
    teamId: 'TEAM-BZA-01',
    teamName: 'BZA Core Team',
    designation: 'Admissions Manager - Vijayawada',
    active: true,
    joinedDate: '2023-09-01',
    activeApplicationsCount: 75,
    totalConversions: 42,
  },

  // 7. Team Leaders under Madhu: Anusha, Prathushya, Shiva, Pavan, Venkat
  {
    id: 'USR-TL-ANUSHA',
    name: 'QA Person 007',
    phone: '7009100037',
    email: 'qa-contact-008@example.invalid',
    role: 'TEAM_LEADER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-NIAT',
    teamName: 'HYD NIAT Admissions Team',
    managerId: 'USR-MGR-MADHU',
    managerName: 'QA Person 039',
    collegeId: 'COL-NIAT',
    collegeName: 'National Institute of Advanced Technologies (NIAT)',
    designation: 'Team Leader - NIAT Admissions',
    active: true,
    joinedDate: '2023-10-15',
    activeApplicationsCount: 38,
    totalConversions: 24,
  },
  {
    id: 'USR-TL-PRATHUSHYA',
    name: 'QA Person 059',
    phone: '7009100038',
    email: 'qa-contact-055@example.invalid',
    role: 'TEAM_LEADER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-GITAM',
    teamName: 'HYD GITAM Outreach Team',
    managerId: 'USR-MGR-MADHU',
    managerName: 'QA Person 039',
    collegeId: 'COL-GITAM',
    collegeName: 'GITAM Deemed to be University',
    designation: 'Team Leader - GITAM Outreach',
    active: true,
    joinedDate: '2023-10-20',
    activeApplicationsCount: 42,
    totalConversions: 28,
  },
  {
    id: 'USR-TL-SHIVA',
    name: 'QA Person 088',
    phone: '7009100039',
    email: 'qa-contact-074@example.invalid',
    role: 'TEAM_LEADER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-MRU',
    teamName: 'HYD MRU Admissions Team',
    managerId: 'USR-MGR-MADHU',
    managerName: 'QA Person 039',
    collegeId: 'COL-MRU',
    collegeName: 'Malla Reddy University (MRU)',
    designation: 'Team Leader - MRU Admissions',
    active: true,
    joinedDate: '2023-11-01',
    activeApplicationsCount: 30,
    totalConversions: 18,
  },
  {
    id: 'USR-TL-PAVAN',
    name: 'QA Person 054',
    phone: '7009100040',
    email: 'qa-contact-051@example.invalid',
    role: 'TEAM_LEADER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-SRM',
    teamName: 'HYD SRM Direct Team',
    managerId: 'USR-MGR-MADHU',
    managerName: 'QA Person 039',
    collegeId: 'COL-SRM-AP',
    collegeName: 'SRM University AP',
    designation: 'Team Leader - SRM Direct',
    active: true,
    joinedDate: '2023-11-10',
    activeApplicationsCount: 32,
    totalConversions: 20,
  },
  {
    id: 'USR-TL-VENKAT',
    name: 'QA Person 107',
    phone: '7009100041',
    email: 'qa-contact-092@example.invalid',
    role: 'TEAM_LEADER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-VIT',
    teamName: 'HYD VIT Admissions Team',
    managerId: 'USR-MGR-MADHU',
    managerName: 'QA Person 039',
    collegeId: 'COL-KAVERI',
    collegeName: 'Kaveri University (VIT Partner)',
    designation: 'Team Leader - VIT Admissions',
    active: true,
    joinedDate: '2023-11-15',
    activeApplicationsCount: 26,
    totalConversions: 16,
  },

  // 8. Team Leader under Suresh / Madan
  {
    id: 'USR-TL-KIRAN',
    name: 'QA Person 033',
    phone: '7009100042',
    email: 'qa-contact-036@example.invalid',
    role: 'TEAM_LEADER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-MADAN-01',
    teamName: 'HYD Madan Special Admissions Team',
    managerId: 'USR-MGR-SURESH',
    managerName: 'QA Person 095',
    collegeId: 'COL-KL',
    collegeName: 'K L Deemed to be University',
    designation: 'Team Leader - KL Admissions',
    active: true,
    joinedDate: '2023-12-01',
    activeApplicationsCount: 35,
    totalConversions: 20,
  },

  // 9. Callers under Anusha (NIAT - 5 callers)
  {
    id: 'USR-CALLER-01',
    name: 'QA Person 006',
    phone: '7009100043',
    email: 'qa-contact-005@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-NIAT',
    teamName: 'HYD NIAT Admissions Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-ANUSHA',
    designation: 'Senior Telecaller & Counsellor',
    active: true,
    joinedDate: '2024-01-10',
    activeApplicationsCount: 28,
    totalConversions: 18,
  },
  {
    id: 'USR-CALLER-02',
    name: 'QA Person 091',
    phone: '7009100064',
    email: 'qa-contact-075@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-NIAT',
    teamName: 'HYD NIAT Admissions Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-ANUSHA',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-02-01',
    activeApplicationsCount: 22,
    totalConversions: 14,
  },
  {
    id: 'USR-CALLER-03',
    name: 'QA Person 065',
    phone: '7009100065',
    email: 'qa-contact-059@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-NIAT',
    teamName: 'HYD NIAT Admissions Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-ANUSHA',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-02-10',
    activeApplicationsCount: 19,
    totalConversions: 11,
  },
  {
    id: 'USR-CALLER-04',
    name: 'QA Person 100',
    phone: '7009100066',
    email: 'qa-contact-083@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-NIAT',
    teamName: 'HYD NIAT Admissions Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-ANUSHA',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-02-15',
    activeApplicationsCount: 18,
    totalConversions: 10,
  },
  {
    id: 'USR-CALLER-05',
    name: 'QA Person 042',
    phone: '7009100067',
    email: 'qa-contact-042@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-NIAT',
    teamName: 'HYD NIAT Admissions Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-ANUSHA',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-02-20',
    activeApplicationsCount: 16,
    totalConversions: 8,
  },

  // 10. Callers under Prathushya (GITAM - 5 callers)
  {
    id: 'USR-CALLER-06',
    name: 'QA Person 078',
    phone: '7009100068',
    email: 'qa-contact-067@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-GITAM',
    teamName: 'HYD GITAM Outreach Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-PRATHUSHYA',
    designation: 'Senior Telecaller',
    active: true,
    joinedDate: '2024-02-05',
    activeApplicationsCount: 25,
    totalConversions: 15,
  },
  {
    id: 'USR-CALLER-07',
    name: 'QA Person 057',
    phone: '7009100069',
    email: 'qa-contact-053@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-GITAM',
    teamName: 'HYD GITAM Outreach Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-PRATHUSHYA',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-02-12',
    activeApplicationsCount: 20,
    totalConversions: 12,
  },
  {
    id: 'USR-CALLER-08',
    name: 'QA Person 093',
    phone: '7009100070',
    email: 'qa-contact-077@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-GITAM',
    teamName: 'HYD GITAM Outreach Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-PRATHUSHYA',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-02-18',
    activeApplicationsCount: 18,
    totalConversions: 9,
  },
  {
    id: 'USR-CALLER-09',
    name: 'QA Person 106',
    phone: '7009100071',
    email: 'qa-contact-091@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-GITAM',
    teamName: 'HYD GITAM Outreach Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-PRATHUSHYA',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-02-22',
    activeApplicationsCount: 15,
    totalConversions: 7,
  },
  {
    id: 'USR-CALLER-10',
    name: 'QA Person 045',
    phone: '7009100072',
    email: 'qa-contact-044@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-GITAM',
    teamName: 'HYD GITAM Outreach Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-PRATHUSHYA',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-02-25',
    activeApplicationsCount: 14,
    totalConversions: 6,
  },

  // 11. Callers under Shiva (MRU - 5 callers)
  {
    id: 'USR-CALLER-11',
    name: 'QA Person 082',
    phone: '7009100044',
    email: 'qa-contact-070@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-MRU',
    teamName: 'HYD MRU Admissions Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-SHIVA',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-03-01',
    activeApplicationsCount: 16,
    totalConversions: 8,
  },
  {
    id: 'USR-CALLER-12',
    name: 'QA Person 027',
    phone: '7009100045',
    email: 'qa-contact-028@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-MRU',
    teamName: 'HYD MRU Admissions Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-SHIVA',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-03-05',
    activeApplicationsCount: 14,
    totalConversions: 7,
  },
  {
    id: 'USR-CALLER-13',
    name: 'QA Person 018',
    phone: '7009100046',
    email: 'qa-contact-022@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-MRU',
    teamName: 'HYD MRU Admissions Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-SHIVA',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-03-08',
    activeApplicationsCount: 12,
    totalConversions: 6,
  },
  {
    id: 'USR-CALLER-14',
    name: 'QA Person 053',
    phone: '7009100047',
    email: 'qa-contact-049@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-MRU',
    teamName: 'HYD MRU Admissions Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-SHIVA',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-03-12',
    activeApplicationsCount: 11,
    totalConversions: 5,
  },
  {
    id: 'USR-CALLER-15',
    name: 'QA Person 009',
    phone: '7009100048',
    email: 'qa-contact-010@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-MRU',
    teamName: 'HYD MRU Admissions Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-SHIVA',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-03-15',
    activeApplicationsCount: 10,
    totalConversions: 4,
  },

  // 12. Callers under Pavan (SRM - 5 callers)
  {
    id: 'USR-CALLER-16',
    name: 'QA Person 114',
    phone: '7009100049',
    email: 'qa-contact-095@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-SRM',
    teamName: 'HYD SRM Direct Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-PAVAN',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-03-01',
    activeApplicationsCount: 18,
    totalConversions: 9,
  },
  {
    id: 'USR-CALLER-17',
    name: 'QA Person 083',
    phone: '7009100050',
    email: 'qa-contact-071@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-SRM',
    teamName: 'HYD SRM Direct Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-PAVAN',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-03-05',
    activeApplicationsCount: 15,
    totalConversions: 7,
  },
  {
    id: 'USR-CALLER-18',
    name: 'QA Person 068',
    phone: '7009100051',
    email: 'qa-contact-062@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-SRM',
    teamName: 'HYD SRM Direct Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-PAVAN',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-03-10',
    activeApplicationsCount: 12,
    totalConversions: 6,
  },
  {
    id: 'USR-CALLER-19',
    name: 'QA Person 011',
    phone: '7009100052',
    email: 'qa-contact-013@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-SRM',
    teamName: 'HYD SRM Direct Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-PAVAN',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-03-12',
    activeApplicationsCount: 11,
    totalConversions: 5,
  },
  {
    id: 'USR-CALLER-20',
    name: 'QA Person 102',
    phone: '7009100053',
    email: 'qa-contact-085@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-SRM',
    teamName: 'HYD SRM Direct Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-PAVAN',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-03-15',
    activeApplicationsCount: 10,
    totalConversions: 4,
  },

  // 13. Callers under Venkat (VIT - 5 callers)
  {
    id: 'USR-CALLER-21',
    name: 'QA Person 031',
    phone: '7009100054',
    email: 'qa-contact-032@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-VIT',
    teamName: 'HYD VIT Admissions Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-VENKAT',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-03-01',
    activeApplicationsCount: 14,
    totalConversions: 7,
  },
  {
    id: 'USR-CALLER-22',
    name: 'QA Person 003',
    phone: '7009100055',
    email: 'qa-contact-004@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-VIT',
    teamName: 'HYD VIT Admissions Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-VENKAT',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-03-05',
    activeApplicationsCount: 12,
    totalConversions: 6,
  },
  {
    id: 'USR-CALLER-23',
    name: 'QA Person 061',
    phone: '7009100056',
    email: 'qa-contact-057@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-VIT',
    teamName: 'HYD VIT Admissions Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-VENKAT',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-03-08',
    activeApplicationsCount: 11,
    totalConversions: 5,
  },
  {
    id: 'USR-CALLER-24',
    name: 'QA Person 094',
    phone: '7009100057',
    email: 'qa-contact-078@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-VIT',
    teamName: 'HYD VIT Admissions Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-VENKAT',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-03-12',
    activeApplicationsCount: 10,
    totalConversions: 4,
  },
  {
    id: 'USR-CALLER-25',
    name: 'QA Person 040',
    phone: '7009100058',
    email: 'qa-contact-040@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-VIT',
    teamName: 'HYD VIT Admissions Team',
    managerId: 'USR-MGR-MADHU',
    tlId: 'USR-TL-VENKAT',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-03-15',
    activeApplicationsCount: 9,
    totalConversions: 3,
  },

  // 14. Callers under Madan's Team (Kiran / Suresh)
  {
    id: 'USR-CALLER-26',
    name: 'QA Person 050',
    phone: '7009100059',
    email: 'qa-contact-047@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-MADAN-01',
    teamName: 'HYD Madan Special Admissions Team',
    managerId: 'USR-MGR-SURESH',
    tlId: 'USR-TL-KIRAN',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-03-01',
    activeApplicationsCount: 15,
    totalConversions: 8,
  },
  {
    id: 'USR-CALLER-27',
    name: 'QA Person 015',
    phone: '7009100060',
    email: 'qa-contact-019@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-MADAN-01',
    teamName: 'HYD Madan Special Admissions Team',
    managerId: 'USR-MGR-SURESH',
    tlId: 'USR-TL-KIRAN',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-03-05',
    activeApplicationsCount: 13,
    totalConversions: 7,
  },
  {
    id: 'USR-CALLER-28',
    name: 'QA Person 097',
    phone: '7009100061',
    email: 'qa-contact-080@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-MADAN-01',
    teamName: 'HYD Madan Special Admissions Team',
    managerId: 'USR-MGR-SURESH',
    tlId: 'USR-TL-KIRAN',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-03-10',
    activeApplicationsCount: 12,
    totalConversions: 6,
  },
  {
    id: 'USR-CALLER-29',
    name: 'QA Person 036',
    phone: '7009100062',
    email: 'qa-contact-037@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-MADAN-01',
    teamName: 'HYD Madan Special Admissions Team',
    managerId: 'USR-MGR-SURESH',
    tlId: 'USR-TL-KIRAN',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-03-15',
    activeApplicationsCount: 10,
    totalConversions: 5,
  },
  {
    id: 'USR-CALLER-30',
    name: 'QA Person 024',
    phone: '7009100063',
    email: 'qa-contact-025@example.invalid',
    role: 'CALLER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    teamId: 'TEAM-HYD-MADAN-01',
    teamName: 'HYD Madan Special Admissions Team',
    managerId: 'USR-MGR-SURESH',
    tlId: 'USR-TL-KIRAN',
    designation: 'Telecaller',
    active: true,
    joinedDate: '2024-03-20',
    activeApplicationsCount: 8,
    totalConversions: 4,
  },

  // 15. Other Branches (Vijayawada, Kakinada, Tirupati)
  {
    id: 'USR-CALLER-BZA',
    name: 'QA Person 076',
    phone: '7009100073',
    email: 'qa-contact-065@example.invalid',
    role: 'CALLER',
    branchId: 'BZA',
    branchName: 'Vijayawada Branch',
    teamId: 'TEAM-BZA-01',
    teamName: 'BZA Core Admissions Team',
    managerId: 'USR-MGR-BZA',
    tlId: 'USR-MGR-BZA',
    designation: 'Telecaller - Vijayawada',
    active: true,
    joinedDate: '2024-02-15',
    activeApplicationsCount: 41,
    totalConversions: 22,
  },
  {
    id: 'USR-CALLER-KKD',
    name: 'QA Person 010',
    phone: '7009100076',
    email: 'qa-contact-012@example.invalid',
    role: 'CALLER',
    branchId: 'KKD',
    branchName: 'Kakinada Branch',
    teamId: 'TEAM-KKD-01',
    teamName: 'KKD Coast Admissions Team',
    managerId: 'USR-SA-01',
    designation: 'Telecaller - Kakinada',
    active: true,
    joinedDate: '2024-03-01',
    activeApplicationsCount: 29,
    totalConversions: 15,
  },
  {
    id: 'USR-CALLER-TPT',
    name: 'QA Person 110',
    phone: '7009100077',
    email: 'qa-contact-093@example.invalid',
    role: 'CALLER',
    branchId: 'TPT',
    branchName: 'Tirupati Branch',
    teamId: 'TEAM-TPT-01',
    teamName: 'TPT Rayalaseema Admissions Team',
    managerId: 'USR-SA-01',
    designation: 'Telecaller - Tirupati',
    active: true,
    joinedDate: '2024-03-15',
    activeApplicationsCount: 24,
    totalConversions: 12,
  },
] : [];