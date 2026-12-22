import { buildDemoData, type DemoDb, type DemoUserRecord } from './demoSeed';
import type { Backend, CaregiverView } from './db';
import { uid } from './db';
import type {
  AuditEvent,
  CaregiverInvitation,
  CaregiverPermission,
  Consultation,
  Doctor,
  DoctorPatientLink,
  DoctorPrescription,
  DoseLog,
  ExportBundle,
  Medication,
  MedicationSchedule,
  NotificationPreferences,
  PatientAccessCode,
  Profile,
  ProviderDemo,
  PrescriptionItem,
  RefillPlan,
  ReminderEvent,
  SafetyFlag,
  Scope,
  Session,
  SignUpInput,
} from './types';

const DATA_KEY = 'aarogya-mitra-demo-data';
const SESSION_KEY = 'aarogya-mitra-demo-session';
const memoryStorage = new Map<string, string>();
const ACCESS_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function createAccessCode(): string {
  if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
    throw new Error('Secure access-code generation is unavailable in this browser.');
  }
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (byte) => ACCESS_CODE_ALPHABET[byte % ACCESS_CODE_ALPHABET.length]).join('');
}

function getStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  if (typeof localStorage !== 'undefined') return localStorage;
  return {
    getItem: (key) => memoryStorage.get(key) ?? null,
    setItem: (key, value) => memoryStorage.set(key, value),
    removeItem: (key) => memoryStorage.delete(key),
  };
}

function readData(): DemoDb {
  const storage = getStorage();
  const stored = storage.getItem(DATA_KEY);
  if (stored) return JSON.parse(stored) as DemoDb;
  const data = buildDemoData();
  storage.setItem(DATA_KEY, JSON.stringify(data));
  return data;
}

function writeData(data: DemoDb): void {
  getStorage().setItem(DATA_KEY, JSON.stringify(data));
}

function currentSession(): Session | null {
  const stored = getStorage().getItem(SESSION_KEY);
  return stored ? (JSON.parse(stored) as Session) : null;
}

function writeSession(session: Session | null): void {
  const storage = getStorage();
  if (session) storage.setItem(SESSION_KEY, JSON.stringify(session));
  else storage.removeItem(SESSION_KEY);
}

