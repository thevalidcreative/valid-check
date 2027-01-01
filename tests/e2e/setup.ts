import { migrate, migrateLegacy, recreate } from "../databases";

export default async function setup() {
  await Promise.all([recreate("validcheck_e2e"), recreate("validcheck_basic")]);
  migrate("validcheck_e2e");
  await migrateLegacy("validcheck_basic");
}
