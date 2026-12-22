import mongoose, { isObjectIdOrHexString } from 'mongoose';
import type { Types } from 'mongoose';
import AppError from '../../errors/AppError.js';
import { Doctor } from '../doctor/doctor.model.js';
import type { IDoctor } from '../doctor/doctor.interface.js';
import { Appointment } from './appointment.model.js';
import type {
  AppointmentAttendanceMark,
  AppointmentDoctorSummary,
  AppointmentPatientSummary,
  AppointmentResponse,
  AppointmentStatus,
  DoctorQueueAppointmentResponse,
  IAppointment,
} from './appointment.interface.js';

type DoctorSummaryDocument = Pick<
  IDoctor,
  | 'doctorId'
  | 'name'
  | 'specialization'
  | 'qualification'
  | 'hospital'
  | 'profileImage'
> & { _id: Types.ObjectId };

interface PatientUserDocument {
  _id: Types.ObjectId;
  name?: string;
}

export interface AppointmentQueueFilters {
  date?: string;
  status?: AppointmentStatus;
}

const DOCTOR_STATUS_TRANSITIONS: Partial<
  Record<AppointmentStatus, AppointmentStatus>
> = {
  Pending: 'In-Progress',
  'In-Progress': 'Completed',
};

const attachDoctors = async (
  appointments: IAppointment[],
): Promise<AppointmentResponse[]> => {
  if (appointments.length === 0) {
    return [];
  }

  const doctorIds = [
    ...new Set(appointments.map((appointment) => String(appointment.doctor))),
  ];
  const doctors = await Doctor.find({ _id: { $in: doctorIds } })
    .select({
      doctorId: 1,
      name: 1,
      specialization: 1,
      qualification: 1,
      hospital: 1,
      profileImage: 1,
    })
    .lean<DoctorSummaryDocument[]>();

  const doctorsById = new Map<string, AppointmentDoctorSummary>(
    doctors.map((doctor) => [
      String(doctor._id),
      {
        _id: doctor._id,
        doctorId: doctor.doctorId,
        name: doctor.name,
        specialization: doctor.specialization,
        qualification: doctor.qualification,
        hospital: doctor.hospital,
        profileImage: doctor.profileImage ?? '',
      },
    ]),
  );

  return appointments.map(({ doctor, calendarEventId: _ceid, ...appointment }) => ({
    ...appointment,
    doctor: doctorsById.get(String(doctor)) ?? null,
  }));
};

const attachPatients = async (
  appointments: IAppointment[],
): Promise<DoctorQueueAppointmentResponse[]> => {
  if (appointments.length === 0) {
    return [];
  }

  const patientIds = [
    ...new Map(
      appointments.map((appointment) => [
        String(appointment.patient),
        appointment.patient,
      ]),
    ).values(),
  ];

  const users = await mongoose.connection
    .collection('user')
    .find<PatientUserDocument>(
      { _id: { $in: patientIds } },
      { projection: { _id: 1, name: 1 } },
    )
    .toArray();

  const patientsById = new Map<string, AppointmentPatientSummary>(
    users.map((user) => [
      String(user._id),
      {
        _id: user._id,
        name: user.name ?? '',
      },
    ]),
  );

  return appointments.map(({ patient, doctor: _doctor, calendarEventId: _ceid, ...appointment }) => ({
    ...appointment,
    attendance: appointment.attendance ?? 'Pending',
    patient: patientsById.get(String(patient)) ?? null,
  }));
};

const getAppointmentsByPatient = async (
  patientId: Types.ObjectId,
): Promise<AppointmentResponse[]> => {
  const appointments = await Appointment.find({ patient: patientId })
    .sort({ date: 1, startTime: 1, createdAt: 1 })
    .lean<IAppointment[]>();

  return attachDoctors(appointments);
};

const getAppointmentByIdForPatient = async (
  appointmentId: string,
  patientId: Types.ObjectId,
): Promise<AppointmentResponse> => {
  if (!isObjectIdOrHexString(appointmentId)) {
    throw new AppError(400, 'Invalid appointment ID');
  }

  const appointment = await Appointment.findOne({
    _id: appointmentId,
    patient: patientId,
  }).lean<IAppointment>();

  if (!appointment) {
    throw new AppError(404, 'Appointment not found');
  }

  const [result] = await attachDoctors([appointment]);
  return result;
};

