import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useLoginMutation } from '../hooks/useAuth';
import { ApiClientError } from '../lib/apiClient';
import { useAuthStore } from '../stores/authStore';

export function LoginPage() {
  const status = useAuthStore((s) => s.status);
  const login = useLoginMutation();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/today';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [clientError, setClientError] = useState<string | null>(null);

  if (status === 'authenticated') {
    return <Navigate to={from} replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setClientError(null);

    if (!email.trim() || !password) {
      setClientError('Please enter your email and password.');
      return;
    }

    try {
      await login.mutateAsync({ email: email.trim(), password });
      navigate(from, { replace: true });
    } catch {
      // Handled via login.error
    }
  };

  const apiError =
    login.error instanceof ApiClientError
      ? login.error.message
      : login.error
        ? 'Unable to sign in right now.'
        : null;
  const errorMessage = clientError ?? apiError;

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#fafaf7] px-4 py-12">
      <div className="w-full max-w-md rounded-xl border border-stone-200 bg-white p-8 shadow-sm">
        <div className="mb-6">
          <p className="text-xs font-medium tracking-wider text-[#2f5d46] uppercase">Sowen</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-stone-900">
            Welcome back
          </h1>
          <p className="mt-1 text-sm text-stone-600">Manage. Plan. Focus. Grow.</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMessage && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
            >
              {errorMessage}
            </div>
          )}

          <div>
            <label htmlFor="login-email" className="block text-xs font-medium text-stone-700">
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-medium text-stone-700">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={login.isPending}
            className="w-full rounded-md bg-[#2f5d46] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#234735] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2f5d46] disabled:opacity-50"
          >
            {login.isPending ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-stone-600">
          New to Sowen?{' '}
          <Link to="/register" className="font-medium text-[#2f5d46] hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
