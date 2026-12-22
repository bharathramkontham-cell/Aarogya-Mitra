import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Card, Field, inputClass, StateMessage } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import type { Role } from '../lib/types';
import { RoleTabs } from '../components/RoleTabs';

type AuthView = 'signin' | 'signup' | 'forgot';

export function AuthPages() {
  return (
    <div className="page-wrap">
      <main className="mx-auto max-w-md px-4 py-12 sm:px-6">
        <AuthSwitch />
      </main>
    </div>
  );
}

function AuthSwitch() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { pathname } = useLocation();
  const queryView = searchParams.get('view');
  const queryRole = searchParams.get('role');
  const initialRole: Role = queryRole === 'caregiver' || queryRole === 'doctor' ? queryRole : 'patient';
  const [view, setView] = useState<AuthView>(
    pathname === '/signup' || queryView === 'signup'
      ? 'signup'
      : pathname === '/forgot-password' || queryView === 'forgot'
        ? 'forgot'
        : 'signin',
  );
  const selectView = (nextView: AuthView) => {
    setView(nextView);
    setSearchParams(nextView === 'signin' ? {} : { view: nextView });
  };

  return (
    <div className="space-y-6">
      <h1 className="text-center text-2xl font-bold text-slate-900">Aarogya Mitra</h1>
      <div className="grid grid-cols-3 gap-2">
        <Button size="sm" variant={view === 'signin' ? 'primary' : 'secondary'} onClick={() => selectView('signin')}>
          Sign in
        </Button>
        <Button size="sm" variant={view === 'signup' ? 'primary' : 'secondary'} onClick={() => selectView('signup')}>
          Create account
        </Button>
        <Button size="sm" variant={view === 'forgot' ? 'primary' : 'secondary'} onClick={() => selectView('forgot')}>
          Reset password
        </Button>
      </div>
      {view === 'signin' && <SignIn />}
      {view === 'signup' && <SignUp initialRole={initialRole} />}
      {view === 'forgot' && <ForgotPassword />}
    </div>
  );
}

function SignIn() {
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn, backend, backendMode } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ?? '/app';
  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await signIn(email, password);
      const signedIn = await backend.getSession();
      const roleHome = signedIn?.user.role === 'caregiver'
        ? '/caregiver'
        : signedIn?.user.role === 'doctor'
          ? '/doctor'
          : '/app';
      navigate(from === '/app' ? roleHome : from, { replace: true });
    } catch (reason) {
      setError(String(reason));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card>
      <form onSubmit={handleSubmit} className="space-y-4">
        <h2 className="text-xl font-semibold text-slate-900">Welcome back</h2>
        {backendMode === 'demo' && (
          <div className="rounded-xl border border-primary-200 bg-primary-50 p-3 text-sm text-primary-800">
            <p className="font-semibold">Demo accounts</p>
            <p className="mt-1">patient.demo@example.com</p>
            <p>caregiver.demo@example.com</p>
            <p>doctor.demo@example.com</p>
            <p className="mt-1">Password: Password123!</p>
          </div>
        )}
        <Field label="E-mail" htmlFor="signin-email" required>
          <input id="signin-email" type="email" autoComplete="email" className={inputClass} value={email} onChange={(event) => setEmail(event.target.value)} required />
        </Field>
        <Field label="Password" htmlFor="signin-password" required>
          <input id="signin-password" type="password" autoComplete="current-password" className={inputClass} value={password} onChange={(event) => setPassword(event.target.value)} required />
        </Field>
        {error && <StateMessage kind="error" title="Sign in failed">{error}</StateMessage>}
        <Button type="submit" disabled={loading} className="w-full">
          {loading ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </Card>
  );
}

