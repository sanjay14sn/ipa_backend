export * from '@academic-catalog/infrastructure/persistence';
export * from '@billing/infrastructure/persistence';
export * from '@communications/infrastructure/persistence';
export * from '@contracting/infrastructure/persistence';
export * from '@course-instructor/infrastructure/persistence';
export * from '@ci-training/infrastructure/persistence';
export * from '@franchise-network/infrastructure/persistence';
export * from '@fulfillment/infrastructure/persistence';
export * from '@inventory-management/infrastructure/persistence';
export * from '@inventory-management/infrastructure/source-persistence';
export * from '@order-management/infrastructure/persistence';
export * from '@partner-identity/infrastructure/persistence';
export * from '@platform-admin/infrastructure/persistence';
export * from '@procurement/infrastructure/persistence';
export * from '@receivables/infrastructure/persistence';
export * from '../../modules/students/infrastructure/persistence';
export * from '../../modules/competitions/infrastructure/persistence';
export * from '../../modules/learning-management/infrastructure/persistence';
export * from '../../modules/certification/infrastructure/persistence';
export { CourseInstructor } from '@course-instructor/infrastructure/persistence/course-instructor.model';
export { CITraining } from '@ci-training/infrastructure/persistence/ci-training.model';

import { academicCatalogModels } from '@academic-catalog/infrastructure/persistence';
import { billingModels } from '@billing/infrastructure/persistence';
import { communicationsModels } from '@communications/infrastructure/persistence';
import { contractingModels } from '@contracting/infrastructure/persistence';
import { courseInstructorModels } from '@course-instructor/infrastructure/persistence';
import { ciTrainingModels } from '@ci-training/infrastructure/persistence';
import { franchiseNetworkModels } from '@franchise-network/infrastructure/persistence';
import { fulfillmentModels } from '@fulfillment/infrastructure/persistence';
import {
  inventoryManagementPersistenceModels,
} from '@inventory-management/infrastructure/persistence';
import {
  inventoryManagementSourceModels,
} from '@inventory-management/infrastructure/source-persistence';
import { orderManagementModels } from '@order-management/infrastructure/persistence';
import { partnerIdentityModels } from '@partner-identity/infrastructure/persistence';
import { platformAdminModels } from '@platform-admin/infrastructure/persistence';
import { procurementPersistenceModels } from '@procurement/infrastructure/persistence';
import { receivablesModels } from '@receivables/infrastructure/persistence';
import { studentsModels } from '../../modules/students/infrastructure/persistence';
import { certificationModels } from '../../modules/certification/infrastructure/persistence';
import { competitionsModels } from '../../modules/competitions/infrastructure/persistence';
import { learningManagementModels } from '../../modules/learning-management/infrastructure/persistence';
import { OutboxEvent } from '../../shared-kernel/events/outbox-event.model';
import { EventIdempotencyRecord } from '../../shared-kernel/events/event-idempotency-record.model';
import { Counter } from '../../shared-kernel/ids/counter.model';

export { Counter } from '../../shared-kernel/ids/counter.model';

export const moduleModelPool = [
  ...platformAdminModels,
  ...partnerIdentityModels,
  ...franchiseNetworkModels,
  ...academicCatalogModels,
  ...billingModels,
  ...communicationsModels,
  ...contractingModels,
  ...courseInstructorModels,
  ...ciTrainingModels,
  ...fulfillmentModels,
  ...inventoryManagementPersistenceModels,
  ...inventoryManagementSourceModels,
  ...orderManagementModels,
  ...procurementPersistenceModels,
  ...receivablesModels,
  ...studentsModels,
  ...certificationModels,
  ...competitionsModels,
  ...learningManagementModels,
];

export const infrastructureModelPool = [OutboxEvent, EventIdempotencyRecord, Counter];

export const allModels = [
  ...moduleModelPool,
  ...infrastructureModelPool,
];
