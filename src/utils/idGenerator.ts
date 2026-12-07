import { Application, ChangeRequest } from '../types/application';

/**
 * Extracts numeric suffix from an ID string matching a given prefix pattern.
 * e.g. "APP-2026-037" -> 37
 */
export function extractNumericSuffix(id: string, prefix: string): number | null {
  if (!id || !id.startsWith(prefix)) return null;
  const remainder = id.slice(prefix.length).replace(/^[^\d]*/, '');
  const match = remainder.match(/^(\d+)/);
  if (match) {
    const num = parseInt(match[1], 10);
    return isNaN(num) ? null : num;
  }
  return null;
}

/**
 * Collision-resistant Application ID generator.
 * Format: APP-YYYY-NNN (e.g. APP-2026-038)
 * Guarantees that:
 * 1. The ID is strictly greater than any existing numeric ID in the dataset.
 * 2. The ID does not match ANY existing ID in the application list (handles gaps, deletions).
 */
export function generateApplicationId(
  existingApplications: Application[],
  year: number = 2026
): string {
  const prefix = `APP-${year}-`;
  const existingIdSet = new Set(existingApplications.map((a) => a.id));

  // Find the highest numeric suffix currently used
  let maxNum = 0;
  for (const app of existingApplications) {
    const num = extractNumericSuffix(app.id, prefix);
    if (num !== null && num > maxNum) {
      maxNum = num;
    }
  }

  // Next candidate starts at maxNum + 1 (or 1 if none exist)
  let candidateNum = Math.max(maxNum + 1, 1);
  let candidateId = `${prefix}${String(candidateNum).padStart(3, '0')}`;

  // Loop defensively until we find an ID that is completely unused
  while (existingIdSet.has(candidateId)) {
    candidateNum++;
    candidateId = `${prefix}${String(candidateNum).padStart(3, '0')}`;
  }

  return candidateId;
}

/**
 * Collision-resistant Student ID generator.
 * Format: STU-NNNN (e.g. STU-1038)
 */
export function generateStudentId(existingApplications: Application[]): string {
  const prefix = 'STU-';
  const existingStudentIdSet = new Set(existingApplications.map((a) => a.studentId));

  let maxNum = 1000;
  for (const app of existingApplications) {
    const num = extractNumericSuffix(app.studentId, prefix);
    if (num !== null && num > maxNum) {
      maxNum = num;
    }
  }

  let candidateNum = maxNum + 1;
  let candidateId = `${prefix}${candidateNum}`;

  while (existingStudentIdSet.has(candidateId)) {
    candidateNum++;
    candidateId = `${prefix}${candidateNum}`;
  }

  return candidateId;
}

/**
 * Collision-resistant Change Request ID generator.
 * Format: CR-YYYY-NNN (e.g. CR-2026-005) or custom prefix like CR-STG-*, CR-CAN-*
 */
export function generateChangeRequestId(
  existingChangeRequests: ChangeRequest[],
  prefixType: 'GENERAL' | 'STAGE' | 'CANCELLATION' = 'GENERAL',
  year: number = 2026
): string {
  const existingIdSet = new Set(existingChangeRequests.map((r) => r.id));

  if (prefixType === 'STAGE') {
    let candidateId = `CR-STG-${Date.now().toString().slice(-6)}`;
    while (existingIdSet.has(candidateId)) {
      candidateId = `CR-STG-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 1000)}`;
    }
    return candidateId;
  }

  if (prefixType === 'CANCELLATION') {
    let candidateId = `CR-CAN-${Date.now().toString().slice(-6)}`;
    while (existingIdSet.has(candidateId)) {
      candidateId = `CR-CAN-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 1000)}`;
    }
    return candidateId;
  }

  // GENERAL: CR-2026-NNN
  const prefix = `CR-${year}-`;
  let maxNum = 0;
  for (const cr of existingChangeRequests) {
    const num = extractNumericSuffix(cr.id, prefix);
    if (num !== null && num > maxNum) {
      maxNum = num;
    }
  }

  let candidateNum = Math.max(maxNum + 1, 1);
  let candidateId = `${prefix}${String(candidateNum).padStart(3, '0')}`;

  while (existingIdSet.has(candidateId)) {
    candidateNum++;
    candidateId = `${prefix}${String(candidateNum).padStart(3, '0')}`;
  }

  return candidateId;
}
