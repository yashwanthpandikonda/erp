import { User } from '../types/auth';

export const DEMO_USERS: User[] = import.meta.env.DEV ? [
  // 1. Super Admin / Founder (Company-Wide)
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
    createdAt: '2024-01-10T09:00:00Z',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=120&q=80',
  },

  // 2. Hyderabad Branch Admins (Priya & Madan - Part 2.2 Peer Admin Scopes)
  {
    id: 'USR-BA-PRIYA',
    name: 'QA Person 062',
    phone: '7009100027',
    email: 'qa-contact-058@example.invalid',
    role: 'BRANCH_ADMIN',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    authorizedTeamIds: ['TEAM-HYD-NIAT', 'TEAM-HYD-GITAM', 'TEAM-HYD-MRU', 'TEAM-HYD-SRM', 'TEAM-HYD-VIT'],
    designation: 'Branch Administrator - Hyderabad (Priya Team Scope)',
    active: true,
    createdAt: '2024-02-01T09:00:00Z',
    avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=120&q=80',
  },
  {
    id: 'USR-BA-MADAN',
    name: 'QA Person 038',
    phone: '7009100028',
    email: 'qa-contact-038@example.invalid',
    role: 'BRANCH_ADMIN',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    authorizedTeamIds: ['TEAM-HYD-MADAN-01'],
    designation: 'Branch Administrator - Hyderabad (Madan Team Scope)',
    active: true,
    createdAt: '2024-02-05T09:00:00Z',
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=120&q=80',
  },

  // 3. Vijayawada Branch Admins (Phani & Akhil)
  {
    id: 'USR-BA-PHANI',
    name: 'QA Person 056',
    phone: '7009100029',
    email: 'qa-contact-052@example.invalid',
    role: 'BRANCH_ADMIN',
    branchId: 'BZA',
    branchName: 'Vijayawada Branch',
    authorizedTeamIds: ['TEAM-BZA-01'],
    designation: 'Branch Administrator - Vijayawada (Core Scope)',
    active: true,
    createdAt: '2024-02-15T09:00:00Z',
    avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=120&q=80',
  },
  {
    id: 'USR-BA-AKHIL',
    name: 'QA Person 001',
    phone: '7009100030',
    email: 'qa-contact-001@example.invalid',
    role: 'BRANCH_ADMIN',
    branchId: 'BZA',
    branchName: 'Vijayawada Branch',
    authorizedTeamIds: ['TEAM-BZA-02'],
    designation: 'Branch Administrator - Vijayawada (Outreach Scope)',
    active: true,
    createdAt: '2024-02-20T09:00:00Z',
    avatar: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&w=120&q=80',
  },

  // 4. Tirupati Branch Admin (Sai)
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
    createdAt: '2024-02-25T09:00:00Z',
    avatar: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=120&q=80',
  },

  // 5. Kakinada Branch Admin (Rajeev)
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
    createdAt: '2024-03-01T09:00:00Z',
    avatar: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=120&q=80',
  },

  // 6. Hyderabad Manager: Madhu (Managing 5 TL teams under Priya)
  {
    id: 'USR-MGR-MADHU',
    name: 'QA Person 039',
    phone: '7009100033',
    email: 'qa-contact-039@example.invalid',
    role: 'MANAGER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    branchAdminId: 'USR-BA-PRIYA',
    teamId: 'TEAM-HYD-NIAT',
    teamName: 'HYD NIAT Admissions Team',
    authorizedTeamIds: ['TEAM-HYD-NIAT', 'TEAM-HYD-GITAM', 'TEAM-HYD-MRU', 'TEAM-HYD-SRM', 'TEAM-HYD-VIT'],
    designation: 'Senior Admissions Manager',
    active: true,
    createdAt: '2024-03-01T09:00:00Z',
    avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=120&q=80',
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
    designation: 'Team Leader - NIAT Admissions',
    active: true,
    createdAt: '2024-03-15T09:00:00Z',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=120&q=80',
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
    designation: 'Team Leader - GITAM Outreach',
    active: true,
    createdAt: '2024-03-16T09:00:00Z',
    avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=120&q=80',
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
    designation: 'Team Leader - MRU Admissions',
    active: true,
    createdAt: '2024-03-17T09:00:00Z',
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=120&q=80',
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
    designation: 'Team Leader - SRM Direct',
    active: true,
    createdAt: '2024-03-18T09:00:00Z',
    avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=120&q=80',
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
    designation: 'Team Leader - VIT Admissions',
    active: true,
    createdAt: '2024-03-19T09:00:00Z',
    avatar: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&w=120&q=80',
  },

  // 8. Callers under Anusha (NIAT Team)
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
    tlId: 'USR-TL-ANUSHA',
    managerId: 'USR-MGR-MADHU',
    designation: 'Senior Telecaller & Counsellor',
    active: true,
    createdAt: '2024-04-01T09:00:00Z',
    avatar: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=120&q=80',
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
    tlId: 'USR-TL-ANUSHA',
    managerId: 'USR-MGR-MADHU',
    designation: 'Telecaller',
    active: true,
    createdAt: '2024-04-10T09:00:00Z',
    avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=120&q=80',
  },

  // 9. Peer Branch Admin Madan's Team Scope (Manager Suresh & TL Kiran)
  {
    id: 'USR-MGR-SURESH',
    name: 'QA Person 095',
    phone: '7009100034',
    email: 'qa-contact-082@example.invalid',
    role: 'MANAGER',
    branchId: 'HYD',
    branchName: 'Hyderabad Branch (HQ)',
    branchAdminId: 'USR-BA-MADAN',
    teamId: 'TEAM-HYD-MADAN-01',
    teamName: 'HYD Madan Special Admissions Team',
    authorizedTeamIds: ['TEAM-HYD-MADAN-01'],
    designation: 'Admissions Manager - Madan Scope',
    active: true,
    createdAt: '2024-03-05T09:00:00Z',
    avatar: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=120&q=80',
  },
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
    designation: 'Team Leader - KL Admissions',
    active: true,
    createdAt: '2024-03-20T09:00:00Z',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=120&q=80',
  },

  // 10. Vijayawada Caller (Ravi Teja)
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
    designation: 'Telecaller - Vijayawada',
    active: true,
    createdAt: '2024-04-15T09:00:00Z',
    avatar: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=120&q=80',
  },
] : [];