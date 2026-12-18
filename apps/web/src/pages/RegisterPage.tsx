import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { isValidIanaTimezone } from '@sowen/domain';
import { useRegisterMutation } from '../hooks/useAuth';
import { ApiClientError } from '../lib/apiClient';
import { useAuthStore } from '../stores/authStore';

function detectDefaultTimezone(): string {
  const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return isValidIanaTimezone(detected) ? detected : 'UTC';
}

export function RegisterPage() {
  const status = useAuthStore((s) => s.status);
  const register = useRegisterMutation();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [timezone, setTimezone] = useState(detectDefaultTimezone);
  const [clientError, setClientError] = useState<string | null>(null);

  if (status === 'authenticated') {
    return <Navigate to="/today" replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setClientError(null);

    if (!displayName.trim()) {
      setClientError('Display name is required.');
      return;
    }
    if (password.length < 8) {
      setClientError('Password must be at least 8 characters.');
      return;
    }
    if (!isValidIanaTimezone(timezone.trim())) {
      setClientError('Please enter a valid IANA timezone (e.g., Asia/Kolkata, UTC).');
      return;
    }

    try {
      await register.mutateAsync({
        displayName: displayName.trim(),
        email: email.trim(),
        password,
        timezone: timezone.trim(),
      });
      navigate('/today', { replace: true });
    } catch {
      // Handled via register.error
    }
  };

  const apiError =
    register.error instanceof ApiClientError
      ? register.error.message
      : register.error
        ? 'Unable to create account right now.'
        : null;
  const errorMessage = clientError ?? apiError;

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#fafaf7] px-4 py-12">
      <div className="w-full max-w-md rounded-xl border border-stone-200 bg-white p-8 shadow-sm">
        <div className="mb-6">
          <p className="text-xs font-medium tracking-wider text-[#2f5d46] uppercase">Sowen</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-stone-900">
            Create your workspace
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Private personal task management built around clarity.
          </p>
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
            <label htmlFor="reg-name" className="block text-xs font-medium text-stone-700">
              Display name
            </label>
            <input
              id="reg-name"
              type="text"
              autoComplete="name"
              required
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-xs font-medium text-stone-700">
              Email address
            </label>
            <input
              id="reg-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-password" className="block text-xs font-medium text-stone-700">
              Password (minimum 8 characters)
            </label>
            <input
              id="reg-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-timezone" className="block text-xs font-medium text-stone-700">
              IANA Timezone (auto-detected)
            </label>
            <input
              id="reg-timezone"
              type="text"
              required
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={register.isPending}
            className="w-full rounded-md bg-[#2f5d46] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#234735] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2f5d46] disabled:opacity-50"
          >
            {register.isPending ? 'Creating account…' : 'Create account'}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-stone-600">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-[#2f5d46] hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
