import { usePageTitle } from '../lib/usePageTitle';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { FormField } from '../components/FormField';
import { ErrorMessage } from '../components/ui';
import { validateRegister } from '../lib/validation';

export function RegisterPage() {
  usePageTitle('Create an account');
  const { register } = useAuth();
  const [values, setValues] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState<ReturnType<typeof validateRegister>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const found = validateRegister(values);
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    try {
      await register(values.name, values.email, values.password);
    } catch (error) {
      setServerError(error instanceof Error ? error.message : 'Could not register');
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <h1 className="page-title">Create an account</h1>
      <form onSubmit={onSubmit} noValidate className="card">
        {serverError && <ErrorMessage>{serverError}</ErrorMessage>}
        <FormField
          label="Name"
          autoComplete="name"
          value={values.name}
          error={errors.name}
          onChange={(e) => setValues({ ...values, name: e.target.value })}
        />
        <FormField
          label="Email"
          type="email"
          autoComplete="email"
          value={values.email}
          error={errors.email}
          onChange={(e) => setValues({ ...values, email: e.target.value })}
        />
        <FormField
          label="Password"
          type="password"
          autoComplete="new-password"
          value={values.password}
          error={errors.password}
          onChange={(e) => setValues({ ...values, password: e.target.value })}
        />
        <button type="submit" className="btn btn-primary w-full" disabled={submitting}>
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>
      <p className="mt-4 text-center">
        Already registered?{' '}
        <Link to="/login" className="font-bold text-accent-dark underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
