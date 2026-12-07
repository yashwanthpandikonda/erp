import { useEffect, useRef, useState } from 'react';
import { apiClient } from '../../services/apiClient';

type Policy = { id: number; request_type: string; version_no: number; reviewer_roles: string[]; published_at: string };

export function ApprovalPolicySettings() {
  const [supported, setSupported] = useState<Record<string, string[]>>({});
  const [versions, setVersions] = useState<Policy[]>([]);
  const [type, setType] = useState('');
  const [roles, setRoles] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);

  useEffect(() => {
    let mounted = true;
    apiClient.listApprovalPolicies().then(data => {
      if (mounted) {
        setSupported(data.supported);
        setVersions(data.versions);
      }
    }).catch(error => {
      if (mounted) setMessage(error instanceof Error ? error.message : 'Policies could not be loaded.');
    });
    return () => { mounted = false; };
  }, []);

  const selectType = (key: string) => {
    setType(key);
    setRoles(versions.find(row => row.request_type === key)?.reviewer_roles ?? supported[key] ?? []);
  };

  const publish = async () => {
    if (pending.current || !type || !roles.length) return;
    pending.current = true;
    setSaving(true);
    setMessage('');
    try {
      const row = await apiClient.publishApprovalPolicy({ request_type: type, reviewer_roles: roles });
      if (!row.id || row.request_type !== type) throw new Error('Server did not confirm a policy version. Refresh before retrying.');
      setVersions(previous => [row, ...previous.filter(item => item.id !== row.id)]);
      setMessage(`Published version ${row.version_no}. Existing requests retain their routing.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The policy could not be published.');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  return (
    <section className="rounded-xl border border-[#E3E5E0] bg-white p-5 space-y-4">
      <h2 className="font-bold text-[#17202A]">Approval policies</h2>
      <p className="text-sm text-[#5C6670]">Configure eligible reviewer roles for new routine requests. Team membership, branch scope, and mandatory approvals still apply.</p>
      <label className="block text-sm">Request type
        <select value={type} onChange={event => selectType(event.target.value)} disabled={saving}
          className="ml-2 rounded-lg border p-2">
          <option value="">Select a request type</option>
          {Object.keys(supported).map(key => <option key={key} value={key}>{key.replaceAll('_', ' ')}</option>)}
        </select>
      </label>
      <fieldset className="space-y-2" disabled={saving}>
        <legend className="text-sm font-semibold">Eligible reviewer roles</legend>
        {(supported[type] ?? []).map(role => (
          <label key={role} className="block text-sm">
            <input type="checkbox" className="mr-2" checked={roles.includes(role)}
              onChange={event => setRoles(previous => event.target.checked ? [...previous, role] : previous.filter(value => value !== role))} />
            {role.replaceAll('_', ' ')}
          </label>
        ))}
      </fieldset>
      <button type="button" className="rounded-lg bg-[#1F3A56] px-4 py-2 text-white"
        disabled={saving || !type || !roles.length} onClick={publish}>{saving ? 'Publishing...' : 'Publish policy'}</button>
      {message && <p role="status" className="text-sm">{message}</p>}
      <h3 className="font-semibold">Published versions</h3>
      {versions.map(row => <p className="border-t pt-2 text-sm" key={row.id}>
        {row.request_type.replaceAll('_', ' ')} v{row.version_no} · {row.reviewer_roles.join(', ')}
      </p>)}
    </section>
  );
}
