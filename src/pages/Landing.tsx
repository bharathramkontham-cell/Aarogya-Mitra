import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card } from '../components/ui';
import { Logo } from '../components/Logo';
import { RoleTabs } from '../components/RoleTabs';
import type { Role } from '../lib/types';

const steps = [
  {
    number: '01',
    title: 'Add your medicines',
    description: 'Record what is on your prescription label and choose the times that work for your routine.',
    tone: 'text-primary-700 bg-primary-50',
  },
  {
    number: '02',
    title: 'Get gentle reminders',
    description: 'See what is coming up, then mark each dose yourself. Nothing is ever marked taken automatically.',
    tone: 'text-teal-700 bg-teal-50',
  },
  {
    number: '03',
    title: 'Stay in control',
    description: 'Keep an eye on refill estimates and share only the details you choose with a caregiver.',
    tone: 'text-success-700 bg-success-50',
  },
];

const roleContent: Record<Role, { title: string; description: string; action: string }> = {
  patient: {
    title: 'Keep your medicine routine in one place',
    description: 'Track medicines, reminders, prescriptions, and refill estimates. You choose what to log and what to share.',
    action: 'Continue as patient',
  },
  caregiver: {
    title: 'Support someone with their permission',
    description: 'Accept a patient invitation to see only the information they approve. Patients can change or revoke access at any time.',
    action: 'Continue as caregiver',
  },
  doctor: {
    title: 'Coordinate prescriptions with patients',
    description: 'Link with a patient using their one-time access code, then create prescriptions and follow-up reminders.',
    action: 'Continue as doctor',
  },
};

