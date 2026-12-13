import { usePageTitle } from '../lib/usePageTitle';
import { Link } from 'react-router-dom';

export function NotFoundPage() {
  usePageTitle('Page not found');
  return (
    <div className="card mx-auto max-w-lg text-center">
      <p className="font-display text-6xl font-black text-accent">404</p>
      <h1 className="page-title">Page not found</h1>
      <p className="mb-4 text-ink-soft">That address does not lead anywhere.</p>
      <Link to="/" className="btn btn-primary">
        Back to events
      </Link>
    </div>
  );
}
