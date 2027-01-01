import { migrate, migrateLegacy, recreate } from "../databases";

export default async function setup() {
  await Promise.all([recreate("validcheck_test"), recreate("validcheck_legacy")]);
  migrate("validcheck_test");
  await migrateLegacy("validcheck_legacy");
}
