import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { usePostmortem, useSavePostmortem } from '../api/hooks';
import { useToast } from '../context/ToastContext';
import { Empty, ErrorState, Loading } from '../components/States';
import { Button, Card, inputClass } from '../components/ui';
import { formatDateTime, formatMinutes } from '../utils/format';

const SECTIONS = [
  ['impact', 'Impact', 'Who was affected and how?'],
  ['rootCause', 'Root cause', 'What actually went wrong?'],
  ['actionItems', 'Action items', '- Add an alert for…\n- Owner: …'],
];

function Editor({ id, postmortem }) {
  const toast = useToast();
  const save = useSavePostmortem();
  const [form, setForm] = useState(() =>
    Object.fromEntries(SECTIONS.map(([key]) => [key, postmortem[key] ?? ''])),
  );
  const s = postmortem.summary;

  const onSave = (e) => {
    e.preventDefault();
    save.mutate(
      { id, ...form },
      {
        onSuccess: () => toast('Post-mortem saved'),
        onError: (err) => toast(err.message, 'error'),
      },
    );
  };

  return (
    <form onSubmit={onSave} className="space-y-6">
      <Card title="Summary">
        <dl className="grid gap-4 text-sm sm:grid-cols-3">
          {[
            ['Service', s.service],
            ['Severity', s.severity && s.severity[0].toUpperCase() + s.severity.slice(1)],
            ['Duration', formatMinutes(s.durationMinutes)],
            ['Started', formatDateTime(s.startedAt)],
            ['Resolved', formatDateTime(s.resolvedAt)],
            ['Alerts grouped', s.alertCount],
            ['Acknowledged by', s.acknowledgedBy ?? '—'],
            ['Resolved by', s.resolvedBy ?? '—'],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-slate-500">{label}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>

      {SECTIONS.map(([key, label, placeholder]) => (
        <Card key={key} title={label}>
          <textarea
            className={`${inputClass} min-h-28`}
            placeholder={placeholder}
            maxLength={5000}
            value={form[key]}
            onChange={(e) => setForm({ ...form, [key]: e.target.value })}
          />
        </Card>
      ))}

      <Card title="Timeline">
        <ol className="space-y-2 text-sm">
          {postmortem.timeline.map((e, i) => (
            <li key={i} className="flex gap-3">
              <span className="w-40 shrink-0 text-slate-500">{formatDateTime(e.at)}</span>
              <span>
                <span className="font-medium">{e.type.replace('_', ' ')}</span> by {e.actor}
                {e.message && <span className="block text-slate-600">{e.message}</span>}
              </span>
            </li>
          ))}
        </ol>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving…' : 'Save post-mortem'}
        </Button>
      </div>
    </form>
  );
}

export default function Postmortem() {
  const { id } = useParams();
  const { data, isLoading, error, refetch } = usePostmortem(id);

  return (
    <div className="space-y-6">
      <Link to={`/incidents/${id}`} className="text-sm text-slate-500 hover:text-slate-800">
        ← Back to incident
      </Link>
      <h1 className="text-2xl font-bold">Post-mortem{data && `: ${data.summary.title}`}</h1>
      {isLoading ? (
        <Loading />
      ) : error?.status === 404 ? (
        <Empty title="No post-mortem yet">
          A draft is generated automatically when the incident is resolved.
        </Empty>
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <Editor key={id} id={id} postmortem={data} />
      )}
    </div>
  );
}
