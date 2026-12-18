import type { Request, RequestHandler } from 'express';
import catchAsync from '../../utils/catchAsync.js';
import sendResponse from '../../utils/sendResponse.js';
import { adminService } from './admin.service.js';
import {
  getRecordId,
  getRequiredBooleanField,
  parseOptionalBooleanQuery,
  parseOptionalDateQuery,
  parseOptionalSearch,
  parseOptionalStatusQuery,
  readStrictBody,
} from './admin.validation.js';

const getDoctorId = (req: Request): string =>
  getRecordId(req.params.id, 'doctor');

const getPatientId = (req: Request): string =>
  getRecordId(req.params.id, 'patient');

export const getAdminDoctors: RequestHandler = catchAsync(async (req, res) => {
  const doctors = await adminService.listDoctors({
    search: parseOptionalSearch(req.query.search),
    isVerified: parseOptionalBooleanQuery(req.query.isVerified, 'isVerified'),
    isSuspended: parseOptionalBooleanQuery(
      req.query.isSuspended,
      'isSuspended',
    ),
  });

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Doctors retrieved successfully',
    data: doctors,
  });
});

export const getAdminDoctorById: RequestHandler = catchAsync(async (req, res) => {
  const doctor = await adminService.getDoctorDetail(getDoctorId(req));

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Doctor retrieved successfully',
    data: doctor,
  });
});

export const updateAdminDoctorVerification: RequestHandler = catchAsync(
  async (req, res) => {
    const body = readStrictBody(req.body, ['isVerified']);
    const isVerified = getRequiredBooleanField(body, 'isVerified');
    const doctor = await adminService.setDoctorVerification(
      getDoctorId(req),
      isVerified,
    );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Doctor verification updated successfully',
      data: doctor,
    });
  },
);

export const updateAdminDoctorSuspension: RequestHandler = catchAsync(
  async (req, res) => {
    const body = readStrictBody(req.body, ['isSuspended']);
    const isSuspended = getRequiredBooleanField(body, 'isSuspended');
    const doctor = await adminService.setDoctorSuspension(
      getDoctorId(req),
      isSuspended,
    );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Doctor suspension status updated successfully',
      data: doctor,
    });
  },
);

export const getAdminPatients: RequestHandler = catchAsync(async (req, res) => {
  const patients = await adminService.listPatients({
    search: parseOptionalSearch(req.query.search),
    isSuspended: parseOptionalBooleanQuery(
      req.query.isSuspended,
      'isSuspended',
    ),
  });

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Patients retrieved successfully',
    data: patients,
  });
});

export const getAdminPatientById: RequestHandler = catchAsync(
  async (req, res) => {
    const patient = await adminService.getPatientDetail(getPatientId(req));

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Patient retrieved successfully',
      data: patient,
    });
  },
);

export const updateAdminPatientSuspension: RequestHandler = catchAsync(
  async (req, res) => {
    const body = readStrictBody(req.body, ['isSuspended']);
    const isSuspended = getRequiredBooleanField(body, 'isSuspended');
    const patient = await adminService.setPatientSuspension(
      getPatientId(req),
      isSuspended,
    );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Patient suspension status updated successfully',
      data: patient,
    });
  },
);

export const getAdminAppointments: RequestHandler = catchAsync(
  async (req, res) => {
    const appointments = await adminService.listAppointments({
      date: parseOptionalDateQuery(req.query.date),
      status: parseOptionalStatusQuery(req.query.status),
    });

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Appointments retrieved successfully',
      data: appointments,
    });
  },
);

export const getAdminAnalytics: RequestHandler = catchAsync(
  async (_req, res) => {
    const analytics = await adminService.getAnalytics();

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Analytics retrieved successfully',
      data: analytics,
    });
  },
);
