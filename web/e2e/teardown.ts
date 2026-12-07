import { coverageReport } from './coverage';

export default async function teardown() {
  if (process.env.E2E_COVERAGE === '1') await coverageReport().generate();
}
