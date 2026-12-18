import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { isValidIanaTimezone } from '@sowen/domain';
import {
  useChangePasswordMutation,
  useLogoutAllMutation,
  useLogoutMutation,
  useUpdateProfileMutation,
} from '../hooks/useAuth';
import { ApiClientError } from '../lib/apiClient';
import { useAuthStore } from '../stores/authStore';
import { useOfflineStore } from '../stores/offlineStore';

function confirmLogoutWithPending(): boolean {
  const { pendingOutboxCount, conflictCount } = useOfflineStore.getState();
  const unsynced = pendingOutboxCount + conflictCount;
  if (unsynced === 0) {
    return true;
  }
  return window.confirm(
    `You have ${unsynced} unsynchronized offline change${unsynced === 1 ? '' : 's'}. Signing out clears local offline caches and discards those pending changes. Continue?`,
  );
}

export function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();

  const updateProfile = useUpdateProfileMutation();
  const changePassword = useChangePasswordMutation();
  const logout = useLogoutMutation();
  const logoutAll = useLogoutAllMutation();

  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [timezone, setTimezone] = useState(user?.timezone ?? 'UTC');
  const [emailConfirmPassword, setEmailConfirmPassword] = useState('');
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileClientError, setProfileClientError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordClientError, setPasswordClientError] = useState<string | null>(null);

  const emailChanged = email.trim().toLowerCase() !== (user?.email ?? '').toLowerCase();

  const handleProfileSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setProfileNotice(null);
    setProfileClientError(null);

    if (!displayName.trim()) {
      setProfileClientError('Display name cannot be empty.');
      return;
    }
    if (!isValidIanaTimezone(timezone.trim())) {
      setProfileClientError('Please provide a valid IANA timezone identifier (e.g. Asia/Kolkata).');
      return;
    }
    if (emailChanged && !emailConfirmPassword) {
      setProfileClientError('Enter your current password to confirm an email change.');
      return;
    }

    try {
      await updateProfile.mutateAsync({
        displayName: displayName.trim(),
        timezone: timezone.trim(),
        ...(emailChanged
          ? { email: email.trim().toLowerCase(), currentPassword: emailConfirmPassword }
          : {}),
      });
      setEmailConfirmPassword('');
      setProfileNotice('Profile settings saved.');
    } catch {
      // Handled via updateProfile.error
    }
  };

  const handleDetectTimezone = () => {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (isValidIanaTimezone(detected)) {
      setTimezone(detected);
    }
  };

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordClientError(null);

    if (newPassword.length < 8) {
      setPasswordClientError('New password must be at least 8 characters.');
      return;
    }
    if (currentPassword === newPassword) {
      setPasswordClientError('New password must differ from your current password.');
      return;
    }

    try {
      await changePassword.mutateAsync({ currentPassword, newPassword });
      navigate('/login', { replace: true });
    } catch {
      // Handled via changePassword.error
    }
  };

  const profileError =
    profileClientError ??
    (updateProfile.error instanceof ApiClientError ? updateProfile.error.message : null);

  const passwordError =
    passwordClientError ??
    (changePassword.error instanceof ApiClientError ? changePassword.error.message : null);

  return (
    <div className="max-w-2xl space-y-8">
      <header className="space-y-1">
        <p className="text-xs font-medium tracking-wider text-[#2f5d46] uppercase">Account</p>
        <h1 className="text-2xl font-semibold tracking-tight text-stone-900">Settings</h1>
        <p className="text-xs text-stone-500">
          Manage your profile, timezone, password, and active sessions.
        </p>
      </header>

      <section className="rounded-lg border border-stone-200 bg-white p-6">
        <h2 className="text-base font-semibold text-stone-900">Profile & Timezone</h2>

        <form onSubmit={handleProfileSubmit} className="mt-4 space-y-4">
          {profileError && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
            >
              {profileError}
            </div>
          )}
          {profileNotice && (
            <div
              role="status"
              className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
            >
              {profileNotice}
            </div>
          )}

          <div>
            <label htmlFor="settings-name" className="block text-xs font-medium text-stone-700">
              Display name
            </label>
            <input
              id="settings-name"
              type="text"
              required
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="settings-email" className="block text-xs font-medium text-stone-700">
              Email address
            </label>
            <input
              id="settings-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
            />
          </div>

          {emailChanged && (
            <div>
              <label
                htmlFor="settings-email-pw"
                className="block text-xs font-medium text-stone-700"
              >
                Current password (required to change email)
              </label>
              <input
                id="settings-email-pw"
                type="password"
                required
                value={emailConfirmPassword}
                onChange={(e) => setEmailConfirmPassword(e.target.value)}
                className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
              />
            </div>
          )}

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="settings-tz" className="block text-xs font-medium text-stone-700">
                IANA Timezone
              </label>
              <button
                type="button"
                onClick={handleDetectTimezone}
                className="text-xs font-medium text-[#2f5d46] hover:underline"
              >
                Detect browser timezone
              </button>
            </div>
            <input
              id="settings-tz"
              type="text"
              required
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={updateProfile.isPending}
            className="rounded-md bg-[#2f5d46] px-4 py-2 text-sm font-medium text-white hover:bg-[#234735] disabled:opacity-50"
          >
            {updateProfile.isPending ? 'Saving…' : 'Save profile'}
          </button>
        </form>
      </section>

      <section className="rounded-lg border border-stone-200 bg-white p-6">
        <h2 className="text-base font-semibold text-stone-900">Change Password</h2>
        <p className="mt-1 text-xs text-stone-500">
          Updating your password revokes all active sessions across devices and signs you out.
        </p>

        <form onSubmit={handlePasswordSubmit} className="mt-4 space-y-4">
          {passwordError && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
            >
              {passwordError}
            </div>
          )}

          <div>
            <label htmlFor="pw-current" className="block text-xs font-medium text-stone-700">
              Current password
            </label>
            <input
              id="pw-current"
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="pw-new" className="block text-xs font-medium text-stone-700">
              New password (minimum 8 characters)
            </label>
            <input
              id="pw-new"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={changePassword.isPending}
            className="rounded-md border border-stone-300 bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50"
          >
            {changePassword.isPending ? 'Updating…' : 'Change password'}
          </button>
        </form>
      </section>

      <section className="rounded-lg border border-stone-200 bg-white p-6">
        <h2 className="text-base font-semibold text-stone-900">Sessions</h2>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={logout.isPending}
            onClick={async () => {
              if (!confirmLogoutWithPending()) return;
              await logout.mutateAsync();
              navigate('/login', { replace: true });
            }}
            className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            Sign out of this device
          </button>

          <button
            type="button"
            disabled={logoutAll.isPending}
            onClick={async () => {
              if (!confirmLogoutWithPending()) return;
              await logoutAll.mutateAsync();
              navigate('/login', { replace: true });
            }}
            className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-800 hover:bg-red-100"
          >
            Sign out of all devices
          </button>
        </div>
      </section>
    </div>
  );
}
