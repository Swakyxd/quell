import { useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { Button, Field, inputClass } from '../components/ui';
import Logo from '../components/Logo';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The accounts `npm run seed` creates. Only emails: the password is never in the client.
const DEMO_ACCOUNTS = [
  ['Admin', 'admin@quell.dev', 'Admin: services, keys, shifts'],
  ['Alice Rao', 'alice@quell.dev', 'Payments team'],
  ['Bob Singh', 'bob@quell.dev', 'Payments team'],
  ['Carol Das', 'carol@quell.dev', 'Payments team'],
  ['Dev Patel', 'dev@quell.dev', 'Platform team'],
  ['Esha Iyer', 'esha@quell.dev', 'Platform team'],
];

// Severity colours of the three incidents in the brand strip, matching the dashboard.
const BLOCKS = ['bg-red-600', 'bg-orange-500', 'bg-yellow-400'];

function BrandPanel() {
  return (
    <section className="flex flex-col justify-between gap-8 bg-slate-900 px-6 py-8 text-white sm:px-12 lg:w-[46%] lg:py-12">
      <Logo className="text-xl text-white" />
      <div className="max-w-md">
        <h1 className="text-3xl font-bold leading-tight sm:text-5xl">
          Fewer alerts.
          <br />
          Faster answers.
        </h1>
        <p className="mt-4 hidden text-slate-300 sm:block">
          Quell groups duplicate alerts into one incident, hands it to whoever is on call, and moves
          it to the next person if nobody answers.
        </p>
        <div aria-hidden className="mt-8 hidden items-center gap-3 sm:flex">
          <div className="flex gap-[3px]">
            {Array.from({ length: 48 }, (_, i) => (
              <span key={i} className="h-6 w-[3px] bg-slate-600" />
            ))}
          </div>
          <span className="h-px w-8 bg-slate-400" />
          <div className="flex gap-1.5">
            {BLOCKS.map((fill) => (
              <span key={fill} className={`h-6 w-6 ${fill}`} />
            ))}
          </div>
        </div>
      </div>
      <p className="hidden text-sm text-slate-400 lg:block">
        Built with MongoDB, Express, React and Node.js.
      </p>
    </section>
  );
}

/** Validate in the browser first, so obvious mistakes never hit the API. */
function validate({ name, email, password }, isRegister) {
  const errors = {};
  if (isRegister && !name.trim()) errors.name = 'Name is required';
  if (!EMAIL.test(email)) errors.email = 'Enter a valid email';
  if (isRegister ? password.length < 8 : !password) {
    errors.password = isRegister ? 'At least 8 characters' : 'Password is required';
  }
  return errors;
}

export default function AuthForm({ mode }) {
  const isRegister = mode === 'register';
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const passwordRef = useRef(null);

  if (user) return <Navigate to="/" replace />;

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const pick = (email) => {
    setForm({ ...form, email });
    setErrors({});
    passwordRef.current?.focus();
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    const found = validate(form, isRegister);
    setErrors(found);
    if (Object.keys(found).length) return;

    setSubmitting(true);
    try {
      await (isRegister ? register(form) : login({ email: form.email, password: form.password }));
      navigate(location.state?.from || '/', { replace: true });
    } catch (err) {
      // Field errors from the API's Zod validation map straight onto the inputs.
      if (err.details?.length)
        setErrors(Object.fromEntries(err.details.map((d) => [d.field, d.message])));
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 lg:flex-row">
      <BrandPanel />
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm">
          <form
            onSubmit={onSubmit}
            noValidate
            className="space-y-4 rounded-sm bg-white p-6 ring-1 ring-slate-300"
          >
            <h2 className="text-xl font-bold">
              {isRegister ? 'Create a responder account' : 'Sign in'}
            </h2>
            {formError && (
              <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">{formError}</p>
            )}
            {isRegister && (
              <Field label="Name" error={errors.name}>
                <input
                  className={inputClass}
                  value={form.name}
                  onChange={set('name')}
                  autoComplete="name"
                />
              </Field>
            )}
            <Field label="Email" error={errors.email}>
              <input
                className={inputClass}
                type="email"
                value={form.email}
                onChange={set('email')}
                autoComplete="email"
              />
            </Field>
            <Field label="Password" error={errors.password}>
              <input
                className={inputClass}
                type="password"
                value={form.password}
                onChange={set('password')}
                ref={passwordRef}
                autoComplete={isRegister ? 'new-password' : 'current-password'}
              />
            </Field>
            <Button type="submit" disabled={submitting} className="w-full">
              {submitting ? 'Please wait…' : isRegister ? 'Create account' : 'Sign in'}
            </Button>
            <p className="text-center text-sm text-slate-600">
              {isRegister ? 'Already have an account? ' : 'New responder? '}
              <Link to={isRegister ? '/login' : '/register'} className="font-semibold underline">
                {isRegister ? 'Sign in' : 'Create an account'}
              </Link>
            </p>
          </form>

          {!isRegister && (
            <section className="mt-8">
              <h2 className="font-semibold">Demo accounts</h2>
              <p className="mt-1 text-sm text-slate-500">
                Pick someone to fill in their email. The password came with the demo link.
              </p>
              <ul className="mt-3 grid grid-cols-2 gap-2">
                {DEMO_ACCOUNTS.map(([name, email, role]) => (
                  <li key={email}>
                    <button
                      type="button"
                      onClick={() => pick(email)}
                      aria-pressed={form.email === email}
                      className={`w-full rounded-sm px-3 py-2 text-left ring-1 ring-inset hover:bg-white ${
                        form.email === email ? 'bg-white ring-2 ring-slate-900' : 'ring-slate-300'
                      }`}
                    >
                      <span className="block text-sm font-semibold">{name}</span>
                      <span className="block text-xs text-slate-500">{role}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
