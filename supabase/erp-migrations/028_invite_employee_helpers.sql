-- ============================================================
-- Migration 028 — Employee invitation helpers & owner protection
-- ============================================================
-- 1. activate_invited_employee()      — called by an invited employee after
--    accepting their invite to transition status 'invited' → 'active'.
-- 2. prevent_owner_lockout trigger    — prevents the last owner account
--    from being suspended / terminated / deleted.
-- ============================================================

-- ----------------------------------------------------------------
-- 1. activate_invited_employee
-- ----------------------------------------------------------------
-- Called from the ERP invite-accept page after the employee sets
-- their password via supabase.auth.updateUser(). It is the only
-- way to transition an invited employee to active status.
-- Security: SECURITY DEFINER; only authenticated users whose auth
-- email matches an invited employee record may call it.
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION activate_invited_employee()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_user_id   uuid;
  v_user_email text;
  v_employee_id uuid;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Get the email from the auth system (not from client input)
  SELECT email INTO v_user_email
  FROM auth.users
  WHERE id = v_user_id;

  IF v_user_email IS NULL THEN
    RAISE EXCEPTION 'Auth user not found';
  END IF;

  -- Find the matching invited employee record and lock it
  SELECT id INTO v_employee_id
  FROM employees
  WHERE lower(email) = lower(v_user_email)
    AND status = 'invited'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No pending invitation found for %', v_user_email;
  END IF;

  -- Activate: set status and link auth_user_id atomically
  UPDATE employees
  SET
    status       = 'active',
    auth_user_id = v_user_id
  WHERE id = v_employee_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION activate_invited_employee() FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION activate_invited_employee() TO authenticated;

COMMENT ON FUNCTION activate_invited_employee() IS
  'Transitions an invited employee to active after they set their password.
   Called once from the ERP invite-accept page. Requires a matching auth session.';


-- ----------------------------------------------------------------
-- 2. Owner lockout protection
-- ----------------------------------------------------------------
-- Prevents the last employee with the "owner" role from having
-- their status changed to suspended / terminated / deleted.
-- This protects against accidental administrative lock-out.
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION prevent_owner_lockout()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_new_status text := NEW.status;
  v_blocked_statuses text[] := ARRAY['suspended', 'terminated', 'deleted'];
  v_is_owner bool;
  v_active_owner_count int;
BEGIN
  -- Only act when status is being changed to a blocking value
  IF v_new_status = OLD.status OR NOT (v_new_status = ANY(v_blocked_statuses)) THEN
    RETURN NEW;
  END IF;

  -- Check whether this employee holds the owner role
  SELECT EXISTS (
    SELECT 1
    FROM employee_roles er
    JOIN roles r ON r.id = er.role_id
    WHERE er.employee_id = OLD.id
      AND r.name = 'owner'
  ) INTO v_is_owner;

  IF NOT v_is_owner THEN
    RETURN NEW;  -- Non-owner employees may be suspended freely
  END IF;

  -- Count remaining active owners (excluding this row)
  SELECT COUNT(*) INTO v_active_owner_count
  FROM employees e
  JOIN employee_roles er ON er.employee_id = e.id
  JOIN roles r ON r.id = er.role_id
  WHERE r.name = 'owner'
    AND e.status = 'active'
    AND e.id <> OLD.id;

  IF v_active_owner_count = 0 THEN
    RAISE EXCEPTION
      'Cannot change status of the last active owner account. '
      'Assign the owner role to another active employee first.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_owner_lockout ON employees;
CREATE TRIGGER protect_owner_lockout
  BEFORE UPDATE OF status ON employees
  FOR EACH ROW
  EXECUTE FUNCTION prevent_owner_lockout();

COMMENT ON FUNCTION prevent_owner_lockout() IS
  'Trigger: prevents the last active owner from being suspended or terminated.';


-- ----------------------------------------------------------------
-- 3. Revoke PUBLIC access on new functions (consistent with 026)
-- ----------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION prevent_owner_lockout() FROM PUBLIC;
