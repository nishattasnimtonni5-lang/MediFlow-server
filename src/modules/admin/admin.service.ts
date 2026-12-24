import mongoose, { isObjectIdOrHexString, Types } from 'mongoose';
import AppError from '../../errors/AppError.js';
import { Appointment } from '../appointment/appointment.model.js';
import {
  APPOINTMENT_STATUSES,
  type AppointmentStatus,
  type IAppointment,
} from '../appointment/appointment.interface.js';
import { Doctor } from '../doctor/doctor.model.js';
import type { IDoctor } from '../doctor/doctor.interface.js';
import type {
  AdminAnalyticsResponse,
  AdminAppointmentDoctorSummary,
  AdminAppointmentFilters,
  AdminAppointmentPatientSummary,
  AdminAppointmentResponse,
  AdminAppointmentStatusCounts,
  AdminDoctorDetailResponse,
  AdminDoctorFilters,
  AdminDoctorResponse,
  AdminPatientFilters,
  AdminPatientResponse,
  AdminSpecializationStat,
  LinkedUserAccount,
} from './admin.interface.js';
import { getRecordId } from './admin.validation.js';

type DoctorRecord = IDoctor & { _id: Types.ObjectId };

interface AdminUserRecord {
  _id: Types.ObjectId;
  name?: string;
  email?: string;
  emailVerified?: boolean;
  role?: string;
  image?: string | null;
  isSuspended?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

interface AppointmentPatientRecord {
  _id: Types.ObjectId;
  name?: string;
  email?: string;
}

type AppointmentDoctorRecord = Pick<
  IDoctor,
  | 'doctorId'
  | 'name'
  | 'specialization'
  | 'hospital'
  | 'isVerified'
  | 'isSuspended'
> & { _id: Types.ObjectId };

interface AppointmentAnalyticsFacets {
  totals: Array<{
    totalAppointments: number;
    totalConsultationFees: number;
  }>;
  byStatus: Array<{
    _id: AppointmentStatus;
    count: number;
  }>;
  daily: Array<{
    _id: string;
    total: number;
  }>;
  weekly: Array<{
    _id: {
      year: number;
      week: number;
    };
    total: number;
  }>;
  monthly: Array<{
    _id: string;
    total: number;
  }>;
  specializations: Array<{
    _id: string;
    appointmentCount: number;
  }>;
}

interface DoctorAnalyticsFacets {
  totals: Array<{
    totalDoctors: number;
    verifiedDoctors: number;
    suspendedDoctors: number;
  }>;
  specializations: Array<{
    _id: string;
    doctorCount: number;
  }>;
}

const PATIENT_PROJECTION: Record<string, 0 | 1> = {
  _id: 1,
  name: 1,
  email: 1,
  emailVerified: 1,
  image: 1,
  isSuspended: 1,
  createdAt: 1,
  updatedAt: 1,
};

const ACCOUNT_PROJECTION: Record<string, 0 | 1> = {
  _id: 1,
  name: 1,
  email: 1,
  role: 1,
  emailVerified: 1,
  isSuspended: 1,
  createdAt: 1,
  updatedAt: 1,
};

const escapeRegex = (value: string): string => {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

const toDoctorResponse = (doctor: DoctorRecord): AdminDoctorResponse => {
  const { isSuspended, ...rest } = doctor;
  return {
    ...rest,
    isSuspended: isSuspended === true,
  };
};

const toPatientResponse = (user: AdminUserRecord): AdminPatientResponse => ({
  _id: user._id,
  name: user.name ?? '',
  email: user.email ?? '',
  emailVerified: user.emailVerified === true,
  role: 'patient',
  image: typeof user.image === 'string' ? user.image : null,
  isSuspended: user.isSuspended === true,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

const getLinkedUserAccount = async (
  userId: string,
): Promise<LinkedUserAccount | null> => {
  if (!isObjectIdOrHexString(userId)) {
    return null;
  }

  const user = await mongoose.connection
    .collection('user')
    .findOne<AdminUserRecord>(
      { _id: new Types.ObjectId(userId) },
      { projection: ACCOUNT_PROJECTION },
    );

  if (!user) {
    return null;
  }

  return {
    _id: user._id,
    name: user.name ?? '',
    email: user.email ?? '',
    role: user.role ?? '',
    emailVerified: user.emailVerified === true,
    isSuspended: user.isSuspended === true,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
};

const listDoctors = async (
  filters: AdminDoctorFilters,
): Promise<AdminDoctorResponse[]> => {
  const query: {
    isVerified?: boolean;
    isSuspended?: boolean | { $ne: true };
    $or?: Array<Record<string, { $regex: string; $options: string }>>;
  } = {};

  if (filters.isVerified !== undefined) {
    query.isVerified = filters.isVerified;
  }

  if (filters.isSuspended !== undefined) {
    query.isSuspended = filters.isSuspended ? true : { $ne: true };
  }

  if (filters.search) {
    const escaped = escapeRegex(filters.search);
    query.$or = [
      { name: { $regex: escaped, $options: 'i' } },
      { email: { $regex: escaped, $options: 'i' } },
      { doctorId: { $regex: escaped, $options: 'i' } },
      { specialization: { $regex: escaped, $options: 'i' } },
      { hospital: { $regex: escaped, $options: 'i' } },
      { city: { $regex: escaped, $options: 'i' } },
    ];
  }

  const doctors = await Doctor.find(query)
    .sort({ createdAt: -1, _id: -1 })
    .lean<DoctorRecord[]>();

  return doctors.map(toDoctorResponse);
};

const getDoctorDetail = async (
  doctorId: string,
): Promise<AdminDoctorDetailResponse> => {
  const id = getRecordId(doctorId, 'doctor');

  const doctor = await Doctor.findById(id).lean<DoctorRecord>();
  if (!doctor) {
    throw new AppError(404, 'Doctor not found');
  }

  const account = await getLinkedUserAccount(doctor.userId);

  return {
    ...toDoctorResponse(doctor),
    account,
  };
};

const setDoctorVerification = async (
  doctorId: string,
  isVerified: boolean,
): Promise<AdminDoctorResponse> => {
  const id = getRecordId(doctorId, 'doctor');

  const updated = await Doctor.findByIdAndUpdate(
    id,
    { $set: { isVerified } },
    { returnDocument: 'after', runValidators: true },
  ).lean<DoctorRecord>();

  if (!updated) {
    throw new AppError(404, 'Doctor not found');
  }

  return toDoctorResponse(updated);
};

const setDoctorSuspension = async (
  doctorId: string,
  isSuspended: boolean,
): Promise<AdminDoctorResponse> => {
  const id = getRecordId(doctorId, 'doctor');

  const doctor = await Doctor.findById(id)
    .select({ userId: 1 })
    .lean<Pick<IDoctor, 'userId'> & { _id: Types.ObjectId }>();

  if (!doctor) {
    throw new AppError(404, 'Doctor not found');
  }

  const updated = await Doctor.findByIdAndUpdate(
    id,
    { $set: { isSuspended } },
    { returnDocument: 'after', runValidators: true },
  ).lean<DoctorRecord>();

  if (!updated) {
    throw new AppError(404, 'Doctor not found');
  }

  if (typeof doctor.userId === 'string' && isObjectIdOrHexString(doctor.userId)) {
    await mongoose.connection.collection('user').updateOne(
      { _id: new Types.ObjectId(doctor.userId), role: 'doctor' },
      { $set: { isSuspended, updatedAt: new Date() } },
    );
  }

  return toDoctorResponse(updated);
};

const listPatients = async (
  filters: AdminPatientFilters,
): Promise<AdminPatientResponse[]> => {
  const query: {
    role: 'patient';
    isSuspended?: boolean | { $ne: true };
    $or?: Array<Record<string, { $regex: string; $options: string }>>;
  } = { role: 'patient' };

  if (filters.isSuspended !== undefined) {
    query.isSuspended = filters.isSuspended ? true : { $ne: true };
  }

  if (filters.search) {
    const escaped = escapeRegex(filters.search);
    query.$or = [
      { name: { $regex: escaped, $options: 'i' } },
      { email: { $regex: escaped, $options: 'i' } },
    ];
  }

  const users = await mongoose.connection
    .collection('user')
    .find<AdminUserRecord>(query, { projection: PATIENT_PROJECTION })
    .sort({ createdAt: -1, _id: -1 })
    .toArray();

  return users.map(toPatientResponse);
};

const getPatientDetail = async (
  patientId: string,
): Promise<AdminPatientResponse> => {
  const id = getRecordId(patientId, 'patient');

  const user = await mongoose.connection
    .collection('user')
    .findOne<AdminUserRecord>(
      { _id: new Types.ObjectId(id), role: 'patient' },
      { projection: PATIENT_PROJECTION },
    );

  if (!user) {
    throw new AppError(404, 'Patient not found');
  }

  return toPatientResponse(user);
};

const setPatientSuspension = async (
  patientId: string,
  isSuspended: boolean,
): Promise<AdminPatientResponse> => {
  const id = getRecordId(patientId, 'patient');
  const filter = { _id: new Types.ObjectId(id), role: 'patient' };

  const updated = await mongoose.connection
    .collection('user')
    .findOneAndUpdate(
      filter,
      { $set: { isSuspended, updatedAt: new Date() } },
      { returnDocument: 'after', projection: PATIENT_PROJECTION },
    );

  if (!updated) {
    throw new AppError(404, 'Patient not found');
  }

  return toPatientResponse(updated as AdminUserRecord);
};

const listAppointments = async (
  filters: AdminAppointmentFilters,
): Promise<AdminAppointmentResponse[]> => {
  const query: { date?: string; status?: AdminAppointmentFilters['status'] } =
    {};

  if (filters.date) {
    query.date = filters.date;
  }

  if (filters.status) {
    query.status = filters.status;
  }

  const appointments = await Appointment.find(query)
    .sort({ date: -1, startTime: -1, createdAt: -1 })
    .lean<Array<IAppointment & { _id: Types.ObjectId }>>();

  if (appointments.length === 0) {
    return [];
  }

  const doctorIds = [
    ...new Map(
      appointments.map((appointment) => [
        String(appointment.doctor),
        appointment.doctor,
      ]),
    ).values(),
  ];

  const patientIds = [
    ...new Map(
      appointments.map((appointment) => [
        String(appointment.patient),
        appointment.patient,
      ]),
    ).values(),
  ];

  const doctors = await Doctor.find({ _id: { $in: doctorIds } })
    .select({
      doctorId: 1,
      name: 1,
      specialization: 1,
      hospital: 1,
      isVerified: 1,
      isSuspended: 1,
    })
    .lean<AppointmentDoctorRecord[]>();

  const doctorSummaries = new Map<string, AdminAppointmentDoctorSummary>(
    doctors.map((doctor) => [
      String(doctor._id),
      {
        _id: doctor._id,
        doctorId: doctor.doctorId,
        name: doctor.name,
        specialization: doctor.specialization,
        hospital: doctor.hospital,
        isVerified: doctor.isVerified === true,
        isSuspended: doctor.isSuspended === true,
      },
    ]),
  );

  const users = await mongoose.connection
    .collection('user')
    .find<AppointmentPatientRecord>(
      { _id: { $in: patientIds } },
      { projection: { _id: 1, name: 1, email: 1 } },
    )
    .toArray();

  const patientSummaries = new Map<string, AdminAppointmentPatientSummary>(
    users.map((user) => [
      String(user._id),
      {
        _id: user._id,
        name: user.name ?? '',
        email: user.email ?? '',
      },
    ]),
  );

  return appointments.map((appointment) => {
    const { patient, doctor, ...rest } = appointment;

    return {
      ...rest,
      attendance: appointment.attendance ?? 'Pending',
      doctor: doctorSummaries.get(String(doctor)) ?? null,
      patient: patientSummaries.get(String(patient)) ?? null,
    };
  });
};

const createEmptyStatusCounts = (): AdminAppointmentStatusCounts => {
  const counts = {} as AdminAppointmentStatusCounts;

  for (const status of APPOINTMENT_STATUSES) {
    counts[status] = 0;
  }

  return counts;
};

const getAnalytics = async (): Promise<AdminAnalyticsResponse> => {
  const patientCountPromise = mongoose.connection
    .collection('user')
    .countDocuments({ role: 'patient' });

  const appointmentAnalyticsPromise =
    Appointment.aggregate<AppointmentAnalyticsFacets>([
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                totalAppointments: { $sum: 1 },
                totalConsultationFees: { $sum: '$consultationFee' },
              },
            },
          ],
          byStatus: [
            {
              $group: {
                _id: '$status',
                count: { $sum: 1 },
              },
            },
          ],
          daily: [
            { $match: { date: { $type: 'string' } } },
            {
              $group: {
                _id: '$date',
                total: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
          ],
          weekly: [
            { $match: { date: { $type: 'string' } } },
            {
              $addFields: {
                appointmentDate: {
                  $dateFromString: {
                    dateString: '$date',
                    onError: null,
                  },
                },
              },
            },
            { $match: { appointmentDate: { $ne: null } } },
            {
              $group: {
                _id: {
                  year: { $isoWeekYear: '$appointmentDate' },
                  week: { $isoWeek: '$appointmentDate' },
                },
                total: { $sum: 1 },
              },
            },
            { $sort: { '_id.year': 1, '_id.week': 1 } },
          ],
          monthly: [
            { $match: { date: { $type: 'string' } } },
            {
              $addFields: {
                appointmentDate: {
                  $dateFromString: {
                    dateString: '$date',
                    onError: null,
                  },
                },
              },
            },
            { $match: { appointmentDate: { $ne: null } } },
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: '%Y-%m',
                    date: '$appointmentDate',
                  },
                },
                total: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
          ],
          specializations: [
            {
              $lookup: {
                from: 'doctors',
                localField: 'doctor',
                foreignField: '_id',
                as: 'doctorDoc',
              },
            },
            { $unwind: '$doctorDoc' },
            {
              $match: {
                'doctorDoc.specialization': { $type: 'string', $ne: '' },
              },
            },
            {
              $group: {
                _id: '$doctorDoc.specialization',
                appointmentCount: { $sum: 1 },
              },
            },
            { $sort: { appointmentCount: -1, _id: 1 } },
          ],
        },
      },
    ]);

