import type { Types } from 'mongoose';
import AppError from '../../errors/AppError.js';
import type {
  BloodDonorProfileResponse,
  BloodDonorRegistrationInput,
  BloodDonorSearchDonor,
  BloodDonorSearchParams,
  BloodDonorSearchResponse,
  BloodDonorUpdateInput,
  IBloodDonor,
} from './blood-donor.interface.js';
import { BloodDonor } from './blood-donor.model.js';

type BloodDonorDocument = IBloodDonor & { _id: Types.ObjectId };

interface BloodDonorSearchDocument {
  _id: Types.ObjectId;
  bloodGroup: BloodDonorSearchDonor['bloodGroup'];
  district: string;
  cityArea: string;
  availabilityStatus: 'Available';
  contactNumber: string;
}

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const toIsoDate = (value: Date | string | undefined): string =>
  value instanceof Date ? value.toISOString() : new Date(value ?? 0).toISOString();

const toOptionalIsoDate = (
  value: Date | string | null | undefined,
): string | null => {
  if (!value) {
    return null;
  }

  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
};

const toProfileResponse = (
  donor: BloodDonorDocument,
): BloodDonorProfileResponse => ({
  _id: String(donor._id),
  bloodGroup: donor.bloodGroup,
  district: donor.district,
  cityArea: donor.cityArea,
  contactNumber: donor.contactNumber,
  availabilityStatus: donor.availabilityStatus,
  isActive: donor.isActive === true,
  consentGiven: donor.consentGiven === true,
  consentAcceptedAt: toIsoDate(donor.consentAcceptedAt),
  optedOutAt: toOptionalIsoDate(donor.optedOutAt),
  createdAt: toIsoDate(donor.createdAt),
  updatedAt: toIsoDate(donor.updatedAt),
});

const toSearchDonor = (
  donor: BloodDonorSearchDocument,
): BloodDonorSearchDonor => ({
  _id: String(donor._id),
  bloodGroup: donor.bloodGroup,
  district: donor.district,
  cityArea: donor.cityArea,
  availabilityStatus: 'Available',
  contactNumber: donor.contactNumber,
});

const getMyProfile = async (
  userId: Types.ObjectId,
): Promise<BloodDonorProfileResponse | null> => {
  const donor = await BloodDonor.findOne({ userId }).lean<BloodDonorDocument | null>();
  return donor ? toProfileResponse(donor) : null;
};

const registerOrReactivate = async (
  userId: Types.ObjectId,
  input: BloodDonorRegistrationInput,
): Promise<{
  profile: BloodDonorProfileResponse;
  reactivated: boolean;
}> => {
  const existing = await BloodDonor.findOne({ userId }).lean<BloodDonorDocument | null>();

  if (existing && existing.isActive === true) {
    throw new AppError(409, 'You already have an active blood donor profile');
  }

  const now = new Date();
  const donorFields = {
    ...input,
    isActive: true,
    consentGiven: true,
    consentAcceptedAt: now,
    optedOutAt: null,
  };

  if (existing) {
    const updated = await BloodDonor.findByIdAndUpdate(
      existing._id,
      { $set: donorFields },
      { returnDocument: 'after', runValidators: true },
    ).lean<BloodDonorDocument | null>();

    if (!updated) {
      throw new AppError(500, 'Unable to reactivate blood donor profile');
    }

    return { profile: toProfileResponse(updated), reactivated: true };
  }

  try {
    const created = await BloodDonor.create({ userId, ...donorFields });
    const document = created.toObject() as BloodDonorDocument;
    return { profile: toProfileResponse(document), reactivated: false };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      throw new AppError(409, 'You already have an active blood donor profile');
    }
    throw error;
  }
};

const updateMyProfile = async (
  userId: Types.ObjectId,
  input: BloodDonorUpdateInput,
): Promise<BloodDonorProfileResponse> => {
  const updated = await BloodDonor.findOneAndUpdate(
    { userId, isActive: true },
    { $set: input },
    { returnDocument: 'after', runValidators: true },
  ).lean<BloodDonorDocument | null>();

  if (!updated) {
    const existing = await BloodDonor.exists({ userId });
    if (existing) {
      throw new AppError(
        409,
        'Your blood donor profile is inactive. Reactivate it before updating.',
      );
    }
    throw new AppError(404, 'Blood donor profile not found');
  }

  return toProfileResponse(updated);
};

const deactivateMyProfile = async (
  userId: Types.ObjectId,
): Promise<BloodDonorProfileResponse> => {
  const now = new Date();
  const updated = await BloodDonor.findOneAndUpdate(
    { userId, isActive: true },
    {
      $set: {
        isActive: false,
        availabilityStatus: 'Unavailable',
        optedOutAt: now,
      },
    },
    { returnDocument: 'after', runValidators: true },
  ).lean<BloodDonorDocument | null>();

  if (updated) {
    return toProfileResponse(updated);
  }

  const existing = await BloodDonor.findOne({ userId }).lean<BloodDonorDocument | null>();
  if (existing) {
    return toProfileResponse(existing);
  }

  throw new AppError(404, 'Blood donor profile not found');
};

const emptySearchResponse = (
  params: BloodDonorSearchParams,
): BloodDonorSearchResponse => ({
  donors: [],
  pagination: {
    page: params.page,
    limit: params.limit,
    skip: params.skip,
    total: 0,
    totalPages: 0,
    hasNextPage: false,
    hasPreviousPage: false,
  },
});

const searchDonors = async (
  params: BloodDonorSearchParams,
): Promise<BloodDonorSearchResponse> => {
  // Search results only ever include active, consented, currently available
  // donors. A request for Unavailable donors intentionally returns no rows.
  if (
    params.availabilityStatus !== undefined &&
    params.availabilityStatus !== 'Available'
  ) {
    return emptySearchResponse(params);
  }

  const filter: Record<string, unknown> = {
    isActive: true,
    consentGiven: true,
    availabilityStatus: 'Available',
  };

  if (params.bloodGroup) {
    filter.bloodGroup = params.bloodGroup;
  }

  if (params.district) {
    filter.district = {
      $regex: escapeRegex(params.district),
      $options: 'i',
    };
  }

  if (params.cityArea) {
    filter.cityArea = {
      $regex: escapeRegex(params.cityArea),
      $options: 'i',
    };
  }

  const [donors, total] = await Promise.all([
    BloodDonor.find(filter)
      .sort({ updatedAt: -1, _id: 1 })
      .skip(params.skip)
      .limit(params.limit)
      .select(
        'bloodGroup district cityArea availabilityStatus contactNumber',
      )
      .lean<BloodDonorSearchDocument[]>(),
    BloodDonor.countDocuments(filter),
  ]);

  const totalPages = total === 0 ? 0 : Math.ceil(total / params.limit);

  return {
    donors: donors.map(toSearchDonor),
    pagination: {
      page: params.page,
      limit: params.limit,
      skip: params.skip,
      total,
      totalPages,
      hasNextPage: params.skip + donors.length < total,
      hasPreviousPage: params.skip > 0,
    },
  };
};

export const bloodDonorService = {
  getMyProfile,
  registerOrReactivate,
  updateMyProfile,
  deactivateMyProfile,
  searchDonors,
};