function SignUp({ initialRole }: { initialRole: Role }) {
  const navigate = useNavigate();
  const { signUp, signIn, backend, backendMode } = useAuth();
  const [form, setForm] = useState({
    email: '',
    password: '',
    full_name: '',
    role: initialRole,
    phone: '',
    clinic_name: '',
    registration_no: '',
  });
  const [error, setError] = useState('');
  const [confirmationRequired, setConfirmationRequired] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result = await signUp({
        ...form,
        phone: form.phone || undefined,
        clinic_name: form.role === 'doctor' ? form.clinic_name || undefined : undefined,
        registration_no: form.role === 'doctor' ? form.registration_no || undefined : undefined,
      });
      if (result.needsEmailConfirmation) {
        setConfirmationRequired(true);
      } else {
        await signIn(form.email, form.password);
        const signedIn = await backend.getSession();
        const roleHome = signedIn?.user.role === 'caregiver'
          ? '/caregiver'
          : signedIn?.user.role === 'doctor'
            ? '/doctor'
            : '/app';
        navigate(roleHome, { replace: true });
      }
    } catch (reason) {
      setError(String(reason));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card>
      <form onSubmit={handleSubmit} className="space-y-4">
        <h2 className="text-xl font-semibold text-slate-900">Create your account</h2>
        <Field label="Your name" htmlFor="signup-name" required>
          <input id="signup-name" autoComplete="name" className={inputClass} value={form.full_name} onChange={(event) => setForm((value) => ({ ...value, full_name: event.target.value }))} required />
        </Field>
        <Field label="E-mail" htmlFor="signup-email" required>
          <input id="signup-email" type="email" autoComplete="email" className={inputClass} value={form.email} onChange={(event) => setForm((value) => ({ ...value, email: event.target.value }))} required />
        </Field>
        <Field label="Password" htmlFor="signup-password" required hint="Use at least 8 characters.">
          <input id="signup-password" type="password" autoComplete="new-password" className={inputClass} value={form.password} onChange={(event) => setForm((value) => ({ ...value, password: event.target.value }))} minLength={8} required />
        </Field>
        <div>
          <p className="mb-2 text-sm font-semibold text-slate-700">Choose your account type</p>
          <RoleTabs
            value={form.role}
            onChange={(role) => setForm((value) => ({ ...value, role }))}
            idPrefix="signup"
            ariaLabel="Choose your account type"
          />
        </div>
        <div
          id="signup-role-panel"
          role="tabpanel"
          aria-labelledby={`signup-role-tab-${form.role}`}
          tabIndex={0}
          className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4"
        >
          <p className="text-sm text-slate-600">
            {form.role === 'patient'
              ? 'Keep track of your medicines, reminders, and prescriptions.'
              : form.role === 'caregiver'
                ? 'Create a caregiver account to accept an invitation from a patient.'
                : 'Create a doctor account to link patients and send prescriptions.'}
          </p>
          {form.role === 'doctor' && (
            <>
              <Field label="Phone number" htmlFor="signup-phone" required>
                <input id="signup-phone" type="tel" autoComplete="tel" className={inputClass} value={form.phone} onChange={(event) => setForm((value) => ({ ...value, phone: event.target.value }))} required />
              </Field>
              <Field label="Clinic name" htmlFor="signup-clinic" required>
                <input id="signup-clinic" className={inputClass} value={form.clinic_name} onChange={(event) => setForm((value) => ({ ...value, clinic_name: event.target.value }))} required />
              </Field>
              <Field label="Registration number" htmlFor="signup-reg" required>
                <input id="signup-reg" className={inputClass} value={form.registration_no} onChange={(event) => setForm((value) => ({ ...value, registration_no: event.target.value }))} required />
              </Field>
            </>
          )}
        </div>
        {backendMode === 'demo' && <p className="text-xs text-slate-500">Demo mode uses fictional accounts and does not send email.</p>}
        {error && <StateMessage kind="error" title="Account creation failed">{error}</StateMessage>}
        {confirmationRequired && (
          <StateMessage kind="info" title="Check your email">Follow the verification link to finish creating your account.</StateMessage>
        )}
        <Button type="submit" disabled={loading || confirmationRequired} className="w-full">
          {loading ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
    </Card>
  );
}

function ForgotPassword() {
  const { sendPasswordReset, backendMode } = useAuth();
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setMessage('');
    setError('');
    setLoading(true);
    try {
      await sendPasswordReset(email);
      setMessage('If an account exists for that email, a password reset instruction has been sent.');
    } catch (reason) {
      setError(String(reason));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card>
      <form onSubmit={handleSubmit} className="space-y-4">
        <h2 className="text-xl font-semibold text-slate-900">Reset your password</h2>
        {backendMode === 'demo' && (
          <p className="rounded-lg border border-primary-200 bg-primary-50 p-3 text-sm text-primary-800">
            Demo passwords are not sent by email. Use Password123! for the demo accounts.
          </p>
        )}
        <Field label="E-mail" htmlFor="forgot-email" required>
          <input id="forgot-email" type="email" autoComplete="email" className={inputClass} value={email} onChange={(event) => setEmail(event.target.value)} required />
        </Field>
        {message && <StateMessage kind="info" title="Request received">{message}</StateMessage>}
        {error && <StateMessage kind="error" title="Reset unavailable">{error}</StateMessage>}
        <Button type="submit" disabled={loading} className="w-full">
          {loading ? 'Sending…' : 'Send reset instructions'}
        </Button>
      </form>
    </Card>
  );
}