function list<T>(data: DemoDb, key: string): T[] {
  const value = data[key];
  if (!Array.isArray(value)) throw new Error(`Demo data is missing ${key}`);
  return value as T[];
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export class DemoBackend implements Backend {
  readonly mode = 'demo' as const;

  constructor() {
    readData();
  }

  private requireUser(): Session {
    const session = currentSession();
    if (!session) throw new Error('signed-out');
    return session;
  }

  private requireOwner(userId: string): Session {
    const session = this.requireUser();
    if (session.user.id !== userId) throw new Error('forbidden');
    return session;
  }

  private hasScope(patientId: string, scope: Scope): boolean {
    const session = this.requireUser();
    return list<CaregiverPermission>(readData(), 'permissions').some(
      (permission) =>
        permission.patient_id === patientId &&
        permission.caregiver_id === session.user.id &&
        permission.status === 'active' &&
        permission.scopes.includes(scope),
    );
  }

  private requireOwnerOrScope(userId: string, scope: Scope): void {
    const session = this.requireUser();
    if (session.user.id !== userId && !this.hasScope(userId, scope)) throw new Error('forbidden');
  }

  private addAudit(
    patientId: string,
    caregiverEmail: string,
    event: AuditEvent['event'],
    detail: string,
  ): void {
    const data = readData();
    list<AuditEvent>(data, 'auditEvents').unshift({
      id: uid(),
      patient_id: patientId,
      caregiver_email: caregiverEmail,
      event,
      detail,
      created_at: new Date().toISOString(),
    });
    writeData(data);
  }

  async signUp(input: SignUpInput): Promise<{ needsEmailConfirmation: boolean }> {
    const email = normalizeEmail(input.email);
    const data = readData();
    const users = list<DemoUserRecord>(data, 'users');
    if (users.some((user) => normalizeEmail(user.email) === email)) throw new Error('An account with this email already exists.');
    const user: DemoUserRecord = {
      id: uid(),
      email,
      password: input.password,
      role: input.role,
      full_name: input.full_name.trim(),
      email_confirmed: true,
    };
    users.push(user);
    data.profiles = {
      ...data.profiles,
      [user.id]: {
        id: user.id,
        email,
        full_name: user.full_name,
        role: user.role,
        timezone: 'Asia/Kolkata',
        allergies: '',
        medical_notes: '',
        emergency_contact_name: '',
        emergency_contact_phone: '',
        share_usage_feedback: false,
      },
    };
    writeData(data);
    return { needsEmailConfirmation: false };
  }

  async signIn(email: string, password: string): Promise<Session> {
    const user = list<DemoUserRecord>(readData(), 'users').find(
      (entry) => normalizeEmail(entry.email) === normalizeEmail(email) && entry.password === password,
    );
    if (!user) throw new Error('Could not sign in with those credentials.');
    const session: Session = { user: { id: user.id, email: user.email, role: user.role } };
    writeSession(session);
    return session;
  }

  async signOut(): Promise<void> {
    writeSession(null);
  }

  async getSession(): Promise<Session | null> {
    const session = currentSession();
    if (!session) return null;
    const user = list<DemoUserRecord>(readData(), 'users').find((entry) => entry.id === session.user.id);
    if (!user) {
      writeSession(null);
      return null;
    }
    return { user: { id: user.id, email: user.email, role: user.role } };
  }

  async sendPasswordReset(_email: string): Promise<void> {
    throw new Error('Password reset email requires a configured Supabase project.');
  }

  async resendVerification(_email: string): Promise<void> {
    throw new Error('Email verification requires a configured Supabase project.');
  }

  async getProfile(userId: string): Promise<Profile | null> {
    this.requireOwnerOrScope(userId, 'medical_history');
    return (readData().profiles as Record<string, Profile>)[userId] ?? null;
  }

  async saveProfile(profile: Profile): Promise<void> {
    this.requireOwner(profile.id);
    const data = readData();
    data.profiles = { ...data.profiles, [profile.id]: profile };
    writeData(data);
  }

  async deleteAllMyData(userId: string): Promise<void> {
    const session = this.requireOwner(userId);
    const data = readData();
    const doctor = (data.doctors as Record<string, Doctor>)[userId];
    const ownedTables = [
      'medications',
      'schedules',
      'doseLogs',
      'refillPlans',
      'reminderEvents',
      'safetyFlags',
      'consultations',
    ];
    for (const key of ownedTables) {
      const rows = list<Record<string, unknown>>(data, key);
      data[key] = rows.filter((row) => row.user_id !== userId);
    }
    (data as Record<string, unknown>).profiles = Object.fromEntries(
      Object.entries(data.profiles as Record<string, Profile>).filter(([id]) => id !== userId),
    );
    data.invitations = list<CaregiverInvitation>(data, 'invitations').filter((row) => row.patient_id !== userId);
    data.permissions = list<CaregiverPermission>(data, 'permissions').filter(
      (row) => row.patient_id !== userId && row.caregiver_id !== userId,
    );
    data.auditEvents = list<AuditEvent>(data, 'auditEvents').filter((row) => row.patient_id !== userId);
    const codes = list<PatientAccessCode>(data, 'patientAccessCodes');
    codes.splice(0, codes.length, ...codes.filter(
      (row) => row.patient_id !== userId && row.used_by_doctor_id !== doctor?.id,
    ));
    const links = list<DoctorPatientLink>(data, 'doctorPatientLinks');
    links.splice(0, links.length, ...links.filter(
      (row) => row.patient_id !== userId && row.doctor_id !== doctor?.id,
    ));
    const prescriptions = list<DoctorPrescription>(data, 'doctorPrescriptions');
    const retainedPrescriptions = prescriptions.filter(
      (row) => row.patient_id !== userId && row.doctor_id !== doctor?.id,
    );
    const retainedPrescriptionIds = new Set(retainedPrescriptions.map((row) => row.id));
    prescriptions.splice(0, prescriptions.length, ...retainedPrescriptions);
    const items = list<PrescriptionItem>(data, 'prescriptionItems');
    items.splice(0, items.length, ...items.filter(
      (row) => retainedPrescriptionIds.has(row.prescription_id),
    ));
    if (session.user.role === 'doctor') {
      delete (data.doctors as Record<string, Doctor>)[userId];
    }
    writeData(data);
  }

  async listProvidersDemo(): Promise<ProviderDemo[]> {
    return list<ProviderDemo>(readData(), 'providersDemo');
  }

  async generatePatientAccessCode(patientId: string): Promise<Pick<PatientAccessCode, 'code' | 'expires_at'>> {
    const session = this.requireOwner(patientId);
    if (session.user.role !== 'patient') throw new Error('Only patients can generate access codes.');

    const data = readData();
    const codes = list<PatientAccessCode>(data, 'patientAccessCodes');
    let code = '';
    for (let attempt = 0; attempt < 5; attempt += 1) {
      code = createAccessCode();
      if (!codes.some((row) => row.code === code)) break;
      code = '';
    }
    if (!code) throw new Error('Could not generate a unique access code. Please try again.');

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();
    for (const row of codes) {
      if (row.patient_id === patientId && !row.used) row.used = true;
    }
    codes.push({
      id: uid(),
      patient_id: patientId,
      code,
      expires_at: expiresAt,
      used: false,
      used_by_doctor_id: null,
      sent_to: session.user.email,
      created_at: now.toISOString(),
    });
    writeData(data);
    return { code, expires_at: expiresAt };
  }

  async getDoctor(doctorUserId: string): Promise<Doctor | null> {
    const session = this.requireOwner(doctorUserId);
    if (session.user.role !== 'doctor') throw new Error('Doctor account required.');
    return (readData().doctors as Record<string, Doctor>)[doctorUserId] ?? null;
  }

  async listDoctorLinks(doctorUserId: string): Promise<Array<DoctorPatientLink & { patient_name: string; patient_email: string }>> {
    const session = this.requireOwner(doctorUserId);
    if (session.user.role !== 'doctor') throw new Error('Doctor account required.');
    const data = readData();
    const doctor = (data.doctors as Record<string, Doctor>)[doctorUserId];
    if (!doctor) throw new Error('Doctor profile is missing.');
    return list<DoctorPatientLink>(data, 'doctorPatientLinks')
      .filter((link) => link.doctor_id === doctor.id && link.status === 'active')
      .map((link) => {
        const patient = (data.profiles as Record<string, Profile>)[link.patient_id];
        if (!patient || patient.role !== 'patient') throw new Error('Linked patient profile is missing.');
        return { ...link, patient_name: patient.full_name, patient_email: patient.email };
      });
  }

  async linkPatientByCode(doctorUserId: string, rawCode: string): Promise<DoctorPatientLink> {
    const session = this.requireOwner(doctorUserId);
    if (session.user.role !== 'doctor') throw new Error('Doctor account required.');
    const code = rawCode.trim().toUpperCase();
    if (!code) throw new Error('Enter the patient access code.');

    const data = readData();
    const doctor = (data.doctors as Record<string, Doctor>)[doctorUserId];
    if (!doctor) throw new Error('Doctor profile is missing.');
    const codes = list<PatientAccessCode>(data, 'patientAccessCodes');
    const accessCode = codes.find(
      (row) => row.code === code && !row.used && Date.parse(row.expires_at) > Date.now(),
    );
    if (!accessCode) throw new Error('Invalid or expired access code.');

    const existing = list<DoctorPatientLink>(data, 'doctorPatientLinks').find(
      (link) => link.doctor_id === doctor.id && link.patient_id === accessCode.patient_id,
    );
    if (existing?.status === 'active') throw new Error('This patient is already linked.');

    accessCode.used = true;
    accessCode.used_by_doctor_id = doctor.id;
    const link: DoctorPatientLink = existing
      ? { ...existing, status: 'active', linked_at: new Date().toISOString() }
      : {
          id: uid(),
          doctor_id: doctor.id,
          patient_id: accessCode.patient_id,
          linked_at: new Date().toISOString(),
          status: 'active',
        };
    const links = list<DoctorPatientLink>(data, 'doctorPatientLinks');
    if (existing) links[links.indexOf(existing)] = link;
    else links.push(link);
    writeData(data);
    return link;
  }

  async createPrescription(prescription: DoctorPrescription, items: PrescriptionItem[]): Promise<void> {
    const session = this.requireUser();
    if (session.user.role !== 'doctor') throw new Error('Doctor account required.');
    const data = readData();
    const doctor = (data.doctors as Record<string, Doctor>)[session.user.id];
    if (!doctor || prescription.doctor_id !== doctor.id) throw new Error('Doctor profile does not match the prescription.');
    if (!list<DoctorPatientLink>(data, 'doctorPatientLinks').some(
      (link) => link.doctor_id === doctor.id && link.patient_id === prescription.patient_id && link.status === 'active',
    )) throw new Error('You must link this patient before creating a prescription.');
    if (items.length === 0) throw new Error('Add at least one medicine to the prescription.');
    if (items.some((item) => item.prescription_id !== prescription.id)) {
      throw new Error('Prescription items must belong to this prescription.');
    }
    if (list<DoctorPrescription>(data, 'doctorPrescriptions').some((row) => row.id === prescription.id)) {
      throw new Error('This prescription already exists.');
    }

    list<DoctorPrescription>(data, 'doctorPrescriptions').push(prescription);
    list<PrescriptionItem>(data, 'prescriptionItems').push(...items);
    writeData(data);
  }

  async listPatientPrescriptions(patientId: string): Promise<Array<DoctorPrescription & { items: PrescriptionItem[]; doctor_name: string }>> {
    const session = this.requireOwner(patientId);
    if (session.user.role !== 'patient') throw new Error('Patient account required.');
    const data = readData();
    return list<DoctorPrescription>(data, 'doctorPrescriptions')
      .filter((prescription) => prescription.patient_id === patientId)
      .map((prescription) => {
        const doctor = Object.values(data.doctors as Record<string, Doctor>).find((row) => row.id === prescription.doctor_id);
        if (!doctor) throw new Error('Prescription doctor profile is missing.');
        return {
          ...prescription,
          doctor_name: doctor.full_name,
          items: list<PrescriptionItem>(data, 'prescriptionItems').filter((item) => item.prescription_id === prescription.id),
        };
      });
  }

  async markPrescriptionDose(
    patientId: string,
    prescriptionId: string,
    itemId: string,
    doseKey: string,
    state: 'taken' | 'not_taken' | 'skipped',
  ): Promise<void> {
    const session = this.requireOwner(patientId);
    if (session.user.role !== 'patient') throw new Error('Patient account required.');
    if (!doseKey || doseKey.length > 40) throw new Error('Invalid dose entry.');
    const data = readData();
    const prescription = list<DoctorPrescription>(data, 'doctorPrescriptions').find(
      (row) => row.id === prescriptionId && row.patient_id === patientId,
    );
    const item = list<PrescriptionItem>(data, 'prescriptionItems').find(
      (row) => row.id === itemId && row.prescription_id === prescriptionId,
    );
    if (!prescription || !item) throw new Error('Prescription dose was not found.');
    item.taken_log = { ...item.taken_log, [doseKey]: state };
    writeData(data);
  }

  async listMedications(userId: string): Promise<Medication[]> {
    this.requireOwnerOrScope(userId, 'medical_history');
    return list<Medication>(readData(), 'medications').filter((row) => row.user_id === userId);
  }

  async getMedication(id: string): Promise<Medication | null> {
    const medication = list<Medication>(readData(), 'medications').find((row) => row.id === id);
    if (!medication) return null;
    this.requireOwnerOrScope(medication.user_id, 'medical_history');
    return medication;
  }

  async createMedication(medication: Medication): Promise<Medication> {
    this.requireOwner(medication.user_id);
    const data = readData();
    list<Medication>(data, 'medications').push(medication);
    writeData(data);
    return medication;
  }

  async updateMedication(medication: Medication): Promise<void> {
    this.requireOwner(medication.user_id);
    const data = readData();
    const rows = list<Medication>(data, 'medications');
    const index = rows.findIndex((row) => row.id === medication.id);
    if (index < 0) throw new Error('Medication not found');
    rows[index] = medication;
    writeData(data);
  }

  async deleteMedication(id: string): Promise<void> {
    const data = readData();
    const medication = list<Medication>(data, 'medications').find((row) => row.id === id);
    if (!medication) return;
    this.requireOwner(medication.user_id);
    data.medications = list<Medication>(data, 'medications').filter((row) => row.id !== id);
    data.schedules = list<MedicationSchedule>(data, 'schedules').filter((row) => row.medication_id !== id);
    data.doseLogs = list<DoseLog>(data, 'doseLogs').filter((row) => row.medication_id !== id);
    data.refillPlans = list<RefillPlan>(data, 'refillPlans').filter((row) => row.medication_id !== id);
    writeData(data);
  }

  async listSchedules(userId: string): Promise<MedicationSchedule[]> {
    this.requireOwnerOrScope(userId, 'medical_history');
    return list<MedicationSchedule>(readData(), 'schedules').filter((row) => row.user_id === userId);
  }

  async createSchedule(schedule: MedicationSchedule): Promise<MedicationSchedule> {
    this.requireOwner(schedule.user_id);
    const data = readData();
    list<MedicationSchedule>(data, 'schedules').push(schedule);
    writeData(data);
    return schedule;
  }

  async updateSchedule(schedule: MedicationSchedule): Promise<void> {
    this.requireOwner(schedule.user_id);
    const data = readData();
    const rows = list<MedicationSchedule>(data, 'schedules');
    const index = rows.findIndex((row) => row.id === schedule.id);
    if (index < 0) throw new Error('Schedule not found');
    rows[index] = schedule;
    writeData(data);
  }

  async deleteSchedule(id: string): Promise<void> {
    const data = readData();
    const schedule = list<MedicationSchedule>(data, 'schedules').find((row) => row.id === id);
    if (!schedule) return;
    this.requireOwner(schedule.user_id);
    data.schedules = list<MedicationSchedule>(data, 'schedules').filter((row) => row.id !== id);
    data.doseLogs = list<DoseLog>(data, 'doseLogs').filter((row) => row.schedule_id !== id);
    writeData(data);
  }

  async listDoseLogs(userId: string, fromDate: string, toDate: string): Promise<DoseLog[]> {
    this.requireOwnerOrScope(userId, 'dose_status');
    return list<DoseLog>(readData(), 'doseLogs').filter(
      (row) => row.user_id === userId && row.scheduled_date >= fromDate && row.scheduled_date <= toDate,
    );
  }

  async upsertDoseLog(log: DoseLog): Promise<DoseLog> {
    this.requireOwner(log.user_id);
    const data = readData();
    const rows = list<DoseLog>(data, 'doseLogs');
    const index = rows.findIndex(
      (row) =>
        row.schedule_id === log.schedule_id &&
        row.scheduled_date === log.scheduled_date &&
        row.scheduled_time === log.scheduled_time,
    );
    if (index < 0) rows.push(log);
    else rows[index] = { ...log, id: rows[index].id };
    writeData(data);
    return index < 0 ? log : rows[index];
  }

  async listRefillPlans(userId: string): Promise<RefillPlan[]> {
    this.requireOwnerOrScope(userId, 'refill_status');
    return list<RefillPlan>(readData(), 'refillPlans').filter((row) => row.user_id === userId);
  }

  async saveRefillPlan(plan: RefillPlan): Promise<RefillPlan> {
    this.requireOwner(plan.user_id);
    const data = readData();
    const rows = list<RefillPlan>(data, 'refillPlans');
    const index = rows.findIndex((row) => row.id === plan.id);
    if (index < 0) rows.push(plan);
    else rows[index] = plan;
    writeData(data);
    return plan;
  }

  async listReminderEvents(userId: string): Promise<ReminderEvent[]> {
    this.requireOwner(userId);
    return list<ReminderEvent>(readData(), 'reminderEvents').filter((row) => row.user_id === userId);
  }

  async saveReminderEvent(event: ReminderEvent): Promise<ReminderEvent> {
    this.requireOwner(event.user_id);
    const data = readData();
    const rows = list<ReminderEvent>(data, 'reminderEvents');
    const index = rows.findIndex((row) => row.dedup_key === event.dedup_key);
    if (index < 0) rows.push(event);
    else rows[index] = event;
    writeData(data);
    return event;
  }

  async listSafetyFlags(userId: string): Promise<SafetyFlag[]> {
    this.requireOwner(userId);
    return list<SafetyFlag>(readData(), 'safetyFlags').filter((row) => row.user_id === userId && row.status === 'open');
  }

  async createSafetyFlag(flag: SafetyFlag): Promise<SafetyFlag> {
    this.requireOwner(flag.user_id);
    const data = readData();
    list<SafetyFlag>(data, 'safetyFlags').push(flag);
    writeData(data);
    return flag;
  }

  async resolveSafetyFlag(id: string, resolutionType: 'confirmed' | 'edited'): Promise<void> {
    const data = readData();
    const flag = list<SafetyFlag>(data, 'safetyFlags').find((row) => row.id === id);
    if (!flag) return;
    this.requireOwner(flag.user_id);
    flag.status = 'resolved';
    flag.resolutionType = resolutionType;
    flag.resolved_at = new Date().toISOString();
    writeData(data);
  }

  async listInvitationsForPatient(patientId: string): Promise<CaregiverInvitation[]> {
    this.requireOwner(patientId);
    return list<CaregiverInvitation>(readData(), 'invitations').filter((row) => row.patient_id === patientId);
  }

  async listInvitationsForCaregiverEmail(email: string): Promise<CaregiverInvitation[]> {
    const session = this.requireUser();
    if (normalizeEmail(session.user.email) !== normalizeEmail(email)) throw new Error('forbidden');
    return list<CaregiverInvitation>(readData(), 'invitations').filter(
      (row) => normalizeEmail(row.caregiver_email) === normalizeEmail(email) && row.status === 'pending',
    );
  }

  async createInvitation(invitation: CaregiverInvitation): Promise<CaregiverInvitation> {
    this.requireOwner(invitation.patient_id);
    const data = readData();
    const rows = list<CaregiverInvitation>(data, 'invitations');
    if (rows.some((row) => row.token === invitation.token)) throw new Error('Invitation token already exists');
    rows.push(invitation);
    writeData(data);
    this.addAudit(invitation.patient_id, invitation.caregiver_email, 'invitation_sent', `Scopes requested: ${invitation.scopes.join(', ') || 'none'}`);
    return invitation;
  }

  async updateInvitationStatus(id: string, status: 'revoked'): Promise<void> {
    const data = readData();
    const invitation = list<CaregiverInvitation>(data, 'invitations').find((row) => row.id === id);
    if (!invitation) throw new Error('Invitation not found');
    this.requireOwner(invitation.patient_id);
    invitation.status = status;
    writeData(data);
    this.addAudit(invitation.patient_id, invitation.caregiver_email, 'invitation_revoked', 'Pending invitation revoked by patient');
  }

  async acceptInvitation(token: string, caregiverId: string): Promise<CaregiverPermission> {
    const session = this.requireOwner(caregiverId);
    if (session.user.role !== 'caregiver') throw new Error('forbidden');
    const data = readData();
    const invitation = list<CaregiverInvitation>(data, 'invitations').find((row) => row.token === token && row.status === 'pending');
    if (!invitation || normalizeEmail(invitation.caregiver_email) !== normalizeEmail(session.user.email)) {
      throw new Error('Invitation not found or does not belong to this caregiver');
    }
    const user = list<DemoUserRecord>(data, 'users').find((row) => row.id === invitation.patient_id);
    const permission: CaregiverPermission = {
      id: uid(),
      patient_id: invitation.patient_id,
      patient_name: user?.full_name ?? invitation.patient_name,
      caregiver_id: caregiverId,
      caregiver_email: session.user.email,
      scopes: [...invitation.scopes],
      status: 'active',
      granted_at: new Date().toISOString(),
      revoked_at: null,
    };
    invitation.status = 'accepted';
    invitation.accepted_at = new Date().toISOString();
    list<CaregiverPermission>(data, 'permissions').push(permission);
    writeData(data);
    this.addAudit(invitation.patient_id, invitation.caregiver_email, 'invitation_accepted', 'Caregiver accepted invitation');
    return permission;
  }

  async listPermissionsForPatient(patientId: string): Promise<CaregiverPermission[]> {
    this.requireOwner(patientId);
    return list<CaregiverPermission>(readData(), 'permissions').filter((row) => row.patient_id === patientId);
  }

  async listPermissionsForCaregiver(caregiverId: string): Promise<CaregiverPermission[]> {
    this.requireOwner(caregiverId);
    return list<CaregiverPermission>(readData(), 'permissions').filter((row) => row.caregiver_id === caregiverId);
  }

  async updatePermissionScopes(id: string, scopes: Scope[]): Promise<void> {
    const data = readData();
    const permission = list<CaregiverPermission>(data, 'permissions').find((row) => row.id === id);
    if (!permission) throw new Error('Permission not found');
    this.requireOwner(permission.patient_id);
    permission.scopes = [...new Set(scopes)];
    writeData(data);
    this.addAudit(permission.patient_id, permission.caregiver_email, 'scope_changed', `Scopes now: ${permission.scopes.join(', ') || 'none'}`);
  }

  async revokePermission(id: string): Promise<void> {
    const data = readData();
    const permission = list<CaregiverPermission>(data, 'permissions').find((row) => row.id === id);
    if (!permission) throw new Error('Permission not found');
    this.requireOwner(permission.patient_id);
    permission.status = 'revoked';
    permission.revoked_at = new Date().toISOString();
    writeData(data);
    this.addAudit(permission.patient_id, permission.caregiver_email, 'permission_revoked', 'Patient revoked caregiver access');
  }

  async listAuditEvents(patientId: string): Promise<AuditEvent[]> {
    this.requireOwner(patientId);
    return list<AuditEvent>(readData(), 'auditEvents').filter((row) => row.patient_id === patientId);
  }

  async listConsultations(userId: string): Promise<Consultation[]> {
    this.requireOwner(userId);
    return list<Consultation>(readData(), 'consultations').filter((row) => row.user_id === userId);
  }

  async createConsultation(consultation: Consultation): Promise<Consultation> {
    this.requireOwner(consultation.user_id);
    const data = readData();
    list<Consultation>(data, 'consultations').push(consultation);
    writeData(data);
    return consultation;
  }

  async updateConsultation(consultation: Consultation): Promise<void> {
    this.requireOwner(consultation.user_id);
    const data = readData();
    const rows = list<Consultation>(data, 'consultations');
    const index = rows.findIndex((row) => row.id === consultation.id);
    if (index < 0) throw new Error('Consultation not found');
    rows[index] = consultation;
    writeData(data);
  }

  async deleteConsultation(id: string): Promise<void> {
    const data = readData();
    const consultation = list<Consultation>(data, 'consultations').find((row) => row.id === id);
    if (!consultation) return;
    this.requireOwner(consultation.user_id);
    data.consultations = list<Consultation>(data, 'consultations').filter((row) => row.id !== id);
    writeData(data);
  }

  async getNotificationPreferences(userId: string): Promise<NotificationPreferences | null> {
    this.requireOwner(userId);
    return (dataRecord(readData(), 'notificationPreferences')[userId] as NotificationPreferences | undefined) ?? null;
  }

  async saveNotificationPreferences(preferences: NotificationPreferences): Promise<void> {
    this.requireOwner(preferences.user_id);
    const data = readData();
    (data as Record<string, unknown>).notificationPreferences = {
      ...dataRecord(data, 'notificationPreferences'),
      [preferences.user_id]: preferences,
    };
    writeData(data);
  }

  async listFeedbackSummary() {
    return readData().feedbackSummary as Awaited<ReturnType<Backend['listFeedbackSummary']>>;
  }

  async exportMyData(userId: string): Promise<ExportBundle> {
    this.requireOwner(userId);
    const data = readData();
    const profile = (data.profiles as Record<string, Profile>)[userId];
    const collect = <T extends { user_id: string }>(key: string) => list<T>(data, key).filter((row) => row.user_id === userId);
    const invitations = list<CaregiverInvitation>(data, 'invitations').filter((row) => row.patient_id === userId);
    const permissions = list<CaregiverPermission>(data, 'permissions').filter((row) => row.patient_id === userId);
    const audit = list<AuditEvent>(data, 'auditEvents').filter((row) => row.patient_id === userId);
    const doctor = (data.doctors as Record<string, Doctor>)[userId];
    const prescriptions = list<DoctorPrescription>(data, 'doctorPrescriptions').filter(
      (row) => row.patient_id === userId || row.doctor_id === doctor?.id,
    );
    const prescriptionIds = new Set(prescriptions.map((row) => row.id));
    return {
      generated_at: new Date().toISOString(),
      categories: ['profile', 'medications', 'dose_logs', 'refill_plans', 'safety_flags', 'consultations', 'caregivers', 'doctor_prescriptions', 'prescription_items'],
      data: {
        profile: profile ? [profile] : [],
        medications: collect<Medication>('medications'),
        dose_logs: collect<DoseLog>('doseLogs'),
        refill_plans: collect<RefillPlan>('refillPlans'),
        safety_flags: collect<SafetyFlag>('safetyFlags'),
        consultations: collect<Consultation>('consultations'),
        caregivers: [...invitations, ...permissions, ...audit],
        doctor_prescriptions: prescriptions,
        prescription_items: list<PrescriptionItem>(data, 'prescriptionItems').filter((row) => prescriptionIds.has(row.prescription_id)),
      },
    };
  }

  async getCaregiverView(caregiverId: string): Promise<CaregiverView> {
    const session = this.requireOwner(caregiverId);
    if (session.user.role !== 'caregiver') throw new Error('forbidden');
    const data = readData();
    const permissions = list<CaregiverPermission>(data, 'permissions').filter((row) => row.caregiver_id === caregiverId);
    const result: CaregiverView = {
      permissions,
      doses: [],
      refills: [],
      consultationSummaries: [],
      medicalHistories: [],
      revoked: [],
    };

    for (const permission of permissions) {
      const profile = (data.profiles as Record<string, Profile>)[permission.patient_id];
      const patientName = profile?.full_name ?? permission.patient_name ?? 'Patient';
      if (permission.status === 'revoked') {
        result.revoked.push({ patient_name: patientName });
        continue;
      }

      const medications = list<Medication>(data, 'medications').filter((row) => row.user_id === permission.patient_id);
      for (const scope of permission.scopes) {
        if (scope === 'dose_status') {
          const rows = list<DoseLog>(data, 'doseLogs')
            .filter((row) => row.user_id === permission.patient_id)
            .map((row) => {
              const medication = medications.find((entry) => entry.id === row.medication_id);
              return {
                medication_name: medication?.name ?? 'Medicine',
                strength: medication?.strength ?? '',
                scheduled_date: row.scheduled_date,
                scheduled_time: row.scheduled_time,
                state: row.state,
              };
            });
          if (rows.length) result.doses.push({ patient_name: patientName, rows });
        } else if (scope === 'refill_status') {
          const plans = list<RefillPlan>(data, 'refillPlans').filter((row) => row.user_id === permission.patient_id);
          const rows = plans.map((plan) => {
            const medication = medications.find((entry) => entry.id === plan.medication_id);
            return {
              medication_name: medication?.name ?? 'Medicine',
              quantity_remaining: medication?.quantitySupplied ?? 0,
              refill_threshold: medication?.refillThreshold ?? 0,
              status: plan.status,
            };
          });
          if (rows.length) result.refills.push({ patient_name: patientName, rows });
        } else if (scope === 'consultation_summary') {
          const rows = list<Consultation>(data, 'consultations')
            .filter((row) => row.user_id === permission.patient_id)
            .map((row) => ({
              provider_name: row.provider_name,
              consultation_date: row.consultation_date,
              follow_up: row.follow_up,
            }));
          if (rows.length) result.consultationSummaries.push({ patient_name: patientName, rows });
        } else if (scope === 'medical_history' && profile) {
          const rows = medications.map((medication) => ({
            medication_name: medication.name,
            strength: medication.strength,
            route: medication.route ?? '',
            directions: medication.directions ?? '',
            allergies: profile.allergies,
            notes: profile.medical_notes,
          }));
          if (rows.length) result.medicalHistories.push({ patient_name: patientName, rows });
        }
        this.addAudit(permission.patient_id, session.user.email, 'access_logged', `Caregiver viewed scope ${scope}`);
      }
    }
    return result;
  }
}

function dataRecord(data: DemoDb, key: string): Record<string, unknown> {
  const value = data[key];
  if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error(`Demo data is missing ${key}`);
  return value as Record<string, unknown>;
}

export const demoBackend = new DemoBackend();
