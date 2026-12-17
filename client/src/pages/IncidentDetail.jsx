import { useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  useAcknowledge,
  useAddNote,
  useEscalate,
  useIncident,
  useReassign,
  useResolve,
  useUsers,
} from '../api/hooks';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { SEVERITY_EDGE, SeverityBadge, StatusBadge } from '../components/Badges';
import { ErrorState, Loading } from '../components/States';
import { Button, Card, inputClass, selectClass } from '../components/ui';
import { formatDateTime, timeAgo } from '../utils/format';
import Countdown from '../components/Countdown';

const EVENT_LABEL = {
  triggered: 'Incident triggered',
  assigned: 'Assigned',
  escalated: 'Escalated',
  escalation_exhausted: 'Escalation exhausted',
  acknowledged: 'Acknowledged',
  resolved: 'Resolved',
  note: 'Note',
};
const EVENT_DOT = {
  triggered: 'bg-red-500',
  escalated: 'bg-orange-500',
  escalation_exhausted: 'bg-red-700',
  acknowledged: 'bg-amber-500',
  resolved: 'bg-emerald-500',
  note: 'bg-indigo-500',
};

/**
 * The service's escalation policy as a track of people: who holds the incident now, who it moves
 * to next, and when. Mirrors the worker's rule: steps held by the current assignee are skipped.
 */
