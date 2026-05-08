export { Certificate } from './certificate.model';
export { CertificateTemplate } from './certificate-template.model';

export const certificationModels = [
  require('./certificate.model').Certificate,
  require('./certificate-template.model').CertificateTemplate,
];
