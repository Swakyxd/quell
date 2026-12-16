import { Link } from 'react-router';

export default function NotFound() {
  return (
    <div className="py-24 text-center">
      <p className="text-5xl font-bold text-slate-300">404</p>
      <p className="mt-2 text-slate-600">This page doesn't exist.</p>
      <Link to="/" className="mt-4 inline-block text-sm font-medium text-indigo-600">
        Back to dashboard
      </Link>
    </div>
  );
}