export function Landing() {
  const navigate = useNavigate();
  const [selectedRole, setSelectedRole] = useState<Role>('patient');
  const selectedRoleContent = roleContent[selectedRole];

  return (
    <div className="page-wrap overflow-hidden">
      <header className="border-b border-white/70 bg-white/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-4 py-4 sm:px-6 lg:px-8">
          <Logo />
          <nav aria-label="Main navigation" className="hidden items-center gap-7 text-sm font-semibold text-slate-600 sm:flex">
            <a href="#roles" className="transition-colors hover:text-teal-700">Choose your role</a>
            <a href="#how" className="transition-colors hover:text-teal-700">How it works</a>
            <a href="#privacy" className="transition-colors hover:text-teal-700">Privacy</a>
            <a href="#caregiver" className="transition-colors hover:text-teal-700">Caregiver support</a>
          </nav>
          <Button size="sm" onClick={() => navigate('/auth')}>
            Sign in
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12 lg:px-8">
        <section className="relative isolate overflow-hidden rounded-[2rem] bg-gradient-to-br from-slate-950 via-teal-950 to-primary-900 px-6 py-10 text-white shadow-2xl shadow-teal-950/15 sm:px-10 sm:py-14 lg:grid lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-10 lg:px-14 lg:py-16">
          <div aria-hidden="true" className="absolute -right-24 -top-32 -z-10 h-96 w-96 rounded-full border border-white/10" />
          <div aria-hidden="true" className="absolute -right-10 -top-16 -z-10 h-72 w-72 rounded-full border border-white/10" />
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-teal-200/20 bg-teal-100/10 px-3 py-1.5 text-xs font-semibold tracking-wide text-teal-100">
              <span className="h-1.5 w-1.5 rounded-full bg-teal-300" />
              A calmer way to keep track
            </span>
            <h1 className="mt-6 max-w-2xl text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
              A little more peace of mind, <span className="text-teal-300">one dose at a time.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-slate-200 sm:text-lg">
              Keep your medication routine, dose history, and refill plans together—with reminders that put you in control.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button
                variant="secondary"
                onClick={() => navigate('/auth?view=signup')}
                className="border-white/20 hover:bg-teal-50"
              >
                Get started
                <span aria-hidden="true">→</span>
              </Button>
              <a
                href="#how"
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-white/25 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              >
                See how it works
              </a>
            </div>
            <p className="mt-6 flex items-center gap-2 text-xs text-teal-100/80">
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4">
                <path d="M10 2.5 3.5 5v4.6c0 3.6 2.7 6.7 6.5 7.9 3.8-1.2 6.5-4.3 6.5-7.9V5L10 2.5Z" stroke="currentColor" strokeWidth="1.5" />
                <path d="m7.2 9.8 1.8 1.8 3.8-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Your routine, your choices, your data.
            </p>
          </div>

          <div className="mx-auto mt-10 w-full max-w-md lg:mt-0">
            <div className="rotate-1 rounded-3xl border border-white/20 bg-white/10 p-3 shadow-2xl backdrop-blur-md">
              <div className="rounded-2xl bg-white p-5 text-slate-900 sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-700">Your daily view</p>
                    <p className="mt-1 text-xl font-bold">A routine that feels manageable</p>
                  </div>
                  <span className="rounded-xl bg-teal-50 p-2.5 text-teal-700" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6">
                      <path d="M8 3v3m8-3v3M4.5 9h15M6 5h12a1.5 1.5 0 0 1 1.5 1.5v12A1.5 1.5 0 0 1 18 20H6a1.5 1.5 0 0 1-1.5-1.5v-12A1.5 1.5 0 0 1 6 5Z" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                      <path d="m8 14 2.2 2.2L16 10.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                </div>
                <div className="mt-6 space-y-3">
                  <div className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3">
                    <span className="h-2.5 w-2.5 rounded-full bg-teal-500" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-800">Morning routine</p>
                      <p className="text-xs text-slate-500">A gentle reminder when it is time</p>
                    </div>
                    <span className="text-xs font-medium text-slate-600">Demo</span>
                  </div>
                  <div className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3">
                    <span className="h-2.5 w-2.5 rounded-full bg-primary-500" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-800">Refill planning</p>
                      <p className="text-xs text-slate-500">See estimates before you run low</p>
                    </div>
                    <span className="text-xs font-medium text-slate-600">Demo</span>
                  </div>
                </div>
                <p className="mt-4 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">
                  Illustrative preview with fictional data. You decide what to log and share.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section id="roles" aria-labelledby="roles-heading" className="scroll-mt-8 py-14 sm:py-18">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-teal-700">Made for your role</p>
            <h2 id="roles-heading" className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              Choose how you’ll use Aarogya Mitra
            </h2>
            <p className="mt-4 leading-7 text-slate-600">
              Patient, caregiver, and doctor accounts have separate experiences and access.
            </p>
          </div>
          <div className="mx-auto mt-7 max-w-3xl">
            <RoleTabs
              value={selectedRole}
              onChange={setSelectedRole}
              idPrefix="landing"
              ariaLabel="Choose an app role"
            />
            <div
              id="landing-role-panel"
              role="tabpanel"
              aria-labelledby={`landing-role-tab-${selectedRole}`}
              tabIndex={0}
              className="mt-4 rounded-3xl border border-teal-100 bg-white/90 p-6 shadow-lg shadow-slate-900/[0.04] sm:p-8"
            >
              <h3 className="text-xl font-bold text-slate-900">{selectedRoleContent.title}</h3>
              <p className="mt-2 leading-7 text-slate-600">{selectedRoleContent.description}</p>
              <Button
                className="mt-5"
                onClick={() => navigate(`/auth?view=signup&role=${selectedRole}`)}
              >
                {selectedRoleContent.action}
              </Button>
            </div>
          </div>
        </section>

        <section id="how" className="scroll-mt-8 py-16 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-teal-700">Simple by design</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">Support for the routine you already have</h2>
            <p className="mt-4 text-base leading-7 text-slate-600">
              Aarogya Mitra helps you organize your schedule without making decisions about your care.
            </p>
          </div>
          <div className="mt-9 grid gap-4 md:grid-cols-3">
            {steps.map((step) => (
              <Card key={step.number} className="h-full border-white/80 p-6 shadow-md shadow-slate-900/[0.03] transition-transform hover:-translate-y-1">
                <span className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl text-sm font-bold ${step.tone}`}>
                  {step.number}
                </span>
                <h3 className="mt-5 text-lg font-bold text-slate-900">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{step.description}</p>
              </Card>
            ))}
          </div>
        </section>

        <section id="privacy" className="scroll-mt-8 rounded-3xl border border-teal-100 bg-white/80 p-6 shadow-sm sm:p-9">
          <div className="grid gap-6 md:grid-cols-[auto_1fr] md:items-start">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6">
                <path d="M12 3 4.5 6v5.3c0 4.2 3.1 7.8 7.5 9.2 4.4-1.4 7.5-5 7.5-9.2V6L12 3Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                <path d="M9 12h6m-3-3v6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </span>
            <div>
              <p className="text-sm font-bold uppercase tracking-[0.16em] text-teal-700">Privacy comes first</p>
              <h2 className="mt-2 text-2xl font-bold text-slate-900">You choose what stays yours—and what gets shared.</h2>
              <p className="mt-3 max-w-3xl leading-7 text-slate-600">
                Caregiver access is consent-based and limited to the scopes you select. You can revoke access at any time, and export or delete your data from your profile.
              </p>
              <Link to="/privacy" className="mt-4 inline-flex min-h-[44px] items-center font-semibold text-primary-700 underline decoration-primary-300 underline-offset-4 hover:text-primary-900">
                Read the privacy details <span className="ml-1" aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
        </section>

        <section id="caregiver" className="scroll-mt-8 py-16 sm:py-20">
          <div className="grid gap-8 rounded-3xl bg-gradient-to-r from-teal-50 to-primary-50 p-6 sm:p-9 md:grid-cols-[1fr_auto] md:items-center">
            <div>
              <p className="text-sm font-bold uppercase tracking-[0.16em] text-primary-700">Care, with consent</p>
              <h2 className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl">Bring someone you trust into the loop.</h2>
              <p className="mt-3 max-w-2xl leading-7 text-slate-600">
                Share only what helps—such as dose status or refill alerts—and change your mind whenever you need to.
              </p>
            </div>
            <Button variant="secondary" onClick={() => navigate('/auth?view=signup')} className="border-primary-200 text-primary-800">
              Create your account
            </Button>
          </div>
        </section>

        <section aria-labelledby="project-evidence" className="mx-auto max-w-4xl">
          <h2 id="project-evidence" className="text-xl font-bold text-slate-900">About this project</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Card className="p-5">
              <h3 className="font-semibold text-slate-800">Built around real routines</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                The project explores how a simple reminder list, refill planning, and optional caregiver sharing can help people stay organized.
              </p>
            </Card>
            <Card className="p-5">
              <h3 className="font-semibold text-slate-800">A proof of concept</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                This student project uses fictional demo data. Reminder delivery depends on device settings and configured services.
              </p>
            </Card>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white/80 px-4 py-7 text-center">
        <p className="text-sm font-medium text-slate-600">
          Aarogya Mitra is a reminder and tracking tool—not medical advice or a replacement for a pharmacist or clinician.
        </p>
        <p className="mt-2 text-xs text-slate-400">Made with care · Fictional demo data only</p>
      </footer>
    </div>
  );
}
