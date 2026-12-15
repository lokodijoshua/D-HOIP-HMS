import assert from "node:assert/strict";
import test from "node:test";
import {
  FUNCTION_ACL_AUDIT_SQL,
  evaluateFunctionAclAudit,
} from "./function-acl-policy.mjs";

const CLEAN = {
  publicFunctionExecute: 0,
  drizzlePublicFunctionExecute: 0,
  publicGlobalDefaultExecute: 0,
  publicSchemaDefaultExecute: 0,
  unexpectedFunctionGrants: 0,
  missingExpectedFunctionGrants: 0,
  missingRequiredFunctions: 0,
  nonOwnerFunctions: 0,
};

test("accepts a clean effective and default ACL state", () => {
  const result = evaluateFunctionAclAudit(CLEAN);
  assert.equal(result.ok, true);
  assert.deepEqual(result.failures, []);
});

test("rejects every unsafe function ACL and default state", () => {
  for (const field of [
    "publicFunctionExecute",
    "drizzlePublicFunctionExecute",
    "publicGlobalDefaultExecute",
    "publicSchemaDefaultExecute",
    "unexpectedFunctionGrants",
    "missingExpectedFunctionGrants",
    "missingRequiredFunctions",
    "nonOwnerFunctions",
  ]) {
    const result = evaluateFunctionAclAudit({ ...CLEAN, [field]: 1 });
    assert.equal(result.ok, false, field);
    assert.equal(result.failures.length > 0, true, field);
  }
});

test("audits null ACLs, missing global defaults, and the exact function matrix", () => {
  assert.match(
    FUNCTION_ACL_AUDIT_SQL,
    /coalesce\(p\.proacl, acldefault\('f', p\.proowner\)\)/i,
  );
  assert.match(FUNCTION_ACL_AUDIT_SQL, /a\.grantee = 0/i);
  assert.match(FUNCTION_ACL_AUDIT_SQL, /pg_default_acl/i);
  assert.match(FUNCTION_ACL_AUDIT_SQL, /d\.defaclnamespace = 0/i);
  assert.match(FUNCTION_ACL_AUDIT_SQL, /'dhoip'::regnamespace/i);
  assert.match(FUNCTION_ACL_AUDIT_SQL, /'drizzle'::regnamespace/i);
  assert.match(FUNCTION_ACL_AUDIT_SQL, /to_regprocedure/i);
  assert.match(FUNCTION_ACL_AUDIT_SQL, /unexpected_function_grants/i);
  assert.match(FUNCTION_ACL_AUDIT_SQL, /missing_expected_function_grants/i);
  assert.match(FUNCTION_ACL_AUDIT_SQL, /has_function_privilege/i);
});
