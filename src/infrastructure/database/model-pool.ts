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
export * from '@procurement/infrastructure/source-persistence';
export * from '@receivables/infrastructure/persistence';
export { Student } from '../../contexts/students/infrastructure/persistence/student.model';
// export { TrainingLevel } from '../../contexts/ci-training-curriculum/infrastructure/persistence/training-level.model';
// export { CITrainingLevelLevel } from '../../contexts/ci-training-curriculum/infrastructure/persistence/ci-training-level-level.model';
export { CourseInstructor } from '@course-instructor/infrastructure/persistence/course-instructor.model';
export { CITraining } from '@ci-training/infrastructure/persistence/ci-training.model';
export { CITrainingFee } from '@ci-training/infrastructure/persistence/ci-training-fee.model';
export { CILevelGraduation } from '@ci-training/infrastructure/persistence/ci-level-graduation.model';
export { Certificate } from '../../contexts/certification/infrastructure/persistence/certificate.model';
export { CertificateTemplate } from '../../contexts/certification/infrastructure/persistence/certificate-template.model';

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
import { procurementSourceModels } from '@procurement/infrastructure/source-persistence';
import { receivablesModels } from '@receivables/infrastructure/persistence';
import { Student } from '../../contexts/students/infrastructure/persistence/student.model';
import { TrainingLevel } from '../../contexts/ci-training-curriculum/infrastructure/persistence/training-level.model';
import { CITrainingLevelLevel } from '../../contexts/ci-training-curriculum/infrastructure/persistence/ci-training-level-level.model';
import { CourseInstructor } from '@course-instructor/infrastructure/persistence/course-instructor.model';
import { CITraining } from '@ci-training/infrastructure/persistence/ci-training.model';
import { CITrainingFee } from '@ci-training/infrastructure/persistence/ci-training-fee.model';
import { CILevelGraduation } from '@ci-training/infrastructure/persistence/ci-level-graduation.model';
import { Certificate } from '../../contexts/certification/infrastructure/persistence/certificate.model';
import { CertificateTemplate } from '../../contexts/certification/infrastructure/persistence/certificate-template.model';
import { OutboxEvent } from '../../shared-kernel/events/outbox-event.model';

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
  ...procurementSourceModels,
  ...receivablesModels,
];

export const contextModelPool = [
  Student,
  TrainingLevel,
  CITrainingLevelLevel,
  Certificate,
  CertificateTemplate,
];

export const infrastructureModelPool = [OutboxEvent];

export const allModels = [
  ...moduleModelPool,
  ...contextModelPool,
  ...infrastructureModelPool,
];