function EscalationLadder({ incident }) {
  const steps = incident.service?.escalationPolicy?.steps ?? [];
  const holder = incident.assignee;
  const same = (user) => user && holder && String(user._id) === String(holder._id);

  let next = -1;
  if (incident.nextEscalationAt && steps.length) {
    const total = steps.length * ((incident.service.escalationPolicy.repeatCount ?? 0) + 1);
    for (let n = incident.escalationStep + 1; n < total; n++) {
      if (!same(steps[n % steps.length].user)) {
        next = n % steps.length;
        break;
      }
    }
  }
  const holderOnLadder = steps.some((st) => same(st.user));

  return (
    <section className="rounded-sm bg-white p-5 ring-1 ring-slate-300">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">Escalation</h2>
        <p className="text-sm">
          {incident.nextEscalationAt ? (
            <Countdown to={incident.nextEscalationAt} />
          ) : (
            <span className="text-slate-500">Not scheduled</span>
          )}
        </p>
      </div>

      {!holder && <p className="mt-3 font-medium text-amber-600">Unassigned</p>}
      {steps.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">
          {holder && <span className="font-medium text-slate-900">{holder.name}</span>} This service
          has no escalation policy.
        </p>
      ) : (
        <ol className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-3">
          {holder && !holderOnLadder && (
            <>
              <li className="rounded-sm bg-slate-900 px-3 py-2 text-white">
                <span className="block font-semibold">{holder.name}</span>
                <span className="block text-xs text-slate-300">On shift, holding</span>
              </li>
              <li aria-hidden className="h-px w-6 bg-slate-400" />
            </>
          )}
          {steps.map((st, i) => {
            const holding = same(st.user);
            const isNext = i === next;
            return (
              <li key={i} className="flex items-center gap-2">
                {i > 0 && (
                  <span
                    aria-hidden
                    className={`h-px w-6 ${isNext ? 'border-t-2 border-dashed border-red-600 bg-transparent' : 'bg-slate-400'}`}
                  />
                )}
                <span
                  className={`rounded-sm px-3 py-2 ${
                    holding
                      ? 'bg-slate-900 text-white'
                      : isNext
                        ? 'bg-white ring-2 ring-red-600'
                        : 'bg-white ring-1 ring-slate-300'
                  }`}
                >
                  <span className="block font-semibold">
                    {i + 1}. {st.user?.name ?? 'Unknown user'}
                  </span>
                  <span
                    className={`block text-xs ${holding ? 'text-slate-300' : 'text-slate-500'}`}
                  >
                    {holding ? 'Holding' : isNext ? 'Next' : `${st.waitMinutes} min wait`}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/** "Hand to [person] [Reassign]": for whoever holds the incident, or an admin. */
function Reassign({ incident, toast }) {
  const users = useUsers();
  const reassign = useReassign();
  const [userId, setUserId] = useState('');
  const others = (users.data ?? []).filter((u) => u._id !== incident.assignee?._id);

  const submit = (e) => {
    e.preventDefault();
    if (!userId) return;
    reassign.mutate(
      { id: incident._id, userId },
      {
        onSuccess: () => {
          toast(`Reassigned to ${others.find((u) => u._id === userId)?.name}`);
          setUserId('');
        },
        onError: (err) => toast(err.message, 'error'),
      },
    );
  };

  return (
    <form
      onSubmit={submit}
      className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4"
    >
      <label htmlFor="reassign" className="text-sm text-slate-600">
        Hand to
      </label>
      <select
        id="reassign"
        className={`${selectClass} min-w-0 flex-1 sm:flex-none`}
        value={userId}
        onChange={(e) => setUserId(e.target.value)}
      >
        <option value="">Choose a person</option>
        {others.map((u) => (
          <option key={u._id} value={u._id}>
            {u.name}
          </option>
        ))}
      </select>
      <Button type="submit" variant="secondary" disabled={!userId || reassign.isPending}>
        {reassign.isPending ? 'Reassigning…' : 'Reassign'}
      </Button>
    </form>
  );
}

export default function IncidentDetail() {
  const { id } = useParams();
  const { user, isAdmin } = useAuth();
  const toast = useToast();
  const { data, isLoading, error, refetch } = useIncident(id);
  const ack = useAcknowledge();
  const resolve = useResolve();
  const escalate = useEscalate();
  const addNote = useAddNote();
  const [note, setNote] = useState('');

  if (isLoading) return <Loading />;
  // A failed background poll keeps the incident on screen; only a failed first load shows an error.
  if (error && !data) return <ErrorState error={error} onRetry={refetch} />;
  const { incident, timeline, alerts } = data;

  const canAck =
    incident.status === 'triggered' &&
    (!incident.assignee || incident.assignee._id === user._id || isAdmin);
  const canResolve = incident.status !== 'resolved';
  const canHandOff = incident.isOpen && (incident.assignee?._id === user._id || isAdmin);
  const busy = ack.isPending || resolve.isPending || escalate.isPending;

  const run = (mutation, message) =>
    mutation.mutate(id, {
      onSuccess: () => toast(message),
      onError: (err) => toast(err.message, 'error'),
    });

  const submitNote = (e) => {
    e.preventDefault();
    if (!note.trim()) return;
    addNote.mutate(
      { id, message: note },
      { onSuccess: () => setNote(''), onError: (err) => toast(err.message, 'error') },
    );
  };

  return (
    <div className="space-y-6">
      <Link to="/incidents" className="text-sm text-slate-500 hover:text-slate-800">
        ← All incidents
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className={`border-l-4 pl-4 ${SEVERITY_EDGE[incident.severity]}`}>
          <div className="flex items-center gap-2">
            <SeverityBadge severity={incident.severity} />
            <StatusBadge status={incident.status} />
          </div>
          <h1 className="mt-2 text-2xl font-bold">{incident.title}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {incident.service?.name} · opened {timeAgo(incident.createdAt)} · {incident.alertCount}{' '}
            alert
            {incident.alertCount === 1 ? '' : 's'} grouped
          </p>
        </div>
        <div className="flex gap-2">
          {incident.status === 'triggered' && (
            <Button
              variant="secondary"
              disabled={!canAck || busy}
              title={canAck ? '' : 'Only the assignee or an admin can acknowledge'}
              onClick={() => run(ack, 'Incident acknowledged')}
            >
              {ack.isPending ? 'Acknowledging…' : 'Acknowledge'}
            </Button>
          )}
          {incident.status === 'triggered' && canHandOff && (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => run(escalate, 'Escalated to the next person')}
            >
              {escalate.isPending ? 'Escalating…' : 'Escalate now'}
            </Button>
          )}
          {canResolve && (
            <Button
              variant="success"
              disabled={busy}
              onClick={() => run(resolve, 'Incident resolved, post-mortem drafted')}
            >
              {resolve.isPending ? 'Resolving…' : 'Resolve'}
            </Button>
          )}
          {incident.status === 'resolved' && (
            <Link to={`/incidents/${id}/postmortem`}>
              <Button>Post-mortem</Button>
            </Link>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-4">
        <div className="min-w-0 lg:col-span-3">
          <EscalationLadder incident={incident} />
          {canHandOff && (
            <div className="-mt-px rounded-sm bg-white px-5 pb-5 ring-1 ring-slate-300">
              <Reassign incident={incident} toast={toast} />
            </div>
          )}
        </div>
        <Card>
          <p className="text-sm text-slate-500">
            {incident.resolvedAt
              ? 'Resolved'
              : incident.acknowledgedAt
                ? 'Acknowledged'
                : 'Last alert'}
          </p>
          <p className="mt-1 text-sm font-medium">
            {formatDateTime(incident.resolvedAt ?? incident.acknowledgedAt ?? incident.lastAlertAt)}
          </p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card title="Timeline" className="lg:col-span-3">
          <ol className="space-y-4">
            {timeline.map((e) => (
              <li key={e._id} className="flex gap-3">
                <span
                  className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${EVENT_DOT[e.type] ?? 'bg-slate-400'}`}
                />
                <div className="text-sm">
                  <p>
                    <span className="font-medium">{EVENT_LABEL[e.type]}</span>
                    <span className="text-slate-500">
                      {' '}
                      · {e.actor?.name ?? 'system'} · {formatDateTime(e.at)}
                    </span>
                  </p>
                  {e.message && (
                    <p className="mt-0.5 whitespace-pre-wrap text-slate-600">{e.message}</p>
                  )}
                </div>
              </li>
            ))}
          </ol>
          <form onSubmit={submitNote} className="mt-6 flex gap-2">
            <input
              className={inputClass}
              placeholder="Add a note, e.g. 'Restarted the payment worker'"
              value={note}
              maxLength={2000}
              onChange={(e) => setNote(e.target.value)}
            />
            <Button type="submit" disabled={!note.trim() || addNote.isPending}>
              Add
            </Button>
          </form>
        </Card>

        <Card title={`Grouped alerts (${incident.alertCount})`} className="lg:col-span-2">
          <ul className="max-h-[28rem] divide-y divide-slate-100 overflow-y-auto text-sm">
            {alerts.map((a) => (
              <li key={a._id} className="py-2">
                <p className="flex justify-between">
                  <span className="font-medium">{a.source ?? 'unknown source'}</span>
                  <span className="text-xs text-slate-400">{formatDateTime(a.receivedAt)}</span>
                </p>
                {a.payload && (
                  <code className="mt-1 block truncate text-xs text-slate-500">
                    {JSON.stringify(a.payload)}
                  </code>
                )}
              </li>
            ))}
          </ul>
          {incident.alertCount > alerts.length && (
            <p className="mt-2 text-xs text-slate-400">Showing the latest {alerts.length}.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