const cancelPendingAppointmentForPatient = async (
  appointmentId: string,
  patientId: Types.ObjectId,
): Promise<AppointmentResponse> => {
  if (!isObjectIdOrHexString(appointmentId)) {
    throw new AppError(400, 'Invalid appointment ID');
  }

  const appointment = await Appointment.findOneAndUpdate(
    {
      _id: appointmentId,
      patient: patientId,
      status: 'Pending',
    },
    {
      $set: {
        status: 'Cancelled',
        cancelledAt: new Date(),
      },
    },
    { returnDocument: 'after' },
  ).lean<IAppointment>();

  if (!appointment) {
    const existing = await Appointment.findOne({
      _id: appointmentId,
      patient: patientId,
    })
      .select({ status: 1 })
      .lean<Pick<IAppointment, 'status'>>();

    if (!existing) {
      throw new AppError(404, 'Appointment not found');
    }

    throw new AppError(
      409,
      `Only pending appointments can be cancelled (current status: ${existing.status})`,
    );
  }

  const [result] = await attachDoctors([appointment]);
  return result;
};

const getDoctorQueue = async (
  doctorId: Types.ObjectId,
  filters: AppointmentQueueFilters = {},
): Promise<DoctorQueueAppointmentResponse[]> => {
  const query: {
    doctor: Types.ObjectId;
    date?: string;
    status?: AppointmentStatus;
  } = { doctor: doctorId };

  if (filters.date) {
    query.date = filters.date;
  }
  if (filters.status) {
    query.status = filters.status;
  }

  const appointments = await Appointment.find(query)
    .sort({ date: 1, startTime: 1, createdAt: 1 })
    .lean<IAppointment[]>();

  return attachPatients(appointments);
};

const updateAppointmentStatusForDoctor = async (
  appointmentId: string,
  doctorId: Types.ObjectId,
  nextStatus: AppointmentStatus,
): Promise<DoctorQueueAppointmentResponse> => {
  if (!isObjectIdOrHexString(appointmentId)) {
    throw new AppError(400, 'Invalid appointment ID');
  }

  const existing = await Appointment.findOne({
    _id: appointmentId,
    doctor: doctorId,
  })
    .select({ status: 1 })
    .lean<Pick<IAppointment, 'status'>>();

  if (!existing) {
    throw new AppError(404, 'Appointment not found');
  }

  const allowedNextStatus = DOCTOR_STATUS_TRANSITIONS[existing.status];

  if (!allowedNextStatus) {
    throw new AppError(
      409,
      `Appointment with status ${existing.status} cannot be progressed`,
    );
  }

  if (nextStatus !== allowedNextStatus) {
    throw new AppError(
      409,
      `Invalid status transition from ${existing.status} to ${nextStatus}. Allowed next status: ${allowedNextStatus}`,
    );
  }

  const appointment = await Appointment.findOneAndUpdate(
    {
      _id: appointmentId,
      doctor: doctorId,
      status: existing.status,
    },
    {
      $set: {
        status: nextStatus,
      },
    },
    { returnDocument: 'after' },
  ).lean<IAppointment>();

  if (!appointment) {
    throw new AppError(
      409,
      'Appointment status changed concurrently. Please try again',
    );
  }

  const [result] = await attachPatients([appointment]);
  return result;
};

const markAppointmentAttendanceForDoctor = async (
  appointmentId: string,
  doctorId: Types.ObjectId,
  attendance: AppointmentAttendanceMark,
): Promise<DoctorQueueAppointmentResponse> => {
  if (!isObjectIdOrHexString(appointmentId)) {
    throw new AppError(400, 'Invalid appointment ID');
  }

  const appointment = await Appointment.findOneAndUpdate(
    {
      _id: appointmentId,
      doctor: doctorId,
    },
    {
      $set: {
        attendance,
        attendanceMarkedAt: new Date(),
      },
    },
    { returnDocument: 'after' },
  ).lean<IAppointment>();

  if (!appointment) {
    throw new AppError(404, 'Appointment not found');
  }

  const [result] = await attachPatients([appointment]);
  return result;
};

export const appointmentService = {
  getAppointmentsByPatient,
  getAppointmentByIdForPatient,
  cancelPendingAppointmentForPatient,
  getDoctorQueue,
  updateAppointmentStatusForDoctor,
  markAppointmentAttendanceForDoctor,
};
