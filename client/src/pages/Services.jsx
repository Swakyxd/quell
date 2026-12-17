import { useState } from 'react';
import {
  useApiKeys,
  useCreateApiKey,
  useCreateService,
  useRevokeApiKey,
  useServices,
} from '../api/hooks';
import { useToast } from '../context/ToastContext';
import { Empty, ErrorState, Loading } from '../components/States';
import { Button, Card, Field, inputClass } from '../components/ui';
import { formatDateTime, timeAgo } from '../utils/format';

/** The full key exists only in this response, so make the user copy it now. */
function NewKeyModal({ apiKey, onClose }) {
  const [copied, setCopied] = useState(null); // null | 'ok' | 'failed'
  // The clipboard API fails on insecure origins or when permission is denied. The key is only
  // shown once, so say so instead of silently doing nothing.
  const copy = () =>
    navigator.clipboard.writeText(apiKey).then(
      () => setCopied('ok'),
      () => setCopied('failed'),
    );
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 px-4 dark:bg-black/70"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-md bg-white p-6 shadow-xl">
        <h2 className="text-lg font-semibold">Copy your API key now</h2>
        <p className="mt-1 text-sm text-slate-600">
          It is shown <strong>only once</strong>. Quell stores just a SHA-256 hash, so it can't show
          it again.
        </p>
        <code className="mt-4 block select-all break-all rounded-md bg-slate-100 p-3 text-sm">
          {apiKey}
        </code>
        {copied === 'failed' && (
          <p className="mt-2 text-sm text-red-600">
            Couldn't copy automatically. Select the key above and copy it by hand.
          </p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={copy}>
            {copied === 'ok' ? 'Copied ✓' : 'Copy'}
          </Button>
          <Button onClick={onClose}>I've saved it</Button>
        </div>
      </div>
    </div>
  );
}

function ApiKeys({ service }) {
  const toast = useToast();
  const { data, isLoading, error } = useApiKeys(service._id);
  const create = useCreateApiKey();
  const revoke = useRevokeApiKey();
  const [name, setName] = useState('');
  const [newKey, setNewKey] = useState(null);

  const onCreate = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    create.mutate(
      { serviceId: service._id, name },
      {
        onSuccess: (res) => {
          setNewKey(res.data.key);
          setName('');
        },
        onError: (err) => toast(err.message, 'error'),
      },
    );
  };

  const onRevoke = (key) => {
    if (!window.confirm(`Revoke "${key.name}"? Senders using it will get 401 immediately.`)) return;
    revoke.mutate(
      { serviceId: service._id, keyId: key._id },
      { onSuccess: () => toast('Key revoked'), onError: (err) => toast(err.message, 'error') },
    );
  };

  return (
    <Card title={`API keys for ${service.name}`}>
      {newKey && <NewKeyModal apiKey={newKey} onClose={() => setNewKey(null)} />}
      <form onSubmit={onCreate} className="mb-4 flex gap-2">
        <input
          className={inputClass}
          placeholder="Key name, e.g. prod-datadog"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit" disabled={!name.trim() || create.isPending}>
          Create key
        </Button>
      </form>
      {isLoading ? (
        <Loading />
      ) : error ? (
        <ErrorState error={error} />
      ) : data.length === 0 ? (
        <Empty title="No keys yet">Create one so a monitoring tool can send alerts.</Empty>
      ) : (
        <ul className="divide-y divide-slate-100 text-sm">
          {data.map((k) => (
            <li key={k._id} className="flex items-center justify-between py-2">
              <div>
                <p className="font-medium">
                  {k.name} <code className="ml-1 text-xs text-slate-500">{k.prefix}…</code>
                </p>
                <p className="text-xs text-slate-500">
                  Created {formatDateTime(k.createdAt)} ·{' '}
                  {k.lastUsedAt ? `last used ${timeAgo(k.lastUsedAt)}` : 'never used'}
                </p>
              </div>
              {k.revokedAt ? (
                <span className="text-xs font-medium text-slate-400">Revoked</span>
              ) : (
                <Button variant="secondary" disabled={revoke.isPending} onClick={() => onRevoke(k)}>
                  Revoke
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function NewService() {
  const toast = useToast();
  const create = useCreateService();
  const [form, setForm] = useState({ name: '', description: '' });
  const [error, setError] = useState('');

  const onSubmit = (e) => {
    e.preventDefault();
    if (!form.name.trim()) return setError('Name is required');
    setError('');
    create.mutate(
      { name: form.name, ...(form.description && { description: form.description }) },
      {
        onSuccess: () => {
          setForm({ name: '', description: '' });
          toast('Service created');
        },
        onError: (err) => setError(err.message),
      },
    );
  };

  return (
    <Card title="New service">
      <form onSubmit={onSubmit} className="space-y-3">
        <Field label="Name" error={error}>
          <input
            className={inputClass}
            value={form.name}
            maxLength={80}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </Field>
        <Field label="Description">
          <input
            className={inputClass}
            value={form.description}
            maxLength={500}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </Field>
        <Button type="submit" disabled={create.isPending}>
          Create service
        </Button>
      </form>
    </Card>
  );
}

export default function Services() {
  const { data, isLoading, error, refetch } = useServices();
  const [selectedId, setSelectedId] = useState(null);

  if (isLoading) return <Loading />;
  if (error && !data) return <ErrorState error={error} onRetry={refetch} />;
  const selected = data.find((s) => s._id === selectedId) ?? data[0];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Services & API keys</h1>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6">
          <Card title="Services">
            {data.length === 0 ? (
              <Empty title="No services yet" />
            ) : (
              <ul className="space-y-1">
                {data.map((s) => (
                  <li key={s._id}>
                    <button
                      onClick={() => setSelectedId(s._id)}
                      className={`w-full rounded-md px-3 py-2 text-left text-sm ${
                        s._id === selected?._id
                          ? 'bg-indigo-50 font-semibold text-indigo-700'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      {s.name}
                      <span className="block text-xs font-normal text-slate-500">
                        {s.escalationPolicy?.name ?? 'No escalation policy'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <NewService />
        </div>
        <div className="lg:col-span-2">
          {selected && <ApiKeys key={selected._id} service={selected} />}
        </div>
      </div>
    </div>
  );
}
