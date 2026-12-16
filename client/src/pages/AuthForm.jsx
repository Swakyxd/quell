import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { Button, Field, inputClass } from '../components/ui';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

  if (user) return <Navigate to="/" replace />;

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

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
    <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center text-white">
          <h1 className="text-3xl font-bold">Quell</h1>
          <p className="mt-1 text-sm text-slate-400">Fewer alerts. Faster answers.</p>
        </div>
        <form
          onSubmit={onSubmit}
          noValidate
          className="space-y-4 rounded-xl bg-white p-6 shadow-xl"
        >
          <h2 className="text-lg font-semibold">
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
              autoComplete={isRegister ? 'new-password' : 'current-password'}
            />
          </Field>
          <Button type="submit" disabled={submitting} className="w-full">
            {submitting ? 'Please wait…' : isRegister ? 'Create account' : 'Sign in'}
          </Button>
          <p className="text-center text-sm text-slate-600">
            {isRegister ? 'Already have an account? ' : 'New responder? '}
            <Link to={isRegister ? '/login' : '/register'} className="font-medium text-indigo-600">
              {isRegister ? 'Sign in' : 'Create an account'}
            </Link>
          </p>
        </form>
        {!isRegister && (
          <p className="mt-4 text-center text-xs text-slate-400">
            Demo: admin@quell.dev / Password123!
          </p>
        )}
      </div>
    </div>
  );
}
