import type { Request, RequestHandler } from 'express';
import { doctorService } from './doctor.service.js';
import catchAsync from '../../utils/catchAsync.js';
import sendResponse from '../../utils/sendResponse.js';
import AppError from '../../errors/AppError.js';
import { getRequestDoctor } from '../../middlewares/requireDoctor.js';
import type {
  DoctorSearchSortField,
} from './doctor.interface.js';

const SORT_FIELDS: Record<string, DoctorSearchSortField> = {
  rating: 'rating',
  fee: 'consultationFee',
  consultationFee: 'consultationFee',
  experience: 'experienceYears',
  experienceYears: 'experienceYears',
  name: 'name',
  createdAt: 'createdAt',
};

const SORT_PRESETS: Record<
  string,
  { sortBy: DoctorSearchSortField; sortOrder: 'asc' | 'desc' }
> = {
  'rating-desc': { sortBy: 'rating', sortOrder: 'desc' },
  'rating-asc': { sortBy: 'rating', sortOrder: 'asc' },
  'fee-asc': { sortBy: 'consultationFee', sortOrder: 'asc' },
  'fee-desc': { sortBy: 'consultationFee', sortOrder: 'desc' },
  'consultationfee-asc': { sortBy: 'consultationFee', sortOrder: 'asc' },
  'consultationfee-desc': { sortBy: 'consultationFee', sortOrder: 'desc' },
  'experience-asc': { sortBy: 'experienceYears', sortOrder: 'asc' },
  'experience-desc': { sortBy: 'experienceYears', sortOrder: 'desc' },
  'experienceyears-asc': { sortBy: 'experienceYears', sortOrder: 'asc' },
  'experienceyears-desc': { sortBy: 'experienceYears', sortOrder: 'desc' },
  'name-asc': { sortBy: 'name', sortOrder: 'asc' },
  'name-desc': { sortBy: 'name', sortOrder: 'desc' },
  'createdat-asc': { sortBy: 'createdAt', sortOrder: 'asc' },
  'createdat-desc': { sortBy: 'createdAt', sortOrder: 'desc' },
};

const getSingleQueryValue = (
  value: unknown,
  name: string,
): string | undefined => {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'string') {
    throw new AppError(400, `${name} must be a single value`);
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

const parseFeeQuery = (value: unknown, name: string): number | undefined => {
  const raw = getSingleQueryValue(value, name);
  if (raw === undefined) {
    return undefined;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new AppError(400, `${name} must be a non-negative number`);
  }
  return parsed;
};

const parseIntegerQuery = (
  value: unknown,
  name: string,
  fallback: number,
  minimum: number,
  maximum?: number,
): number => {
  const raw = getSingleQueryValue(value, name);
  if (raw === undefined) {
    return fallback;
  }
  const parsed = Number(raw);
  if (
    !Number.isInteger(parsed) ||
    parsed < minimum ||
    (maximum !== undefined && parsed > maximum)
  ) {
    const range =
      maximum !== undefined
        ? `between ${minimum} and ${maximum}`
        : `at least ${minimum}`;
    throw new AppError(400, `${name} must be an integer ${range}`);
  }
  return parsed;
};

const parseDoctorSearchSort = (
  req: Request,
): { sortBy: DoctorSearchSortField; sortOrder: 'asc' | 'desc' } => {
  let sortBy: DoctorSearchSortField = 'rating';
  let sortOrder: 'asc' | 'desc' = 'desc';

  const rawSort = getSingleQueryValue(req.query.sort, 'sort');
  if (rawSort) {
    const preset = SORT_PRESETS[rawSort.toLowerCase()];
    if (preset) {
      sortBy = preset.sortBy;
      sortOrder = preset.sortOrder;
    } else {
      const field = SORT_FIELDS[rawSort];
      if (!field) {
        throw new AppError(
          400,
          `sort must be one of: ${Object.keys(SORT_PRESETS).join(', ')}`,
        );
      }
      sortBy = field;
      sortOrder = field === 'name' ? 'asc' : 'desc';
    }
  }

  const rawSortBy = getSingleQueryValue(req.query.sortBy, 'sortBy');
  if (rawSortBy) {
    const field = SORT_FIELDS[rawSortBy];
    if (!field) {
      throw new AppError(
        400,
        `sortBy must be one of: ${[...new Set(Object.values(SORT_FIELDS))].join(', ')}`,
      );
    }
    sortBy = field;
    if (!rawSort) {
      sortOrder = field === 'name' ? 'asc' : 'desc';
    }
  }

  const rawOrder =
    getSingleQueryValue(req.query.sortOrder, 'sortOrder') ??
    getSingleQueryValue(req.query.order, 'order');
  if (rawOrder) {
    const normalized = rawOrder.toLowerCase();
    if (normalized !== 'asc' && normalized !== 'desc') {
      throw new AppError(400, 'sortOrder must be either asc or desc');
    }
    sortOrder = normalized;
  }

  return { sortBy, sortOrder };
};

export const searchDoctors: RequestHandler = catchAsync(async (req, res) => {
  const department =
    getSingleQueryValue(req.query.department, 'department') ??
    getSingleQueryValue(req.query.specialization, 'specialization');
  const location =
    getSingleQueryValue(req.query.location, 'location') ??
    getSingleQueryValue(req.query.hospital, 'hospital');
  const minFee = parseFeeQuery(req.query.minFee, 'minFee');
  const maxFee = parseFeeQuery(req.query.maxFee, 'maxFee');

  if (minFee !== undefined && maxFee !== undefined && minFee > maxFee) {
    throw new AppError(400, 'minFee cannot be greater than maxFee');
  }

  const limit = parseIntegerQuery(req.query.limit, 'limit', 10, 1, 100);
  const rawSkip = getSingleQueryValue(req.query.skip, 'skip');
  let page: number;
  let skip: number;

  if (rawSkip !== undefined) {
    skip = parseIntegerQuery(req.query.skip, 'skip', 0, 0);
    const explicitPage = getSingleQueryValue(req.query.page, 'page');
    page =
      explicitPage !== undefined
        ? parseIntegerQuery(req.query.page, 'page', 1, 1)
        : Math.floor(skip / limit) + 1;
  } else {
    page = parseIntegerQuery(req.query.page, 'page', 1, 1);
    skip = (page - 1) * limit;
  }

  const { sortBy, sortOrder } = parseDoctorSearchSort(req);

  const result = await doctorService.searchDoctors({
    department,
    minFee,
    maxFee,
    location,
    sortBy,
    sortOrder,
    page,
    limit,
    skip,
  });

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Doctors retrieved successfully',
    data: result,
  });
});

export const getFeaturedDoctors: RequestHandler = catchAsync(
  async (req, res) => {
    let limit = 6;

    if (req.query.limit !== undefined) {
      const parsedLimit = Number(req.query.limit);
      if (!Number.isInteger(parsedLimit) || parsedLimit <= 0) {
        throw new AppError(400, 'Invalid limit parameter');
      }
      limit = parsedLimit;
    }

    const doctors = await doctorService.getFeaturedDoctors(limit);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Featured doctors retrieved successfully',
      data: doctors,
    });
  },
);

export const getDoctorAnalytics: RequestHandler = catchAsync(
  async (req, res) => {
    const doctor = getRequestDoctor(req);
    const analytics = await doctorService.getAnalytics(doctor._id);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Analytics retrieved successfully',
      data: analytics,
    });
  },
);