  const doctorAnalyticsPromise = Doctor.aggregate<DoctorAnalyticsFacets>([
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              totalDoctors: { $sum: 1 },
              verifiedDoctors: {
                $sum: { $cond: [{ $eq: ['$isVerified', true] }, 1, 0] },
              },
              suspendedDoctors: {
                $sum: { $cond: [{ $eq: ['$isSuspended', true] }, 1, 0] },
              },
            },
          },
        ],
        specializations: [
          {
            $match: {
              specialization: { $type: 'string', $ne: '' },
            },
          },
          {
            $group: {
              _id: '$specialization',
              doctorCount: { $sum: 1 },
            },
          },
          { $sort: { doctorCount: -1, _id: 1 } },
        ],
      },
    },
  ]);

  const [totalRegisteredPatients, appointmentAnalytics, doctorAnalytics] =
    await Promise.all([
      patientCountPromise,
      appointmentAnalyticsPromise,
      doctorAnalyticsPromise,
    ]);

  const appointmentFacets = appointmentAnalytics[0];
  const appointmentTotals = appointmentFacets?.totals[0] ?? {
    totalAppointments: 0,
    totalConsultationFees: 0,
  };

  const appointmentsByStatus = createEmptyStatusCounts();
  for (const row of appointmentFacets?.byStatus ?? []) {
    if ((APPOINTMENT_STATUSES as readonly string[]).includes(row._id)) {
      appointmentsByStatus[row._id] = row.count;
    }
  }

  const daily = (appointmentFacets?.daily ?? []).map((row) => ({
    date: row._id,
    total: row.total,
  }));

  const weekly = (appointmentFacets?.weekly ?? []).map((row) => ({
    year: row._id.year,
    week: row._id.week,
    total: row.total,
  }));

  const monthly = (appointmentFacets?.monthly ?? []).map((row) => ({
    month: row._id,
    total: row.total,
  }));

  const doctorFacets = doctorAnalytics[0];
  const doctorTotals = doctorFacets?.totals[0] ?? {
    totalDoctors: 0,
    verifiedDoctors: 0,
    suspendedDoctors: 0,
  };

  const specializationStats = new Map<string, AdminSpecializationStat>();

  for (const row of doctorFacets?.specializations ?? []) {
    specializationStats.set(row._id, {
      specialization: row._id,
      doctorCount: row.doctorCount,
      appointmentCount: 0,
    });
  }

  for (const row of appointmentFacets?.specializations ?? []) {
    const existing = specializationStats.get(row._id);

    if (existing) {
      existing.appointmentCount = row.appointmentCount;
    } else {
      specializationStats.set(row._id, {
        specialization: row._id,
        doctorCount: 0,
        appointmentCount: row.appointmentCount,
      });
    }
  }

  const popularSpecializations = [...specializationStats.values()].sort(
    (left, right) =>
      right.appointmentCount - left.appointmentCount ||
      right.doctorCount - left.doctorCount ||
      left.specialization.localeCompare(right.specialization),
  );

  return {
    generatedAt: new Date(),
    patients: {
      totalRegistered: totalRegisteredPatients,
    },
    doctors: {
      totalRegistered: doctorTotals.totalDoctors,
      verified: doctorTotals.verifiedDoctors,
      suspended: doctorTotals.suspendedDoctors,
    },
    appointments: {
      total: appointmentTotals.totalAppointments,
      byStatus: appointmentsByStatus,
      potentialRevenue: {
        amount: appointmentTotals.totalConsultationFees,
        label:
          'Potential revenue from appointment consultation fees — not actual collected payments',
        isActualCollectedPayments: false,
      },
    },
    popularSpecializations,
    appointmentStatistics: {
      daily,
      weekly,
      monthly,
    },
  };
};

export const adminService = {
  listDoctors,
  getDoctorDetail,
  setDoctorVerification,
  setDoctorSuspension,
  listPatients,
  getPatientDetail,
  setPatientSuspension,
  listAppointments,
  getAnalytics,
};
