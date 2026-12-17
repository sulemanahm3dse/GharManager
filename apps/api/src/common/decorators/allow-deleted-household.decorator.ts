import { SetMetadata } from '@nestjs/common';

export const ALLOW_DELETED_HOUSEHOLD_KEY = 'allowDeletedHousehold';
/** Lets HouseholdGuard accept a soft-deleted household (restore flow). */
export const AllowDeletedHousehold = () => SetMetadata(ALLOW_DELETED_HOUSEHOLD_KEY, true);
