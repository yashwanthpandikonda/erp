export interface AssignedRequest {
  id: number;
  request_no: string;
  app_no: string;
  submission_type: string;
  status: string;
}

export function findAssignedChangeRequest(requests: AssignedRequest[], requestId: string): AssignedRequest | undefined {
  const matches = requests.filter(request =>
    (String(request.id) === requestId || request.request_no === requestId) &&
    request.submission_type === 'CHANGE_REQUEST' &&
    ['PENDING', 'PARTIALLY_APPROVED'].includes(request.status));
  return matches.length === 1 ? matches[0] : undefined;
}
