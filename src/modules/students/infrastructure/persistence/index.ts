import { Student } from "./student.model";
import { StudentLevelProgression } from "./student-level-progression.model";
import { StudentLevelCertificate } from "./student-level-certificate.model";
import { StudentFeeConfiguration } from "./student-fee-configuration.model";
import { StudentFeePayment } from "./student-fee-payment.model";

export {
  Student,
  StudentLevelProgression,
  StudentLevelCertificate,
  StudentFeeConfiguration,
  StudentFeePayment,
};

export const studentsModels = [
  Student,
  StudentLevelProgression,
  StudentLevelCertificate,
  StudentFeeConfiguration,
  StudentFeePayment,
];
