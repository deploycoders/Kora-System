--
-- PostgreSQL database dump
--

\restrict WgEWuBmdpRebODQ3GBaATlgmgiNLulb3rcal0hdy9g8ifc9BpYxacsRFeDoKkRl

-- Dumped from database version 17.12
-- Dumped by pg_dump version 19.0

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: auth; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA auth;


--
-- Name: extensions; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA extensions;


--
-- Name: graphql; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA graphql;


--
-- Name: graphql_public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA graphql_public;


--
-- Name: pgbouncer; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA pgbouncer;


--
-- Name: realtime; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA realtime;


--
-- Name: storage; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA storage;


--
-- Name: vault; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA vault;


--
-- Name: pg_stat_statements; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pg_stat_statements WITH SCHEMA extensions;


--
-- Name: EXTENSION pg_stat_statements; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pg_stat_statements IS 'track planning and execution statistics of all SQL statements executed';


--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;


--
-- Name: EXTENSION pgcrypto; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pgcrypto IS 'cryptographic functions';


--
-- Name: supabase_vault; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS supabase_vault WITH SCHEMA vault;


--
-- Name: EXTENSION supabase_vault; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION supabase_vault IS 'Supabase Vault Extension';


--
-- Name: uuid-ossp; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;


--
-- Name: EXTENSION "uuid-ossp"; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION "uuid-ossp" IS 'generate universally unique identifiers (UUIDs)';


--
-- Name: aal_level; Type: TYPE; Schema: auth; Owner: -
--

CREATE TYPE auth.aal_level AS ENUM (
    'aal1',
    'aal2',
    'aal3'
);


--
-- Name: code_challenge_method; Type: TYPE; Schema: auth; Owner: -
--

CREATE TYPE auth.code_challenge_method AS ENUM (
    's256',
    'plain'
);


--
-- Name: factor_status; Type: TYPE; Schema: auth; Owner: -
--

CREATE TYPE auth.factor_status AS ENUM (
    'unverified',
    'verified'
);


--
-- Name: factor_type; Type: TYPE; Schema: auth; Owner: -
--

CREATE TYPE auth.factor_type AS ENUM (
    'totp',
    'webauthn',
    'phone',
    'recovery_code'
);


--
-- Name: oauth_authorization_status; Type: TYPE; Schema: auth; Owner: -
--

CREATE TYPE auth.oauth_authorization_status AS ENUM (
    'pending',
    'approved',
    'denied',
    'expired'
);


--
-- Name: oauth_client_type; Type: TYPE; Schema: auth; Owner: -
--

CREATE TYPE auth.oauth_client_type AS ENUM (
    'public',
    'confidential'
);


--
-- Name: oauth_registration_type; Type: TYPE; Schema: auth; Owner: -
--

CREATE TYPE auth.oauth_registration_type AS ENUM (
    'dynamic',
    'manual'
);


--
-- Name: oauth_response_type; Type: TYPE; Schema: auth; Owner: -
--

CREATE TYPE auth.oauth_response_type AS ENUM (
    'code'
);


--
-- Name: one_time_token_type; Type: TYPE; Schema: auth; Owner: -
--

CREATE TYPE auth.one_time_token_type AS ENUM (
    'confirmation_token',
    'reauthentication_token',
    'recovery_token',
    'email_change_token_new',
    'email_change_token_current',
    'phone_change_token'
);


--
-- Name: action; Type: TYPE; Schema: realtime; Owner: -
--

CREATE TYPE realtime.action AS ENUM (
    'INSERT',
    'UPDATE',
    'DELETE',
    'TRUNCATE',
    'ERROR'
);


--
-- Name: equality_op; Type: TYPE; Schema: realtime; Owner: -
--

CREATE TYPE realtime.equality_op AS ENUM (
    'eq',
    'neq',
    'lt',
    'lte',
    'gt',
    'gte',
    'in',
    'like',
    'ilike',
    'is',
    'match',
    'imatch',
    'isdistinct'
);


--
-- Name: user_defined_filter; Type: TYPE; Schema: realtime; Owner: -
--

CREATE TYPE realtime.user_defined_filter AS (
	column_name text,
	op realtime.equality_op,
	value text,
	negate boolean
);


--
-- Name: wal_column; Type: TYPE; Schema: realtime; Owner: -
--

CREATE TYPE realtime.wal_column AS (
	name text,
	type_name text,
	type_oid oid,
	value jsonb,
	is_pkey boolean,
	is_selectable boolean
);


--
-- Name: wal_rls; Type: TYPE; Schema: realtime; Owner: -
--

CREATE TYPE realtime.wal_rls AS (
	wal jsonb,
	is_rls_enabled boolean,
	subscription_ids uuid[],
	errors text[]
);


--
-- Name: buckettype; Type: TYPE; Schema: storage; Owner: -
--

CREATE TYPE storage.buckettype AS ENUM (
    'STANDARD',
    'ANALYTICS',
    'VECTOR'
);


--
-- Name: email(); Type: FUNCTION; Schema: auth; Owner: -
--

CREATE FUNCTION auth.email() RETURNS text
    LANGUAGE sql STABLE
    AS $$
  select 
  coalesce(
    nullif(current_setting('request.jwt.claim.email', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email')
  )::text
$$;


--
-- Name: FUNCTION email(); Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON FUNCTION auth.email() IS 'Deprecated. Use auth.jwt() -> ''email'' instead.';


--
-- Name: jwt(); Type: FUNCTION; Schema: auth; Owner: -
--

CREATE FUNCTION auth.jwt() RETURNS jsonb
    LANGUAGE sql STABLE
    AS $$
  select 
    coalesce(
        nullif(current_setting('request.jwt.claim', true), ''),
        nullif(current_setting('request.jwt.claims', true), '')
    )::jsonb
$$;


--
-- Name: role(); Type: FUNCTION; Schema: auth; Owner: -
--

CREATE FUNCTION auth.role() RETURNS text
    LANGUAGE sql STABLE
    AS $$
  select 
  coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  )::text
$$;


--
-- Name: FUNCTION role(); Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON FUNCTION auth.role() IS 'Deprecated. Use auth.jwt() -> ''role'' instead.';


--
-- Name: uid(); Type: FUNCTION; Schema: auth; Owner: -
--

CREATE FUNCTION auth.uid() RETURNS uuid
    LANGUAGE sql STABLE
    AS $$
  select 
  coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;


--
-- Name: FUNCTION uid(); Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON FUNCTION auth.uid() IS 'Deprecated. Use auth.jwt() -> ''sub'' instead.';


--
-- Name: grant_pg_cron_access(); Type: FUNCTION; Schema: extensions; Owner: -
--

CREATE FUNCTION extensions.grant_pg_cron_access() RETURNS event_trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
BEGIN
  IF EXISTS (
    SELECT
    FROM pg_event_trigger_ddl_commands() AS ev
    JOIN pg_extension AS ext
    ON ev.objid = ext.oid
    WHERE ext.extname = 'pg_cron'
  )
  THEN
    grant usage on schema cron to postgres with grant option;

    alter default privileges in schema cron grant all on tables to postgres with grant option;
    alter default privileges in schema cron grant all on functions to postgres with grant option;
    alter default privileges in schema cron grant all on sequences to postgres with grant option;

    alter default privileges for user supabase_admin in schema cron grant all
        on sequences to postgres with grant option;
    alter default privileges for user supabase_admin in schema cron grant all
        on tables to postgres with grant option;
    alter default privileges for user supabase_admin in schema cron grant all
        on functions to postgres with grant option;

    grant all privileges on all tables in schema cron to postgres with grant option;
    revoke all on table cron.job from postgres;
    grant select on table cron.job to postgres with grant option;
    revoke trigger on cron.job_run_details from postgres;
  END IF;
END;
$$;


--
-- Name: FUNCTION grant_pg_cron_access(); Type: COMMENT; Schema: extensions; Owner: -
--

COMMENT ON FUNCTION extensions.grant_pg_cron_access() IS 'Grants access to pg_cron';


--
-- Name: grant_pg_graphql_access(); Type: FUNCTION; Schema: extensions; Owner: -
--

CREATE FUNCTION extensions.grant_pg_graphql_access() RETURNS event_trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $_$
begin
    if not exists (
        select 1
        from pg_catalog.pg_event_trigger_ddl_commands() ev
        join pg_catalog.pg_extension e on ev.objid = e.oid
        where e.extname = 'pg_graphql'
    ) then
        return;
    end if;

    drop function if exists graphql_public.graphql;
    create or replace function graphql_public.graphql(
        "operationName" text default null,
        query text default null,
        variables jsonb default null,
        extensions jsonb default null
    )
        returns jsonb
        language sql
    as $$
        select graphql.resolve(
            query := query,
            variables := coalesce(variables, '{}'),
            "operationName" := "operationName",
            extensions := extensions
        );
    $$;

    -- Attach the wrapper to the extension so DROP EXTENSION cascades to it,
    -- which in turn triggers set_graphql_placeholder to reinstall the "not enabled" stub.
    alter extension pg_graphql add function graphql_public.graphql(text, text, jsonb, jsonb);

    grant usage on schema graphql to postgres, anon, authenticated, service_role;
    grant execute on function graphql.resolve to postgres, anon, authenticated, service_role;
    grant usage on schema graphql to postgres with grant option;
    grant usage on schema graphql_public to postgres with grant option;
end;
$_$;


--
-- Name: FUNCTION grant_pg_graphql_access(); Type: COMMENT; Schema: extensions; Owner: -
--

COMMENT ON FUNCTION extensions.grant_pg_graphql_access() IS 'Grants access to pg_graphql';


--
-- Name: grant_pg_net_access(); Type: FUNCTION; Schema: extensions; Owner: -
--

CREATE FUNCTION extensions.grant_pg_net_access() RETURNS event_trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_event_trigger_ddl_commands() AS ev
    JOIN pg_extension AS ext
    ON ev.objid = ext.oid
    WHERE ext.extname = 'pg_net'
  )
  THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_roles
      WHERE rolname = 'supabase_functions_admin'
    )
    THEN
      CREATE USER supabase_functions_admin NOINHERIT CREATEROLE LOGIN NOREPLICATION;
    END IF;

    GRANT USAGE ON SCHEMA net TO supabase_functions_admin, postgres, anon, authenticated, service_role;

    IF EXISTS (
      SELECT FROM pg_extension
      WHERE extname = 'pg_net'
      -- all versions in use on existing projects as of 2025-02-20
      -- version 0.12.0 onwards don't need these applied
      AND extversion IN ('0.2', '0.6', '0.7', '0.7.1', '0.8.0', '0.10.0', '0.11.0')
    ) THEN
      ALTER function net.http_get(url text, params jsonb, headers jsonb, timeout_milliseconds integer) SECURITY DEFINER;
      ALTER function net.http_post(url text, body jsonb, params jsonb, headers jsonb, timeout_milliseconds integer) SECURITY DEFINER;

      ALTER function net.http_get(url text, params jsonb, headers jsonb, timeout_milliseconds integer) SET search_path = net;
      ALTER function net.http_post(url text, body jsonb, params jsonb, headers jsonb, timeout_milliseconds integer) SET search_path = net;

      REVOKE ALL ON FUNCTION net.http_get(url text, params jsonb, headers jsonb, timeout_milliseconds integer) FROM PUBLIC;
      REVOKE ALL ON FUNCTION net.http_post(url text, body jsonb, params jsonb, headers jsonb, timeout_milliseconds integer) FROM PUBLIC;

      GRANT EXECUTE ON FUNCTION net.http_get(url text, params jsonb, headers jsonb, timeout_milliseconds integer) TO supabase_functions_admin, postgres, anon, authenticated, service_role;
      GRANT EXECUTE ON FUNCTION net.http_post(url text, body jsonb, params jsonb, headers jsonb, timeout_milliseconds integer) TO supabase_functions_admin, postgres, anon, authenticated, service_role;
    END IF;
  END IF;
END;
$$;


--
-- Name: FUNCTION grant_pg_net_access(); Type: COMMENT; Schema: extensions; Owner: -
--

COMMENT ON FUNCTION extensions.grant_pg_net_access() IS 'Grants access to pg_net';


--
-- Name: pgrst_ddl_watch(); Type: FUNCTION; Schema: extensions; Owner: -
--

CREATE FUNCTION extensions.pgrst_ddl_watch() RETURNS event_trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
DECLARE
  cmd record;
  obj_schema text;
BEGIN
  FOR cmd IN SELECT * FROM pg_event_trigger_ddl_commands()
  LOOP
    -- triggers and rules have no schema of their own (schema_name is NULL),
    -- so use the schema of the table they belong to
    obj_schema := CASE
      WHEN cmd.object_type IN ('trigger', 'rule')
        THEN (pg_identify_object_as_address(cmd.classid, cmd.objid, cmd.objsubid)).object_names[1]
      ELSE cmd.schema_name
    END;

    IF cmd.command_tag IN (
      'CREATE SCHEMA', 'ALTER SCHEMA'
    , 'CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO', 'ALTER TABLE'
    , 'CREATE FOREIGN TABLE', 'ALTER FOREIGN TABLE'
    , 'CREATE VIEW', 'ALTER VIEW'
    , 'CREATE MATERIALIZED VIEW', 'ALTER MATERIALIZED VIEW'
    , 'CREATE FUNCTION', 'ALTER FUNCTION'
    , 'CREATE TRIGGER'
    , 'CREATE TYPE', 'ALTER TYPE'
    , 'CREATE RULE'
    , 'COMMENT'
    )
    -- don't notify in case of CREATE TEMP table or other objects created on pg_temp
    -- also exclude any objects inside Supabase schemas
    AND COALESCE(obj_schema, '') NOT IN ('pg_temp', 'auth', 'realtime', '_realtime', 'storage')
    THEN
      NOTIFY pgrst, 'reload schema';
    END IF;
  END LOOP;
END; $$;


--
-- Name: pgrst_drop_watch(); Type: FUNCTION; Schema: extensions; Owner: -
--

CREATE FUNCTION extensions.pgrst_drop_watch() RETURNS event_trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
DECLARE
  obj record;
  obj_schema text;
BEGIN
  FOR obj IN SELECT * FROM pg_event_trigger_dropped_objects()
  LOOP
    -- triggers and rules have no schema of their own (schema_name is NULL),
    -- so use the schema of the table they belonged to
    obj_schema := CASE
      WHEN obj.object_type IN ('trigger', 'rule') THEN obj.address_names[1]
      ELSE obj.schema_name
    END;

    IF obj.object_type IN (
      'schema'
    , 'table'
    , 'foreign table'
    , 'view'
    , 'materialized view'
    , 'function'
    , 'trigger'
    , 'type'
    , 'rule'
    )
    AND obj.is_temporary IS false -- no pg_temp objects
    -- also exclude any objects inside Supabase schemas
    AND COALESCE(obj_schema, '') NOT IN ('pg_temp', 'auth', 'realtime', '_realtime', 'storage')
    THEN
      NOTIFY pgrst, 'reload schema';
    END IF;
  END LOOP;
END; $$;


--
-- Name: set_graphql_placeholder(); Type: FUNCTION; Schema: extensions; Owner: -
--

CREATE FUNCTION extensions.set_graphql_placeholder() RETURNS event_trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $_$
    DECLARE
    graphql_is_dropped bool;
    BEGIN
    graphql_is_dropped = (
        SELECT ev.schema_name = 'graphql_public'
        FROM pg_event_trigger_dropped_objects() AS ev
        WHERE ev.schema_name = 'graphql_public'
    );

    IF graphql_is_dropped
    THEN
        create or replace function graphql_public.graphql(
            "operationName" text default null,
            query text default null,
            variables jsonb default null,
            extensions jsonb default null
        )
            returns jsonb
            language plpgsql
            set search_path to ''
        as $$
            DECLARE
                server_version float;
            BEGIN
                server_version = (SELECT (SPLIT_PART((select version()), ' ', 2))::float);

                IF server_version >= 14 THEN
                    RETURN jsonb_build_object(
                        'errors', jsonb_build_array(
                            jsonb_build_object(
                                'message', 'pg_graphql extension is not enabled.'
                            )
                        )
                    );
                ELSE
                    RETURN jsonb_build_object(
                        'errors', jsonb_build_array(
                            jsonb_build_object(
                                'message', 'pg_graphql is only available on projects running Postgres 14 onwards.'
                            )
                        )
                    );
                END IF;
            END;
        $$;
    END IF;

    END;
$_$;


--
-- Name: FUNCTION set_graphql_placeholder(); Type: COMMENT; Schema: extensions; Owner: -
--

COMMENT ON FUNCTION extensions.set_graphql_placeholder() IS 'Reintroduces placeholder function for graphql_public.graphql';


--
-- Name: graphql(text, text, jsonb, jsonb); Type: FUNCTION; Schema: graphql_public; Owner: -
--

CREATE FUNCTION graphql_public.graphql("operationName" text DEFAULT NULL::text, query text DEFAULT NULL::text, variables jsonb DEFAULT NULL::jsonb, extensions jsonb DEFAULT NULL::jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    AS $$
            DECLARE
                server_version float;
            BEGIN
                server_version = (SELECT (SPLIT_PART((select version()), ' ', 2))::float);

                IF server_version >= 14 THEN
                    RETURN jsonb_build_object(
                        'errors', jsonb_build_array(
                            jsonb_build_object(
                                'message', 'pg_graphql extension is not enabled.'
                            )
                        )
                    );
                ELSE
                    RETURN jsonb_build_object(
                        'errors', jsonb_build_array(
                            jsonb_build_object(
                                'message', 'pg_graphql is only available on projects running Postgres 14 onwards.'
                            )
                        )
                    );
                END IF;
            END;
        $$;


--
-- Name: get_auth(text); Type: FUNCTION; Schema: pgbouncer; Owner: -
--

CREATE FUNCTION pgbouncer.get_auth(p_usename text) RETURNS TABLE(username text, password text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $_$
  BEGIN
      RAISE DEBUG 'PgBouncer auth request: %', p_usename;

      RETURN QUERY
      SELECT
          rolname::text,
          CASE WHEN rolvaliduntil < now()
              THEN null
              ELSE rolpassword::text
          END
      FROM pg_authid
      WHERE rolname=$1 and rolcanlogin;
  END;
  $_$;


--
-- Name: _get_tenant_effective_entitlements(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public._get_tenant_effective_entitlements(p_tenant_id uuid) RETURNS TABLE(subscription_id uuid, max_users integer, features jsonb)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
    v_current public.tenant_subscriptions%ROWTYPE;
    v_previous public.tenant_subscriptions%ROWTYPE;
BEGIN
    IF p_tenant_id IS NULL THEN
        RETURN;
    END IF;

    SELECT s.*
    INTO v_current
    FROM public.tenant_subscriptions s
    WHERE s.tenant_id = p_tenant_id
      AND s.is_current = true;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    -- Una suspensión o cancelación administrativa
    -- prevalece sobre cualquier período anterior.
    IF v_current.status IN ('suspended', 'cancelled', 'expired') THEN
        RETURN;
    END IF;

    -- Suscripción actual dentro de su vigencia.
    IF v_current.status IN ('active', 'pending')
       AND v_current.starts_at <= now()
       AND (
           v_current.expires_at IS NULL
           OR v_current.expires_at > now()
       ) THEN

        RETURN QUERY
        SELECT
            v_current.id,
            v_current.max_users_snapshot,
            v_current.features_snapshot;

        RETURN;
    END IF;

    -- Si hay una renovación futura, recuperar el período
    -- anterior que todavía siga vigente.
    IF v_current.status = 'pending'
       AND v_current.starts_at > now() THEN

        SELECT s.*
        INTO v_previous
        FROM public.tenant_subscriptions s
        WHERE s.tenant_id = p_tenant_id
          AND s.is_current = false
          AND s.status IN ('active', 'pending')
          AND s.starts_at <= now()
          AND (
              s.expires_at IS NULL
              OR s.expires_at > now()
          )
        ORDER BY
            s.starts_at DESC,
            s.created_at DESC
        LIMIT 1;

        IF FOUND THEN
            RETURN QUERY
            SELECT
                v_previous.id,
                v_previous.max_users_snapshot,
                v_previous.features_snapshot;

            RETURN;
        END IF;
    END IF;

    RETURN;
END;
$$;


--
-- Name: add_tenant_member(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.add_tenant_member(p_tenant_id uuid, p_user_id uuid, p_role text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
    v_actor_id uuid := auth.uid();
    v_actor_role text;
    v_membership_id uuid;
    v_locked_tenant_id uuid;

    v_max_users integer;
    v_active_members integer;
    v_features jsonb;
BEGIN
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Debes iniciar sesión';
    END IF;

    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'Debes indicar el usuario que deseas incorporar';
    END IF;

    IF p_role IS NULL
       OR p_role NOT IN ('admin', 'cajero', 'almacen') THEN
        RAISE EXCEPTION 'El rol solicitado no está permitido';
    END IF;

    -- Serializar las operaciones de miembros del negocio.
    SELECT id
    INTO v_locked_tenant_id
    FROM public.tenants
    WHERE id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El negocio no existe';
    END IF;

    SELECT role
    INTO v_actor_role
    FROM public.tenant_memberships
    WHERE tenant_id = p_tenant_id
      AND user_id = v_actor_id
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND OR v_actor_role NOT IN ('owner', 'admin') THEN
        RAISE EXCEPTION 'No tienes permisos para incorporar miembros';
    END IF;

    IF v_actor_role = 'admin' AND p_role = 'admin' THEN
        RAISE EXCEPTION 'Solo el propietario puede incorporar administradores';
    END IF;

    PERFORM 1
    FROM public.profiles
    WHERE id = p_user_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El usuario no tiene una cuenta registrada en Kora POS';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.tenant_memberships
        WHERE tenant_id = p_tenant_id
          AND user_id = p_user_id
    ) THEN
        RAISE EXCEPTION
            'Este usuario ya tiene una membresía en el negocio. Utiliza la función de activación si está desactivada';
    END IF;

    -- Verificar suscripción y límite efectivo.
    SELECT e.max_users, e.features
    INTO v_max_users, v_features
    FROM public._get_tenant_effective_entitlements(p_tenant_id) e;

    IF v_max_users IS NULL THEN
        RAISE EXCEPTION
            'El negocio no tiene una suscripción vigente que permita incorporar miembros.';
    END IF;

    IF COALESCE(
        v_features -> 'team' = 'true'::jsonb,
        FALSE
    ) IS NOT TRUE THEN
        RAISE EXCEPTION
            'El plan contratado no incluye la gestión de equipo.';
    END IF;

    SELECT COUNT(*)::integer
    INTO v_active_members
    FROM public.tenant_memberships
    WHERE tenant_id = p_tenant_id
      AND is_active = true;

    -- El propietario también ocupa una plaza.
    IF v_active_members >= v_max_users THEN
        RAISE EXCEPTION
            'El plan permite hasta % usuarios activos. Actualmente hay %.',
            v_max_users,
            v_active_members
            USING ERRCODE = 'check_violation';
    END IF;

    INSERT INTO public.tenant_memberships (
        tenant_id,
        user_id,
        role,
        is_active
    )
    VALUES (
        p_tenant_id,
        p_user_id,
        p_role,
        true
    )
    RETURNING id INTO v_membership_id;

    INSERT INTO public.audit_logs (
        tenant_id,
        actor_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        p_tenant_id,
        v_actor_id,
        'membership.created',
        'tenant_membership',
        v_membership_id,
        jsonb_build_object(
            'user_id', p_user_id,
            'role', p_role,
            'subscription_max_users', v_max_users,
            'active_members_before', v_active_members
        )
    );

    RETURN v_membership_id;
END;
$$;


--
-- Name: assert_tenant_feature_access(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.assert_tenant_feature_access(p_tenant_id uuid, p_feature_key text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_tenant_active BOOLEAN;
  v_features JSONB;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión.'
      USING ERRCODE = '28000';
  END IF;

  IF p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Debes indicar un negocio válido.'
      USING ERRCODE = '22023';
  END IF;

  -- La función no sustituye los permisos por rol:
  -- exige también una membresía activa en el negocio.
  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'cajero', 'almacen']
  ) THEN
    RAISE EXCEPTION
      'No tienes una membresía activa en este negocio.'
      USING ERRCODE = '42501';
  END IF;

  -- El negocio debe seguir activo.
  SELECT t.is_active
  INTO v_tenant_active
  FROM public.tenants t
  WHERE t.id = p_tenant_id;

  IF NOT FOUND OR v_tenant_active IS NOT TRUE THEN
    RAISE EXCEPTION
      'El negocio está inactivo.'
      USING ERRCODE = 'K0001';
  END IF;

  -- Recuperar las condiciones efectivas de la suscripción.
  SELECT e.features
  INTO v_features
  FROM public._get_tenant_effective_entitlements(p_tenant_id) e
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'La suscripción del negocio no está vigente.'
      USING ERRCODE = 'K0002';
  END IF;

  -- NULL significa comprobar únicamente la suscripción.
  IF p_feature_key IS NULL THEN
    RETURN;
  END IF;

  IF NULLIF(BTRIM(p_feature_key), '') IS NULL THEN
    RAISE EXCEPTION 'La funcionalidad indicada no es válida.'
      USING ERRCODE = '22023';
  END IF;

  -- Comprobar que el plan incluya expresamente el módulo.
  IF COALESCE(
    v_features -> p_feature_key = 'true'::JSONB,
    FALSE
  ) IS NOT TRUE THEN
    RAISE EXCEPTION
      'La funcionalidad "%" no está incluida en el plan contratado.',
      p_feature_key
      USING ERRCODE = 'K0003';
  END IF;
END;
$$;


--
-- Name: FUNCTION assert_tenant_feature_access(p_tenant_id uuid, p_feature_key text); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.assert_tenant_feature_access(p_tenant_id uuid, p_feature_key text) IS 'Validación interna de negocio activo, suscripción vigente y funcionalidad contratada.';


--
-- Name: assign_delivery_note_session(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.assign_delivery_note_session() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_session_id uuid;
  v_tenant_id uuid;
BEGIN
  -- Serializa la operación con la apertura y el cierre de caja.
  SELECT id
  INTO v_tenant_id
  FROM public.tenants
  WHERE id = NEW.tenant_id
    AND is_active = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  SELECT id
  INTO v_session_id
  FROM public.cash_register_sessions
  WHERE tenant_id = NEW.tenant_id
    AND status = 'open';

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'No hay una sesión de caja abierta para registrar la venta';
  END IF;

  NEW.session_id := v_session_id;

  RETURN NEW;
END;
$$;


--
-- Name: assign_open_cash_session(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.assign_open_cash_session() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_session_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'payments' THEN

    IF NEW.payment_kind <> 'sale_payment' THEN
      RETURN NEW;
    END IF;

    SELECT session_id
    INTO v_session_id
    FROM public.delivery_notes
    WHERE id = NEW.delivery_note_id
      AND tenant_id = NEW.tenant_id;

    IF NOT FOUND OR v_session_id IS NULL THEN
      RAISE EXCEPTION
        'No se encontró la sesión de caja de la venta';
    END IF;

    NEW.session_id := v_session_id;

    RETURN NEW;
  END IF;

  -- Las devoluciones pertenecen a la sesión abierta
  -- en el momento en que se entrega el dinero.
  IF TG_TABLE_NAME = 'delivery_note_refunds' THEN

    PERFORM 1
    FROM public.tenants
    WHERE id = NEW.tenant_id
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'El negocio no existe o está inactivo';
    END IF;

    SELECT id
    INTO v_session_id
    FROM public.cash_register_sessions
    WHERE tenant_id = NEW.tenant_id
      AND status = 'open';

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'No hay una sesión de caja abierta para registrar la devolución';
    END IF;

    NEW.session_id := v_session_id;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: close_cash_register(uuid, uuid, jsonb, numeric, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.close_cash_register(p_tenant_id uuid, p_session_id uuid, p_counted_summary jsonb, p_closing_rate_bcv_usd numeric, p_notes text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_tenant_active boolean;
  v_session public.cash_register_sessions%ROWTYPE;

  v_pay_cash_usd numeric(18,2) := 0;
  v_pay_cash_bs numeric(18,2) := 0;
  v_pay_pago_movil numeric(18,2) := 0;
  v_pay_transfer_bs numeric(18,2) := 0;
  v_pay_usdt numeric(18,2) := 0;

  v_refund_cash_usd numeric(18,2) := 0;
  v_refund_cash_bs numeric(18,2) := 0;
  v_refund_pago_movil numeric(18,2) := 0;
  v_refund_transfer_bs numeric(18,2) := 0;
  v_refund_usdt numeric(18,2) := 0;

  v_change_usd numeric(18,2) := 0;
  v_change_bs numeric(18,2) := 0;

  v_expected_cash_usd numeric(18,2);
  v_expected_cash_bs numeric(18,2);
  v_expected_pago_movil numeric(18,2);
  v_expected_transfer_bs numeric(18,2);
  v_expected_usdt numeric(18,2);

  v_counted_cash_usd numeric(18,2);
  v_counted_cash_bs numeric(18,2);
  v_counted_pago_movil numeric(18,2);
  v_counted_transfer_bs numeric(18,2);
  v_counted_usdt numeric(18,2);

  v_expected_summary jsonb;
  v_counted_summary jsonb;
  v_diff_summary jsonb;

  v_total_expected_usd numeric(18,2);
  v_total_counted_usd numeric(18,2);
  v_total_diff_usd numeric(18,2);

  v_closed_at timestamptz := now();
  v_closure_id uuid;
BEGIN
  -- Autenticación y permisos generales.
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para cerrar la caja.';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'cajero']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para cerrar esta caja.';
  END IF;

  -- Validar tasa de cierre.
  IF p_closing_rate_bcv_usd IS NULL
     OR p_closing_rate_bcv_usd <= 0 THEN
    RAISE EXCEPTION 'La tasa BCV de cierre debe ser mayor que cero.';
  END IF;

  -- Validar estructura del conteo enviado.
  IF p_counted_summary IS NULL
     OR jsonb_typeof(p_counted_summary) <> 'object'
     OR jsonb_object_length(p_counted_summary) <> 5
     OR NOT (
       p_counted_summary ?& ARRAY[
         'cash_usd',
         'cash_bs',
         'pago_movil_bs',
         'transfer_bs',
         'usdt'
       ]
     ) THEN
    RAISE EXCEPTION
      'El conteo debe incluir exactamente cash_usd, cash_bs, pago_movil_bs, transfer_bs y usdt.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_each(p_counted_summary) AS entry(key, value)
    WHERE CASE
      WHEN jsonb_typeof(entry.value) = 'number'
        THEN entry.value::text::numeric < 0
      ELSE true
    END
  ) THEN
    RAISE EXCEPTION
      'Todos los importes contados deben ser números mayores o iguales a cero.';
  END IF;

  -- Bloquear primero el tenant.
  -- Esto serializa el cierre con ventas, reembolsos y aperturas.
  SELECT t.is_active
  INTO v_tenant_active
  FROM public.tenants t
  WHERE t.id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND OR v_tenant_active IS NOT TRUE THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo.';
  END IF;

  -- Bloquear la sesión.
  SELECT *
  INTO v_session
  FROM public.cash_register_sessions s
  WHERE s.id = p_session_id
    AND s.tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La sesión de caja no existe para este negocio.';
  END IF;

  IF v_session.status <> 'open' THEN
    RAISE EXCEPTION 'Esta sesión de caja ya está cerrada.';
  END IF;

  -- El cajero que abrió puede cerrar su sesión.
  -- Owner y admin también pueden hacerlo.
  IF v_session.opened_by <> v_actor_id
     AND NOT public.has_tenant_role(
       p_tenant_id,
       ARRAY['owner', 'admin']
     ) THEN
    RAISE EXCEPTION
      'Solo quien abrió la sesión, un propietario o un administrador puede cerrarla.';
  END IF;

  -- Pagos recibidos durante esta sesión.
  -- Se incluyen aunque la venta haya sido anulada posteriormente:
  -- el dinero sí ingresó originalmente.
  SELECT
    COALESCE(SUM(p.amount_original) FILTER (
      WHERE p.method = 'cash_usd' AND p.currency = 'USD'
    ), 0),
    COALESCE(SUM(p.amount_original) FILTER (
      WHERE p.method = 'cash_bs' AND p.currency = 'BS'
    ), 0),
    COALESCE(SUM(p.amount_original) FILTER (
      WHERE p.method = 'pago_movil' AND p.currency = 'BS'
    ), 0),
    COALESCE(SUM(p.amount_original) FILTER (
      WHERE p.method = 'transfer_bs' AND p.currency = 'BS'
    ), 0),
    COALESCE(SUM(p.amount_original) FILTER (
      WHERE p.method = 'usdt' AND p.currency = 'USDT'
    ), 0)
  INTO
    v_pay_cash_usd,
    v_pay_cash_bs,
    v_pay_pago_movil,
    v_pay_transfer_bs,
    v_pay_usdt
  FROM public.payments p
  WHERE p.tenant_id = p_tenant_id
    AND p.session_id = p_session_id
    AND p.payment_kind = 'sale_payment';

  -- Cambio entregado durante las ventas de esta sesión.
  SELECT
    COALESCE(SUM(dn.change_amount_original) FILTER (
      WHERE dn.change_currency = 'USD'
    ), 0),
    COALESCE(SUM(dn.change_amount_original) FILTER (
      WHERE dn.change_currency = 'BS'
    ), 0)
  INTO
    v_change_usd,
    v_change_bs
  FROM public.delivery_notes dn
  WHERE dn.tenant_id = p_tenant_id
    AND dn.session_id = p_session_id;

  -- Reembolsos entregados físicamente durante esta sesión.
  SELECT
    COALESCE(SUM(r.amount_original) FILTER (
      WHERE r.method = 'cash_usd' AND r.currency = 'USD'
    ), 0),
    COALESCE(SUM(r.amount_original) FILTER (
      WHERE r.method = 'cash_bs' AND r.currency = 'BS'
    ), 0),
    COALESCE(SUM(r.amount_original) FILTER (
      WHERE r.method = 'pago_movil' AND r.currency = 'BS'
    ), 0),
    COALESCE(SUM(r.amount_original) FILTER (
      WHERE r.method = 'transfer_bs' AND r.currency = 'BS'
    ), 0),
    COALESCE(SUM(r.amount_original) FILTER (
      WHERE r.method = 'usdt' AND r.currency = 'USDT'
    ), 0)
  INTO
    v_refund_cash_usd,
    v_refund_cash_bs,
    v_refund_pago_movil,
    v_refund_transfer_bs,
    v_refund_usdt
  FROM public.delivery_note_refunds r
  WHERE r.tenant_id = p_tenant_id
    AND r.session_id = p_session_id;

  -- Saldos esperados por canal.
  v_expected_cash_usd :=
    v_session.opening_cash_usd
    + v_pay_cash_usd
    - v_change_usd
    - v_refund_cash_usd;

  v_expected_cash_bs :=
    v_session.opening_cash_bs
    + v_pay_cash_bs
    - v_change_bs
    - v_refund_cash_bs;

  v_expected_pago_movil :=
    v_pay_pago_movil - v_refund_pago_movil;

  v_expected_transfer_bs :=
    v_pay_transfer_bs - v_refund_transfer_bs;

  v_expected_usdt :=
    v_pay_usdt - v_refund_usdt;

  -- Importes contados por el cajero.
  v_counted_cash_usd :=
    (p_counted_summary ->> 'cash_usd')::numeric;

  v_counted_cash_bs :=
    (p_counted_summary ->> 'cash_bs')::numeric;

  v_counted_pago_movil :=
    (p_counted_summary ->> 'pago_movil_bs')::numeric;

  v_counted_transfer_bs :=
    (p_counted_summary ->> 'transfer_bs')::numeric;

  v_counted_usdt :=
    (p_counted_summary ->> 'usdt')::numeric;

  -- Resúmenes en sus monedas originales.
  v_expected_summary := jsonb_build_object(
    'cash_usd', v_expected_cash_usd,
    'cash_bs', v_expected_cash_bs,
    'pago_movil_bs', v_expected_pago_movil,
    'transfer_bs', v_expected_transfer_bs,
    'usdt', v_expected_usdt
  );

  v_counted_summary := jsonb_build_object(
    'cash_usd', v_counted_cash_usd,
    'cash_bs', v_counted_cash_bs,
    'pago_movil_bs', v_counted_pago_movil,
    'transfer_bs', v_counted_transfer_bs,
    'usdt', v_counted_usdt
  );

  -- Diferencia positiva = sobrante.
  -- Diferencia negativa = faltante.
  v_diff_summary := jsonb_build_object(
    'cash_usd', v_counted_cash_usd - v_expected_cash_usd,
    'cash_bs', v_counted_cash_bs - v_expected_cash_bs,
    'pago_movil_bs', v_counted_pago_movil - v_expected_pago_movil,
    'transfer_bs', v_counted_transfer_bs - v_expected_transfer_bs,
    'usdt', v_counted_usdt - v_expected_usdt
  );

  -- Total esperado en USD usando equivalencias históricas.
  -- La apertura en Bs usa su tasa original.
  SELECT
    COALESCE(SUM(p.amount_usd_equivalent), 0)
  INTO v_total_expected_usd
  FROM public.payments p
  WHERE p.tenant_id = p_tenant_id
    AND p.session_id = p_session_id
    AND p.payment_kind = 'sale_payment';

 v_total_expected_usd :=
    v_session.opening_cash_usd
    + (
      v_session.opening_cash_bs
      / v_session.opening_rate_bcv_usd
    )
    + v_total_expected_usd
    - COALESCE((
      SELECT SUM(dn.change_usd)
      FROM public.delivery_notes dn
      WHERE dn.tenant_id = p_tenant_id
        AND dn.session_id = p_session_id
    ), 0)
    - COALESCE((
      SELECT SUM(r.amount_usd_equivalent)
      FROM public.delivery_note_refunds r
      WHERE r.tenant_id = p_tenant_id
        AND r.session_id = p_session_id
    ), 0);

  v_total_expected_usd :=
    ROUND(v_total_expected_usd, 2);

  -- Total contado convertido con la tasa BCV del cierre.
  v_total_counted_usd := ROUND(
    v_counted_cash_usd
    + (
      v_counted_cash_bs
      + v_counted_pago_movil
      + v_counted_transfer_bs
    ) / p_closing_rate_bcv_usd
    + v_counted_usdt,
    2
  );

  v_total_diff_usd := ROUND(
    v_total_counted_usd - v_total_expected_usd,
    2
  );

  -- Registrar el cierre.
  INSERT INTO public.cash_closures (
    tenant_id,
    session_id,
    period_start,
    period_end,
    expected_summary,
    counted_summary,
    diff_summary,
    total_expected_usd,
    total_counted_usd,
    total_diff_usd,
    closing_rate_bcv_usd,
    notes,
    closed_by,
    created_at
  )
  VALUES (
    p_tenant_id,
    p_session_id,
    v_session.opened_at,
    v_closed_at,
    v_expected_summary,
    v_counted_summary,
    v_diff_summary,
    v_total_expected_usd,
    v_total_counted_usd,
    v_total_diff_usd,
    p_closing_rate_bcv_usd,
    NULLIF(BTRIM(p_notes), ''),
    v_actor_id,
    v_closed_at
  )
  RETURNING id INTO v_closure_id;

  -- Marcar la sesión como cerrada.
  UPDATE public.cash_register_sessions
  SET
    status = 'closed',
    closed_by = v_actor_id,
    closed_at = v_closed_at
  WHERE id = p_session_id
    AND tenant_id = p_tenant_id;

  -- Auditoría.
  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata,
    created_at
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'cash_register_closed',
    'cash_register_session',
    p_session_id,
    jsonb_build_object(
      'closure_id', v_closure_id,
      'expected_summary', v_expected_summary,
      'counted_summary', v_counted_summary,
      'diff_summary', v_diff_summary,
      'total_expected_usd', v_total_expected_usd,
      'total_counted_usd', v_total_counted_usd,
      'total_diff_usd', v_total_diff_usd,
      'closing_rate_bcv_usd', p_closing_rate_bcv_usd
    ),
    v_closed_at
  );

  RETURN v_closure_id;
END;
$$;


--
-- Name: create_customer(uuid, text, text, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_customer(p_tenant_id uuid, p_name text, p_document_id text DEFAULT NULL::text, p_phone text DEFAULT NULL::text, p_email text DEFAULT NULL::text, p_address text DEFAULT NULL::text, p_notes text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_customer_id uuid;
  v_document_id text := NULLIF(btrim(p_document_id), '');
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'customers');
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id, ARRAY['owner', 'admin', 'cajero']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para crear clientes';
  END IF;

  IF p_name IS NULL OR btrim(p_name) = '' THEN
    RAISE EXCEPTION 'El nombre del cliente es obligatorio';
  END IF;

  INSERT INTO public.customers (
    tenant_id, name, document_id, phone,
    email, address, notes
  )
  VALUES (
    p_tenant_id,
    btrim(p_name),
    v_document_id,
    NULLIF(btrim(p_phone), ''),
    NULLIF(btrim(p_email), ''),
    NULLIF(btrim(p_address), ''),
    NULLIF(btrim(p_notes), '')
  )
  RETURNING id INTO v_customer_id;

  INSERT INTO public.audit_logs (
    tenant_id, actor_id, action,
    entity_type, entity_id, metadata
  )
  VALUES (
    p_tenant_id, v_actor_id,
    'customer.created', 'customer', v_customer_id,
    jsonb_build_object(
      'name', btrim(p_name),
      'document_id', v_document_id
    )
  );

  RETURN v_customer_id;

EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION
    'Ya existe un cliente con ese documento en este negocio'
    USING ERRCODE = '23505';
END;
$$;


--
-- Name: create_delivery_note(uuid, uuid, numeric, numeric, numeric, numeric, text, jsonb, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_delivery_note(p_tenant_id uuid, p_customer_id uuid DEFAULT NULL::uuid, p_iva_rate numeric DEFAULT 0.00, p_rate_bcv_usd numeric DEFAULT NULL::numeric, p_rate_euro numeric DEFAULT NULL::numeric, p_rate_usdt numeric DEFAULT NULL::numeric, p_notes text DEFAULT NULL::text, p_items jsonb DEFAULT '[]'::jsonb, p_payments jsonb DEFAULT '[]'::jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_note_id uuid;
  v_correlative bigint;
  v_item record;
  v_product record;
  v_pay record;

  v_line_total numeric(14,2);
  v_subtotal numeric(14,2) := 0;
  v_iva_amount numeric(14,2) := 0;
  v_total numeric(14,2) := 0;

  v_paid_usd numeric(14,2) := 0;
  v_pay_usd numeric(14,2);

  v_cash_usd numeric(14,2) := 0;
  v_last_cash_usd numeric(14,2) := 0;
  v_electronic_usd numeric(14,2) := 0;

  v_change_usd numeric(14,2) := 0;
  v_change_amount numeric(14,2) := 0;
  v_change_currency text := NULL;
  v_change_rate numeric(18,6) := NULL;

BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'sales');
  -- Autenticación y permisos
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para registrar una venta';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'cajero']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para emitir notas de entrega en este tenant';
  END IF;

  -- Validar IVA
  IF p_iva_rate IS NULL OR p_iva_rate < 0 OR p_iva_rate > 100 THEN
    RAISE EXCEPTION 'El porcentaje de IVA debe estar entre 0 y 100';
  END IF;

  -- Validar tasas
  IF (p_rate_bcv_usd IS NOT NULL AND p_rate_bcv_usd <= 0)
     OR (p_rate_euro IS NOT NULL AND p_rate_euro <= 0)
     OR (p_rate_usdt IS NOT NULL AND p_rate_usdt <= 0) THEN
    RAISE EXCEPTION 'Las tasas de cambio deben ser mayores a cero';
  END IF;

  -- Validar productos
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'La nota de entrega debe incluir al menos un producto';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_items) AS elem
    WHERE jsonb_typeof(elem) IS DISTINCT FROM 'object'
  ) THEN
    RAISE EXCEPTION 'Cada ítem de venta debe ser un objeto válido';
  END IF;

  IF EXISTS (
    SELECT elem ->> 'product_id'
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY elem ->> 'product_id'
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'No se permiten productos duplicados en una misma venta';
  END IF;

  -- Validar pagos
  IF jsonb_typeof(p_payments) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'La estructura de pagos debe ser un array';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_payments) AS elem
    WHERE jsonb_typeof(elem) IS DISTINCT FROM 'object'
  ) THEN
    RAISE EXCEPTION 'Cada pago debe ser un objeto válido';
  END IF;

  -- Validar cliente (opcional, incluso si está inactivo)
  IF p_customer_id IS NOT NULL THEN
    PERFORM 1
    FROM public.customers
    WHERE id = p_customer_id
      AND tenant_id = p_tenant_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'El cliente no pertenece a este tenant';
    END IF;
  END IF;

  -- Calcular subtotal y validar stock
  FOR v_item IN
    SELECT
      (elem ->> 'product_id')::uuid AS product_id,
      (elem ->> 'qty')::numeric(14,4) AS qty,
      CASE
        WHEN elem ? 'unit_price_usd'
          AND (elem ->> 'unit_price_usd') <> ''
        THEN (elem ->> 'unit_price_usd')::numeric(14,4)
        ELSE NULL
      END AS custom_price
    FROM jsonb_array_elements(p_items) AS elem
  LOOP
    IF v_item.product_id IS NULL THEN
      RAISE EXCEPTION 'Cada ítem debe incluir un product_id válido';
    END IF;

    IF v_item.qty IS NULL OR v_item.qty <= 0 THEN
      RAISE EXCEPTION 'Cantidad inválida en ítem de venta';
    END IF;

    IF v_item.custom_price IS NOT NULL AND v_item.custom_price < 0 THEN
      RAISE EXCEPTION 'El precio personalizado no puede ser negativo';
    END IF;

    SELECT *
    INTO v_product
    FROM public.products
    WHERE id = v_item.product_id
      AND tenant_id = p_tenant_id
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Producto % no encontrado o inactivo', v_item.product_id;
    END IF;

    IF v_product.stock_qty < v_item.qty THEN
      RAISE EXCEPTION
        'Stock insuficiente para "%". Disponible: %, Solicitado: %',
        v_product.name,
        v_product.stock_qty,
        v_item.qty;
    END IF;

    v_line_total := round(
      v_item.qty * coalesce(v_item.custom_price, v_product.price_usd),
      2
    );

    v_subtotal := v_subtotal + v_line_total;
  END LOOP;

  v_iva_amount := round(v_subtotal * (p_iva_rate / 100.0), 2);
  v_total := round(v_subtotal + v_iva_amount, 2);

  -- Calcular pagos en orden de registro
  FOR v_pay IN
    SELECT
      elem ->> 'method' AS method,
      elem ->> 'currency' AS currency,
      (elem ->> 'amount_original')::numeric(14,4) AS amount_original,
      coalesce(
        nullif(elem ->> 'exchange_rate_used', '')::numeric(18,6),
        CASE
          WHEN elem ->> 'currency' IN ('USD', 'USDT') THEN 1
          ELSE NULL
        END
      ) AS rate_used,
      nullif(elem ->> 'reference_code', '') AS reference_code
    FROM jsonb_array_elements(p_payments)
      WITH ORDINALITY AS p(elem, ordinality)
    ORDER BY ordinality
  LOOP
    IF v_pay.method IS NULL OR v_pay.method NOT IN (
      'cash_usd',
      'cash_bs',
      'pago_movil',
      'transfer_bs',
      'usdt'
    ) THEN
      RAISE EXCEPTION 'Método de pago no permitido: %', v_pay.method;
    END IF;

    IF v_pay.currency IS NULL OR v_pay.currency NOT IN ('USD', 'BS', 'USDT') THEN
      RAISE EXCEPTION 'Moneda de pago no soportada: %', v_pay.currency;
    END IF;

    IF NOT (
      (v_pay.method = 'cash_usd' AND v_pay.currency = 'USD')
      OR (v_pay.method = 'cash_bs' AND v_pay.currency = 'BS')
      OR (v_pay.method = 'pago_movil' AND v_pay.currency = 'BS')
      OR (v_pay.method = 'transfer_bs' AND v_pay.currency = 'BS')
      OR (v_pay.method = 'usdt' AND v_pay.currency = 'USDT')
    ) THEN
      RAISE EXCEPTION
        'La moneda % no corresponde al método de pago %',
        v_pay.currency,
        v_pay.method;
    END IF;

    IF v_pay.amount_original IS NULL OR v_pay.amount_original <= 0 THEN
      RAISE EXCEPTION 'Monto de pago inválido';
    END IF;

    IF v_pay.rate_used IS NULL OR v_pay.rate_used <= 0 THEN
      RAISE EXCEPTION 'La tasa del pago debe ser mayor a cero';
    END IF;

    IF v_pay.currency IN ('USD', 'USDT') THEN
      v_pay_usd := round(v_pay.amount_original, 2);
    ELSE
      v_pay_usd := round(v_pay.amount_original / v_pay.rate_used, 2);
    END IF;

    IF v_pay_usd <= 0 THEN
      RAISE EXCEPTION 'El equivalente en USD del pago debe ser mayor a cero';
    END IF;

    v_paid_usd := v_paid_usd + v_pay_usd;

    IF v_pay.method IN ('cash_usd', 'cash_bs') THEN
      v_cash_usd := v_cash_usd + v_pay_usd;

      -- Guardar el último pago en efectivo individualmente.
      v_last_cash_usd := v_pay_usd;
      v_change_currency := v_pay.currency;
      v_change_rate := v_pay.rate_used;
    ELSE
      v_electronic_usd := v_electronic_usd + v_pay_usd;
    END IF;
  END LOOP;

  v_paid_usd := round(v_paid_usd, 2);
  v_cash_usd := round(v_cash_usd, 2);
  v_last_cash_usd := round(v_last_cash_usd, 2);
  v_electronic_usd := round(v_electronic_usd, 2);

  -- Los pagos electrónicos no pueden generar cambio.
  IF v_electronic_usd > v_total THEN
    RAISE EXCEPTION
      'Los pagos electrónicos superan el total de la venta. No se puede devolver cambio desde un pago electrónico';
  END IF;

  -- Exigir pago completo.
  IF v_paid_usd < v_total THEN
    RAISE EXCEPTION
      'Pago insuficiente. Total: % USD. Recibido: % USD',
      v_total,
      v_paid_usd;
  END IF;

  -- Calcular cambio.
  v_change_usd := round(v_paid_usd - v_total, 2);

  IF v_change_usd > 0 THEN

    -- Validar que el último pago en efectivo cubra
    -- individualmente el importe completo del cambio.
    IF v_cash_usd < v_change_usd
       OR v_last_cash_usd < v_change_usd
       OR v_change_currency IS NULL THEN
      RAISE EXCEPTION
        'El último pago en efectivo no es suficiente para entregar el cambio en su misma moneda';
    END IF;

    IF v_change_currency = 'USD' THEN
      v_change_amount := v_change_usd;
    ELSE
      v_change_amount := round(v_change_usd * v_change_rate, 2);
    END IF;

    IF v_change_amount <= 0 THEN
      RAISE EXCEPTION 'El importe físico del cambio debe ser mayor a cero';
    END IF;

  ELSE
    v_change_currency := NULL;
    v_change_rate := NULL;
    v_change_amount := 0;
  END IF;

  -- Obtener correlativo
  v_correlative := public.next_delivery_note_number(p_tenant_id);

  -- Crear nota de entrega
  INSERT INTO public.delivery_notes (
    tenant_id,
    correlative_number,
    customer_id,
    status,
    iva_rate,
    subtotal_usd,
    iva_usd,
    total_usd,
    paid_usd,
    credit_added_usd,
    overpayment_added_usd,
    change_usd,
    change_amount_original,
    change_currency,
    change_exchange_rate_used,
    rate_bcv_usd,
    rate_euro,
    rate_usdt,
    notes,
    created_by
  )
  VALUES (
    p_tenant_id,
    v_correlative,
    p_customer_id,
    'completed',
    p_iva_rate,
    v_subtotal,
    v_iva_amount,
    v_total,
    v_paid_usd,
    0,
    0,
    v_change_usd,
    v_change_amount,
    v_change_currency,
    v_change_rate,
    p_rate_bcv_usd,
    p_rate_euro,
    p_rate_usdt,
    p_notes,
    v_actor_id
  )
  RETURNING id INTO v_note_id;

  -- Insertar ítems y descontar inventario
  FOR v_item IN
    SELECT
      (elem ->> 'product_id')::uuid AS product_id,
      (elem ->> 'qty')::numeric(14,4) AS qty,
      CASE
        WHEN elem ? 'unit_price_usd'
          AND (elem ->> 'unit_price_usd') <> ''
        THEN (elem ->> 'unit_price_usd')::numeric(14,4)
        ELSE NULL
      END AS custom_price
    FROM jsonb_array_elements(p_items) AS elem
  LOOP
    SELECT *
    INTO v_product
    FROM public.products
    WHERE id = v_item.product_id
      AND tenant_id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'No se pudo recuperar el producto de la venta';
    END IF;

    v_line_total := round(
      v_item.qty * coalesce(v_item.custom_price, v_product.price_usd),
      2
    );

    INSERT INTO public.delivery_note_items (
      tenant_id,
      delivery_note_id,
      product_id,
      qty,
      unit_price_usd,
      line_total_usd
    )
    VALUES (
      p_tenant_id,
      v_note_id,
      v_item.product_id,
      v_item.qty,
      coalesce(v_item.custom_price, v_product.price_usd),
      v_line_total
    );

    UPDATE public.products
    SET
      stock_qty = stock_qty - v_item.qty,
      updated_at = now()
    WHERE id = v_item.product_id
      AND tenant_id = p_tenant_id;

    INSERT INTO public.inventory_movements (
      tenant_id,
      product_id,
      movement_type,
      qty_delta,
      stock_before,
      stock_after,
      unit_cost_usd,
      reference_type,
      reference_id,
      notes,
      created_by
    )
    VALUES (
      p_tenant_id,
      v_item.product_id,
      'sale_out',
      -v_item.qty,
      v_product.stock_qty,
      v_product.stock_qty - v_item.qty,
      v_product.cost_usd,
      'delivery_note',
      v_note_id,
      'Nota de entrega #' || v_correlative,
      v_actor_id
    );
  END LOOP;

  -- Registrar pagos
  FOR v_pay IN
    SELECT
      elem ->> 'method' AS method,
      elem ->> 'currency' AS currency,
      (elem ->> 'amount_original')::numeric(14,4) AS amount_original,
      coalesce(
        nullif(elem ->> 'exchange_rate_used', '')::numeric(18,6),
        CASE
          WHEN elem ->> 'currency' IN ('USD', 'USDT') THEN 1
          ELSE NULL
        END
      ) AS rate_used,
      nullif(elem ->> 'reference_code', '') AS reference_code
    FROM jsonb_array_elements(p_payments)
      WITH ORDINALITY AS p(elem, ordinality)
    ORDER BY ordinality
  LOOP
    IF v_pay.currency IN ('USD', 'USDT') THEN
      v_pay_usd := round(v_pay.amount_original, 2);
    ELSE
      v_pay_usd := round(v_pay.amount_original / v_pay.rate_used, 2);
    END IF;

    INSERT INTO public.payments (
      tenant_id,
      delivery_note_id,
      customer_id,
      payment_kind,
      method,
      currency,
      amount_original,
      exchange_rate_used,
      amount_usd_equivalent,
      reference_code,
      created_by
    )
    VALUES (
      p_tenant_id,
      v_note_id,
      p_customer_id,
      'sale_payment',
      v_pay.method,
      v_pay.currency,
      v_pay.amount_original,
      v_pay.rate_used,
      v_pay_usd,
      v_pay.reference_code,
      v_actor_id
    );
  END LOOP;

  -- Auditoría
  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'sale.created',
    'delivery_note',
    v_note_id,
    jsonb_build_object(
      'correlative_number', v_correlative,
      'total_usd', v_total,
      'paid_usd', v_paid_usd,
      'cash_usd', v_cash_usd,
      'last_cash_usd', v_last_cash_usd,
      'electronic_usd', v_electronic_usd,
      'change_usd', v_change_usd,
      'change_amount_original', v_change_amount,
      'change_currency', v_change_currency,
      'change_exchange_rate_used', v_change_rate
    )
  );

  RETURN v_note_id;
END;
$$;


--
-- Name: create_product(uuid, text, text, text, numeric, numeric, numeric, smallint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_product(p_tenant_id uuid, p_name text, p_unit text DEFAULT 'und'::text, p_sku text DEFAULT NULL::text, p_cost_usd numeric DEFAULT 0, p_price_usd numeric DEFAULT 0, p_min_stock_alert numeric DEFAULT 0, p_quantity_decimals smallint DEFAULT 0) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_product_id uuid;
  v_sku text := NULLIF(btrim(p_sku), '');
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'inventory');
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'almacen']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para crear productos';
  END IF;

  IF p_name IS NULL OR btrim(p_name) = '' THEN
    RAISE EXCEPTION 'El nombre del producto es obligatorio';
  END IF;

  IF p_unit IS NULL OR btrim(p_unit) = '' THEN
    RAISE EXCEPTION 'La unidad del producto es obligatoria';
  END IF;

  IF p_cost_usd IS NULL OR p_cost_usd < 0
     OR p_price_usd IS NULL OR p_price_usd < 0 THEN
    RAISE EXCEPTION 'El costo y precio deben ser mayores o iguales a cero';
  END IF;

  IF p_min_stock_alert IS NULL OR p_min_stock_alert < 0 THEN
    RAISE EXCEPTION 'El stock mínimo no puede ser negativo';
  END IF;

  IF p_quantity_decimals IS NULL
     OR p_quantity_decimals NOT BETWEEN 0 AND 4 THEN
    RAISE EXCEPTION 'La precisión debe estar entre 0 y 4 decimales';
  END IF;

  IF p_min_stock_alert <> round(
    p_min_stock_alert,
    p_quantity_decimals
  ) THEN
    RAISE EXCEPTION
      'El stock mínimo supera la precisión configurada para el producto';
  END IF;

  INSERT INTO public.products (
    tenant_id,
    sku,
    name,
    unit,
    cost_usd,
    price_usd,
    stock_qty,
    min_stock_alert,
    quantity_decimals,
    is_active,
    updated_at
  )
  VALUES (
    p_tenant_id,
    v_sku,
    btrim(p_name),
    btrim(p_unit),
    p_cost_usd,
    p_price_usd,
    0,
    p_min_stock_alert,
    p_quantity_decimals,
    true,
    now()
  )
  RETURNING id INTO v_product_id;

  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'product.created',
    'product',
    v_product_id,
    jsonb_build_object(
      'name', btrim(p_name),
      'sku', v_sku,
      'unit', btrim(p_unit),
      'cost_usd', p_cost_usd,
      'price_usd', p_price_usd,
      'min_stock_alert', p_min_stock_alert,
      'quantity_decimals', p_quantity_decimals
    )
  );

  RETURN v_product_id;
END;
$$;


--
-- Name: create_supplier(uuid, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_supplier(p_tenant_id uuid, p_name text, p_rif_or_id text DEFAULT NULL::text, p_phone text DEFAULT NULL::text, p_notes text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_supplier_id uuid;
  v_document text := NULLIF(btrim(p_rif_or_id), '');
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'suppliers');
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id, ARRAY['owner', 'admin', 'almacen']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para crear proveedores';
  END IF;

  IF p_name IS NULL OR btrim(p_name) = '' THEN
    RAISE EXCEPTION 'El nombre del proveedor es obligatorio';
  END IF;

  INSERT INTO public.suppliers (
    tenant_id, name, rif_or_id, phone, notes
  )
  VALUES (
    p_tenant_id,
    btrim(p_name),
    v_document,
    NULLIF(btrim(p_phone), ''),
    NULLIF(btrim(p_notes), '')
  )
  RETURNING id INTO v_supplier_id;

  INSERT INTO public.audit_logs (
    tenant_id, actor_id, action,
    entity_type, entity_id, metadata
  )
  VALUES (
    p_tenant_id, v_actor_id,
    'supplier.created', 'supplier', v_supplier_id,
    jsonb_build_object(
      'name', btrim(p_name),
      'rif_or_id', v_document
    )
  );

  RETURN v_supplier_id;

EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION
    'Ya existe un proveedor con ese documento en este negocio'
    USING ERRCODE = '23505';
END;
$$;


--
-- Name: create_tenant(text, text, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_tenant(p_name text, p_rif text DEFAULT NULL::text, p_default_iva numeric DEFAULT 0) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_tenant_id uuid;

  v_name text := NULLIF(btrim(p_name), '');
  v_rif text := NULLIF(btrim(p_rif), '');
BEGIN
  -- Autenticación
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para crear un negocio';
  END IF;

  -- Validación del nombre
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'El nombre del negocio es obligatorio';
  END IF;

  -- Validación del IVA
  IF p_default_iva IS NULL
     OR p_default_iva::text IN ('NaN', 'Infinity', '-Infinity')
     OR p_default_iva < 0
     OR p_default_iva > 100 THEN
    RAISE EXCEPTION 'El IVA debe ser un número finito entre 0 y 100';
  END IF;

  -- Verificar que el usuario tenga perfil registrado.
  PERFORM 1
  FROM public.profiles
  WHERE id = v_actor_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró el perfil del usuario autenticado';
  END IF;

  -- Crear negocio.
  INSERT INTO public.tenants (
    name,
    rif,
    default_iva,
    is_active,
    updated_at
  )
  VALUES (
    v_name,
    v_rif,
    p_default_iva,
    true,
    now()
  )
  RETURNING id INTO v_tenant_id;

  -- El creador se convierte automáticamente en propietario.
  INSERT INTO public.tenant_memberships (
    tenant_id,
    user_id,
    role,
    is_active
  )
  VALUES (
    v_tenant_id,
    v_actor_id,
    'owner',
    true
  );

  -- Auditoría de creación del negocio.
  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    v_tenant_id,
    v_actor_id,
    'tenant.created',
    'tenant',
    v_tenant_id,
    jsonb_build_object(
      'name', v_name,
      'rif', v_rif,
      'default_iva', p_default_iva
    )
  );

  -- Auditoría de asignación del propietario inicial.
  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  SELECT
    v_tenant_id,
    v_actor_id,
    'membership.created',
    'tenant_membership',
    tm.id,
    jsonb_build_object(
      'user_id', v_actor_id,
      'role', 'owner',
      'is_active', true,
      'reason', 'tenant_initial_owner'
    )
  FROM public.tenant_memberships tm
  WHERE tm.tenant_id = v_tenant_id
    AND tm.user_id = v_actor_id;

  RETURN v_tenant_id;
END;
$$;


--
-- Name: enforce_delivery_note_item_quantity_precision(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_delivery_note_item_quantity_precision() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_quantity_decimals smallint;
BEGIN
  SELECT p.quantity_decimals
  INTO v_quantity_decimals
  FROM public.products p
  WHERE p.id = NEW.product_id
    AND p.tenant_id = NEW.tenant_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no encontrado en el tenant del ítem';
  END IF;

  IF NEW.qty <> round(NEW.qty, v_quantity_decimals) THEN
    RAISE EXCEPTION
      'La cantidad % supera la precisión permitida de % decimales para este producto',
      NEW.qty,
      v_quantity_decimals;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: enforce_inventory_movement_quantity_precision(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_inventory_movement_quantity_precision() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_quantity_decimals smallint;
BEGIN
  SELECT p.quantity_decimals
  INTO v_quantity_decimals
  FROM public.products p
  WHERE p.id = NEW.product_id
    AND p.tenant_id = NEW.tenant_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no encontrado en el tenant del movimiento';
  END IF;

  IF NEW.qty_delta <> round(NEW.qty_delta, v_quantity_decimals)
     OR NEW.stock_before <> round(NEW.stock_before, v_quantity_decimals)
     OR NEW.stock_after <> round(NEW.stock_after, v_quantity_decimals)
  THEN
    RAISE EXCEPTION
      'El movimiento supera la precisión permitida de % decimales para este producto',
      v_quantity_decimals;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: get_tenant_members(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_tenant_members(p_tenant_id uuid) RETURNS TABLE(membership_id uuid, user_id uuid, full_name text, email text, role text, is_active boolean, joined_at timestamp with time zone)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  -- Solo propietario y administrador pueden consultar el equipo.
  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para consultar el equipo';
  END IF;

  -- No permitir consultas de negocios inexistentes o inactivos.
  IF NOT EXISTS (
    SELECT 1
    FROM public.tenants t
    WHERE t.id = p_tenant_id
      AND t.is_active = true
  ) THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  RETURN QUERY
  SELECT
    tm.id,
    tm.user_id,
    p.full_name,
    p.email,
    tm.role,
    tm.is_active,
    tm.created_at
  FROM public.tenant_memberships tm
  INNER JOIN public.profiles p
    ON p.id = tm.user_id
  WHERE tm.tenant_id = p_tenant_id
  ORDER BY
    CASE tm.role
      WHEN 'owner' THEN 1
      WHEN 'admin' THEN 2
      WHEN 'cajero' THEN 3
      WHEN 'almacen' THEN 4
      ELSE 5
    END,
    p.full_name NULLS LAST;
END;
$$;


--
-- Name: handle_new_user(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
begin
  insert into public.profiles (id, full_name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.email
  )
  on conflict (id) do nothing;
  return new;
end;
$$;


--
-- Name: has_tenant_role(uuid, text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.has_tenant_role(p_tenant_id uuid, p_roles text[]) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  select exists (
    select 1
    from public.tenant_memberships tm
    where tm.tenant_id = p_tenant_id
      and tm.user_id = auth.uid()
      and tm.is_active = true
      and tm.role = any (p_roles)
  );
$$;


--
-- Name: is_platform_admin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_platform_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.platform_admins pa
        WHERE pa.user_id = auth.uid()
    );
$$;


--
-- Name: is_tenant_member(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_tenant_member(p_tenant_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  select exists (
    select 1
    from public.tenant_memberships tm
    where tm.tenant_id = p_tenant_id
      and tm.user_id = auth.uid()
      and tm.is_active = true
  );
$$;


--
-- Name: jsonb_object_length(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.jsonb_object_length(p_json jsonb) RETURNS integer
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    SET search_path TO 'pg_catalog'
    AS $$
  SELECT count(*)::integer
  FROM jsonb_object_keys(p_json);
$$;


--
-- Name: next_delivery_note_number(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.next_delivery_note_number(p_tenant_id uuid) RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
declare
  v_next bigint;
begin
  insert into public.tenant_sequences (tenant_id, last_delivery_note_number)
  values (p_tenant_id, 1)
  on conflict (tenant_id) do update
    set last_delivery_note_number = public.tenant_sequences.last_delivery_note_number + 1,
        updated_at = now()
  returning last_delivery_note_number into v_next;

  return v_next;
end;
$$;


--
-- Name: open_cash_register(uuid, numeric, numeric, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.open_cash_register(p_tenant_id uuid, p_opening_cash_usd numeric, p_opening_cash_bs numeric, p_opening_rate_bcv_usd numeric) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_session_id uuid;
  v_tenant_active boolean;
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'cash_register');
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'cajero']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para abrir caja';
  END IF;

  IF p_opening_cash_usd IS NULL OR p_opening_cash_usd < 0
     OR p_opening_cash_bs IS NULL OR p_opening_cash_bs < 0 THEN
    RAISE EXCEPTION 'El efectivo inicial no puede ser negativo';
  END IF;

  IF p_opening_rate_bcv_usd IS NULL
     OR p_opening_rate_bcv_usd <= 0 THEN
    RAISE EXCEPTION 'La tasa BCV debe ser mayor a cero';
  END IF;

  SELECT is_active
  INTO v_tenant_active
  FROM public.tenants
  WHERE id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND OR v_tenant_active IS NOT TRUE THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.cash_register_sessions
    WHERE tenant_id = p_tenant_id
      AND status = 'open'
  ) THEN
    RAISE EXCEPTION 'Ya existe una caja abierta para este negocio';
  END IF;

  INSERT INTO public.cash_register_sessions (
    tenant_id,
    opened_by,
    opening_cash_usd,
    opening_cash_bs,
    opening_rate_bcv_usd
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    round(p_opening_cash_usd, 2),
    round(p_opening_cash_bs, 2),
    p_opening_rate_bcv_usd
  )
  RETURNING id INTO v_session_id;

  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'cash_register.opened',
    'cash_register_session',
    v_session_id,
    jsonb_build_object(
      'opening_cash_usd', p_opening_cash_usd,
      'opening_cash_bs', p_opening_cash_bs,
      'opening_rate_bcv_usd', p_opening_rate_bcv_usd
    )
  );

  RETURN v_session_id;
END;
$$;


--
-- Name: platform_assign_subscription(uuid, uuid, timestamp with time zone, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.platform_assign_subscription(p_tenant_id uuid, p_billing_option_id uuid, p_starts_at timestamp with time zone DEFAULT now(), p_notes text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
    v_admin_id uuid := auth.uid();
    v_option public.plan_billing_options%ROWTYPE;
    v_plan public.plans%ROWTYPE;

    v_subscription_id uuid;
    v_starts_at timestamptz := COALESCE(p_starts_at, now());
    v_expires_at timestamptz;
    v_status text;
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para administrar suscripciones.'
            USING ERRCODE = '42501';
    END IF;

    IF p_tenant_id IS NULL OR p_billing_option_id IS NULL THEN
        RAISE EXCEPTION 'Debes indicar el negocio y la modalidad.';
    END IF;

    PERFORM 1
    FROM public.tenants
    WHERE id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El negocio no existe.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.tenant_subscriptions
        WHERE tenant_id = p_tenant_id
          AND is_current = true
    ) THEN
        RAISE EXCEPTION
            'El negocio ya tiene una suscripción actual.';
    END IF;

    SELECT *
    INTO v_option
    FROM public.plan_billing_options
    WHERE id = p_billing_option_id
      AND is_active = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La modalidad no existe o está inactiva.';
    END IF;

    SELECT *
    INTO v_plan
    FROM public.plans
    WHERE id = v_option.plan_id
      AND is_active = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El plan no existe o está inactivo.';
    END IF;

    v_expires_at :=
        v_starts_at + make_interval(
            months => v_option.duration_months::integer
        );

    IF v_expires_at <= now() THEN
        RAISE EXCEPTION 'El período contratado ya habría vencido.';
    END IF;

    v_status := CASE
        WHEN v_starts_at > now() THEN 'pending'
        ELSE 'active'
    END;

    INSERT INTO public.tenant_subscriptions (
        tenant_id,
        plan_id,
        billing_option_id,
        status,
        is_current,
        starts_at,
        expires_at,
        plan_code_snapshot,
        plan_name_snapshot,
        price_amount_snapshot,
        currency_code_snapshot,
        billing_period_snapshot,
        billing_duration_months_snapshot,
        max_users_snapshot,
        features_snapshot,
        assigned_by,
        notes
    )
    VALUES (
        p_tenant_id,
        v_plan.id,
        v_option.id,
        v_status,
        true,
        v_starts_at,
        v_expires_at,
        v_plan.code,
        v_plan.name,
        v_option.price_amount,
        v_option.currency_code,
        v_option.billing_period,
        v_option.duration_months,
        v_plan.max_users,
        v_plan.features,
        v_admin_id,
        NULLIF(btrim(p_notes), '')
    )
    RETURNING id INTO v_subscription_id;

    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        tenant_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        p_tenant_id,
        'subscription.assigned',
        'tenant_subscription',
        v_subscription_id,
        jsonb_build_object(
            'plan_id', v_plan.id,
            'billing_option_id', v_option.id,
            'billing_period', v_option.billing_period,
            'duration_months', v_option.duration_months,
            'price_amount', v_option.price_amount,
            'currency_code', v_option.currency_code,
            'starts_at', v_starts_at,
            'expires_at', v_expires_at
        )
    );

    INSERT INTO public.audit_logs (
        tenant_id,
        actor_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        p_tenant_id,
        v_admin_id,
        'subscription.assigned',
        'tenant_subscription',
        v_subscription_id,
        jsonb_build_object(
            'billing_period', v_option.billing_period,
            'status', v_status
        )
    );

    RETURN v_subscription_id;
END;
$$;


--
-- Name: platform_create_billing_option(uuid, text, numeric, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.platform_create_billing_option(p_plan_id uuid, p_billing_period text, p_price_amount numeric, p_currency_code text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $_$
DECLARE
    v_admin_id uuid := auth.uid();

    v_period text := lower(btrim(p_billing_period));
    v_currency text := upper(btrim(p_currency_code));

    v_duration smallint;
    v_option_id uuid;
    v_plan public.plans%ROWTYPE;
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para administrar modalidades.'
            USING ERRCODE = '42501';
    END IF;

    v_duration := CASE v_period
        WHEN 'monthly' THEN 1
        WHEN 'quarterly' THEN 3
        WHEN 'semiannual' THEN 6
        WHEN 'annual' THEN 12
        ELSE NULL
    END;

    IF v_duration IS NULL THEN
        RAISE EXCEPTION 'La modalidad debe ser monthly, quarterly, semiannual o annual.';
    END IF;

    IF p_price_amount IS NULL
       OR p_price_amount::text IN ('NaN', 'Infinity', '-Infinity')
       OR p_price_amount < 0
       OR p_price_amount <> round(p_price_amount, 2) THEN
        RAISE EXCEPTION 'El precio debe ser finito, no negativo y tener máximo dos decimales.';
    END IF;

    IF v_currency IS NULL
       OR v_currency !~ '^[A-Z0-9]{3,10}$' THEN
        RAISE EXCEPTION 'El código de moneda no es válido.';
    END IF;

    SELECT *
    INTO v_plan
    FROM public.plans
    WHERE id = p_plan_id
      AND is_active = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El plan no existe o está inactivo.';
    END IF;

    INSERT INTO public.plan_billing_options (
        plan_id,
        billing_period,
        duration_months,
        price_amount,
        currency_code
    )
    VALUES (
        p_plan_id,
        v_period,
        v_duration,
        p_price_amount,
        v_currency
    )
    RETURNING id INTO v_option_id;

    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        'billing_option.created',
        'plan_billing_option',
        v_option_id,
        jsonb_build_object(
            'plan_id', p_plan_id,
            'period', v_period,
            'duration_months', v_duration,
            'price_amount', p_price_amount,
            'currency_code', v_currency
        )
    );

    RETURN v_option_id;
END;
$_$;


--
-- Name: platform_create_plan(text, text, text, integer, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.platform_create_plan(p_code text, p_name text, p_description text, p_max_users integer, p_features jsonb DEFAULT '{}'::jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $_$
DECLARE
    v_admin_id uuid := auth.uid();
    v_plan_id uuid;

    v_code text := lower(btrim(p_code));
    v_name text := NULLIF(btrim(p_name), '');
    v_features jsonb := COALESCE(p_features, '{}'::jsonb);
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para administrar planes.'
            USING ERRCODE = '42501';
    END IF;

    IF v_code IS NULL OR v_code !~ '^[a-z0-9][a-z0-9_-]*$' THEN
        RAISE EXCEPTION 'El código del plan no es válido.';
    END IF;

    IF v_name IS NULL THEN
        RAISE EXCEPTION 'El nombre del plan es obligatorio.';
    END IF;

    IF p_max_users IS NULL OR p_max_users <= 0 THEN
        RAISE EXCEPTION 'El máximo de usuarios debe ser mayor que cero.';
    END IF;

    IF jsonb_typeof(v_features) <> 'object' THEN
        RAISE EXCEPTION 'Las funcionalidades deben ser un objeto JSON.';
    END IF;

    INSERT INTO public.plans (
        code,
        name,
        description,
        max_users,
        features
    )
    VALUES (
        v_code,
        v_name,
        NULLIF(btrim(p_description), ''),
        p_max_users,
        v_features
    )
    RETURNING id INTO v_plan_id;

    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        'plan.created',
        'plan',
        v_plan_id,
        jsonb_build_object(
            'code', v_code,
            'name', v_name,
            'max_users', p_max_users,
            'features', v_features
        )
    );

    RETURN v_plan_id;
END;
$_$;


--
-- Name: platform_create_tenant(text, text, uuid, text, numeric, timestamp with time zone, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.platform_create_tenant(p_name text, p_owner_email text, p_billing_option_id uuid, p_rif text DEFAULT NULL::text, p_default_iva numeric DEFAULT 0, p_starts_at timestamp with time zone DEFAULT now(), p_notes text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
    v_admin_id uuid := auth.uid();

    v_name text := NULLIF(btrim(p_name), '');
    v_email text := lower(btrim(p_owner_email));
    v_rif text := NULLIF(btrim(p_rif), '');

    v_owner_count integer;
    v_owner_id uuid;

    v_plan public.plans%ROWTYPE;
    v_option public.plan_billing_options%ROWTYPE;

    v_tenant_id uuid;
    v_membership_id uuid;
    v_subscription_id uuid;

    v_starts_at timestamptz := COALESCE(p_starts_at, now());
    v_expires_at timestamptz;
    v_status text;
BEGIN
    -- Autorización global.
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para crear negocios.'
            USING ERRCODE = '42501';
    END IF;

    -- Datos del negocio.
    IF v_name IS NULL THEN
        RAISE EXCEPTION 'El nombre del negocio es obligatorio.';
    END IF;

    IF v_email IS NULL OR position('@' IN v_email) < 2 THEN
        RAISE EXCEPTION 'El correo del propietario no es válido.';
    END IF;

    IF p_default_iva IS NULL
       OR p_default_iva::text IN ('NaN', 'Infinity', '-Infinity')
       OR p_default_iva < 0
       OR p_default_iva > 100 THEN
        RAISE EXCEPTION 'El IVA debe estar entre 0 y 100.';
    END IF;

    IF p_billing_option_id IS NULL OR v_starts_at IS NULL THEN
        RAISE EXCEPTION 'Debes seleccionar una modalidad y una fecha de inicio.';
    END IF;

    -- Identificar cuenta existente.
    SELECT COUNT(*)::integer
    INTO v_owner_count
    FROM auth.users u
    WHERE lower(btrim(u.email)) = v_email;

    IF v_owner_count <> 1 THEN
        RAISE EXCEPTION
            'El correo no identifica una única cuenta de Kora.';
    END IF;

    SELECT u.id
    INTO v_owner_id
    FROM auth.users u
    WHERE lower(btrim(u.email)) = v_email
      AND u.email_confirmed_at IS NOT NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El correo del propietario no está confirmado.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = v_owner_id
    ) THEN
        RAISE EXCEPTION 'La cuenta no tiene un perfil en Kora.';
    END IF;

    -- Bloquear la modalidad contratada.
    SELECT *
    INTO v_option
    FROM public.plan_billing_options
    WHERE id = p_billing_option_id
      AND is_active = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La modalidad no existe o está inactiva.';
    END IF;

    -- Bloquear y comprobar el plan.
    SELECT *
    INTO v_plan
    FROM public.plans
    WHERE id = v_option.plan_id
      AND is_active = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El plan está inactivo.';
    END IF;

    -- Calcular vigencia según calendario.
    v_expires_at :=
        v_starts_at + make_interval(
            months => v_option.duration_months::integer
        );

    v_status := CASE
        WHEN v_starts_at > now() THEN 'pending'
        ELSE 'active'
    END;

    -- Crear negocio.
    INSERT INTO public.tenants (
        name,
        rif,
        default_iva,
        is_active,
        updated_at
    )
    VALUES (
        v_name,
        v_rif,
        p_default_iva,
        true,
        now()
    )
    RETURNING id INTO v_tenant_id;

    -- Asignar propietario.
    INSERT INTO public.tenant_memberships (
        tenant_id,
        user_id,
        role,
        is_active
    )
    VALUES (
        v_tenant_id,
        v_owner_id,
        'owner',
        true
    )
    RETURNING id INTO v_membership_id;

    -- Crear suscripción con condiciones contratadas.
    INSERT INTO public.tenant_subscriptions (
        tenant_id,
        plan_id,
        billing_option_id,
        status,
        is_current,
        starts_at,
        expires_at,
        plan_code_snapshot,
        plan_name_snapshot,
        price_amount_snapshot,
        currency_code_snapshot,
        billing_period_snapshot,
        billing_duration_months_snapshot,
        max_users_snapshot,
        features_snapshot,
        assigned_by,
        notes
    )
    VALUES (
        v_tenant_id,
        v_plan.id,
        v_option.id,
        v_status,
        true,
        v_starts_at,
        v_expires_at,
        v_plan.code,
        v_plan.name,
        v_option.price_amount,
        v_option.currency_code,
        v_option.billing_period,
        v_option.duration_months,
        v_plan.max_users,
        v_plan.features,
        v_admin_id,
        NULLIF(btrim(p_notes), '')
    )
    RETURNING id INTO v_subscription_id;

    -- Auditoría del negocio.
    INSERT INTO public.audit_logs (
        tenant_id,
        actor_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES
    (
        v_tenant_id,
        v_admin_id,
        'tenant.created',
        'tenant',
        v_tenant_id,
        jsonb_build_object(
            'name', v_name,
            'created_by_platform_admin', true
        )
    ),
    (
        v_tenant_id,
        v_admin_id,
        'membership.created',
        'tenant_membership',
        v_membership_id,
        jsonb_build_object(
            'user_id', v_owner_id,
            'role', 'owner',
            'reason', 'platform_admin_onboarding'
        )
    ),
    (
        v_tenant_id,
        v_admin_id,
        'subscription.created',
        'tenant_subscription',
        v_subscription_id,
        jsonb_build_object(
            'plan_id', v_plan.id,
            'billing_option_id', v_option.id,
            'billing_period', v_option.billing_period,
            'duration_months', v_option.duration_months,
            'price_amount', v_option.price_amount,
            'currency_code', v_option.currency_code,
            'starts_at', v_starts_at,
            'expires_at', v_expires_at
        )
    );

    -- Auditoría global.
    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        tenant_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        v_tenant_id,
        'tenant.created',
        'tenant',
        v_tenant_id,
        jsonb_build_object(
            'owner_user_id', v_owner_id,
            'subscription_id', v_subscription_id,
            'plan_id', v_plan.id,
            'billing_option_id', v_option.id,
            'billing_period', v_option.billing_period,
            'duration_months', v_option.duration_months,
            'status', v_status,
            'expires_at', v_expires_at
        )
    );

    RETURN v_tenant_id;
END;
$$;


--
-- Name: platform_replace_subscription(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.platform_replace_subscription(p_tenant_id uuid, p_billing_option_id uuid, p_notes text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
    v_admin_id uuid := auth.uid();

    v_previous public.tenant_subscriptions%ROWTYPE;
    v_option public.plan_billing_options%ROWTYPE;
    v_plan public.plans%ROWTYPE;

    v_subscription_id uuid;
    v_starts_at timestamptz;
    v_expires_at timestamptz;
    v_status text;
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para administrar suscripciones.'
            USING ERRCODE = '42501';
    END IF;

    IF p_tenant_id IS NULL OR p_billing_option_id IS NULL THEN
        RAISE EXCEPTION 'Debes indicar el negocio y la modalidad.';
    END IF;

    PERFORM 1
    FROM public.tenants
    WHERE id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El negocio no existe.';
    END IF;

    SELECT *
    INTO v_previous
    FROM public.tenant_subscriptions
    WHERE tenant_id = p_tenant_id
      AND is_current = true
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El negocio no tiene una suscripción actual.';
    END IF;

    IF v_previous.status = 'suspended'
       AND v_previous.expires_at > now() THEN
        RAISE EXCEPTION
            'La suscripción está suspendida. Debes resolver la suspensión antes de renovarla o cambiarla.';
    END IF;

    -- Preservar el período pendiente o vigente.
    IF v_previous.status IN ('active', 'pending')
       AND v_previous.expires_at > now() THEN
        v_starts_at := v_previous.expires_at;
    ELSE
        v_starts_at := now();
    END IF;

    SELECT *
    INTO v_option
    FROM public.plan_billing_options
    WHERE id = p_billing_option_id
      AND is_active = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La modalidad no existe o está inactiva.';
    END IF;

    SELECT *
    INTO v_plan
    FROM public.plans
    WHERE id = v_option.plan_id
      AND is_active = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El plan no existe o está inactivo.';
    END IF;

    v_expires_at :=
        v_starts_at + make_interval(
            months => v_option.duration_months::integer
        );

    v_status := CASE
        WHEN v_starts_at > now() THEN 'pending'
        ELSE 'active'
    END;

    -- Conservar íntegra la suscripción histórica.
    UPDATE public.tenant_subscriptions
    SET
        is_current = false,
        updated_at = now()
    WHERE id = v_previous.id;

    INSERT INTO public.tenant_subscriptions (
        tenant_id,
        plan_id,
        billing_option_id,
        status,
        is_current,
        starts_at,
        expires_at,
        plan_code_snapshot,
        plan_name_snapshot,
        price_amount_snapshot,
        currency_code_snapshot,
        billing_period_snapshot,
        billing_duration_months_snapshot,
        max_users_snapshot,
        features_snapshot,
        assigned_by,
        notes
    )
    VALUES (
        p_tenant_id,
        v_plan.id,
        v_option.id,
        v_status,
        true,
        v_starts_at,
        v_expires_at,
        v_plan.code,
        v_plan.name,
        v_option.price_amount,
        v_option.currency_code,
        v_option.billing_period,
        v_option.duration_months,
        v_plan.max_users,
        v_plan.features,
        v_admin_id,
        NULLIF(btrim(p_notes), '')
    )
    RETURNING id INTO v_subscription_id;

    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        tenant_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        p_tenant_id,
        'subscription.replaced',
        'tenant_subscription',
        v_subscription_id,
        jsonb_build_object(
            'previous_subscription_id', v_previous.id,
            'previous_plan_id', v_previous.plan_id,
            'new_plan_id', v_plan.id,
            'billing_option_id', v_option.id,
            'billing_period', v_option.billing_period,
            'starts_at', v_starts_at,
            'expires_at', v_expires_at
        )
    );

    INSERT INTO public.audit_logs (
        tenant_id,
        actor_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        p_tenant_id,
        v_admin_id,
        'subscription.replaced',
        'tenant_subscription',
        v_subscription_id,
        jsonb_build_object(
            'previous_subscription_id', v_previous.id,
            'new_plan_code', v_plan.code,
            'billing_period', v_option.billing_period
        )
    );

    RETURN v_subscription_id;
END;
$$;


--
-- Name: platform_set_billing_option_active(uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.platform_set_billing_option_active(p_option_id uuid, p_is_active boolean) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
    v_admin_id uuid := auth.uid();
    v_option public.plan_billing_options%ROWTYPE;
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para administrar modalidades.'
            USING ERRCODE = '42501';
    END IF;

    IF p_option_id IS NULL OR p_is_active IS NULL THEN
        RAISE EXCEPTION 'Debes indicar la modalidad y su estado.';
    END IF;

    SELECT *
    INTO v_option
    FROM public.plan_billing_options
    WHERE id = p_option_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La modalidad no existe.';
    END IF;

    IF p_is_active THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.plans
            WHERE id = v_option.plan_id
              AND is_active = true
        ) THEN
            RAISE EXCEPTION 'No se puede activar una modalidad cuyo plan está inactivo.';
        END IF;
    END IF;

    IF v_option.is_active = p_is_active THEN
        RETURN p_option_id;
    END IF;

    UPDATE public.plan_billing_options
    SET
        is_active = p_is_active,
        updated_at = now()
    WHERE id = p_option_id;

    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        CASE
            WHEN p_is_active THEN 'billing_option.activated'
            ELSE 'billing_option.deactivated'
        END,
        'plan_billing_option',
        p_option_id,
        jsonb_build_object(
            'previous_status', v_option.is_active,
            'new_status', p_is_active,
            'plan_id', v_option.plan_id,
            'billing_period', v_option.billing_period
        )
    );

    RETURN p_option_id;
END;
$$;


--
-- Name: platform_set_plan_active(uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.platform_set_plan_active(p_plan_id uuid, p_is_active boolean) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
    v_admin_id uuid := auth.uid();
    v_plan public.plans%ROWTYPE;
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para administrar planes.'
            USING ERRCODE = '42501';
    END IF;

    IF p_plan_id IS NULL OR p_is_active IS NULL THEN
        RAISE EXCEPTION 'Debes indicar el plan y su nuevo estado.';
    END IF;

    SELECT *
    INTO v_plan
    FROM public.plans
    WHERE id = p_plan_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El plan no existe.';
    END IF;

    IF v_plan.is_active = p_is_active THEN
        RETURN p_plan_id;
    END IF;

    UPDATE public.plans
    SET
        is_active = p_is_active,
        updated_at = now()
    WHERE id = p_plan_id;

    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        CASE
            WHEN p_is_active THEN 'plan.activated'
            ELSE 'plan.deactivated'
        END,
        'plan',
        p_plan_id,
        jsonb_build_object(
            'previous_status', v_plan.is_active,
            'new_status', p_is_active,
            'code', v_plan.code
        )
    );

    RETURN p_plan_id;
END;
$$;


--
-- Name: platform_set_subscription_status(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.platform_set_subscription_status(p_tenant_id uuid, p_new_status text, p_reason text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
    v_admin_id uuid := auth.uid();

    v_subscription public.tenant_subscriptions%ROWTYPE;
    v_new_status text := lower(btrim(p_new_status));
    v_effective_status text;
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para administrar suscripciones.'
            USING ERRCODE = '42501';
    END IF;

    IF p_tenant_id IS NULL THEN
        RAISE EXCEPTION 'Debes indicar el negocio.';
    END IF;

    IF v_new_status NOT IN (
        'active',
        'suspended',
        'cancelled'
    ) THEN
        RAISE EXCEPTION
            'Estado no permitido. Utiliza active, suspended o cancelled.';
    END IF;

    PERFORM 1
    FROM public.tenants
    WHERE id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El negocio no existe.';
    END IF;

    SELECT *
    INTO v_subscription
    FROM public.tenant_subscriptions
    WHERE tenant_id = p_tenant_id
      AND is_current = true
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El negocio no tiene una suscripción actual.';
    END IF;

    IF v_new_status = 'active' THEN

        IF v_subscription.status = 'cancelled' THEN
            RAISE EXCEPTION
                'Una suscripción cancelada no puede reactivarse. Debes crear un nuevo período.';
        END IF;

        IF v_subscription.starts_at > now() THEN
            v_effective_status := 'pending';
        ELSE
            IF v_subscription.expires_at IS NOT NULL
               AND v_subscription.expires_at <= now() THEN
                RAISE EXCEPTION
                    'La suscripción venció. Debes contratar un nuevo período.';
            END IF;

            v_effective_status := 'active';
        END IF;

    ELSE
        v_effective_status := v_new_status;
    END IF;

    IF v_subscription.status = v_effective_status THEN
        RETURN v_subscription.id;
    END IF;

    UPDATE public.tenant_subscriptions
    SET
        status = v_effective_status,
        updated_at = now()
    WHERE id = v_subscription.id;

    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        tenant_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        p_tenant_id,
        'subscription.status_changed',
        'tenant_subscription',
        v_subscription.id,
        jsonb_build_object(
            'previous_status', v_subscription.status,
            'new_status', v_effective_status,
            'reason', NULLIF(btrim(p_reason), '')
        )
    );

    INSERT INTO public.audit_logs (
        tenant_id,
        actor_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        p_tenant_id,
        v_admin_id,
        'subscription.status_changed',
        'tenant_subscription',
        v_subscription.id,
        jsonb_build_object(
            'previous_status', v_subscription.status,
            'new_status', v_effective_status,
            'reason', NULLIF(btrim(p_reason), '')
        )
    );

    RETURN v_subscription.id;
END;
$$;


--
-- Name: platform_update_billing_option(uuid, numeric, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.platform_update_billing_option(p_option_id uuid, p_price_amount numeric, p_currency_code text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $_$
DECLARE
    v_admin_id uuid := auth.uid();
    v_option public.plan_billing_options%ROWTYPE;
    v_old_price numeric(18,2);
    v_old_currency text;

    v_currency text := upper(btrim(p_currency_code));
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para administrar modalidades.'
            USING ERRCODE = '42501';
    END IF;

    IF p_price_amount IS NULL
       OR p_price_amount::text IN ('NaN', 'Infinity', '-Infinity')
       OR p_price_amount < 0
       OR p_price_amount <> round(p_price_amount, 2) THEN
        RAISE EXCEPTION 'El precio debe ser finito, no negativo y tener máximo dos decimales.';
    END IF;

    IF v_currency IS NULL
       OR v_currency !~ '^[A-Z0-9]{3,10}$' THEN
        RAISE EXCEPTION 'El código de moneda no es válido.';
    END IF;

    SELECT *
    INTO v_option
    FROM public.plan_billing_options
    WHERE id = p_option_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La modalidad no existe.';
    END IF;

    v_old_price := v_option.price_amount;
    v_old_currency := v_option.currency_code;

    UPDATE public.plan_billing_options
    SET
        price_amount = p_price_amount,
        currency_code = v_currency,
        updated_at = now()
    WHERE id = p_option_id;

    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        'billing_option.updated',
        'plan_billing_option',
        p_option_id,
        jsonb_build_object(
            'old_price', v_old_price,
            'new_price', p_price_amount,
            'old_currency', v_old_currency,
            'new_currency', v_currency
        )
    );

    RETURN p_option_id;
END;
$_$;


--
-- Name: platform_update_plan(uuid, text, text, integer, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.platform_update_plan(p_plan_id uuid, p_name text, p_description text, p_max_users integer, p_features jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
    v_admin_id uuid := auth.uid();
    v_plan public.plans%ROWTYPE;
    v_before jsonb;
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para administrar planes.'
            USING ERRCODE = '42501';
    END IF;

    IF NULLIF(btrim(p_name), '') IS NULL THEN
        RAISE EXCEPTION 'El nombre del plan es obligatorio.';
    END IF;

    IF p_max_users IS NULL OR p_max_users <= 0 THEN
        RAISE EXCEPTION 'El máximo de usuarios debe ser mayor que cero.';
    END IF;

    IF jsonb_typeof(p_features) <> 'object' THEN
        RAISE EXCEPTION 'Las funcionalidades deben ser un objeto JSON.';
    END IF;

    SELECT *
    INTO v_plan
    FROM public.plans
    WHERE id = p_plan_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El plan no existe.';
    END IF;

    v_before := to_jsonb(v_plan);

    UPDATE public.plans
    SET
        name = btrim(p_name),
        description = NULLIF(btrim(p_description), ''),
        max_users = p_max_users,
        features = p_features,
        updated_at = now()
    WHERE id = p_plan_id;

    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        'plan.updated',
        'plan',
        p_plan_id,
        jsonb_build_object(
            'before', v_before,
            'after', (
                SELECT to_jsonb(p)
                FROM public.plans p
                WHERE p.id = p_plan_id
            )
        )
    );

    RETURN p_plan_id;
END;
$$;


--
-- Name: prevent_incompatible_product_precision_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.prevent_incompatible_product_precision_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
BEGIN
  IF NEW.quantity_decimals IS NOT DISTINCT FROM OLD.quantity_decimals THEN
    RETURN NEW;
  END IF;

  -- Verificar ventas históricas.
  IF EXISTS (
    SELECT 1
    FROM public.delivery_note_items dni
    WHERE dni.product_id = OLD.id
      AND dni.tenant_id = OLD.tenant_id
      AND dni.qty <> round(dni.qty, NEW.quantity_decimals)
  ) THEN
    RAISE EXCEPTION
      'No se puede reducir la precisión: existen ventas históricas con cantidades incompatibles';
  END IF;

  -- Verificar movimientos históricos.
  IF EXISTS (
    SELECT 1
    FROM public.inventory_movements im
    WHERE im.product_id = OLD.id
      AND im.tenant_id = OLD.tenant_id
      AND (
        im.qty_delta <> round(im.qty_delta, NEW.quantity_decimals)
        OR im.stock_before <> round(im.stock_before, NEW.quantity_decimals)
        OR im.stock_after <> round(im.stock_after, NEW.quantity_decimals)
      )
  ) THEN
    RAISE EXCEPTION
      'No se puede reducir la precisión: existen movimientos históricos con cantidades incompatibles';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: register_customer_payment(uuid, uuid, text, text, numeric, numeric, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.register_customer_payment(p_tenant_id uuid, p_customer_id uuid, p_method text, p_currency text, p_amount_original numeric, p_exchange_rate_used numeric DEFAULT 1, p_reference_code text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
declare
  v_actor_id uuid := auth.uid();
  v_customer record;
  v_amount_usd numeric(14, 2);
  v_to_debt numeric(14, 2);
  v_to_overpayment numeric(14, 2);
  v_payment_id uuid;
begin
  if not public.has_tenant_role(p_tenant_id, array['owner', 'admin', 'cajero']) then
    raise exception 'No tienes permisos para registrar abonos de clientes';
  end if;

  if p_amount_original is null or p_amount_original <= 0 then
    raise exception 'El monto del abono debe ser mayor a cero';
  end if;

  select * into v_customer
  from public.customers
  where id = p_customer_id and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Cliente no encontrado en el tenant';
  end if;

  if p_currency in ('USD', 'USDT') then
    v_amount_usd := round(p_amount_original, 2);
  elsif p_currency = 'BS' then
    if p_exchange_rate_used is null or p_exchange_rate_used <= 0 then
      raise exception 'Tasa inválida para abono en Bs';
    end if;
    v_amount_usd := round(p_amount_original / p_exchange_rate_used, 2);
  else
    raise exception 'Moneda no soportada: %', p_currency;
  end if;

  v_to_debt := least(v_customer.credit_balance_usd, v_amount_usd);
  v_to_overpayment := greatest(0, round(v_amount_usd - v_to_debt, 2));

  update public.customers
  set
    credit_balance_usd = round(credit_balance_usd - v_to_debt, 2),
    overpayment_balance_usd = round(overpayment_balance_usd + v_to_overpayment, 2),
    updated_at = now()
  where id = p_customer_id;

  insert into public.payments (
    tenant_id, delivery_note_id, customer_id, payment_kind,
    method, currency, amount_original, exchange_rate_used,
    amount_usd_equivalent, reference_code, created_by
  )
  values (
    p_tenant_id, null, p_customer_id, 'customer_credit_payment',
    p_method, p_currency, p_amount_original, p_exchange_rate_used,
    v_amount_usd, p_reference_code, v_actor_id
  )
  returning id into v_payment_id;

  insert into public.audit_logs (tenant_id, actor_id, action, entity_type, entity_id, metadata)
  values (
    p_tenant_id,
    v_actor_id,
    'customer.payment_registered',
    'customer',
    p_customer_id,
    jsonb_build_object(
      'payment_id', v_payment_id,
      'amount_usd', v_amount_usd,
      'applied_to_debt_usd', v_to_debt,
      'added_to_overpayment_usd', v_to_overpayment
    )
  );

  return v_payment_id;
end;
$$;


--
-- Name: register_delivery_note_refund(uuid, uuid, text, text, numeric, numeric, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.register_delivery_note_refund(p_tenant_id uuid, p_delivery_note_id uuid, p_method text, p_currency text, p_amount_original numeric, p_exchange_rate_used numeric, p_reason text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_note record;
  v_refund_id uuid;
  v_amount_usd numeric(14,2);
  v_previous_refunds numeric(14,2);
  v_refundable_total numeric(14,2);
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para registrar devoluciones';
  END IF;

  IF p_method NOT IN (
    'cash_usd',
    'cash_bs',
    'pago_movil',
    'transfer_bs',
    'usdt'
  ) THEN
    RAISE EXCEPTION 'Método de devolución no permitido';
  END IF;

  IF NOT (
    (p_method = 'cash_usd' AND p_currency = 'USD')
    OR (p_method = 'cash_bs' AND p_currency = 'BS')
    OR (p_method = 'pago_movil' AND p_currency = 'BS')
    OR (p_method = 'transfer_bs' AND p_currency = 'BS')
    OR (p_method = 'usdt' AND p_currency = 'USDT')
  ) THEN
    RAISE EXCEPTION 'La moneda no corresponde al método de devolución';
  END IF;

  IF p_amount_original IS NULL OR p_amount_original <= 0 THEN
    RAISE EXCEPTION 'El importe debe ser mayor a cero';
  END IF;

  IF p_exchange_rate_used IS NULL OR p_exchange_rate_used <= 0 THEN
    RAISE EXCEPTION 'La tasa debe ser mayor a cero';
  END IF;

  IF p_reason IS NULL OR char_length(trim(p_reason)) < 3 THEN
    RAISE EXCEPTION 'Debes indicar un motivo válido';
  END IF;

  -- Bloquear la venta para evitar devoluciones concurrentes.
  SELECT
    id,
    status,
    total_usd,
    paid_usd,
    change_usd
  INTO v_note
  FROM public.delivery_notes
  WHERE id = p_delivery_note_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La nota de entrega no existe en este tenant';
  END IF;

  IF v_note.status <> 'voided' THEN
    RAISE EXCEPTION 'Solo se pueden devolver ventas anuladas';
  END IF;

  -- Calcular equivalente en USD.
  IF p_currency IN ('USD', 'USDT') THEN
    v_amount_usd := round(p_amount_original, 2);
  ELSE
    v_amount_usd := round(
      p_amount_original / p_exchange_rate_used,
      2
    );
  END IF;

  IF v_amount_usd <= 0 THEN
    RAISE EXCEPTION 'El equivalente en USD debe ser mayor a cero';
  END IF;

  -- Importe neto efectivamente recibido por la venta.
  v_refundable_total := round(
    least(
      v_note.total_usd,
      v_note.paid_usd - v_note.change_usd
    ),
    2
  );

  SELECT coalesce(sum(amount_usd_equivalent), 0)
  INTO v_previous_refunds
  FROM public.delivery_note_refunds
  WHERE tenant_id = p_tenant_id
    AND delivery_note_id = p_delivery_note_id;

  IF round(v_previous_refunds + v_amount_usd, 2) > v_refundable_total THEN
    RAISE EXCEPTION
      'La devolución supera el importe pendiente de devolver. Máximo disponible: % USD',
      round(v_refundable_total - v_previous_refunds, 2);
  END IF;

  -- Registrar devolución.
  INSERT INTO public.delivery_note_refunds (
    tenant_id,
    delivery_note_id,
    method,
    currency,
    amount_original,
    exchange_rate_used,
    amount_usd_equivalent,
    reason,
    created_by
  )
  VALUES (
    p_tenant_id,
    p_delivery_note_id,
    p_method,
    p_currency,
    p_amount_original,
    p_exchange_rate_used,
    v_amount_usd,
    trim(p_reason),
    v_actor_id
  )
  RETURNING id INTO v_refund_id;

  -- Auditoría.
  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'sale.refund_registered',
    'delivery_note_refund',
    v_refund_id,
    jsonb_build_object(
      'delivery_note_id', p_delivery_note_id,
      'method', p_method,
      'currency', p_currency,
      'amount_original', p_amount_original,
      'amount_usd_equivalent', v_amount_usd,
      'reason', trim(p_reason)
    )
  );

  RETURN v_refund_id;
END;
$$;


--
-- Name: register_exchange_rate(uuid, text, numeric, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.register_exchange_rate(p_tenant_id uuid, p_currency_code text, p_rate_value numeric, p_source_note text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_rate_id uuid;
  v_currency_code text;
  v_source_note text;
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'exchange_rates');

  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'cajero']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para registrar tasas';
  END IF;

  v_currency_code := lower(btrim(p_currency_code));

  IF v_currency_code IS NULL OR v_currency_code NOT IN (
    'bcv_usd',
    'euro',
    'usdt'
  ) THEN
    RAISE EXCEPTION 'Código de moneda no permitido';
  END IF;

  IF p_rate_value IS NULL
     OR p_rate_value <= 0
     OR p_rate_value::text IN ('NaN', 'Infinity', '-Infinity')
  THEN
    RAISE EXCEPTION 'La tasa debe ser un número finito mayor que cero';
  END IF;

  v_source_note := NULLIF(btrim(p_source_note), '');

  INSERT INTO public.exchange_rates (
    tenant_id,
    currency_code,
    rate_value,
    source_note,
    created_by
  )
  VALUES (
    p_tenant_id,
    v_currency_code,
    p_rate_value,
    v_source_note,
    v_actor_id
  )
  RETURNING id INTO v_rate_id;

  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'exchange_rate.created',
    'exchange_rate',
    v_rate_id,
    jsonb_build_object(
      'currency_code', v_currency_code,
      'rate_value', p_rate_value,
      'source_note', v_source_note
    )
  );

  RETURN v_rate_id;
END;
$$;


--
-- Name: register_inventory_movement(uuid, uuid, text, numeric, numeric, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.register_inventory_movement(p_tenant_id uuid, p_product_id uuid, p_movement_type text, p_qty numeric, p_unit_cost_usd numeric DEFAULT NULL::numeric, p_supplier_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_stock_before numeric(14, 4);
  v_stock_after numeric(14, 4);
  v_qty_delta numeric(14, 4);
  v_movement_id uuid;
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'inventory');
  -- Validar permisos
  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'almacen']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para registrar movimientos de inventario en este tenant';
  END IF;

  -- Validar tipo de movimiento
  IF p_movement_type IS NULL OR p_movement_type NOT IN (
    'purchase_in',
    'internal_use',
    'waste',
    'adjustment'
  ) THEN
    RAISE EXCEPTION 'Tipo de movimiento no permitido: %', p_movement_type;
  END IF;

  -- Validar cantidad
  IF p_qty IS NULL OR p_qty = 0 THEN
    RAISE EXCEPTION 'La cantidad debe ser distinta de cero';
  END IF;

  -- Evitar costos negativos
  IF p_unit_cost_usd IS NOT NULL AND p_unit_cost_usd < 0 THEN
    RAISE EXCEPTION 'El costo unitario no puede ser negativo';
  END IF;

  -- Validar proveedor dentro del mismo tenant
  IF p_supplier_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.suppliers
    WHERE id = p_supplier_id
      AND tenant_id = p_tenant_id
      AND is_active = true
  ) THEN
    RAISE EXCEPTION 'El proveedor no existe, está inactivo o no pertenece a este tenant';
  END IF;

  -- Determinar signo de la cantidad
  IF p_movement_type = 'purchase_in' THEN
    IF p_qty < 0 THEN
      RAISE EXCEPTION 'Una compra debe tener cantidad positiva';
    END IF;

    v_qty_delta := p_qty;

  ELSIF p_movement_type IN ('internal_use', 'waste') THEN
    v_qty_delta := -abs(p_qty);

  ELSE
    v_qty_delta := p_qty;
  END IF;

  -- Bloquear producto para evitar condiciones de carrera
  SELECT stock_qty
  INTO v_stock_before
  FROM public.products
  WHERE id = p_product_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no encontrado en este tenant';
  END IF;

  v_stock_after := v_stock_before + v_qty_delta;

  IF v_stock_after < 0 THEN
    RAISE EXCEPTION
      'Stock insuficiente. Stock actual: %, delta solicitado: %',
      v_stock_before,
      v_qty_delta;
  END IF;

  -- Actualizar existencias y costo cuando corresponda
  UPDATE public.products
  SET
    stock_qty = v_stock_after,
    cost_usd = CASE
      WHEN p_movement_type = 'purchase_in'
        AND p_unit_cost_usd IS NOT NULL
      THEN p_unit_cost_usd
      ELSE cost_usd
    END,
    updated_at = now()
  WHERE id = p_product_id
    AND tenant_id = p_tenant_id;

  -- Registrar movimiento
  INSERT INTO public.inventory_movements (
    tenant_id,
    product_id,
    supplier_id,
    movement_type,
    qty_delta,
    stock_before,
    stock_after,
    unit_cost_usd,
    reference_type,
    notes,
    created_by
  )
  VALUES (
    p_tenant_id,
    p_product_id,
    p_supplier_id,
    p_movement_type,
    v_qty_delta,
    v_stock_before,
    v_stock_after,
    p_unit_cost_usd,
    'manual',
    p_notes,
    v_actor_id
  )
  RETURNING id INTO v_movement_id;

  -- Registrar auditoría para movimientos relevantes
  IF p_movement_type IN ('internal_use', 'waste', 'adjustment') THEN
    INSERT INTO public.audit_logs (
      tenant_id,
      actor_id,
      action,
      entity_type,
      entity_id,
      metadata
    )
    VALUES (
      p_tenant_id,
      v_actor_id,
      'inventory.' || p_movement_type,
      'product',
      p_product_id,
      jsonb_build_object(
        'movement_id', v_movement_id,
        'qty_delta', v_qty_delta,
        'stock_before', v_stock_before,
        'stock_after', v_stock_after,
        'notes', coalesce(p_notes, '')
      )
    );
  END IF;

  RETURN v_movement_id;
END;
$$;


--
-- Name: set_customer_active(uuid, uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_customer_active(p_tenant_id uuid, p_customer_id uuid, p_is_active boolean) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_previous_status boolean;
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'customers');
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id, ARRAY['owner', 'admin', 'cajero']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para modificar clientes';
  END IF;

  IF p_is_active IS NULL THEN
    RAISE EXCEPTION 'Debes indicar el estado del cliente';
  END IF;

  SELECT is_active
  INTO v_previous_status
  FROM public.customers
  WHERE id = p_customer_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cliente no encontrado en este negocio';
  END IF;

  IF v_previous_status = p_is_active THEN
    RETURN p_customer_id;
  END IF;

  UPDATE public.customers
  SET is_active = p_is_active,
      updated_at = now()
  WHERE id = p_customer_id
    AND tenant_id = p_tenant_id;

  INSERT INTO public.audit_logs (
    tenant_id, actor_id, action,
    entity_type, entity_id, metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    CASE WHEN p_is_active
      THEN 'customer.activated'
      ELSE 'customer.deactivated'
    END,
    'customer',
    p_customer_id,
    jsonb_build_object(
      'previous_status', v_previous_status,
      'new_status', p_is_active
    )
  );

  RETURN p_customer_id;
END;
$$;


--
-- Name: set_delivery_note_item_snapshots(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_delivery_note_item_snapshots() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_product_name text;
  v_unit text;
BEGIN
  SELECT p.name, p.unit
  INTO v_product_name, v_unit
  FROM public.products p
  WHERE p.id = NEW.product_id
    AND p.tenant_id = NEW.tenant_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'Producto no encontrado en el negocio correspondiente';
  END IF;

  NEW.product_name_snapshot := v_product_name;
  NEW.unit_snapshot := v_unit;

  RETURN NEW;
END;
$$;


--
-- Name: set_product_active(uuid, uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_product_active(p_tenant_id uuid, p_product_id uuid, p_is_active boolean) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_current_active boolean;
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'inventory');
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'almacen']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para modificar el estado del producto';
  END IF;

  IF p_is_active IS NULL THEN
    RAISE EXCEPTION 'Debes indicar el estado del producto';
  END IF;

  SELECT is_active
  INTO v_current_active
  FROM public.products
  WHERE id = p_product_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no encontrado en este negocio';
  END IF;

  IF v_current_active = p_is_active THEN
    RETURN p_product_id;
  END IF;

  UPDATE public.products
  SET
    is_active = p_is_active,
    updated_at = now()
  WHERE id = p_product_id
    AND tenant_id = p_tenant_id;

  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    CASE
      WHEN p_is_active THEN 'product.activated'
      ELSE 'product.deactivated'
    END,
    'product',
    p_product_id,
    jsonb_build_object(
      'previous_status', v_current_active,
      'new_status', p_is_active
    )
  );

  RETURN p_product_id;
END;
$$;


--
-- Name: set_supplier_active(uuid, uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_supplier_active(p_tenant_id uuid, p_supplier_id uuid, p_is_active boolean) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_previous_status boolean;
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'suppliers');
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id, ARRAY['owner', 'admin', 'almacen']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para modificar proveedores';
  END IF;

  IF p_is_active IS NULL THEN
    RAISE EXCEPTION 'Debes indicar el estado del proveedor';
  END IF;

  SELECT is_active
  INTO v_previous_status
  FROM public.suppliers
  WHERE id = p_supplier_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Proveedor no encontrado en este negocio';
  END IF;

  IF v_previous_status = p_is_active THEN
    RETURN p_supplier_id;
  END IF;

  UPDATE public.suppliers
  SET is_active = p_is_active,
      updated_at = now()
  WHERE id = p_supplier_id
    AND tenant_id = p_tenant_id;

  INSERT INTO public.audit_logs (
    tenant_id, actor_id, action,
    entity_type, entity_id, metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    CASE WHEN p_is_active
      THEN 'supplier.activated'
      ELSE 'supplier.deactivated'
    END,
    'supplier',
    p_supplier_id,
    jsonb_build_object(
      'previous_status', v_previous_status,
      'new_status', p_is_active
    )
  );

  RETURN p_supplier_id;
END;
$$;


--
-- Name: set_tenant_member_active(uuid, uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_tenant_member_active(p_tenant_id uuid, p_membership_id uuid, p_is_active boolean) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
    v_actor_id uuid := auth.uid();
    v_actor_role text;

    v_target_user_id uuid;
    v_target_role text;
    v_previous_active boolean;

    v_locked_tenant_id uuid;

    v_max_users integer;
    v_active_members integer;
    v_features jsonb;
BEGIN
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Debes iniciar sesión';
    END IF;

    IF p_is_active IS NULL THEN
        RAISE EXCEPTION 'Debes indicar el nuevo estado de la membresía';
    END IF;

    SELECT id
    INTO v_locked_tenant_id
    FROM public.tenants
    WHERE id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El negocio no existe';
    END IF;

    SELECT role
    INTO v_actor_role
    FROM public.tenant_memberships
    WHERE tenant_id = p_tenant_id
      AND user_id = v_actor_id
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND OR v_actor_role NOT IN ('owner', 'admin') THEN
        RAISE EXCEPTION 'No tienes permisos para gestionar miembros';
    END IF;

    SELECT user_id, role, is_active
    INTO v_target_user_id, v_target_role, v_previous_active
    FROM public.tenant_memberships
    WHERE id = p_membership_id
      AND tenant_id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La membresía no existe en este negocio';
    END IF;

    IF v_target_role = 'owner' THEN
        RAISE EXCEPTION 'No se puede modificar el estado del propietario';
    END IF;

    IF v_target_user_id = v_actor_id THEN
        RAISE EXCEPTION 'No puedes modificar tu propio estado de membresía';
    END IF;

    IF v_actor_role = 'admin'
       AND v_target_role = 'admin' THEN
        RAISE EXCEPTION
            'Solo el propietario puede gestionar la membresía de otro administrador';
    END IF;

    IF v_previous_active = p_is_active THEN
        RETURN p_membership_id;
    END IF;

    -- Comprobar cupo únicamente cuando se reactiva.
    IF p_is_active THEN

        SELECT e.max_users, e.features
        INTO v_max_users, v_features
        FROM public._get_tenant_effective_entitlements(p_tenant_id) e;

        IF v_max_users IS NULL THEN
            RAISE EXCEPTION
                'El negocio no tiene una suscripción vigente que permita reactivar miembros.';
        END IF;

        IF COALESCE(
            v_features -> 'team' = 'true'::jsonb,
            FALSE
        ) IS NOT TRUE THEN
            RAISE EXCEPTION
                'El plan contratado no incluye la gestión de equipo.';
        END IF;

        SELECT COUNT(*)::integer
        INTO v_active_members
        FROM public.tenant_memberships
        WHERE tenant_id = p_tenant_id
          AND is_active = true;

        IF v_active_members >= v_max_users THEN
            RAISE EXCEPTION
                'El plan permite hasta % usuarios activos. Actualmente hay %.',
                v_max_users,
                v_active_members
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    UPDATE public.tenant_memberships
    SET is_active = p_is_active
    WHERE id = p_membership_id
      AND tenant_id = p_tenant_id;

    INSERT INTO public.audit_logs (
        tenant_id,
        actor_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        p_tenant_id,
        v_actor_id,
        CASE
            WHEN p_is_active THEN 'membership.activated'
            ELSE 'membership.deactivated'
        END,
        'tenant_membership',
        p_membership_id,
        jsonb_build_object(
            'user_id', v_target_user_id,
            'role', v_target_role,
            'previous_status', v_previous_active,
            'new_status', p_is_active,
            'subscription_max_users', v_max_users
        )
    );

    RETURN p_membership_id;
END;
$$;


--
-- Name: tenant_has_feature(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tenant_has_feature(p_tenant_id uuid, p_feature_key text) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
    v_features jsonb;
BEGIN
    IF auth.uid() IS NULL
       OR p_tenant_id IS NULL
       OR NULLIF(btrim(p_feature_key), '') IS NULL THEN
        RETURN false;
    END IF;

    -- No permitir consultar las funcionalidades
    -- de negocios ajenos.
    IF NOT public.has_tenant_role(
        p_tenant_id,
        ARRAY['owner', 'admin', 'cajero', 'almacen']
    ) THEN
        RETURN false;
    END IF;

    SELECT e.features
    INTO v_features
    FROM public._get_tenant_effective_entitlements(p_tenant_id) e
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    RETURN COALESCE(
        v_features -> p_feature_key = 'true'::jsonb,
        false
    );
END;
$$;


--
-- Name: transfer_tenant_ownership(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.transfer_tenant_ownership(p_tenant_id uuid, p_new_owner_user_id uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();

  v_current_membership_id uuid;
  v_current_role text;

  v_target_membership_id uuid;
  v_target_role text;
  v_target_active boolean;

  v_locked_tenant_id uuid;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF p_new_owner_user_id IS NULL
     OR p_new_owner_user_id = v_actor_id THEN
    RAISE EXCEPTION 'Debes seleccionar otro usuario como propietario';
  END IF;

  -- Bloquear el negocio.
  SELECT id
  INTO v_locked_tenant_id
  FROM public.tenants
  WHERE id = p_tenant_id
    AND is_active = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  -- Verificar y bloquear al propietario actual.
  SELECT id, role
  INTO v_current_membership_id, v_current_role
  FROM public.tenant_memberships
  WHERE tenant_id = p_tenant_id
    AND user_id = v_actor_id
    AND is_active = true
  FOR UPDATE;

  IF NOT FOUND OR v_current_role <> 'owner' THEN
    RAISE EXCEPTION 'Solo el propietario actual puede transferir la propiedad';
  END IF;

  -- Verificar y bloquear al futuro propietario.
  SELECT id, role, is_active
  INTO v_target_membership_id, v_target_role, v_target_active
  FROM public.tenant_memberships
  WHERE tenant_id = p_tenant_id
    AND user_id = p_new_owner_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El nuevo propietario debe pertenecer al negocio';
  END IF;

  IF v_target_active IS NOT TRUE THEN
    RAISE EXCEPTION 'El nuevo propietario debe tener una membresía activa';
  END IF;

  IF v_target_role = 'owner' THEN
    RAISE EXCEPTION 'El usuario seleccionado ya es propietario';
  END IF;

  -- El antiguo propietario conserva acceso como administrador.
  UPDATE public.tenant_memberships
  SET role = 'admin'
  WHERE id = v_current_membership_id
    AND tenant_id = p_tenant_id;

  -- Asignar la propiedad al nuevo propietario.
  UPDATE public.tenant_memberships
  SET role = 'owner'
  WHERE id = v_target_membership_id
    AND tenant_id = p_tenant_id;

  -- Registrar la transferencia.
  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'tenant.ownership_transferred',
    'tenant',
    p_tenant_id,
    jsonb_build_object(
      'previous_owner_user_id', v_actor_id,
      'previous_owner_new_role', 'admin',
      'new_owner_user_id', p_new_owner_user_id,
      'previous_target_role', v_target_role,
      'new_owner_role', 'owner'
    )
  );

  RETURN v_target_membership_id;
END;
$$;


--
-- Name: update_customer(uuid, uuid, text, text, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_customer(p_tenant_id uuid, p_customer_id uuid, p_name text, p_document_id text, p_phone text, p_email text, p_address text, p_notes text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_customer public.customers%ROWTYPE;
  v_document_id text := NULLIF(btrim(p_document_id), '');
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'customers');
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id, ARRAY['owner', 'admin', 'cajero']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para editar clientes';
  END IF;

  IF p_name IS NULL OR btrim(p_name) = '' THEN
    RAISE EXCEPTION 'El nombre del cliente es obligatorio';
  END IF;

  SELECT *
  INTO v_customer
  FROM public.customers
  WHERE id = p_customer_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cliente no encontrado en este negocio';
  END IF;

  UPDATE public.customers
  SET
    name = btrim(p_name),
    document_id = v_document_id,
    phone = NULLIF(btrim(p_phone), ''),
    email = NULLIF(btrim(p_email), ''),
    address = NULLIF(btrim(p_address), ''),
    notes = NULLIF(btrim(p_notes), ''),
    updated_at = now()
  WHERE id = p_customer_id
    AND tenant_id = p_tenant_id;

  INSERT INTO public.audit_logs (
    tenant_id, actor_id, action,
    entity_type, entity_id, metadata
  )
  VALUES (
    p_tenant_id, v_actor_id,
    'customer.updated', 'customer', p_customer_id,
    jsonb_build_object(
      'before', jsonb_build_object(
        'name', v_customer.name,
        'document_id', v_customer.document_id,
        'phone', v_customer.phone,
        'email', v_customer.email,
        'address', v_customer.address,
        'notes', v_customer.notes
      ),
      'after', jsonb_build_object(
        'name', btrim(p_name),
        'document_id', v_document_id,
        'phone', NULLIF(btrim(p_phone), ''),
        'email', NULLIF(btrim(p_email), ''),
        'address', NULLIF(btrim(p_address), ''),
        'notes', NULLIF(btrim(p_notes), '')
      )
    )
  );

  RETURN p_customer_id;

EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION
    'Ya existe otro cliente con ese documento en este negocio'
    USING ERRCODE = '23505';
END;
$$;


--
-- Name: update_product(uuid, uuid, text, text, text, numeric, numeric, numeric, smallint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_product(p_tenant_id uuid, p_product_id uuid, p_name text, p_unit text, p_sku text, p_cost_usd numeric, p_price_usd numeric, p_min_stock_alert numeric, p_quantity_decimals smallint) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_product public.products%ROWTYPE;
  v_sku text := NULLIF(btrim(p_sku), '');
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'inventory');
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'almacen']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para editar productos';
  END IF;

  IF p_name IS NULL OR btrim(p_name) = '' THEN
    RAISE EXCEPTION 'El nombre del producto es obligatorio';
  END IF;

  IF p_unit IS NULL OR btrim(p_unit) = '' THEN
    RAISE EXCEPTION 'La unidad del producto es obligatoria';
  END IF;

  IF p_cost_usd IS NULL OR p_cost_usd < 0
     OR p_price_usd IS NULL OR p_price_usd < 0 THEN
    RAISE EXCEPTION 'El costo y precio deben ser mayores o iguales a cero';
  END IF;

  IF p_min_stock_alert IS NULL OR p_min_stock_alert < 0 THEN
    RAISE EXCEPTION 'El stock mínimo no puede ser negativo';
  END IF;

  IF p_quantity_decimals IS NULL
     OR p_quantity_decimals NOT BETWEEN 0 AND 4 THEN
    RAISE EXCEPTION 'La precisión debe estar entre 0 y 4 decimales';
  END IF;

  IF p_min_stock_alert <> round(
    p_min_stock_alert,
    p_quantity_decimals
  ) THEN
    RAISE EXCEPTION
      'El stock mínimo supera la precisión configurada para el producto';
  END IF;

  SELECT *
  INTO v_product
  FROM public.products
  WHERE id = p_product_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no encontrado en este negocio';
  END IF;

  UPDATE public.products
  SET
    name = btrim(p_name),
    unit = btrim(p_unit),
    sku = v_sku,
    cost_usd = p_cost_usd,
    price_usd = p_price_usd,
    min_stock_alert = p_min_stock_alert,
    quantity_decimals = p_quantity_decimals,
    updated_at = now()
  WHERE id = p_product_id
    AND tenant_id = p_tenant_id;

  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'product.updated',
    'product',
    p_product_id,
    jsonb_build_object(
      'before', jsonb_build_object(
        'name', v_product.name,
        'sku', v_product.sku,
        'unit', v_product.unit,
        'cost_usd', v_product.cost_usd,
        'price_usd', v_product.price_usd,
        'min_stock_alert', v_product.min_stock_alert,
        'quantity_decimals', v_product.quantity_decimals
      ),
      'after', jsonb_build_object(
        'name', btrim(p_name),
        'sku', v_sku,
        'unit', btrim(p_unit),
        'cost_usd', p_cost_usd,
        'price_usd', p_price_usd,
        'min_stock_alert', p_min_stock_alert,
        'quantity_decimals', p_quantity_decimals
      )
    )
  );

  RETURN p_product_id;
END;
$$;


--
-- Name: update_supplier(uuid, uuid, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_supplier(p_tenant_id uuid, p_supplier_id uuid, p_name text, p_rif_or_id text, p_phone text, p_notes text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_supplier public.suppliers%ROWTYPE;
  v_document text := NULLIF(btrim(p_rif_or_id), '');
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'suppliers');
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id, ARRAY['owner', 'admin', 'almacen']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para editar proveedores';
  END IF;

  IF p_name IS NULL OR btrim(p_name) = '' THEN
    RAISE EXCEPTION 'El nombre del proveedor es obligatorio';
  END IF;

  SELECT *
  INTO v_supplier
  FROM public.suppliers
  WHERE id = p_supplier_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Proveedor no encontrado en este negocio';
  END IF;

  UPDATE public.suppliers
  SET
    name = btrim(p_name),
    rif_or_id = v_document,
    phone = NULLIF(btrim(p_phone), ''),
    notes = NULLIF(btrim(p_notes), ''),
    updated_at = now()
  WHERE id = p_supplier_id
    AND tenant_id = p_tenant_id;

  INSERT INTO public.audit_logs (
    tenant_id, actor_id, action,
    entity_type, entity_id, metadata
  )
  VALUES (
    p_tenant_id, v_actor_id,
    'supplier.updated', 'supplier', p_supplier_id,
    jsonb_build_object(
      'before', jsonb_build_object(
        'name', v_supplier.name,
        'rif_or_id', v_supplier.rif_or_id,
        'phone', v_supplier.phone,
        'notes', v_supplier.notes
      ),
      'after', jsonb_build_object(
        'name', btrim(p_name),
        'rif_or_id', v_document,
        'phone', NULLIF(btrim(p_phone), ''),
        'notes', NULLIF(btrim(p_notes), '')
      )
    )
  );

  RETURN p_supplier_id;

EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION
    'Ya existe otro proveedor con ese documento en este negocio'
    USING ERRCODE = '23505';
END;
$$;


--
-- Name: update_tenant_member_role(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_tenant_member_role(p_tenant_id uuid, p_membership_id uuid, p_new_role text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_role text;

  v_target_user_id uuid;
  v_target_role text;
  v_target_active boolean;

  v_locked_tenant_id uuid;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF p_new_role IS NULL
     OR p_new_role NOT IN ('admin', 'cajero', 'almacen') THEN
    RAISE EXCEPTION 'El nuevo rol no está permitido';
  END IF;

  -- Bloquear el negocio.
  SELECT id
  INTO v_locked_tenant_id
  FROM public.tenants
  WHERE id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El negocio no existe';
  END IF;

  -- Validar actor.
  SELECT role
  INTO v_actor_role
  FROM public.tenant_memberships
  WHERE tenant_id = p_tenant_id
    AND user_id = v_actor_id
    AND is_active = true
  FOR UPDATE;

  IF NOT FOUND OR v_actor_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'No tienes permisos para cambiar roles';
  END IF;

  -- Recuperar y bloquear la membresía objetivo.
  SELECT user_id, role, is_active
  INTO v_target_user_id, v_target_role, v_target_active
  FROM public.tenant_memberships
  WHERE id = p_membership_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La membresía no existe en este negocio';
  END IF;

  -- Proteger al propietario.
  IF v_target_role = 'owner' THEN
    RAISE EXCEPTION 'No se puede modificar el rol del propietario';
  END IF;

  -- Impedir que alguien modifique su propia membresía.
  IF v_target_user_id = v_actor_id THEN
    RAISE EXCEPTION 'No puedes modificar tu propio rol';
  END IF;

  -- Un administrador solo puede gestionar cajeros y almacén.
  IF v_actor_role = 'admin'
     AND (
       v_target_role NOT IN ('cajero', 'almacen')
       OR p_new_role NOT IN ('cajero', 'almacen')
     ) THEN
    RAISE EXCEPTION
      'Los administradores solo pueden cambiar roles entre cajero y almacén';
  END IF;

  -- Evitar auditorías innecesarias.
  IF v_target_role = p_new_role THEN
    RETURN p_membership_id;
  END IF;

  UPDATE public.tenant_memberships
  SET role = p_new_role
  WHERE id = p_membership_id
    AND tenant_id = p_tenant_id;

  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'membership.role_changed',
    'tenant_membership',
    p_membership_id,
    jsonb_build_object(
      'user_id', v_target_user_id,
      'previous_role', v_target_role,
      'new_role', p_new_role
    )
  );

  RETURN p_membership_id;
END;
$$;


--
-- Name: update_tenant_settings(uuid, text, text, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_tenant_settings(p_tenant_id uuid, p_name text, p_rif text, p_default_iva numeric) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_tenant public.tenants%ROWTYPE;
  v_rif text := NULLIF(btrim(p_rif), '');
  v_name text := NULLIF(btrim(p_name), '');
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, NULL);
  -- Autenticación
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  -- Permisos iniciales
  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin']
  ) THEN
    RAISE EXCEPTION
      'No tienes permisos para modificar la configuración del negocio';
  END IF;

  -- Validar nombre
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'El nombre del negocio es obligatorio';
  END IF;

  -- Validar IVA
  IF p_default_iva IS NULL
     OR p_default_iva::text IN ('NaN', 'Infinity', '-Infinity')
     OR p_default_iva < 0
     OR p_default_iva > 100 THEN
    RAISE EXCEPTION
      'El IVA debe ser un número finito entre 0 y 100';
  END IF;

  -- Bloquear el negocio para serializar cambios de configuración
  -- y operaciones de administración de miembros.
  SELECT *
  INTO v_tenant
  FROM public.tenants
  WHERE id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El negocio no existe';
  END IF;

  -- Volver a comprobar permisos después del bloqueo.
  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin']
  ) THEN
    RAISE EXCEPTION 'Tu membresía ya no permite modificar este negocio';
  END IF;

  -- Evitar auditorías innecesarias cuando no hay cambios.
  IF v_tenant.name IS NOT DISTINCT FROM v_name
     AND v_tenant.rif IS NOT DISTINCT FROM v_rif
     AND v_tenant.default_iva = p_default_iva THEN
    RETURN p_tenant_id;
  END IF;

  -- Actualizar únicamente los campos permitidos.
  UPDATE public.tenants
  SET
    name = v_name,
    rif = v_rif,
    default_iva = p_default_iva,
    updated_at = now()
  WHERE id = p_tenant_id;

  -- Registrar auditoría.
  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'tenant.settings_updated',
    'tenant',
    p_tenant_id,
    jsonb_build_object(
      'before', jsonb_build_object(
        'name', v_tenant.name,
        'rif', v_tenant.rif,
        'default_iva', v_tenant.default_iva
      ),
      'after', jsonb_build_object(
        'name', v_name,
        'rif', v_rif,
        'default_iva', p_default_iva
      )
    )
  );

  RETURN p_tenant_id;
END;
$$;


--
-- Name: void_delivery_note(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.void_delivery_note(p_delivery_note_id uuid, p_void_reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_note record;
  v_item record;
  v_product record;
BEGIN
  -- Autenticación
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para anular una venta';
  END IF;

  -- Validar motivo
  IF p_void_reason IS NULL OR length(trim(p_void_reason)) < 3 THEN
    RAISE EXCEPTION 'Debes indicar un motivo de anulación válido';
  END IF;

  -- Bloquear nota para evitar anulaciones concurrentes
  SELECT *
  INTO v_note
  FROM public.delivery_notes
  WHERE id = p_delivery_note_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Nota de entrega no encontrada';
  END IF;

  -- Validar permisos
  IF NOT public.has_tenant_role(
    v_note.tenant_id,
    ARRAY['owner', 'admin']
  ) THEN
    RAISE EXCEPTION 'Solo owner o admin pueden anular notas de entrega';
  END IF;

  IF v_note.status = 'voided' THEN
    RAISE EXCEPTION 'Esta nota de entrega ya se encuentra anulada';
  END IF;

  -- Devolver stock de cada artículo
  FOR v_item IN
    SELECT *
    FROM public.delivery_note_items
    WHERE delivery_note_id = v_note.id
      AND tenant_id = v_note.tenant_id
  LOOP
    SELECT *
    INTO v_product
    FROM public.products
    WHERE id = v_item.product_id
      AND tenant_id = v_note.tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'No se encontró el producto % para devolver el inventario',
        v_item.product_id;
    END IF;

    UPDATE public.products
    SET
      stock_qty = stock_qty + v_item.qty,
      updated_at = now()
    WHERE id = v_product.id
      AND tenant_id = v_note.tenant_id;

    INSERT INTO public.inventory_movements (
      tenant_id,
      product_id,
      movement_type,
      qty_delta,
      stock_before,
      stock_after,
      unit_cost_usd,
      reference_type,
      reference_id,
      notes,
      created_by
    )
    VALUES (
      v_note.tenant_id,
      v_product.id,
      'sale_void_in',
      v_item.qty,
      v_product.stock_qty,
      v_product.stock_qty + v_item.qty,
      v_product.cost_usd,
      'delivery_note_void',
      v_note.id,
      'Anulación nota #' || v_note.correlative_number,
      v_actor_id
    );
  END LOOP;

  -- Anular únicamente los pagos de esta nota y tenant
  UPDATE public.payments
  SET is_voided = true
  WHERE delivery_note_id = v_note.id
    AND tenant_id = v_note.tenant_id
    AND is_voided = false;

  -- No modificar saldos del cliente.
  -- Los créditos y saldos a favor están fuera del alcance actual.

  -- Actualizar estado de la nota
  UPDATE public.delivery_notes
  SET
    status = 'voided',
    void_reason = trim(p_void_reason),
    voided_by = v_actor_id,
    voided_at = now()
  WHERE id = v_note.id
    AND tenant_id = v_note.tenant_id;

  -- Registrar auditoría
  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    v_note.tenant_id,
    v_actor_id,
    'sale.voided',
    'delivery_note',
    v_note.id,
    jsonb_build_object(
      'correlative_number', v_note.correlative_number,
      'total_usd', v_note.total_usd,
      'paid_usd', v_note.paid_usd,
      'change_usd', v_note.change_usd,
      'change_amount_original', v_note.change_amount_original,
      'change_currency', v_note.change_currency,
      'void_reason', trim(p_void_reason)
    )
  );
END;
$$;


--
-- Name: apply_rls(jsonb, integer); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime.apply_rls(wal jsonb, max_record_bytes integer DEFAULT (1024 * 1024)) RETURNS SETOF realtime.wal_rls
    LANGUAGE plpgsql
    AS $$
declare
    -- Regclass of the table e.g. public.notes
    entity_ regclass = (quote_ident(wal ->> 'schema') || '.' || quote_ident(wal ->> 'table'))::regclass;

    -- I, U, D, T: insert, update ...
    action realtime.action = (
        case wal ->> 'action'
            when 'I' then 'INSERT'
            when 'U' then 'UPDATE'
            when 'D' then 'DELETE'
            else 'ERROR'
        end
    );

    -- Is row level security enabled for the table
    is_rls_enabled bool = relrowsecurity from pg_class where oid = entity_;

    subscriptions realtime.subscription[] = array_agg(subs)
        from
            realtime.subscription subs
        where
            subs.entity = entity_
            -- Filter by action early - only get subscriptions interested in this action
            -- action_filter column can be: '*' (all), 'INSERT', 'UPDATE', or 'DELETE'
            and (subs.action_filter = '*' or subs.action_filter = action::text);

    -- Subscription vars
    working_role regrole;
    working_selected_columns text[];
    claimed_role regrole;
    claims jsonb;

    subscription_id uuid;
    subscription_has_access bool;
    visible_to_subscription_ids uuid[] = '{}';

    -- structured info for wal's columns
    columns realtime.wal_column[];
    -- previous identity values for update/delete
    old_columns realtime.wal_column[];

    -- the same values as wal2json sent them, which is what filters compare against
    raw_columns realtime.wal_column[] =
        array_agg((x->>'name', x->>'type', x->>'typeoid', x->'value', null, null)::realtime.wal_column)
        from jsonb_array_elements(wal -> 'columns') x;
    raw_old_columns realtime.wal_column[] =
        array_agg((x->>'name', x->>'type', x->>'typeoid', x->'value', null, null)::realtime.wal_column)
        from jsonb_array_elements(wal -> 'identity') x;

    error_record_exceeds_max_size boolean = octet_length(wal::text) > max_record_bytes;

    -- Primary jsonb output for record
    output jsonb;

    -- Loop record for iterating unique roles (outer loop)
    role_record record;
    -- Loop record for iterating unique selected_columns within a role (inner loop)
    cols_record record;
    -- Subscription ids visible at the role level (before fanning out by selected_columns)
    visible_role_sub_ids uuid[] = '{}';

begin
    perform set_config('role', null, true);

    columns =
        array_agg(
            (
                x->>'name',
                x->>'type',
                x->>'typeoid',
                realtime.cast(
                    (x->'value') #>> '{}',
                    coalesce(
                        (x->>'typeoid')::regtype, -- null when wal2json version <= 2.4
                        (x->>'type')::regtype
                    )
                ),
                (pks ->> 'name') is not null,
                true
            )::realtime.wal_column
        )
        from
            jsonb_array_elements(wal -> 'columns') x
            left join jsonb_array_elements(wal -> 'pk') pks
                on (x ->> 'name') = (pks ->> 'name');

    old_columns =
        array_agg(
            (
                x->>'name',
                x->>'type',
                x->>'typeoid',
                realtime.cast(
                    (x->'value') #>> '{}',
                    coalesce(
                        (x->>'typeoid')::regtype, -- null when wal2json version <= 2.4
                        (x->>'type')::regtype
                    )
                ),
                (pks ->> 'name') is not null,
                true
            )::realtime.wal_column
        )
        from
            jsonb_array_elements(wal -> 'identity') x
            left join jsonb_array_elements(wal -> 'pk') pks
                on (x ->> 'name') = (pks ->> 'name');

    for role_record in
        select claims_role
        from (select distinct claims_role from unnest(subscriptions)) t
        order by claims_role::text
    loop
        working_role := role_record.claims_role;

        -- Update `is_selectable` for columns and old_columns (once per role)
        columns =
            array_agg(
                (
                    c.name,
                    c.type_name,
                    c.type_oid,
                    c.value,
                    c.is_pkey,
                    pg_catalog.has_column_privilege(working_role, entity_, c.name, 'SELECT')
                )::realtime.wal_column
            )
            from
                unnest(columns) c;

        old_columns =
                array_agg(
                    (
                        c.name,
                        c.type_name,
                        c.type_oid,
                        c.value,
                        c.is_pkey,
                        pg_catalog.has_column_privilege(working_role, entity_, c.name, 'SELECT')
                    )::realtime.wal_column
                )
                from
                    unnest(old_columns) c;

        if action <> 'DELETE' and count(1) = 0 from unnest(columns) c where c.is_pkey then
            -- Fan out 400 error per distinct selected_columns for this role
            for cols_record in
                select selected_columns
                from (select distinct selected_columns from unnest(subscriptions) s where s.claims_role = working_role) t
                order by coalesce(array_to_string(selected_columns, ','), '')
            loop
                working_selected_columns := cols_record.selected_columns;
                return next (
                    jsonb_build_object(
                        'schema', wal ->> 'schema',
                        'table', wal ->> 'table',
                        'type', action
                    ),
                    is_rls_enabled,
                    (select array_agg(s.subscription_id) from unnest(subscriptions) as s where s.claims_role = working_role and (s.selected_columns is not distinct from working_selected_columns)),
                    array['Error 400: Bad Request, no primary key']
                )::realtime.wal_rls;
            end loop;

        -- The claims role does not have SELECT permission to the primary key of entity
        elsif action <> 'DELETE' and sum(c.is_selectable::int) <> count(1) from unnest(columns) c where c.is_pkey then
            -- Fan out 401 error per distinct selected_columns for this role
            for cols_record in
                select selected_columns
                from (select distinct selected_columns from unnest(subscriptions) s where s.claims_role = working_role) t
                order by coalesce(array_to_string(selected_columns, ','), '')
            loop
                working_selected_columns := cols_record.selected_columns;
                return next (
                    jsonb_build_object(
                        'schema', wal ->> 'schema',
                        'table', wal ->> 'table',
                        'type', action
                    ),
                    is_rls_enabled,
                    (select array_agg(s.subscription_id) from unnest(subscriptions) as s where s.claims_role = working_role and (s.selected_columns is not distinct from working_selected_columns)),
                    array['Error 401: Unauthorized']
                )::realtime.wal_rls;
            end loop;

        else
            -- Create the prepared statement (once per role)
            if is_rls_enabled and action <> 'DELETE' then
                if (select 1 from pg_prepared_statements where name = 'walrus_rls_stmt' limit 1) > 0 then
                    deallocate walrus_rls_stmt;
                end if;
                execute realtime.build_prepared_statement_sql('walrus_rls_stmt', entity_, columns);
            end if;

            -- Collect all visible subscription IDs for this role (filter check + RLS check)
            visible_role_sub_ids = '{}';

            for subscription_id, claims in (
                    select
                        subs.subscription_id,
                        subs.claims
                    from
                        unnest(subscriptions) subs
                    where
                        subs.entity = entity_
                        and subs.claims_role = working_role
                        and (
                            realtime.is_visible_through_filters(raw_columns, subs.filters)
                            or (
                              action = 'DELETE'
                              and realtime.is_visible_through_filters(raw_old_columns, subs.filters)
                            )
                        )
            ) loop

                if not is_rls_enabled or action = 'DELETE' then
                    visible_role_sub_ids = visible_role_sub_ids || subscription_id;
                else
                    -- Check if RLS allows the role to see the record
                    perform
                        -- Trim leading and trailing quotes from working_role because set_config
                        -- doesn't recognize the role as valid if they are included
                        set_config('role', trim(both '"' from working_role::text), true),
                        set_config('request.jwt.claims', claims::text, true);

                    execute 'execute walrus_rls_stmt' into subscription_has_access;

                    -- Reset the role on every FOR..LOOP batch execution.
                    -- The first batch of 10 rows is pre-fetched using the current connection role (PG internal behaviour)
                    -- then we have to reset it again otherwise it would use the role defined in the `set_config` above
                    -- to fetch the remaining rows when rows>10, which could be a user-defined role that lacks execution grants.
                    -- The flow is:
                    --   1. run batch with conn role
                    --   2. set_config working_role
                    --   3. execute walrus
                    --   4. reset role (revert)
                    --   5. repeat
                    perform set_config('role', null, true);

                    if subscription_has_access then
                        visible_role_sub_ids = visible_role_sub_ids || subscription_id;
                    end if;
                end if;
            end loop;

            perform set_config('role', null, true);

            -- Inner loop: per distinct selected_columns for this role
            for cols_record in
                select selected_columns
                from (select distinct selected_columns from unnest(subscriptions) s where s.claims_role = working_role) t
                order by coalesce(array_to_string(selected_columns, ','), '')
            loop
                working_selected_columns := cols_record.selected_columns;

                output = jsonb_build_object(
                    'schema', wal ->> 'schema',
                    'table', wal ->> 'table',
                    'type', action,
                    'commit_timestamp', to_char(
                        ((wal ->> 'timestamp')::timestamptz at time zone 'utc'),
                        'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'
                    ),
                    'columns', (
                        select
                            jsonb_agg(
                                jsonb_build_object(
                                    'name', pa.attname,
                                    'type', pt.typname
                                )
                                order by pa.attnum asc
                            )
                        from
                            pg_attribute pa
                            join pg_type pt
                                on pa.atttypid = pt.oid
                            left join (
                                select unnest(conkey) as pkey_attnum
                                from pg_constraint
                                where conrelid = entity_ and contype = 'p'
                            ) pk on pk.pkey_attnum = pa.attnum
                        where
                            attrelid = entity_
                            and attnum > 0
                            and pg_catalog.has_column_privilege(working_role, entity_, pa.attname, 'SELECT')
                            and (working_selected_columns is null or pa.attname = any(working_selected_columns) or pk.pkey_attnum is not null)
                    )
                )
                -- Add "record" key for insert and update
                || case
                    when action in ('INSERT', 'UPDATE') then
                        jsonb_build_object(
                            'record',
                            (
                                select
                                    jsonb_object_agg(
                                        -- if unchanged toast, get column name and value from old record
                                        coalesce((c).name, (oc).name),
                                        case
                                            when (c).name is null then (oc).value
                                            else (c).value
                                        end
                                    )
                                from
                                    unnest(columns) c
                                    full outer join unnest(old_columns) oc
                                        on (c).name = (oc).name
                                where
                                    coalesce((c).is_selectable, (oc).is_selectable)
                                    and (working_selected_columns is null or coalesce((c).name, (oc).name) = any(working_selected_columns) or coalesce((c).is_pkey, (oc).is_pkey))
                                    and ( not error_record_exceeds_max_size or (octet_length((c).value::text) <= 64))
                            )
                        )
                    else '{}'::jsonb
                end
                -- Add "old_record" key for update and delete
                || case
                    when action = 'UPDATE' then
                        jsonb_build_object(
                                'old_record',
                                (
                                    select jsonb_object_agg((c).name, (c).value)
                                    from unnest(old_columns) c
                                    where
                                        (c).is_selectable
                                        and (working_selected_columns is null or (c).name = any(working_selected_columns) or (c).is_pkey)
                                        and ( not error_record_exceeds_max_size or (octet_length((c).value::text) <= 64))
                                )
                            )
                    when action = 'DELETE' then
                        jsonb_build_object(
                            'old_record',
                            (
                                select jsonb_object_agg((c).name, (c).value)
                                from unnest(old_columns) c
                                where
                                    (c).is_selectable
                                    and (working_selected_columns is null or (c).name = any(working_selected_columns) or (c).is_pkey)
                                    and ( not error_record_exceeds_max_size or (octet_length((c).value::text) <= 64))
                                    and ( not is_rls_enabled or (c).is_pkey ) -- if RLS enabled, we can't secure deletes so filter to pkey
                            )
                        )
                    else '{}'::jsonb
                end;

                -- Filter visible_role_sub_ids to those matching the current selected_columns group
                visible_to_subscription_ids = coalesce(
                    (
                        select array_agg(s.subscription_id)
                        from unnest(subscriptions) s
                        where s.claims_role = working_role
                          and (s.selected_columns is not distinct from working_selected_columns)
                          and s.subscription_id = any(visible_role_sub_ids)
                    ),
                    '{}'::uuid[]
                );

                return next (
                    output,
                    is_rls_enabled,
                    visible_to_subscription_ids,
                    case
                        when error_record_exceeds_max_size then array['Error 413: Payload Too Large']
                        else '{}'
                    end
                )::realtime.wal_rls;
            end loop;

        end if;
    end loop;

    perform set_config('role', null, true);
end;
$$;


--
-- Name: authorize(text, text, text, text, text, text[], text[]); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime.authorize(role_name text, topic_name text, claims text, sub text, headers text, read_extensions text[], write_extensions text[], OUT read_allowed boolean[], OUT write_allowed boolean[]) RETURNS record
    LANGUAGE plpgsql
    AS $$
declare
  probe_ids uuid[];
  probe_inserted_at timestamp := now() at time zone 'utc';
  visible_ids uuid[];
  ext text;
  allowed boolean;
begin
  -- The probe inserts are rolled back, but they still give the transaction an xid, so it ends
  -- in a commit. Nothing durable was written, so skip waiting on the WAL flush and sync standbys.
  -- Set outside the block below, whose rollback would undo it.
  perform set_config('synchronous_commit', 'off', true);

  -- The RAISE at the end of this block rolls back everything in it.
  begin
    probe_ids := array(select gen_random_uuid() from unnest(read_extensions));

    insert into realtime.messages (id, topic, extension, inserted_at, updated_at)
    select p.id, topic_name, p.extension, probe_inserted_at, probe_inserted_at
    from unnest(probe_ids, read_extensions) as p(id, extension);

    perform set_config('role', role_name, true),
            set_config('realtime.topic', topic_name, true),
            set_config('request.jwt.claims', claims, true),
            set_config('request.jwt.claim.sub', sub, true),
            set_config('request.jwt.claim.role', role_name, true),
            set_config('request.headers', headers, true);

    -- One lookup for every probe, by the full primary key. Skipped without probes, so the
    -- SELECT policies are not planned for a write.
    if cardinality(probe_ids) > 0 then
      visible_ids := array(
        select m.id
        from realtime.messages m
        where m.inserted_at = probe_inserted_at
          and m.id = any(probe_ids));
    end if;

    read_allowed := array(
      select p.id = any(visible_ids)
      from unnest(probe_ids) with ordinality as p(id, n)
      order by p.n);

    write_allowed := '{}';

    foreach ext in array write_extensions loop
      begin
        insert into realtime.messages (topic, extension, inserted_at, updated_at)
        values (topic_name, ext, now() at time zone 'utc', now() at time zone 'utc');

        allowed := true;
      exception when insufficient_privilege then
        allowed := false;
      end;

      write_allowed := write_allowed || allowed;
    end loop;

    raise sqlstate 'RTA01';
  exception when sqlstate 'RTA01' then
    null;
  end;
end;
$$;


--
-- Name: broadcast_changes(text, text, text, text, text, record, record, text); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime.broadcast_changes(topic_name text, event_name text, operation text, table_name text, table_schema text, new record, old record, level text DEFAULT 'ROW'::text) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
    -- Declare a variable to hold the JSONB representation of the row
    row_data jsonb := '{}'::jsonb;
BEGIN
    IF level = 'STATEMENT' THEN
        RAISE EXCEPTION 'function can only be triggered for each row, not for each statement';
    END IF;
    -- Check the operation type and handle accordingly
    IF operation = 'INSERT' OR operation = 'UPDATE' OR operation = 'DELETE' THEN
        row_data := jsonb_build_object('old_record', OLD, 'record', NEW, 'operation', operation, 'table', table_name, 'schema', table_schema);
        PERFORM realtime.send (row_data, event_name, topic_name);
    ELSE
        RAISE EXCEPTION 'Unexpected operation type: %', operation;
    END IF;
EXCEPTION
    WHEN OTHERS THEN
        RAISE EXCEPTION 'Failed to process the row: %', SQLERRM;
END;

$$;


--
-- Name: build_prepared_statement_sql(text, regclass, realtime.wal_column[]); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime.build_prepared_statement_sql(prepared_statement_name text, entity regclass, columns realtime.wal_column[]) RETURNS text
    LANGUAGE sql
    AS $$
      /*
      Builds a sql string that, if executed, creates a prepared statement to
      tests retrive a row from *entity* by its primary key columns.
      Example
          select realtime.build_prepared_statement_sql('public.notes', '{"id"}'::text[], '{"bigint"}'::text[])
      */
          select
      'prepare ' || prepared_statement_name || ' as
          select
              exists(
                  select
                      1
                  from
                      ' || entity || '
                  where
                      ' || string_agg(quote_ident(pkc.name) || '=' || quote_nullable(pkc.value #>> '{}') , ' and ') || '
              )'
          from
              unnest(columns) pkc
          where
              pkc.is_pkey
          group by
              entity
      $$;


--
-- Name: cast(text, regtype); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime."cast"(val text, type_ regtype) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE
    AS $$
declare
  res jsonb;
begin
  if type_::text = 'bytea' then
    return to_jsonb(val);
  end if;
  execute format('select to_jsonb(%L::'|| type_::text || ')', val) into res;
  return res;
end
$$;


--
-- Name: check_equality_op(realtime.equality_op, regtype, text, text); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime.check_equality_op(op realtime.equality_op, type_ regtype, val_1 text, val_2 text) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE
    AS $$
/*
Casts *val_1* and *val_2* as type *type_* and check the *op* condition for truthiness
*/
declare
    op_symbol text = (
        case
            when op = 'eq' then '='
            when op = 'neq' then '!='
            when op = 'lt' then '<'
            when op = 'lte' then '<='
            when op = 'gt' then '>'
            when op = 'gte' then '>='
            when op = 'in' then '= any'
            else 'UNKNOWN OP'
        end
    );
    res boolean;
begin
    execute format(
        'select %L::'|| type_::text || ' ' || op_symbol
        || ' ( %L::'
        || (
            case
                when op = 'in' then type_::text || '[]'
                else type_::text end
        )
        || ')', val_1, val_2) into res;
    return res;
end;
$$;


--
-- Name: check_equality_op(realtime.equality_op, regtype, text, text, boolean); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime.check_equality_op(op realtime.equality_op, type_ regtype, val_1 text, val_2 text, negate boolean) RETURNS boolean
    LANGUAGE plpgsql STABLE
    AS $$
declare
    op_symbol text;
    res boolean;
begin
    -- IS DISTINCT FROM / IS NOT DISTINCT FROM: infix, both sides typed literals
    if op = 'isdistinct' then
        execute format(
            'select %L::%s %s %L::%s',
            val_1,
            type_::text,
            case when negate then 'IS NOT DISTINCT FROM' else 'IS DISTINCT FROM' end,
            val_2,
            type_::text
        ) into res;
        return res;
    end if;

    -- IS requires a keyword RHS (NULL, TRUE, FALSE, UNKNOWN), not a typed literal
    if op = 'is' then
        if val_2 not in ('null', 'true', 'false', 'unknown') then
            raise exception 'invalid value for is filter: must be null, true, false, or unknown';
        end if;
        execute format(
            'select %L::%s %s %s',
            val_1,
            type_::text,
            case when negate then 'IS NOT' else 'IS' end,
            upper(val_2)
        ) into res;
        return res;
    end if;

    op_symbol = case
        when op = 'eq'    then '='
        when op = 'neq'   then '!='
        when op = 'lt'    then '<'
        when op = 'lte'   then '<='
        when op = 'gt'    then '>'
        when op = 'gte'   then '>='
        when op = 'in'    then '= any'
        when op = 'like'   then 'LIKE'
        when op = 'ilike'  then 'ILIKE'
        when op = 'match'  then '~'
        when op = 'imatch' then '~*'
        else null
    end;

    if op_symbol is null then
        raise exception 'unsupported equality operator: %', op::text;
    end if;

    execute format(
        'select %L::%s %s (%L::%s)',
        val_1,
        type_::text,
        op_symbol,
        val_2,
        case when op = 'in' then type_::text || '[]' else type_::text end
    ) into res;

    return case when negate then not res else res end;
end;
$$;


--
-- Name: filters_hash(realtime.user_defined_filter[]); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime.filters_hash(filters realtime.user_defined_filter[]) RETURNS bytea
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
  select pg_catalog.int8send(pg_catalog.hash_array_extended(filters, 0))
      || pg_catalog.int8send(pg_catalog.hash_array_extended(filters, 1))
$$;


--
-- Name: is_visible_through_filters(realtime.wal_column[], realtime.user_defined_filter[]); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime.is_visible_through_filters(columns realtime.wal_column[], filters realtime.user_defined_filter[]) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
    select
        filters is null
        or array_length(filters, 1) is null
        or coalesce(
            count(col.name) = count(1)
            and sum(
                realtime.check_equality_op(
                    op:=f.op,
                    type_:=coalesce(col.type_oid::regtype, col.type_name::regtype),
                    val_1:=col.value #>> '{}',
                    val_2:=f.value,
                    negate:=coalesce(f.negate, false)
                )::int
            ) filter (where col.name is not null) = count(col.name),
            false
        )
    from
        unnest(filters) f
        left join unnest(columns) col
            on f.column_name = col.name;
$$;


--
-- Name: list_changes(name, name, integer, integer); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime.list_changes(publication name, slot_name name, max_changes integer, max_record_bytes integer) RETURNS TABLE(wal jsonb, is_rls_enabled boolean, subscription_ids uuid[], errors text[], slot_changes_count bigint)
    LANGUAGE sql
    SET log_min_messages TO 'fatal'
    AS $$
  WITH pub AS (
    SELECT
      concat_ws(
        ',',
        CASE WHEN bool_or(pubinsert) THEN 'insert' ELSE NULL END,
        CASE WHEN bool_or(pubupdate) THEN 'update' ELSE NULL END,
        CASE WHEN bool_or(pubdelete) THEN 'delete' ELSE NULL END
      ) AS w2j_actions,
      coalesce(
        string_agg(
          realtime.quote_wal2json(format('%I.%I', schemaname, tablename)::regclass),
          ','
        ) filter (WHERE ppt.tablename IS NOT NULL),
        ''
      ) AS w2j_add_tables
    FROM pg_publication pp
    LEFT JOIN pg_publication_tables ppt ON pp.pubname = ppt.pubname
    WHERE pp.pubname = publication
    GROUP BY pp.pubname
    LIMIT 1
  ),
  -- MATERIALIZED ensures pg_logical_slot_get_changes is called exactly once
  w2j AS MATERIALIZED (
    SELECT x.*, pub.w2j_add_tables
    FROM pub,
         pg_logical_slot_get_changes(
           slot_name, null, max_changes,
           'include-pk', 'true',
           'include-transaction', 'false',
           'include-timestamp', 'true',
           'include-type-oids', 'true',
           'format-version', '2',
           'actions', pub.w2j_actions,
           'add-tables', pub.w2j_add_tables
         ) x
  ),
  slot_count AS (
    SELECT count(*)::bigint AS cnt
    FROM w2j
    WHERE w2j.w2j_add_tables <> ''
  ),
  rls_filtered AS (
    SELECT xyz.wal, xyz.is_rls_enabled, xyz.subscription_ids, xyz.errors
    FROM w2j,
         realtime.apply_rls(
           wal := w2j.data::jsonb,
           max_record_bytes := max_record_bytes
         ) xyz(wal, is_rls_enabled, subscription_ids, errors)
    WHERE w2j.w2j_add_tables <> ''
      AND xyz.subscription_ids[1] IS NOT NULL
  )
  SELECT rf.wal, rf.is_rls_enabled, rf.subscription_ids, rf.errors, sc.cnt
  FROM rls_filtered rf, slot_count sc

  UNION ALL

  SELECT null, null, null, null, sc.cnt
  FROM slot_count sc
  WHERE NOT EXISTS (SELECT 1 FROM rls_filtered)
$$;


--
-- Name: list_changes_sync(name, name, integer, integer); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime.list_changes_sync(publication name, slot_name name, max_changes integer, max_record_bytes integer) RETURNS TABLE(wal jsonb, is_rls_enabled boolean, subscription_ids uuid[], errors text[], slot_changes_count bigint)
    LANGUAGE sql
    SET log_min_messages TO 'fatal'
    AS $$
  WITH pub AS (
    SELECT
      concat_ws(
        ',',
        CASE WHEN bool_or(pubinsert) THEN 'insert' ELSE NULL END,
        CASE WHEN bool_or(pubupdate) THEN 'update' ELSE NULL END,
        CASE WHEN bool_or(pubdelete) THEN 'delete' ELSE NULL END
      ) AS w2j_actions,
      coalesce(
        string_agg(
          realtime.quote_wal2json(format('%I.%I', schemaname, tablename)::regclass),
          ','
        ) filter (WHERE ppt.tablename IS NOT NULL),
        ''
      ) AS w2j_add_tables
    FROM pg_publication pp
    LEFT JOIN pg_publication_tables ppt ON pp.pubname = ppt.pubname
    WHERE pp.pubname = publication
    GROUP BY pp.pubname
    LIMIT 1
  ),
  -- MATERIALIZED ensures the slot is read exactly once.
  consumed AS MATERIALIZED (
    SELECT x.*, pub.w2j_add_tables
    FROM pub,
         realtime.settled_changes(
           slot_name, max_changes,
           'include-pk', 'true',
           'include-transaction', 'false',
           'include-timestamp', 'true',
           'include-type-oids', 'true',
           'format-version', '2',
           'actions', pub.w2j_actions,
           'add-tables', pub.w2j_add_tables
         ) x
  ),
  slot_count AS (
    SELECT count(*)::bigint AS cnt
    FROM consumed
    WHERE consumed.w2j_add_tables <> ''
  ),
  rls_filtered AS (
    SELECT xyz.wal, xyz.is_rls_enabled, xyz.subscription_ids, xyz.errors
    FROM consumed,
         realtime.apply_rls(
           wal := consumed.data::jsonb,
           max_record_bytes := max_record_bytes
         ) xyz(wal, is_rls_enabled, subscription_ids, errors)
    WHERE consumed.w2j_add_tables <> ''
      AND xyz.subscription_ids[1] IS NOT NULL
  )
  SELECT rf.wal, rf.is_rls_enabled, rf.subscription_ids, rf.errors, sc.cnt
  FROM rls_filtered rf, slot_count sc

  UNION ALL

  SELECT null, null, null, null, sc.cnt
  FROM slot_count sc
  WHERE NOT EXISTS (SELECT 1 FROM rls_filtered)
$$;


--
-- Name: quote_wal2json(regclass); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime.quote_wal2json(entity regclass) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT
    AS $$
  SELECT
    realtime.wal2json_escape_identifier(nsp.nspname::text)
    || '.'
    || realtime.wal2json_escape_identifier(pc.relname::text)
  FROM pg_class pc
  JOIN pg_namespace nsp ON pc.relnamespace = nsp.oid
  WHERE pc.oid = entity
$$;


--
-- Name: send(jsonb, text, text, boolean); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime.send(payload jsonb, event text, topic text, private boolean DEFAULT true) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  generated_id uuid;
  final_payload jsonb;
BEGIN
  BEGIN
    generated_id := gen_random_uuid();

    -- Add the generated UUID as 'id' to object payloads that don't have one
    IF jsonb_typeof(payload) <> 'object' OR payload ? 'id' THEN
      final_payload := payload;
    ELSE
      final_payload := jsonb_set(payload, '{id}', to_jsonb(generated_id));
    END IF;

    -- Set the topic configuration
    EXECUTE format('SET LOCAL realtime.topic TO %L', topic);

    INSERT INTO realtime.messages (id, payload, event, topic, private, extension)
    VALUES (generated_id, final_payload, event, topic, private, 'broadcast');
  EXCEPTION
    WHEN OTHERS THEN
      RAISE WARNING 'WarnSendingBroadcastMessage: %', SQLERRM;
  END;
END;
$$;


--
-- Name: send_binary(bytea, text, text, boolean); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime.send_binary(payload bytea, event text, topic text, private boolean DEFAULT true) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  generated_id uuid;
BEGIN
  BEGIN
    generated_id := gen_random_uuid();

    EXECUTE format('SET LOCAL realtime.topic TO %L', topic);

    INSERT INTO realtime.messages (id, binary_payload, event, topic, private, extension)
    VALUES (generated_id, payload, event, topic, private, 'broadcast');
  EXCEPTION
    WHEN OTHERS THEN
      RAISE WARNING 'WarnSendingBroadcastMessage: %', SQLERRM;
  END;
END;
$$;


--
-- Name: settled_changes(name, integer, text[]); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime.settled_changes(slot_name name, max_changes integer, VARIADIC opts text[]) RETURNS TABLE(lsn pg_lsn, xid xid, data text)
    LANGUAGE plpgsql
    AS $$
declare
  upto pg_lsn;
  total bigint;
  xids xid[];
  starts bigint[];
  snapshot pg_snapshot;
  running_xids xid[];
  xmax_age int;
  cut bigint;
begin
  -- Each statement in a volatile function takes its own snapshot, which is what lets the
  -- check below see a writer that was still in flight when the peek ran. Under REPEATABLE
  -- READ the snapshot never advances, so a deferred change would never be released.
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'realtime.settled_changes requires READ COMMITTED';
  end if;

  -- The peek and the read below cover the same WAL, so the read cannot reach a commit the
  -- check never saw.
  upto := pg_current_wal_flush_lsn();

  -- One entry per transaction, in commit order: its xid and the position of its first
  -- change. The peek uses the caller's own options, so max_changes counts exactly what the
  -- read counts. A non-transactional logical message is emitted as soon as it is decoded,
  -- tagged with the xid of whatever transaction wrote it, so it does not mark where that
  -- transaction starts.
  select coalesce(sum(g.n), 0),
         array_agg(g.x order by g.first) filter (where g.first is not null),
         array_agg(g.first order by g.first) filter (where g.first is not null)
    into total, xids, starts
    from (
      select p.xid as x, count(*) as n,
             min(p.ord) filter (where not case
               when starts_with(p.data, '{"action":"M"') then (p.data::jsonb->>'transactional')::boolean is false
               else false
             end) as first
      from pg_logical_slot_peek_changes(slot_name, upto, max_changes, variadic opts)
           with ordinality as p(lsn, xid, data, ord)
      group by p.xid
    ) g;

  -- Nothing for the caller, but the slot still has to move past what the peek covered.
  if total = 0 then
    perform pg_replication_slot_advance(slot_name, upto);
    return;
  end if;

  if xids is not null then
    -- Taken after the peek is materialized, so a writer that was still in flight during
    -- decoding is guaranteed to show up here.
    snapshot := pg_current_snapshot();

    -- A commit record reaches the WAL before the writer leaves the proc array, so a change
    -- can be decoded while its row is invisible. apply_rls would resolve a policy against a
    -- row it cannot see and authorize it for nobody, while the read consumed it regardless.
    --
    -- xip lists transactions running when the snapshot was taken. It does not cover a writer
    -- whose xid sits at or beyond xmax, which never appears there, so the horizon is checked
    -- too. age() counts backwards from the current xid and so compares correctly across
    -- wraparound.
    select coalesce(array_agg(running.x::xid), array[]::xid[])
      into running_xids
      from pg_snapshot_xip(snapshot) running(x);
    xmax_age := age(pg_snapshot_xmax(snapshot)::xid);

    select min(u.s) into cut
      from unnest(xids, starts) as u(x, s)
      where u.x = any(running_xids) or age(u.x) <= xmax_age;
  end if;

  -- The read stops right after the commit that brings its count to upto_nchanges, so the
  -- count of changes in front of the first unsettled transaction stops it just before that
  -- transaction.
  if cut is null then
    return query
      select p.* from pg_logical_slot_get_changes(slot_name, upto, max_changes, variadic opts) p;
  elsif cut > 1 then
    return query
      select p.* from pg_logical_slot_get_changes(slot_name, upto, (cut - 1)::int, variadic opts) p;
  end if;
end;
$$;


--
-- Name: subscription_check_filters(); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime.subscription_check_filters() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
declare
    col_names text[] = coalesce(
            array_agg(a.attname order by a.attnum),
            '{}'::text[]
        )
        from
            pg_catalog.pg_attribute a
        where
            a.attrelid = new.entity
            and a.attnum > 0
            and not a.attisdropped
            and pg_catalog.has_column_privilege(
                (new.claims ->> 'role'),
                a.attrelid,
                a.attnum,
                'SELECT'
            );
    filter realtime.user_defined_filter;
    col_type regtype;
    in_val jsonb;
    selected_col text;
begin
    for filter in select * from unnest(new.filters) loop
        if not filter.column_name = any(col_names) then
            raise exception 'invalid column for filter %', filter.column_name;
        end if;

        col_type = (
            select atttypid::regtype
            from pg_catalog.pg_attribute
            where attrelid = new.entity
                  and attname = filter.column_name
        );
        if col_type is null then
            raise exception 'failed to lookup type for column %', filter.column_name;
        end if;

        if filter.op = 'in'::realtime.equality_op then
            in_val = realtime.cast(filter.value, (col_type::text || '[]')::regtype);
            if coalesce(jsonb_array_length(in_val), 0) > 100 then
                raise exception 'too many values for `in` filter. Maximum 100';
            end if;
        elsif filter.op = 'is'::realtime.equality_op then
            -- `is` requires a keyword RHS rather than a typed literal
            if filter.value not in ('null', 'true', 'false', 'unknown') then
                raise exception 'invalid value for is filter: must be null, true, false, or unknown';
            end if;
            -- IS NULL works for any type, but IS TRUE/FALSE/UNKNOWN require a boolean
            -- operand. Reject the non-null keywords on non-boolean columns here so they
            -- don't abort apply_rls at WAL time.
            if filter.value <> 'null' and col_type <> 'boolean'::regtype then
                raise exception 'is % filter requires a boolean column, got %', filter.value, col_type::text;
            end if;
        elsif filter.op in ('like'::realtime.equality_op, 'ilike'::realtime.equality_op) then
            -- like/ilike apply the text pattern operator (~~); reject column types that
            -- have no such operator instead of failing at WAL time
            if not exists (
                select 1 from pg_catalog.pg_operator
                where oprname = '~~' and oprleft = col_type
            ) then
                raise exception 'operator % requires a text-compatible column type, got %', filter.op::text, col_type::text;
            end if;
        elsif filter.op in ('match'::realtime.equality_op, 'imatch'::realtime.equality_op) then
            -- match/imatch apply the regex operators ~ / ~*; reject column types that have
            -- no such operator (e.g. integer) instead of failing at WAL time, mirroring the
            -- like/ilike guard above.
            if not exists (
                select 1 from pg_catalog.pg_operator
                where oprname = case when filter.op = 'imatch'::realtime.equality_op then '~*' else '~' end
                  and oprleft = col_type
                  and oprright = col_type
                  and oprresult = 'boolean'::regtype
            ) then
                raise exception 'operator % requires a text-compatible column type, got %', filter.op::text, col_type::text;
            end if;
            -- validate the regex eagerly so a bad pattern is rejected here, not inside
            -- apply_rls where it would abort the WAL stream for the entity
            begin
                perform '' ~ filter.value;
            exception when others then
                raise exception 'invalid regular expression for % filter: %', filter.op::text, sqlerrm;
            end;
        else
            -- eq/neq/lt/lte/gt/gte: value must be coercable to the type
            perform realtime.cast(filter.value, col_type);
        end if;
    end loop;

    if new.selected_columns is not null then
        for selected_col in select * from unnest(new.selected_columns) loop
            if not selected_col = any(col_names) then
                raise exception 'invalid column for select %', selected_col;
            end if;
        end loop;
    end if;

    -- Apply consistent order to filters so the unique constraint can't be tricked by a
    -- different filter order. negate is part of the sort key.
    new.filters = coalesce(
        array_agg(f order by f.column_name, f.op, f.value, f.negate),
        '{}'
    ) from unnest(new.filters) f;

    -- Normalize selected_columns order so ARRAY['a','b'] and ARRAY['b','a'] are treated
    -- as the same subscription group in apply_rls. Preserve an empty array as '{}'
    -- ("primary keys only") so it stays distinct from NULL ("all columns"); array_agg
    -- over an empty set would otherwise collapse '{}' back to NULL.
    if new.selected_columns is not null then
        new.selected_columns = coalesce(
            (
                select array_agg(c order by c)
                from unnest(new.selected_columns) c
            ),
            '{}'::text[]
        );
    end if;

    return new;
end;
$$;


--
-- Name: to_regrole(text); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime.to_regrole(role_name text) RETURNS regrole
    LANGUAGE sql IMMUTABLE
    AS $$ select role_name::regrole $$;


--
-- Name: topic(); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime.topic() RETURNS text
    LANGUAGE sql STABLE
    AS $$
select nullif(current_setting('realtime.topic', true), '')::text;
$$;


--
-- Name: wal2json_escape_identifier(text); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime.wal2json_escape_identifier(name text) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT
    AS $$
  -- Prefix `\`, `,`, `.`, and any whitespace with `\`
  SELECT regexp_replace(name, '([\\,.[:space:]])', '\\\1', 'g')
$$;


--
-- Name: allow_any_operation(text[]); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.allow_any_operation(expected_operations text[]) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  WITH current_operation AS (
    SELECT storage.operation() AS raw_operation
  ),
  normalized AS (
    SELECT CASE
      WHEN raw_operation LIKE 'storage.%' THEN substr(raw_operation, 9)
      ELSE raw_operation
    END AS current_operation
    FROM current_operation
  )
  SELECT EXISTS (
    SELECT 1
    FROM normalized n
    CROSS JOIN LATERAL unnest(expected_operations) AS expected_operation
    WHERE expected_operation IS NOT NULL
      AND expected_operation <> ''
      AND n.current_operation = CASE
        WHEN expected_operation LIKE 'storage.%' THEN substr(expected_operation, 9)
        ELSE expected_operation
      END
  );
$$;


--
-- Name: allow_only_operation(text); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.allow_only_operation(expected_operation text) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  WITH current_operation AS (
    SELECT storage.operation() AS raw_operation
  ),
  normalized AS (
    SELECT
      CASE
        WHEN raw_operation LIKE 'storage.%' THEN substr(raw_operation, 9)
        ELSE raw_operation
      END AS current_operation,
      CASE
        WHEN expected_operation LIKE 'storage.%' THEN substr(expected_operation, 9)
        ELSE expected_operation
      END AS requested_operation
    FROM current_operation
  )
  SELECT CASE
    WHEN requested_operation IS NULL OR requested_operation = '' THEN FALSE
    ELSE COALESCE(current_operation = requested_operation, FALSE)
  END
  FROM normalized;
$$;


--
-- Name: can_insert_object(text, text, uuid, jsonb); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.can_insert_object(bucketid text, name text, owner uuid, metadata jsonb) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  INSERT INTO "storage"."objects" ("bucket_id", "name", "owner", "metadata") VALUES (bucketid, name, owner, metadata);
  -- hack to rollback the successful insert
  RAISE sqlstate 'PT200' using
  message = 'ROLLBACK',
  detail = 'rollback successful insert';
END
$$;


--
-- Name: delete_lifecycle_objects(uuid[]); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.delete_lifecycle_objects(object_ids uuid[]) RETURNS TABLE(id uuid, is_delete_marker boolean, metadata jsonb)
    LANGUAGE plpgsql
    AS $$
DECLARE
    object_id uuid;
    deleted_row storage.objects%ROWTYPE;
    deleted_ids uuid[];
    deleted_markers boolean[];
    deleted_metadata jsonb[];
    bulk_deleted boolean := false;
BEGIN
    -- Surface pre-existing deferred violations instead of treating them as blocked rows.
    SET CONSTRAINTS ALL IMMEDIATE;
    PERFORM set_config('storage.allow_delete_query', 'true', true);

    -- One subxact keeps the subxid cache from overflowing; rows return only once it commits.
    BEGIN
        WITH deleted AS (
            DELETE FROM storage.objects AS object_row
              WHERE object_row.id = ANY(object_ids) AND object_row.archived_at IS NOT NULL
              RETURNING object_row.id, object_row.is_delete_marker, object_row.metadata
        )
        SELECT array_agg(deleted.id), array_agg(deleted.is_delete_marker), array_agg(deleted.metadata)
          INTO deleted_ids, deleted_markers, deleted_metadata
          FROM deleted;
        bulk_deleted := true;
    EXCEPTION
        WHEN OTHERS THEN
            -- User triggers may use insufficient_privilege to block a row.
            IF SQLSTATE <> '42501' AND left(SQLSTATE, 2) IN ('08', '40', '42', '53', '55', '57', '58', 'XX') THEN
                RAISE;
            END IF;
    END;
    IF bulk_deleted THEN
        RETURN QUERY SELECT * FROM unnest(deleted_ids, deleted_markers, deleted_metadata);
        RETURN;
    END IF;

    FOREACH object_id IN ARRAY object_ids LOOP
        BEGIN
            DELETE FROM storage.objects AS object_row
              WHERE object_row.id = object_id AND object_row.archived_at IS NOT NULL
              RETURNING object_row.* INTO deleted_row;
            IF FOUND THEN
                id := deleted_row.id;
                is_delete_marker := deleted_row.is_delete_marker;
                metadata := deleted_row.metadata;
                RETURN NEXT;
            END IF;
        EXCEPTION
            WHEN OTHERS THEN
                IF SQLSTATE <> '42501' AND left(SQLSTATE, 2) IN ('08', '40', '42', '53', '55', '57', '58', 'XX') THEN
                    RAISE;
                END IF;
        END;
    END LOOP;
END;
$$;


--
-- Name: enforce_bucket_lifecycle_service_role(); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.enforce_bucket_lifecycle_service_role() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
  IF current_user::text IS DISTINCT FROM TG_ARGV[0] THEN
    -- Keep this check AFTER caller RLS accepts the proposed row. The API
    -- recognizes this exact signal after rolling back its permission probe.
    RAISE EXCEPTION 'bucket control columns may only be changed by the configured storage service role'
      USING ERRCODE = 'PST01',
            SCHEMA = TG_TABLE_SCHEMA,
            TABLE = TG_TABLE_NAME,
            CONSTRAINT = TG_NAME;
  END IF;

  RETURN NULL;
END;
$$;


--
-- Name: enforce_bucket_name_length(); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.enforce_bucket_name_length() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
    if length(new.name) > 100 then
        raise exception 'bucket name "%" is too long (% characters). Max is 100.', new.name, length(new.name);
    end if;
    return new;
end;
$$;


--
-- Name: enforce_versioning_status_transition(); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.enforce_versioning_status_transition() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.versioning_status = OLD.versioning_status THEN
        RETURN NEW;
    END IF;

    IF NEW.versioning_status = 'DISABLED' OR
       (OLD.versioning_status = 'DISABLED' AND NEW.versioning_status = 'SUSPENDED') THEN
        RAISE EXCEPTION 'Cannot transition bucket versioning status from % to %',
            OLD.versioning_status, NEW.versioning_status;
    END IF;

    RETURN NEW;
END;
$$;


--
-- Name: extension(text); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.extension(name text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    AS $$
DECLARE
    _parts text[];
    _filename text;
BEGIN
    -- Split on "/" to get path segments
    SELECT string_to_array(name, '/') INTO _parts;
    -- Get the last path segment (the actual filename)
    SELECT _parts[array_length(_parts, 1)] INTO _filename;
    -- Extract extension: reverse, split on '.', then reverse again
    RETURN reverse(split_part(reverse(_filename), '.', 1));
END
$$;


--
-- Name: filename(text); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.filename(name text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    AS $$
DECLARE
    _parts text[];
BEGIN
    SELECT string_to_array(name, '/') INTO _parts;
    RETURN _parts[array_length(_parts, 1)];
END
$$;


--
-- Name: foldername(text); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.foldername(name text) RETURNS text[]
    LANGUAGE plpgsql IMMUTABLE
    AS $$
DECLARE
    _parts text[];
BEGIN
    -- Split on "/" to get path segments
    SELECT string_to_array(name, '/') INTO _parts;
    -- Return everything except the last segment
    RETURN _parts[1 : array_length(_parts,1) - 1];
END
$$;


--
-- Name: get_common_prefix(text, text, text); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.get_common_prefix(p_key text, p_prefix text, p_delimiter text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
SELECT CASE
    WHEN p_delimiter <> ''
         AND position(p_delimiter IN substring(p_key FROM length(p_prefix) + 1)) > 0
    THEN left(
        p_key,
        length(p_prefix)
            + position(p_delimiter IN substring(p_key FROM length(p_prefix) + 1))
            + length(p_delimiter) - 1
    )
    ELSE NULL
END;
$$;


--
-- Name: get_size_by_bucket(text, text); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.get_size_by_bucket(noncurrent_versions text DEFAULT 'include'::text, delete_markers text DEFAULT 'include'::text) RETURNS TABLE(size bigint, bucket_id text)
    LANGUAGE plpgsql STABLE
    AS $$
BEGIN
    -- COALESCE first: NULL NOT IN (...) evaluates to NULL (not TRUE), so a
    -- bare NOT IN check silently leaves an explicit NULL argument unreset.
    noncurrent_versions := COALESCE(noncurrent_versions, 'include');
    delete_markers := COALESCE(delete_markers, 'include');
    IF noncurrent_versions NOT IN ('exclude', 'only', 'include') THEN
        noncurrent_versions := 'include';
    END IF;
    IF delete_markers NOT IN ('exclude', 'only', 'include') THEN
        delete_markers := 'include';
    END IF;

    return query
        select sum((metadata->>'size')::bigint)::bigint as size, obj.bucket_id
        from "storage".objects as obj
        where (noncurrent_versions != 'exclude' OR obj.archived_at IS NULL)
          and (noncurrent_versions != 'only' OR obj.archived_at IS NOT NULL)
          and (delete_markers != 'exclude' OR NOT obj.is_delete_marker)
          and (delete_markers != 'only' OR obj.is_delete_marker)
        group by obj.bucket_id;
END
$$;


--
-- Name: list_multipart_uploads_with_delimiter(text, text, text, integer, text, text, text); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.list_multipart_uploads_with_delimiter(bucket_id text, prefix_param text, delimiter_param text, max_keys integer DEFAULT 100, next_key_token text DEFAULT ''::text, next_upload_token text DEFAULT ''::text, raw_prefix_param text DEFAULT NULL::text) RETURNS TABLE(key text, id text, created_at timestamp with time zone)
    LANGUAGE sql STABLE
    AS $_$
WITH candidates AS (
    SELECT
        upload.key AS object_key,
        CASE
            WHEN position($3 IN substring(upload.key FROM length(coalesce($7, $2)) + 1)) > 0
            THEN left(
                upload.key,
                length(coalesce($7, $2))
                    + position($3 IN substring(upload.key FROM length(coalesce($7, $2)) + 1))
                    + length($3) - 1
            )
            ELSE upload.key
        END AS result_key,
        upload.id,
        upload.created_at,
        position($3 IN substring(upload.key FROM length(coalesce($7, $2)) + 1)) > 0 AS is_common_prefix
    FROM storage.s3_multipart_uploads AS upload
    WHERE upload.bucket_id = $1
      AND upload.key COLLATE "C" LIKE $2 || '%'
), filtered AS (
    SELECT candidate.*
    FROM candidates AS candidate
    WHERE $5 = ''
       OR candidate.result_key COLLATE "C" > $5
       OR (
           candidate.result_key COLLATE "C" = $5
           AND NOT candidate.is_common_prefix
           AND $6 <> ''
           -- A completed or aborted marker repeats the remaining same-key uploads.
           AND COALESCE(
               (candidate.created_at, candidate.id COLLATE "C") > (
                   SELECT marker.created_at, marker.id COLLATE "C"
                   FROM storage.s3_multipart_uploads AS marker
                   WHERE marker.bucket_id = $1
                     AND marker.key COLLATE "C" = $5
                     AND marker.id = $6
               ),
               TRUE
           )
       )
), ranked AS (
    SELECT
        filtered.*,
        row_number() OVER (
            PARTITION BY filtered.result_key COLLATE "C"
            ORDER BY filtered.created_at, filtered.id COLLATE "C"
        ) AS prefix_rank
    FROM filtered
)
SELECT ranked.result_key, ranked.id, ranked.created_at
FROM ranked
WHERE NOT ranked.is_common_prefix OR ranked.prefix_rank = 1
ORDER BY ranked.result_key COLLATE "C", ranked.created_at, ranked.id COLLATE "C"
LIMIT $4;
$_$;


--
-- Name: list_objects_with_delimiter(text, text, text, integer, text, text, text, text, text, timestamp with time zone, text); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.list_objects_with_delimiter(_bucket_id text, prefix_param text, delimiter_param text, max_keys integer DEFAULT 100, start_after text DEFAULT ''::text, next_token text DEFAULT ''::text, sort_order text DEFAULT 'asc'::text, noncurrent_versions text DEFAULT 'exclude'::text, delete_markers text DEFAULT 'exclude'::text, next_token_archived_at timestamp with time zone DEFAULT NULL::timestamp with time zone, next_token_version text DEFAULT ''::text) RETURNS TABLE(name text, id uuid, metadata jsonb, updated_at timestamp with time zone, created_at timestamp with time zone, last_accessed_at timestamp with time zone, version text, archived_at timestamp with time zone, is_delete_marker boolean, is_versioned boolean)
    LANGUAGE plpgsql STABLE
    AS $_$
DECLARE
    v_peek_name TEXT;
    v_current RECORD;
    v_common_prefix TEXT;

    -- Configuration
    v_is_asc BOOLEAN;
    v_prefix TEXT;
    v_start TEXT;
    v_start_relative TEXT;
    v_upper_bound TEXT;
    v_file_batch_size INT;
    v_version_filter TEXT;

    -- true when noncurrent_versions can return >1 row per name; keeps them
    -- ordered most-recent-first and lets pagination resume mid-key
    v_multi_row BOOLEAN;
    v_name_order TEXT;
    v_exact_range_predicate TEXT;
    v_strict_range_predicate TEXT;
    v_inclusive_range_predicate TEXT;

    -- Seek state for the current name. archived_at is normalized to JavaScript's
    -- millisecond precision and version breaks ties within the same millisecond.
    -- Current rows use 'infinity'; NULL means no tiebreak has been established.
    v_next_seek TEXT;
    v_next_seek_at TIMESTAMPTZ;
    v_next_seek_version TEXT;
    v_next_seek_strict BOOLEAN := false;
    v_cursor_is_folder BOOLEAN;
    v_count INT := 0;
    v_previous_seek TEXT;
    v_previous_seek_at TIMESTAMPTZ;
    v_previous_seek_version TEXT;
    v_previous_count INT;

    -- Dynamic SQL for batch query only
    v_batch_query TEXT;
    v_batch_query_strict TEXT;
    v_delete_marker_peek_query TEXT;
    v_delete_marker_peek_query_strict TEXT;

BEGIN
    -- ========================================================================
    -- INITIALIZATION
    -- ========================================================================
    v_is_asc := lower(coalesce(sort_order, 'asc')) = 'asc';
    v_prefix := coalesce(prefix_param, '');
    v_start := CASE WHEN coalesce(next_token, '') <> '' THEN next_token ELSE coalesce(start_after, '') END;
    v_file_batch_size := LEAST(GREATEST(max_keys * 2, 100), 1000);
    v_next_seek_at := NULL;
    v_next_seek_version := '';

    -- COALESCE first: NULL NOT IN (...) evaluates to NULL (not TRUE), so a
    -- bare NOT IN check silently leaves an explicit NULL argument unreset.
    noncurrent_versions := COALESCE(noncurrent_versions, 'exclude');
    delete_markers := COALESCE(delete_markers, 'exclude');
    IF noncurrent_versions NOT IN ('exclude', 'only', 'include') THEN
        noncurrent_versions := 'exclude';
    END IF;
    IF delete_markers NOT IN ('exclude', 'only', 'include') THEN
        delete_markers := 'exclude';
    END IF;

    v_multi_row := noncurrent_versions IN ('only', 'include');
    v_name_order := CASE WHEN v_is_asc THEN 'ASC' ELSE 'DESC' END;

    v_version_filter := '';
    IF noncurrent_versions = 'exclude' THEN
        v_version_filter := v_version_filter || ' AND o.archived_at IS NULL';
    ELSIF noncurrent_versions = 'only' THEN
        v_version_filter := v_version_filter || ' AND o.archived_at IS NOT NULL';
    END IF;
    IF delete_markers = 'exclude' THEN
        v_version_filter := v_version_filter || ' AND NOT o.is_delete_marker';
    ELSIF delete_markers = 'only' THEN
        v_version_filter := v_version_filter || ' AND o.is_delete_marker';
    END IF;

    -- Calculate upper bound for prefix filtering (bytewise, using COLLATE "C")
    IF v_prefix = '' THEN
        v_upper_bound := NULL;
    ELSE
        v_upper_bound := left(v_prefix, -1) || chr(ascii(right(v_prefix, 1)) + 1);
    END IF;

    -- Keep caller-provided cursors inside the requested prefix range.
    IF v_start <> '' AND v_upper_bound IS NOT NULL THEN
        IF v_is_asc THEN
            IF v_start COLLATE "C" < v_prefix COLLATE "C" THEN
                v_start := '';
            ELSIF v_start COLLATE "C" >= v_upper_bound COLLATE "C" THEN
                RETURN;
            END IF;
        ELSE
            IF v_start COLLATE "C" < v_prefix COLLATE "C" THEN
                RETURN;
            ELSIF v_start COLLATE "C" >= v_upper_bound COLLATE "C" THEN
                v_start := '';
            END IF;
        END IF;
    END IF;

    v_start_relative := substring(v_start FROM length(v_prefix) + 1);

    -- Direction affects only the indexed name range and its ordering. Cursor
    -- state transitions and within-key version ordering stay shared.
    IF v_is_asc THEN
        v_exact_range_predicate := 'TRUE';
        v_strict_range_predicate := 'o.name COLLATE "C" > $2';
        v_inclusive_range_predicate := 'o.name COLLATE "C" >= $2';
        IF v_upper_bound IS NOT NULL THEN
            v_exact_range_predicate := 'o.name COLLATE "C" < $3';
            v_strict_range_predicate := v_strict_range_predicate || ' AND o.name COLLATE "C" < $3';
            v_inclusive_range_predicate := v_inclusive_range_predicate || ' AND o.name COLLATE "C" < $3';
        END IF;
    ELSE
        v_exact_range_predicate := 'TRUE';
        v_strict_range_predicate := 'o.name COLLATE "C" < $2';
        v_inclusive_range_predicate := 'o.name COLLATE "C" < $2';
        IF v_prefix <> '' THEN
            v_exact_range_predicate := 'o.name COLLATE "C" >= $3';
            v_strict_range_predicate := v_strict_range_predicate || ' AND o.name COLLATE "C" >= $3';
            v_inclusive_range_predicate := v_inclusive_range_predicate || ' AND o.name COLLATE "C" >= $3';
        END IF;
    END IF;

    -- Build batch query (dynamic SQL - called infrequently, amortized over many rows)
    -- The multi-row order matches the externally serialized cursor exactly:
    -- archived_at at millisecond precision, then version as the final tiebreak.
    --
    -- When v_multi_row, the seek is a keyset tuple comparison ("name > $2 OR
    -- (name = $2 AND tiebreak)") - Postgres won't split that OR into indexable
    -- form (confirmed even with fully literal values), so as one WHERE clause
    -- it forces a full bucket scan filtered row-by-row. Splitting it into two
    -- independently-indexable branches (exact name match with the tiebreak
    -- filter, vs. strictly-past names) combined with UNION ALL lets each
    -- branch keep name as a real index condition; the outer ORDER BY/LIMIT
    -- re-merges them into the same page the single query used to produce.
    IF v_multi_row THEN
        v_batch_query := format(
            $sql$
            SELECT *
            FROM (
                (
                    SELECT o.name, o.id, o.updated_at, o.created_at,
                           o.last_accessed_at, o.metadata, o.version,
                           o.archived_at, o.is_delete_marker, o.is_versioned
                    FROM storage.objects o
                    WHERE o.bucket_id = $1
                      AND o.name COLLATE "C" = $2
                      AND %s
                      AND NOT $7::boolean
                      AND (
                          $5::timestamptz IS NULL
                          OR COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) < $5
                          OR (
                              COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) = $5
                              AND COALESCE(o.version, '') > $6
                          )
                      )
                      %s
                    ORDER BY
                        COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) DESC,
                        COALESCE(o.version, '') ASC
                    LIMIT $4
                )
                UNION ALL
                (
                    SELECT o.name, o.id, o.updated_at, o.created_at,
                           o.last_accessed_at, o.metadata, o.version,
                           o.archived_at, o.is_delete_marker, o.is_versioned
                    FROM storage.objects o
                    WHERE o.bucket_id = $1
                      AND %s
                      %s
                    ORDER BY
                        o.name COLLATE "C" %s,
                        COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) DESC,
                        COALESCE(o.version, '') ASC
                    LIMIT $4
                )
            ) sub
            ORDER BY
                sub.name COLLATE "C" %s,
                COALESCE(date_trunc('milliseconds', sub.archived_at), 'infinity'::timestamptz) DESC,
                COALESCE(sub.version, '') ASC
            LIMIT $4
            $sql$,
            v_exact_range_predicate,
            v_version_filter,
            v_strict_range_predicate,
            v_version_filter,
            v_name_order,
            v_name_order
        );
    ELSE
        v_batch_query := format(
            $sql$
            SELECT o.name, o.id, o.updated_at, o.created_at,
                   o.last_accessed_at, o.metadata, o.version,
                   o.archived_at, o.is_delete_marker, o.is_versioned
            FROM storage.objects o
            WHERE o.bucket_id = $1
              AND %s
              %s
            ORDER BY o.name COLLATE "C" %s, o.archived_at DESC
            LIMIT $4
            $sql$,
            v_inclusive_range_predicate,
            v_version_filter,
            v_name_order
        );

        -- Strict counterpart of the query above: used once the single-row
        -- ASC batch advance (below) has left v_next_seek pointing at the
        -- last row already emitted, so an inclusive predicate would
        -- re-match it forever. Only single-row mode ever sets strict mode,
        -- so this variant is never needed when v_multi_row.
        v_batch_query_strict := format(
            $sql$
            SELECT o.name, o.id, o.updated_at, o.created_at,
                   o.last_accessed_at, o.metadata, o.version,
                   o.archived_at, o.is_delete_marker, o.is_versioned
            FROM storage.objects o
            WHERE o.bucket_id = $1
              AND %s
              %s
            ORDER BY o.name COLLATE "C" %s, o.archived_at DESC
            LIMIT $4
            $sql$,
            v_strict_range_predicate,
            v_version_filter,
            v_name_order
        );
    END IF;

    -- The static peek predicates cannot use the partial delete-marker index
    -- once PL/pgSQL switches to a generic plan because whether
    -- is_delete_marker is required remains parameter-dependent. Reuse the
    -- already-specialized batch query with a one-row limit for this sparse
    -- filter so the plan sees a literal `o.is_delete_marker` predicate.
    IF delete_markers = 'only' THEN
        v_delete_marker_peek_query :=
            'SELECT marker_page.name FROM (' || v_batch_query || ') marker_page LIMIT 1';
        IF NOT v_multi_row THEN
            v_delete_marker_peek_query_strict :=
                'SELECT marker_page.name FROM (' || v_batch_query_strict || ') marker_page LIMIT 1';
        END IF;
    END IF;

    -- ========================================================================
    -- SEEK INITIALIZATION: Determine starting position
    -- ========================================================================
    IF v_start = '' THEN
        IF v_is_asc THEN
            v_next_seek := v_prefix;
        ELSE
            -- DESC without cursor performs one specialized initial seek so
            -- partial current-version and delete-marker indexes remain available.
            EXECUTE format(
                'SELECT o.name FROM storage.objects o WHERE o.bucket_id = $1%s%s ORDER BY o.name COLLATE "C" DESC LIMIT 1',
                CASE WHEN v_upper_bound IS NOT NULL
                    THEN ' AND o.name COLLATE "C" >= $2 AND o.name COLLATE "C" < $3'
                    ELSE ''
                END,
                v_version_filter
            )
            INTO v_next_seek
            USING _bucket_id, v_prefix, v_upper_bound;

            IF v_next_seek IS NOT NULL THEN
                v_next_seek := v_next_seek || delimiter_param;
            ELSE
                RETURN;
            END IF;
        END IF;
    ELSE
        -- Folder continuation tokens retain their trailing delimiter. A
        -- delimiter-less startAfter is always a literal key boundary.
        v_cursor_is_folder := delimiter_param <> ''
            AND v_start_relative <> ''
            AND right(v_start_relative, length(delimiter_param)) = delimiter_param;

        IF v_cursor_is_folder THEN
            v_next_seek := CASE
                WHEN right(v_start, length(delimiter_param)) = delimiter_param
                    THEN v_start
                ELSE v_start || delimiter_param
            END;
            IF v_is_asc THEN
                v_next_seek := left(v_next_seek, -1)
                    || chr(ascii(right(v_next_seek, 1)) + 1);
            END IF;
            v_next_seek_strict := NOT v_is_asc;
        ELSE
            -- leaf object: when v_multi_row, stay on v_start with the
            -- caller-supplied tiebreak so a page boundary mid-key resumes
            -- that key's remaining rows instead of skipping them. Truncate
            -- to milliseconds like every other v_next_seek_at assignment -
            -- harmless today since object.ts's cursor always round-trips
            -- through JS Date first, but this shouldn't rely on that.
            IF v_multi_row THEN
                v_next_seek := v_start;
                v_next_seek_at := date_trunc('milliseconds', next_token_archived_at);
                v_next_seek_version := coalesce(next_token_version, '');
                v_next_seek_strict := coalesce(next_token, '') = '';
            ELSIF v_is_asc THEN
                v_next_seek := v_start;
                v_next_seek_strict := true;
            ELSE
                v_next_seek := v_start;
            END IF;
        END IF;
    END IF;

    -- ========================================================================
    -- MAIN LOOP: Hybrid peek-then-batch algorithm
    -- Uses STATIC SQL for peek (hot path) and DYNAMIC SQL for batch
    -- ========================================================================
    LOOP
        EXIT WHEN v_count >= max_keys;

        v_previous_seek := v_next_seek;
        v_previous_seek_at := v_next_seek_at;
        v_previous_seek_version := v_next_seek_version;
        v_previous_count := v_count;

        -- STEP 1: PEEK using STATIC SQL (plan cached, very fast)
        -- v_multi_row is branched here (rather than folded into the WHERE
        -- clause as a bound parameter) so each concrete query keeps an
        -- unconditional seek predicate - once PL/pgSQL switches to its
        -- cached generic plan (after 5 calls), a parameter-gated
        -- "(NOT v_multi_row AND name >= $x) OR (v_multi_row AND ...)"
        -- predicate stops the planner from using name as an index
        -- condition at all, degrading every subsequent peek to a full
        -- index scan filtered row-by-row instead of a bounded range scan.
        -- v_multi_row's seek predicate is a keyset tuple comparison
        -- ("name > x OR (name = x AND tiebreak)") - Postgres does not
        -- split this OR into indexable form even with fully literal
        -- values, so it falls back to a full scan filtered row-by-row.
        -- Splitting it into two independently-indexable branches (exact
        -- name match with the tiebreak filter, vs. strictly-past name)
        -- combined with UNION ALL lets each branch keep name as a real
        -- index condition; the outer ORDER BY/LIMIT picks whichever of
        -- the (at most 2) rows sorts first.
        IF delete_markers = 'only' THEN
            EXECUTE CASE WHEN v_next_seek_strict AND NOT v_multi_row
                THEN v_delete_marker_peek_query_strict
                ELSE v_delete_marker_peek_query
            END
                INTO v_peek_name
                USING _bucket_id, v_next_seek,
                    CASE WHEN v_is_asc THEN COALESCE(v_upper_bound, v_prefix) ELSE v_prefix END,
                    1, v_next_seek_at, v_next_seek_version, v_next_seek_strict;
        ELSIF v_multi_row THEN
            IF v_is_asc THEN
                IF v_upper_bound IS NOT NULL THEN
                    SELECT sub.name INTO v_peek_name FROM (
                        (SELECT o.name FROM storage.objects o
                         WHERE o.bucket_id = _bucket_id AND o.name COLLATE "C" = v_next_seek
                           AND o.name COLLATE "C" < v_upper_bound
                           AND NOT v_next_seek_strict
                           AND (v_next_seek_at IS NULL
                                OR COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) < v_next_seek_at
                                OR (COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) = v_next_seek_at
                                    AND COALESCE(o.version, '') > v_next_seek_version))
                           AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                           AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                           AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                           AND (delete_markers != 'only' OR o.is_delete_marker)
                         ORDER BY COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) DESC, COALESCE(o.version, '') ASC LIMIT 1)
                        UNION ALL
                        (SELECT o.name FROM storage.objects o
                         WHERE o.bucket_id = _bucket_id AND o.name COLLATE "C" > v_next_seek AND o.name COLLATE "C" < v_upper_bound
                           AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                           AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                           AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                           AND (delete_markers != 'only' OR o.is_delete_marker)
                         ORDER BY o.name COLLATE "C" ASC LIMIT 1)
                    ) sub ORDER BY sub.name COLLATE "C" ASC LIMIT 1;
                ELSE
                    SELECT sub.name INTO v_peek_name FROM (
                        (SELECT o.name FROM storage.objects o
                         WHERE o.bucket_id = _bucket_id AND o.name COLLATE "C" = v_next_seek
                           AND NOT v_next_seek_strict
                           AND (v_next_seek_at IS NULL
                                OR COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) < v_next_seek_at
                                OR (COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) = v_next_seek_at
                                    AND COALESCE(o.version, '') > v_next_seek_version))
                           AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                           AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                           AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                           AND (delete_markers != 'only' OR o.is_delete_marker)
                         ORDER BY COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) DESC, COALESCE(o.version, '') ASC LIMIT 1)
                        UNION ALL
                        (SELECT o.name FROM storage.objects o
                         WHERE o.bucket_id = _bucket_id AND o.name COLLATE "C" > v_next_seek
                           AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                           AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                           AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                           AND (delete_markers != 'only' OR o.is_delete_marker)
                         ORDER BY o.name COLLATE "C" ASC LIMIT 1)
                    ) sub ORDER BY sub.name COLLATE "C" ASC LIMIT 1;
                END IF;
            ELSE
                IF v_upper_bound IS NOT NULL THEN
                    SELECT sub.name INTO v_peek_name FROM (
                        (SELECT o.name FROM storage.objects o
                         WHERE o.bucket_id = _bucket_id AND o.name COLLATE "C" = v_next_seek
                           AND o.name COLLATE "C" >= v_prefix
                           AND NOT v_next_seek_strict
                           AND (v_next_seek_at IS NULL
                                OR COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) < v_next_seek_at
                                OR (COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) = v_next_seek_at
                                    AND COALESCE(o.version, '') > v_next_seek_version))
                           AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                           AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                           AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                           AND (delete_markers != 'only' OR o.is_delete_marker)
                         ORDER BY COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) DESC, COALESCE(o.version, '') ASC LIMIT 1)
                        UNION ALL
                        (SELECT o.name FROM storage.objects o
                         WHERE o.bucket_id = _bucket_id AND o.name COLLATE "C" < v_next_seek AND o.name COLLATE "C" >= v_prefix
                           AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                           AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                           AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                           AND (delete_markers != 'only' OR o.is_delete_marker)
                         ORDER BY o.name COLLATE "C" DESC LIMIT 1)
                    ) sub ORDER BY sub.name COLLATE "C" DESC LIMIT 1;
                ELSE
                    SELECT sub.name INTO v_peek_name FROM (
                        (SELECT o.name FROM storage.objects o
                         WHERE o.bucket_id = _bucket_id AND o.name COLLATE "C" = v_next_seek
                           AND NOT v_next_seek_strict
                           AND (v_next_seek_at IS NULL
                                OR COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) < v_next_seek_at
                                OR (COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) = v_next_seek_at
                                    AND COALESCE(o.version, '') > v_next_seek_version))
                           AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                           AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                           AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                           AND (delete_markers != 'only' OR o.is_delete_marker)
                         ORDER BY COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) DESC, COALESCE(o.version, '') ASC LIMIT 1)
                        UNION ALL
                        (SELECT o.name FROM storage.objects o
                         WHERE o.bucket_id = _bucket_id AND o.name COLLATE "C" < v_next_seek
                           AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                           AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                           AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                           AND (delete_markers != 'only' OR o.is_delete_marker)
                         ORDER BY o.name COLLATE "C" DESC LIMIT 1)
                    ) sub ORDER BY sub.name COLLATE "C" DESC LIMIT 1;
                END IF;
            END IF;
        ELSE
            -- Single-row mode is always noncurrent_versions='exclude'. Keep
            -- this predicate literal so generic plans use the current index.
            IF v_is_asc THEN
                IF v_next_seek_strict AND v_upper_bound IS NOT NULL THEN
                    SELECT o.name INTO v_peek_name FROM storage.objects o
                    WHERE o.bucket_id = _bucket_id
                      AND o.name COLLATE "C" > v_next_seek
                      AND o.name COLLATE "C" < v_upper_bound
                      AND o.archived_at IS NULL
                      AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                      AND (delete_markers != 'only' OR o.is_delete_marker)
                    ORDER BY o.name COLLATE "C" ASC LIMIT 1;
                ELSIF v_next_seek_strict THEN
                    SELECT o.name INTO v_peek_name FROM storage.objects o
                    WHERE o.bucket_id = _bucket_id
                      AND o.name COLLATE "C" > v_next_seek
                      AND o.archived_at IS NULL
                      AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                      AND (delete_markers != 'only' OR o.is_delete_marker)
                    ORDER BY o.name COLLATE "C" ASC LIMIT 1;
                ELSIF v_upper_bound IS NOT NULL THEN
                    SELECT o.name INTO v_peek_name FROM storage.objects o
                    WHERE o.bucket_id = _bucket_id
                      AND o.name COLLATE "C" >= v_next_seek
                      AND o.name COLLATE "C" < v_upper_bound
                      AND o.archived_at IS NULL
                      AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                      AND (delete_markers != 'only' OR o.is_delete_marker)
                    ORDER BY o.name COLLATE "C" ASC LIMIT 1;
                ELSE
                    SELECT o.name INTO v_peek_name FROM storage.objects o
                    WHERE o.bucket_id = _bucket_id
                      AND o.name COLLATE "C" >= v_next_seek
                      AND o.archived_at IS NULL
                      AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                      AND (delete_markers != 'only' OR o.is_delete_marker)
                    ORDER BY o.name COLLATE "C" ASC LIMIT 1;
                END IF;
            ELSE
                IF v_upper_bound IS NOT NULL THEN
                    SELECT o.name INTO v_peek_name FROM storage.objects o
                    WHERE o.bucket_id = _bucket_id
                      AND o.name COLLATE "C" < v_next_seek
                      AND o.name COLLATE "C" >= v_prefix
                      AND o.archived_at IS NULL
                      AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                      AND (delete_markers != 'only' OR o.is_delete_marker)
                    ORDER BY o.name COLLATE "C" DESC LIMIT 1;
                ELSE
                    SELECT o.name INTO v_peek_name FROM storage.objects o
                    WHERE o.bucket_id = _bucket_id
                      AND o.name COLLATE "C" < v_next_seek
                      AND o.archived_at IS NULL
                      AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                      AND (delete_markers != 'only' OR o.is_delete_marker)
                    ORDER BY o.name COLLATE "C" DESC LIMIT 1;
                END IF;
            END IF;
        END IF;

        EXIT WHEN v_peek_name IS NULL;

        -- STEP 2: Check if this is a FOLDER or FILE
        v_common_prefix := storage.get_common_prefix(v_peek_name, v_prefix, delimiter_param);

        IF v_common_prefix IS NOT NULL THEN
            -- FOLDER: Emit and skip to next folder (no heap access needed)
            name := v_common_prefix;
            id := NULL;
            updated_at := NULL;
            created_at := NULL;
            last_accessed_at := NULL;
            metadata := NULL;
            version := NULL;
            archived_at := NULL;
            is_delete_marker := NULL;
            is_versioned := NULL;
            RETURN NEXT;
            v_count := v_count + 1;

            -- Advance seek past the folder range
            IF v_is_asc THEN
                v_next_seek := left(v_common_prefix, -1)
                    || chr(ascii(right(v_common_prefix, 1)) + 1);
            ELSE
                v_next_seek := v_common_prefix;
            END IF;
            v_next_seek_at := NULL;
            v_next_seek_version := '';
            v_next_seek_strict := NOT v_is_asc;
        ELSE
            -- FILE: Batch fetch using DYNAMIC SQL (overhead amortized over many rows)
            -- For ASC: upper_bound is the exclusive upper limit (< condition)
            -- For DESC: prefix is the inclusive lower limit (>= condition)
            FOR v_current IN EXECUTE CASE WHEN v_next_seek_strict AND NOT v_multi_row THEN v_batch_query_strict ELSE v_batch_query END
                USING _bucket_id, v_next_seek,
                CASE WHEN v_is_asc THEN COALESCE(v_upper_bound, v_prefix) ELSE v_prefix END, v_file_batch_size, v_next_seek_at, v_next_seek_version,
                v_next_seek_strict
            LOOP
                v_common_prefix := storage.get_common_prefix(v_current.name, v_prefix, delimiter_param);

                IF v_common_prefix IS NOT NULL THEN
                    -- Hit a folder: exit batch, let peek handle it. Reset
                    -- strict mode too it may have been set by an earlier
                    -- row in this same batch (see the single-row ASC advance
                    -- below), and v_next_seek here is the folder-triggering
                    -- row's own name, which the next peek must find inclusively.
                    v_next_seek := CASE
                        WHEN v_is_asc THEN v_current.name
                        ELSE v_current.name || delimiter_param
                    END;
                    v_next_seek_at := NULL;
                    v_next_seek_version := '';
                    v_next_seek_strict := false;
                    EXIT;
                END IF;

                -- Emit file
                name := v_current.name;
                id := v_current.id;
                updated_at := v_current.updated_at;
                created_at := v_current.created_at;
                last_accessed_at := v_current.last_accessed_at;
                metadata := v_current.metadata;
                version := v_current.version;
                archived_at := v_current.archived_at;
                is_delete_marker := v_current.is_delete_marker;
                is_versioned := v_current.is_versioned;
                RETURN NEXT;
                v_count := v_count + 1;

                -- when v_multi_row, stay on this name and record its
                -- archived_at as the new tiebreak so remaining rows for the
                -- same key are picked up before moving to the next name
                IF v_multi_row THEN
                    v_next_seek := v_current.name;
                    v_next_seek_at := COALESCE(date_trunc('milliseconds', v_current.archived_at), 'infinity'::timestamptz);
                    v_next_seek_version := COALESCE(v_current.version, '');
                    v_next_seek_strict := false;
                ELSIF v_is_asc THEN
                    -- Appending the delimiter as a fake lexical successor
                    -- would skip a real key like `name || '!'` (or any
                    -- character sorting below the delimiter), which sorts
                    -- between `name` and `name || delimiter`. Track the real
                    -- name and mark the next comparison strict instead.
                    v_next_seek := v_current.name;
                    v_next_seek_strict := true;
                ELSE
                    v_next_seek := v_current.name;
                END IF;

                EXIT WHEN v_count >= max_keys;
            END LOOP;
        END IF;

        IF v_count = v_previous_count
           AND v_next_seek IS NOT DISTINCT FROM v_previous_seek
           AND v_next_seek_at IS NOT DISTINCT FROM v_previous_seek_at
           AND v_next_seek_version IS NOT DISTINCT FROM v_previous_seek_version THEN
            RAISE EXCEPTION 'storage.list_objects_with_delimiter made no progress at seek (%, %, %)',
                v_next_seek, v_next_seek_at, v_next_seek_version;
        END IF;
    END LOOP;
END;
$_$;


--
-- Name: operation(); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.operation() RETURNS text
    LANGUAGE plpgsql STABLE
    AS $$
BEGIN
    RETURN current_setting('storage.operation', true);
END;
$$;


--
-- Name: protect_active_lifecycle_states(); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.protect_active_lifecycle_states() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM storage.bucket_lifecycle_states
        WHERE bucket_id = OLD.id
          AND NOT (
              continuation IS NULL
              OR (continuation @> '{"continuationVersion": 1}' AND continuation #> '{batch,inFlight}' IS NULL)
          )
    ) THEN
        RAISE EXCEPTION 'update or delete on table "buckets" violates foreign key constraint "bucket_lifecycle_states_bucket_id_fkey" on table "bucket_lifecycle_states"'
            USING ERRCODE = 'foreign_key_violation',
                  DETAIL = format('Key (id)=(%s) is still referenced from table "bucket_lifecycle_states".', OLD.id),
                  SCHEMA = 'storage',
                  TABLE = 'bucket_lifecycle_states',
                  CONSTRAINT = 'bucket_lifecycle_states_bucket_id_fkey';
    END IF;
    RETURN OLD;
END;
$$;


--
-- Name: protect_bucket_control_columns(); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.protect_bucket_control_columns() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  configuration_changed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.lifecycle_configuration IS NOT NULL
       OR NEW.lifecycle_configuration_generation IS NOT NULL THEN
      IF NOT pg_has_role(current_user, TG_ARGV[0], 'MEMBER') THEN
        RAISE EXCEPTION 'only members of the configured storage service role may insert lifecycle policy state'
          USING ERRCODE = '42501',
                HINT = format(
                  'Insert with both lifecycle columns NULL and configure lifecycle through the Storage API afterward, or insert as a member of %I.',
                  TG_ARGV[0]
                );
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  configuration_changed =
    OLD.lifecycle_configuration IS DISTINCT FROM NEW.lifecycle_configuration
    OR OLD.lifecycle_configuration_generation IS DISTINCT FROM NEW.lifecycle_configuration_generation;

  IF NOT configuration_changed THEN
    RETURN NEW;
  END IF;

  IF NEW.type IS DISTINCT FROM 'STANDARD' THEN
    RAISE EXCEPTION 'bucket versioning and lifecycle controls require a Standard bucket'
      USING ERRCODE = '0A000';
  END IF;

  IF NEW.lifecycle_configuration IS NULL
     AND NEW.lifecycle_configuration_generation IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.lifecycle_configuration IS NULL
     OR NEW.lifecycle_configuration_generation IS NULL
     OR OLD.lifecycle_configuration IS NOT DISTINCT FROM NEW.lifecycle_configuration
     OR OLD.lifecycle_configuration_generation IS NOT DISTINCT FROM NEW.lifecycle_configuration_generation THEN
    RAISE EXCEPTION 'a changed lifecycle policy requires a new non-null generation'
      USING ERRCODE = '22023';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: protect_delete(); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.protect_delete() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    -- Check if storage.allow_delete_query is set to 'true'
    IF COALESCE(current_setting('storage.allow_delete_query', true), 'false') != 'true' THEN
        RAISE EXCEPTION 'Direct deletion from storage tables is not allowed. Use the Storage API instead.'
            USING HINT = 'This prevents accidental data loss from orphaned objects.',
                  ERRCODE = '42501';
    END IF;
    RETURN NULL;
END;
$$;


--
-- Name: reconcile_lifecycle_state(text, boolean); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.reconcile_lifecycle_state(target_bucket_id text, policy_changed boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
    bucket storage.buckets%ROWTYPE;
    active boolean;
    idle boolean;
    state_generation uuid;
BEGIN
    SELECT * INTO bucket FROM storage.buckets WHERE id = target_bucket_id FOR NO KEY UPDATE;
    IF NOT FOUND THEN
        RETURN;
    END IF;

    SELECT continuation IS NULL OR (
               continuation @> '{"continuationVersion": 1}'
               AND continuation #> '{batch,inFlight}' IS NULL
           ), generation
    INTO idle, state_generation
    FROM storage.bucket_lifecycle_states
    WHERE bucket_id = target_bucket_id
    FOR UPDATE;

    IF bucket.lifecycle_configuration IS NULL THEN
        DELETE FROM storage.bucket_lifecycle_states
        WHERE bucket_id = target_bucket_id
          AND idle IS TRUE;

        UPDATE storage.bucket_lifecycle_states
        SET next_run_at = clock_timestamp(), updated_at = clock_timestamp()
        WHERE bucket_id = target_bucket_id
          AND idle IS NOT TRUE;
        RETURN;
    END IF;

    active := bucket.versioning_status <> 'DISABLED'
        AND bucket.lifecycle_configuration @> '{"rules":[{"status":"Enabled"}]}'::jsonb;

    -- The state row records the generation it was reconciled with so callers need not detect
    -- policy changes. Rows without a recorded generation keep their work.
    policy_changed := policy_changed OR (
        state_generation IS NOT NULL AND state_generation <> bucket.lifecycle_configuration_generation
    );

    INSERT INTO storage.bucket_lifecycle_states AS state (bucket_id, generation, next_run_at)
    VALUES (bucket.id, bucket.lifecycle_configuration_generation, CASE WHEN active THEN clock_timestamp() END)
    ON CONFLICT (bucket_id) DO UPDATE
    SET next_run_at = CASE
            WHEN policy_changed THEN
                CASE WHEN active OR idle IS NOT TRUE THEN clock_timestamp() END
            ELSE EXCLUDED.next_run_at
        END,
        generation = EXCLUDED.generation,
        claim_id = CASE WHEN policy_changed AND idle IS TRUE
                        THEN NULL ELSE state.claim_id END,
        claim_until = CASE WHEN policy_changed AND idle IS TRUE
                           THEN NULL ELSE state.claim_until END,
        continuation = CASE WHEN policy_changed AND idle IS TRUE
                            THEN NULL ELSE state.continuation END,
        failure_count = CASE WHEN policy_changed AND idle IS TRUE
                             THEN 0 ELSE state.failure_count END,
        last_error = CASE WHEN policy_changed AND idle IS TRUE
                          THEN NULL ELSE state.last_error END,
        updated_at = clock_timestamp()
    WHERE policy_changed OR (state.next_run_at IS NULL AND EXCLUDED.next_run_at IS NOT NULL);
END;
$$;


--
-- Name: search(text, text, integer, integer, integer, text, text, text, text, text); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.search(prefix text, bucketname text, limits integer DEFAULT 100, levels integer DEFAULT 1, offsets integer DEFAULT 0, search text DEFAULT ''::text, sortcolumn text DEFAULT 'name'::text, sortorder text DEFAULT 'asc'::text, noncurrent_versions text DEFAULT 'exclude'::text, delete_markers text DEFAULT 'exclude'::text) RETURNS TABLE(name text, id uuid, updated_at timestamp with time zone, created_at timestamp with time zone, last_accessed_at timestamp with time zone, metadata jsonb, version text, archived_at timestamp with time zone, is_delete_marker boolean, is_versioned boolean)
    LANGUAGE plpgsql STABLE
    AS $_$
DECLARE
    v_peek_name TEXT;
    v_current RECORD;
    v_common_prefix TEXT;
    v_delimiter CONSTANT TEXT := '/';

    -- Configuration
    v_limit INT;
    v_prefix TEXT;
    v_prefix_lower TEXT;
    v_prefix_len INT;
    v_prefix_start INT;
    v_combined_levels INT;
    v_is_asc BOOLEAN;
    v_order_by TEXT;
    v_sort_order TEXT;
    v_upper_bound TEXT;
    v_file_batch_size INT;
    v_version_filter TEXT;
    v_multi_row BOOLEAN;

    -- Dynamic SQL for batch query only
    v_batch_query TEXT;
    v_delete_marker_peek_query TEXT;
    v_delete_marker_peek_query_strict TEXT;

    -- Seek state
    v_next_seek TEXT;
    v_next_seek_at TIMESTAMPTZ;
    v_next_seek_version TEXT;
    v_next_seek_strict BOOLEAN := false;
    v_count INT := 0;
    v_skipped INT := 0;
    v_previous_seek TEXT;
    v_previous_seek_at TIMESTAMPTZ;
    v_previous_seek_version TEXT;
    v_previous_count INT;
    v_previous_skipped INT;
BEGIN
    -- ========================================================================
    -- INITIALIZATION
    -- ========================================================================
    v_limit := LEAST(coalesce(limits, 100), 1500);
    v_prefix := coalesce(prefix, '') || coalesce(search, '');
    v_prefix_lower := lower(v_prefix);
    v_prefix_len := length(coalesce(prefix, ''));
    v_prefix_start := coalesce(array_length(string_to_array(coalesce(prefix, ''), v_delimiter), 1), 1);
    v_combined_levels := coalesce(array_length(string_to_array(v_prefix, v_delimiter), 1), 1);
    v_is_asc := lower(coalesce(sortorder, 'asc')) = 'asc';
    v_file_batch_size := LEAST(GREATEST(v_limit * 2, 100), 1000);
    v_next_seek_at := NULL;
    v_next_seek_version := '';

    -- COALESCE first: NULL NOT IN (...) evaluates to NULL (not TRUE), so a
    -- bare NOT IN check silently leaves an explicit NULL argument unreset.
    noncurrent_versions := COALESCE(noncurrent_versions, 'exclude');
    delete_markers := COALESCE(delete_markers, 'exclude');
    IF noncurrent_versions NOT IN ('exclude', 'only', 'include') THEN
        noncurrent_versions := 'exclude';
    END IF;
    IF delete_markers NOT IN ('exclude', 'only', 'include') THEN
        delete_markers := 'exclude';
    END IF;

    v_multi_row := noncurrent_versions IN ('only', 'include');

    v_version_filter := '';
    IF noncurrent_versions = 'exclude' THEN
        v_version_filter := v_version_filter || ' AND o.archived_at IS NULL';
    ELSIF noncurrent_versions = 'only' THEN
        v_version_filter := v_version_filter || ' AND o.archived_at IS NOT NULL';
    END IF;
    IF delete_markers = 'exclude' THEN
        v_version_filter := v_version_filter || ' AND NOT o.is_delete_marker';
    ELSIF delete_markers = 'only' THEN
        v_version_filter := v_version_filter || ' AND o.is_delete_marker';
    END IF;

    -- Validate sort column
    CASE lower(coalesce(sortcolumn, 'name'))
        WHEN 'name' THEN v_order_by := 'name';
        WHEN 'updated_at' THEN v_order_by := 'updated_at';
        WHEN 'created_at' THEN v_order_by := 'created_at';
        WHEN 'last_accessed_at' THEN v_order_by := 'last_accessed_at';
        ELSE v_order_by := 'name';
    END CASE;

    v_sort_order := CASE WHEN v_is_asc THEN 'asc' ELSE 'desc' END;

    -- ========================================================================
    -- NON-NAME SORTING: Use path_tokens approach
    -- ========================================================================
    IF v_order_by != 'name' THEN
        RETURN QUERY EXECUTE format(
            $sql$
            WITH folders AS (
                SELECT array_to_string(path_tokens[$1:$2], '/') AS folder
                FROM storage.objects
                WHERE objects.name ILIKE $3 || '%%'
                  AND bucket_id = $4
                  AND array_length(objects.path_tokens, 1) <> $2
                  AND ($7 != 'exclude' OR objects.archived_at IS NULL)
                  AND ($7 != 'only' OR objects.archived_at IS NOT NULL)
                  AND ($8 != 'exclude' OR NOT objects.is_delete_marker)
                  AND ($8 != 'only' OR objects.is_delete_marker)
                GROUP BY folder
                ORDER BY folder %s
            )
            (SELECT folder AS "name",
                   NULL::uuid AS id,
                   NULL::timestamptz AS updated_at,
                   NULL::timestamptz AS created_at,
                   NULL::timestamptz AS last_accessed_at,
                   NULL::jsonb AS metadata,
                   NULL::text AS version,
                   NULL::timestamptz AS archived_at,
                   NULL::boolean AS is_delete_marker,
                   NULL::boolean AS is_versioned FROM folders)
            UNION ALL
            (SELECT array_to_string(path_tokens[$1:$2], '/') AS "name",
                   id, updated_at, created_at, last_accessed_at, metadata,
                   version, archived_at, is_delete_marker, is_versioned
             FROM storage.objects
             WHERE objects.name ILIKE $3 || '%%'
               AND bucket_id = $4
               AND array_length(objects.path_tokens, 1) = $2
               AND ($7 != 'exclude' OR objects.archived_at IS NULL)
               AND ($7 != 'only' OR objects.archived_at IS NOT NULL)
               AND ($8 != 'exclude' OR NOT objects.is_delete_marker)
               AND ($8 != 'only' OR objects.is_delete_marker)
             -- name, then version, as tiebreaks so two versions of the same
             -- key tying on the sort column still sort deterministically
             ORDER BY %I %s, name COLLATE "C" %s, COALESCE(version, '') %s)
            LIMIT $5 OFFSET $6
            $sql$, v_sort_order, v_order_by, v_sort_order, v_sort_order, v_sort_order
        ) USING v_prefix_start, v_combined_levels, v_prefix, bucketname, v_limit, offsets, noncurrent_versions, delete_markers;
        RETURN;
    END IF;

    -- ========================================================================
    -- NAME SORTING: Hybrid skip-scan with batch optimization
    -- ========================================================================

    -- Calculate upper bound for prefix filtering
    IF v_prefix_lower = '' THEN
        v_upper_bound := NULL;
    ELSIF right(v_prefix_lower, 1) = v_delimiter THEN
        v_upper_bound := left(v_prefix_lower, -1) || chr(ascii(v_delimiter) + 1);
    ELSE
        v_upper_bound := left(v_prefix_lower, -1) || chr(ascii(right(v_prefix_lower, 1)) + 1);
    END IF;

    -- Build a resume-safe batch query. The exact-name branch returns remaining
    -- versions after the current (archived_at, version) boundary; the strict
    -- name branch returns subsequent keys. UNION ALL keeps both predicates
    -- independently indexable.
    IF v_is_asc THEN
        IF v_upper_bound IS NOT NULL THEN
            v_batch_query := 'SELECT * FROM (' ||
                '(SELECT o.name, o.id, o.updated_at, o.created_at, o.last_accessed_at, o.metadata, o.version, o.archived_at, o.is_delete_marker, o.is_versioned FROM storage.objects o ' ||
                'WHERE o.bucket_id = $1 AND lower(o.name) COLLATE "C" = $2 AND ($5::timestamptz IS NULL OR COALESCE(o.archived_at, ''infinity''::timestamptz) < $5 OR (COALESCE(o.archived_at, ''infinity''::timestamptz) = $5 AND COALESCE(o.version, '''') > $6))' ||
                v_version_filter || ' ORDER BY COALESCE(o.archived_at, ''infinity''::timestamptz) DESC, COALESCE(o.version, '''') ASC LIMIT $4) UNION ALL ' ||
                '(SELECT o.name, o.id, o.updated_at, o.created_at, o.last_accessed_at, o.metadata, o.version, o.archived_at, o.is_delete_marker, o.is_versioned FROM storage.objects o ' ||
                'WHERE o.bucket_id = $1 AND lower(o.name) COLLATE "C" > $2 AND lower(o.name) COLLATE "C" < $3' || v_version_filter ||
                ' ORDER BY lower(o.name) COLLATE "C" ASC, COALESCE(o.archived_at, ''infinity''::timestamptz) DESC, COALESCE(o.version, '''') ASC LIMIT $4)' ||
                ') sub ORDER BY lower(sub.name) COLLATE "C" ASC, COALESCE(sub.archived_at, ''infinity''::timestamptz) DESC, COALESCE(sub.version, '''') ASC LIMIT $4';
        ELSE
            v_batch_query := 'SELECT * FROM (' ||
                '(SELECT o.name, o.id, o.updated_at, o.created_at, o.last_accessed_at, o.metadata, o.version, o.archived_at, o.is_delete_marker, o.is_versioned FROM storage.objects o ' ||
                'WHERE o.bucket_id = $1 AND lower(o.name) COLLATE "C" = $2 AND ($5::timestamptz IS NULL OR COALESCE(o.archived_at, ''infinity''::timestamptz) < $5 OR (COALESCE(o.archived_at, ''infinity''::timestamptz) = $5 AND COALESCE(o.version, '''') > $6))' ||
                v_version_filter || ' ORDER BY COALESCE(o.archived_at, ''infinity''::timestamptz) DESC, COALESCE(o.version, '''') ASC LIMIT $4) UNION ALL ' ||
                '(SELECT o.name, o.id, o.updated_at, o.created_at, o.last_accessed_at, o.metadata, o.version, o.archived_at, o.is_delete_marker, o.is_versioned FROM storage.objects o ' ||
                'WHERE o.bucket_id = $1 AND lower(o.name) COLLATE "C" > $2' || v_version_filter ||
                ' ORDER BY lower(o.name) COLLATE "C" ASC, COALESCE(o.archived_at, ''infinity''::timestamptz) DESC, COALESCE(o.version, '''') ASC LIMIT $4)' ||
                ') sub ORDER BY lower(sub.name) COLLATE "C" ASC, COALESCE(sub.archived_at, ''infinity''::timestamptz) DESC, COALESCE(sub.version, '''') ASC LIMIT $4';
        END IF;
    ELSE
        IF v_upper_bound IS NOT NULL THEN
            v_batch_query := 'SELECT * FROM (' ||
                '(SELECT o.name, o.id, o.updated_at, o.created_at, o.last_accessed_at, o.metadata, o.version, o.archived_at, o.is_delete_marker, o.is_versioned FROM storage.objects o ' ||
                'WHERE o.bucket_id = $1 AND lower(o.name) COLLATE "C" = $2 AND ($5::timestamptz IS NULL OR COALESCE(o.archived_at, ''infinity''::timestamptz) < $5 OR (COALESCE(o.archived_at, ''infinity''::timestamptz) = $5 AND COALESCE(o.version, '''') > $6))' ||
                v_version_filter || ' ORDER BY COALESCE(o.archived_at, ''infinity''::timestamptz) DESC, COALESCE(o.version, '''') ASC LIMIT $4) UNION ALL ' ||
                '(SELECT o.name, o.id, o.updated_at, o.created_at, o.last_accessed_at, o.metadata, o.version, o.archived_at, o.is_delete_marker, o.is_versioned FROM storage.objects o ' ||
                'WHERE o.bucket_id = $1 AND lower(o.name) COLLATE "C" < $2 AND lower(o.name) COLLATE "C" >= $3' || v_version_filter ||
                ' ORDER BY lower(o.name) COLLATE "C" DESC, COALESCE(o.archived_at, ''infinity''::timestamptz) DESC, COALESCE(o.version, '''') ASC LIMIT $4)' ||
                ') sub ORDER BY lower(sub.name) COLLATE "C" DESC, COALESCE(sub.archived_at, ''infinity''::timestamptz) DESC, COALESCE(sub.version, '''') ASC LIMIT $4';
        ELSE
            v_batch_query := 'SELECT * FROM (' ||
                '(SELECT o.name, o.id, o.updated_at, o.created_at, o.last_accessed_at, o.metadata, o.version, o.archived_at, o.is_delete_marker, o.is_versioned FROM storage.objects o ' ||
                'WHERE o.bucket_id = $1 AND lower(o.name) COLLATE "C" = $2 AND ($5::timestamptz IS NULL OR COALESCE(o.archived_at, ''infinity''::timestamptz) < $5 OR (COALESCE(o.archived_at, ''infinity''::timestamptz) = $5 AND COALESCE(o.version, '''') > $6))' ||
                v_version_filter || ' ORDER BY COALESCE(o.archived_at, ''infinity''::timestamptz) DESC, COALESCE(o.version, '''') ASC LIMIT $4) UNION ALL ' ||
                '(SELECT o.name, o.id, o.updated_at, o.created_at, o.last_accessed_at, o.metadata, o.version, o.archived_at, o.is_delete_marker, o.is_versioned FROM storage.objects o ' ||
                'WHERE o.bucket_id = $1 AND lower(o.name) COLLATE "C" < $2' || v_version_filter ||
                ' ORDER BY lower(o.name) COLLATE "C" DESC, COALESCE(o.archived_at, ''infinity''::timestamptz) DESC, COALESCE(o.version, '''') ASC LIMIT $4)' ||
                ') sub ORDER BY lower(sub.name) COLLATE "C" DESC, COALESCE(sub.archived_at, ''infinity''::timestamptz) DESC, COALESCE(sub.version, '''') ASC LIMIT $4';
        END IF;
    END IF;

    -- Keep the delete-marker predicate literal so the cached generic
    -- plan can use idx_objects_delete_markers during the main-loop peek.
    IF delete_markers = 'only' THEN
        IF v_multi_row THEN
            v_delete_marker_peek_query :=
                'SELECT marker_page.name FROM (' || v_batch_query || ') marker_page LIMIT 1';
        ELSIF v_is_asc THEN
            -- Two separate literal query strings, not one gated by a bound
            -- boolean: folding "$n AND op1 OR NOT $n AND op2" into a single
            -- query defeats the generic plan's ability to push either
            -- comparison into the index. Branching in PL/pgSQL control flow
            -- instead keeps each query's index condition intact.
            v_delete_marker_peek_query :=
                'SELECT o.name FROM storage.objects o WHERE o.bucket_id = $1 ' ||
                'AND lower(o.name) COLLATE "C" >= $2' ||
                CASE WHEN v_upper_bound IS NOT NULL
                    THEN ' AND lower(o.name) COLLATE "C" < $3'
                    ELSE ''
                END ||
                v_version_filter ||
                ' ORDER BY lower(o.name) COLLATE "C" ASC LIMIT 1';
            -- Strict variant: used once the single-row ASC batch advance
            -- (below) has left v_next_seek pointing at the last row already
            -- emitted, so a plain >= would re-match it forever.
            v_delete_marker_peek_query_strict :=
                'SELECT o.name FROM storage.objects o WHERE o.bucket_id = $1 ' ||
                'AND lower(o.name) COLLATE "C" > $2' ||
                CASE WHEN v_upper_bound IS NOT NULL
                    THEN ' AND lower(o.name) COLLATE "C" < $3'
                    ELSE ''
                END ||
                v_version_filter ||
                ' ORDER BY lower(o.name) COLLATE "C" ASC LIMIT 1';
        ELSE
            v_delete_marker_peek_query :=
                'SELECT o.name FROM storage.objects o WHERE o.bucket_id = $1 ' ||
                'AND lower(o.name) COLLATE "C" < $2' ||
                CASE WHEN v_upper_bound IS NOT NULL
                    THEN ' AND lower(o.name) COLLATE "C" >= $3'
                    ELSE ''
                END ||
                v_version_filter ||
                ' ORDER BY lower(o.name) COLLATE "C" DESC LIMIT 1';
        END IF;
    END IF;

    -- Initialize seek position
    IF v_is_asc THEN
        v_next_seek := v_prefix_lower;
    ELSE
        -- DESC performs one specialized initial seek so partial current-version
        -- and delete-marker indexes remain available.
        EXECUTE format(
            'SELECT o.name FROM storage.objects o WHERE o.bucket_id = $1%s%s ORDER BY lower(o.name) COLLATE "C" DESC LIMIT 1',
            CASE WHEN v_upper_bound IS NOT NULL
                THEN ' AND lower(o.name) COLLATE "C" >= $2 AND lower(o.name) COLLATE "C" < $3'
                ELSE ''
            END,
            v_version_filter
        )
        INTO v_peek_name
        USING bucketname, v_prefix_lower, v_upper_bound;

        IF v_peek_name IS NOT NULL THEN
            v_next_seek := lower(v_peek_name) || v_delimiter;
        ELSE
            RETURN;
        END IF;
    END IF;

    -- ========================================================================
    -- MAIN LOOP: Hybrid peek-then-batch algorithm
    -- Uses STATIC SQL for peek (hot path) and DYNAMIC SQL for batch and
    -- the delete-marker-only path
    -- ========================================================================
    LOOP
        EXIT WHEN v_count >= v_limit;

        v_previous_seek := v_next_seek;
        v_previous_seek_at := v_next_seek_at;
        v_previous_seek_version := v_next_seek_version;
        v_previous_count := v_count;
        v_previous_skipped := v_skipped;

        -- STEP 1: PEEK
        v_peek_name := NULL;
        IF delete_markers = 'only' THEN
            EXECUTE CASE WHEN v_next_seek_strict
                THEN v_delete_marker_peek_query_strict
                ELSE v_delete_marker_peek_query
            END
                INTO v_peek_name
                USING bucketname, v_next_seek,
                    CASE WHEN v_is_asc THEN COALESCE(v_upper_bound, v_prefix_lower) ELSE v_prefix_lower END,
                    1, v_next_seek_at, v_next_seek_version;
        ELSIF v_multi_row AND v_next_seek_at IS NOT NULL THEN
            SELECT o.name INTO v_peek_name
            FROM storage.objects o
            WHERE o.bucket_id = bucketname
              AND lower(o.name) COLLATE "C" = v_next_seek
              AND (COALESCE(o.archived_at, 'infinity'::timestamptz) < v_next_seek_at
                   OR (COALESCE(o.archived_at, 'infinity'::timestamptz) = v_next_seek_at
                       AND COALESCE(o.version, '') > v_next_seek_version))
              AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
              AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
              AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
              AND (delete_markers != 'only' OR o.is_delete_marker)
            ORDER BY COALESCE(o.archived_at, 'infinity'::timestamptz) DESC,
                     COALESCE(o.version, '') ASC
            LIMIT 1;

            -- The current key is exhausted. Clear its version boundary and
            -- make the following ASC name peek strict. Appending '/' is not a
            -- valid lexical successor because keys ending in characters such
            -- as '!' sort between the exhausted name and name || '/'.
            IF v_peek_name IS NULL THEN
                IF v_is_asc THEN
                    v_next_seek_strict := true;
                END IF;
                v_next_seek_at := NULL;
                v_next_seek_version := '';
            END IF;
        END IF;

        -- Single-row mode is always noncurrent_versions='exclude'. Keep the
        -- current-row predicate literal so generic plans use the current index.
        IF delete_markers != 'only' AND v_peek_name IS NULL AND NOT v_multi_row THEN
            IF v_is_asc THEN
                IF v_next_seek_strict AND v_upper_bound IS NOT NULL THEN
                    SELECT o.name INTO v_peek_name FROM storage.objects o
                    WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" > v_next_seek AND lower(o.name) COLLATE "C" < v_upper_bound
                      AND o.archived_at IS NULL
                      AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                    ORDER BY lower(o.name) COLLATE "C" ASC LIMIT 1;
                ELSIF v_next_seek_strict THEN
                    SELECT o.name INTO v_peek_name FROM storage.objects o
                    WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" > v_next_seek
                      AND o.archived_at IS NULL
                      AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                    ORDER BY lower(o.name) COLLATE "C" ASC LIMIT 1;
                ELSIF v_upper_bound IS NOT NULL THEN
                    SELECT o.name INTO v_peek_name FROM storage.objects o
                    WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" >= v_next_seek AND lower(o.name) COLLATE "C" < v_upper_bound
                      AND o.archived_at IS NULL
                      AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                    ORDER BY lower(o.name) COLLATE "C" ASC LIMIT 1;
                ELSE
                    SELECT o.name INTO v_peek_name FROM storage.objects o
                    WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" >= v_next_seek
                      AND o.archived_at IS NULL
                      AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                    ORDER BY lower(o.name) COLLATE "C" ASC LIMIT 1;
                END IF;
            ELSIF v_upper_bound IS NOT NULL THEN
                SELECT o.name INTO v_peek_name FROM storage.objects o
                WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" < v_next_seek AND lower(o.name) COLLATE "C" >= v_prefix_lower
                  AND o.archived_at IS NULL
                  AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                ORDER BY lower(o.name) COLLATE "C" DESC LIMIT 1;
            ELSE
                SELECT o.name INTO v_peek_name FROM storage.objects o
                WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" < v_next_seek
                  AND o.archived_at IS NULL
                  AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                ORDER BY lower(o.name) COLLATE "C" DESC LIMIT 1;
            END IF;
        ELSIF delete_markers != 'only' AND v_peek_name IS NULL AND v_is_asc THEN
            IF v_next_seek_strict AND v_upper_bound IS NOT NULL THEN
                SELECT o.name INTO v_peek_name FROM storage.objects o
                WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" > v_next_seek AND lower(o.name) COLLATE "C" < v_upper_bound
                  AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                  AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                  AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                  AND (delete_markers != 'only' OR o.is_delete_marker)
                ORDER BY lower(o.name) COLLATE "C" ASC LIMIT 1;
            ELSIF v_next_seek_strict THEN
                SELECT o.name INTO v_peek_name FROM storage.objects o
                WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" > v_next_seek
                  AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                  AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                  AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                  AND (delete_markers != 'only' OR o.is_delete_marker)
                ORDER BY lower(o.name) COLLATE "C" ASC LIMIT 1;
            ELSIF v_upper_bound IS NOT NULL THEN
                SELECT o.name INTO v_peek_name FROM storage.objects o
                WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" >= v_next_seek AND lower(o.name) COLLATE "C" < v_upper_bound
                  AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                  AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                  AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                  AND (delete_markers != 'only' OR o.is_delete_marker)
                ORDER BY lower(o.name) COLLATE "C" ASC LIMIT 1;
            ELSE
                SELECT o.name INTO v_peek_name FROM storage.objects o
                WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" >= v_next_seek
                  AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                  AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                  AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                  AND (delete_markers != 'only' OR o.is_delete_marker)
                ORDER BY lower(o.name) COLLATE "C" ASC LIMIT 1;
            END IF;
        ELSIF delete_markers != 'only' AND v_peek_name IS NULL THEN
            IF v_upper_bound IS NOT NULL THEN
                SELECT o.name INTO v_peek_name FROM storage.objects o
                WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" < v_next_seek AND lower(o.name) COLLATE "C" >= v_prefix_lower
                  AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                  AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                  AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                  AND (delete_markers != 'only' OR o.is_delete_marker)
                ORDER BY lower(o.name) COLLATE "C" DESC LIMIT 1;
            ELSE
                SELECT o.name INTO v_peek_name FROM storage.objects o
                WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" < v_next_seek
                  AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                  AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                  AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                  AND (delete_markers != 'only' OR o.is_delete_marker)
                ORDER BY lower(o.name) COLLATE "C" DESC LIMIT 1;
            END IF;
        END IF;

        EXIT WHEN v_peek_name IS NULL;

        -- If the peek landed on a different key than we were tracking, any
        -- version boundary belongs to the OLD key and must not leak into the
        -- new one - e.g. the deleteMarkers='only' peek doesn't know or care
        -- whether it's continuing the same key or jumping to a new one, so
        -- it never clears these itself.
        IF lower(v_peek_name) IS DISTINCT FROM v_next_seek THEN
            v_next_seek_at := NULL;
            v_next_seek_version := '';
        END IF;

        -- The peek is authoritative for the next key to process. This is
        -- especially important after exhausting a multi-version key: the
        -- version boundary has been cleared, so executing the batch against
        -- a stale v_next_seek would replay every version of that old key.
        v_next_seek := lower(v_peek_name);
        v_next_seek_strict := false;

        -- STEP 2: Check if this is a FOLDER or FILE
        v_common_prefix := storage.get_common_prefix(lower(v_peek_name), v_prefix_lower, v_delimiter);

        IF v_common_prefix IS NOT NULL THEN
            -- FOLDER: Handle offset, emit if needed, skip to next folder
            IF v_skipped < offsets THEN
                v_skipped := v_skipped + 1;
            ELSE
                name := substring(rtrim(storage.get_common_prefix(v_peek_name, v_prefix, v_delimiter), v_delimiter) from v_prefix_len + 1);
                id := NULL;
                updated_at := NULL;
                created_at := NULL;
                last_accessed_at := NULL;
                metadata := NULL;
                version := NULL;
                archived_at := NULL;
                is_delete_marker := NULL;
                is_versioned := NULL;
                RETURN NEXT;
                v_count := v_count + 1;
            END IF;

            -- Advance seek past the folder range
            IF v_is_asc THEN
                v_next_seek := lower(left(v_common_prefix, -1)) || chr(ascii(v_delimiter) + 1);
            ELSE
                v_next_seek := lower(v_common_prefix);
            END IF;
            v_next_seek_at := NULL;
            v_next_seek_version := '';
        ELSE
            -- FILE: Batch fetch using DYNAMIC SQL (overhead amortized over many rows)
            -- For ASC: upper_bound is the exclusive upper limit (< condition)
            -- For DESC: prefix_lower is the inclusive lower limit (>= condition)
            FOR v_current IN EXECUTE v_batch_query
                USING bucketname, v_next_seek,
                    CASE WHEN v_is_asc THEN COALESCE(v_upper_bound, v_prefix_lower) ELSE v_prefix_lower END, v_file_batch_size,
                    v_next_seek_at, v_next_seek_version
            LOOP
                v_common_prefix := storage.get_common_prefix(lower(v_current.name), v_prefix_lower, v_delimiter);

                IF v_common_prefix IS NOT NULL THEN
                    -- Hit a folder: exit batch, let peek handle it. Reset
                    -- strict mode too - it may have been set by an earlier
                    -- row in this same batch (see the single-row ASC advance
                    -- below), and v_next_seek here is the folder-triggering
                    -- row's own name, which the next peek must find inclusively.
                    v_next_seek := CASE
                        WHEN v_is_asc THEN lower(v_current.name)
                        ELSE lower(v_current.name) || v_delimiter
                    END;
                    v_next_seek_at := NULL;
                    v_next_seek_version := '';
                    v_next_seek_strict := false;
                    EXIT;
                END IF;

                -- Handle offset skipping
                IF v_skipped < offsets THEN
                    v_skipped := v_skipped + 1;
                ELSE
                    -- Emit file
                    name := substring(v_current.name from v_prefix_len + 1);
                    id := v_current.id;
                    updated_at := v_current.updated_at;
                    created_at := v_current.created_at;
                    last_accessed_at := v_current.last_accessed_at;
                    metadata := v_current.metadata;
                    version := v_current.version;
                    archived_at := v_current.archived_at;
                    is_delete_marker := v_current.is_delete_marker;
                    is_versioned := v_current.is_versioned;
                    RETURN NEXT;
                    v_count := v_count + 1;
                END IF;

                -- Multi-row mode must remain on this key until all of its
                -- versions have crossed the internal batch boundary.
                IF v_multi_row THEN
                    v_next_seek := lower(v_current.name);
                    v_next_seek_at := COALESCE(v_current.archived_at, 'infinity'::timestamptz);
                    v_next_seek_version := COALESCE(v_current.version, '');
                ELSIF v_is_asc THEN
                    -- Appending the delimiter as a fake lexical successor would
                    -- skip a real key like `name || '!'` (or any character
                    -- sorting below the delimiter), which sorts between `name`
                    -- and `name || delimiter`. Track the real name and mark the
                    -- next comparison strict instead - same fix as the
                    -- exhausted-key case above.
                    v_next_seek := lower(v_current.name);
                    v_next_seek_strict := true;
                ELSE
                    v_next_seek := lower(v_current.name);
                END IF;

                EXIT WHEN v_count >= v_limit;
            END LOOP;
        END IF;

        IF v_count = v_previous_count
           AND v_skipped = v_previous_skipped
           AND v_next_seek IS NOT DISTINCT FROM v_previous_seek
           AND v_next_seek_at IS NOT DISTINCT FROM v_previous_seek_at
           AND v_next_seek_version IS NOT DISTINCT FROM v_previous_seek_version THEN
            RAISE EXCEPTION 'storage.search made no progress at seek (%, %, %)',
                v_next_seek, v_next_seek_at, v_next_seek_version;
        END IF;
    END LOOP;
END;
$_$;


--
-- Name: search_by_timestamp(text, text, integer, integer, text, text, text, text, text, text, text); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.search_by_timestamp(p_prefix text, p_bucket_id text, p_limit integer, p_level integer, p_start_after text, p_sort_order text, p_sort_column text, p_sort_column_after text, noncurrent_versions text DEFAULT 'exclude'::text, delete_markers text DEFAULT 'exclude'::text, p_start_after_version text DEFAULT ''::text) RETURNS TABLE(key text, name text, id uuid, updated_at timestamp with time zone, created_at timestamp with time zone, last_accessed_at timestamp with time zone, metadata jsonb, version text, archived_at timestamp with time zone, is_delete_marker boolean, is_versioned boolean)
    LANGUAGE plpgsql STABLE
    AS $_$
DECLARE
    v_cursor_op text;
    v_query text;
    v_prefix text;
    v_prefix_pattern text;
    v_sort_order text;
    v_sort_column text;
    v_version_tiebreak text;
BEGIN
    v_prefix := coalesce(p_prefix, '');
    -- Keep the raw prefix for common-prefix calculations and escape only LIKE metacharacters.
    v_prefix_pattern := replace(v_prefix, chr(92), chr(92) || chr(92));
    v_prefix_pattern := replace(v_prefix_pattern, '%', chr(92) || '%');
    v_prefix_pattern := replace(v_prefix_pattern, '_', chr(92) || '_');

    -- COALESCE first: NULL NOT IN (...) evaluates to NULL (not TRUE), so a
    -- bare NOT IN check silently leaves an explicit NULL argument unreset.
    noncurrent_versions := COALESCE(noncurrent_versions, 'exclude');
    delete_markers := COALESCE(delete_markers, 'exclude');
    IF noncurrent_versions NOT IN ('exclude', 'only', 'include') THEN
        noncurrent_versions := 'exclude';
    END IF;
    IF delete_markers NOT IN ('exclude', 'only', 'include') THEN
        delete_markers := 'exclude';
    END IF;

    -- $9 is only populated in multi-row mode; it's always '' otherwise, so
    -- only use each row's real version as a tiebreak in multi-row mode.
    v_version_tiebreak := CASE WHEN noncurrent_versions IN ('only', 'include') THEN 'COALESCE(version, '''')' ELSE '''''' END;

    -- Defense-in-depth: this function is independently reachable and must
    -- not trust p_sort_order/p_sort_column to already be validated by a
    -- caller. Normalize to the same strict allow-list storage.search_v2
    -- uses before interpolating anything into dynamic SQL below.
    v_sort_order := lower(coalesce(p_sort_order, 'asc'));
    IF v_sort_order NOT IN ('asc', 'desc') THEN
        v_sort_order := 'asc';
    END IF;

    v_sort_column := lower(coalesce(p_sort_column, 'updated_at'));
    IF v_sort_column NOT IN ('updated_at', 'created_at') THEN
        v_sort_column := 'updated_at';
    END IF;

    IF v_sort_order = 'asc' THEN
        v_cursor_op := '>';
    ELSE
        v_cursor_op := '<';
    END IF;

    v_query := format($sql$
        WITH raw_objects AS (
            SELECT
                o.name AS obj_name,
                o.id AS obj_id,
                o.updated_at AS obj_updated_at,
                o.created_at AS obj_created_at,
                o.last_accessed_at AS obj_last_accessed_at,
                o.metadata AS obj_metadata,
                o.version AS obj_version,
                o.archived_at AS obj_archived_at,
                o.is_delete_marker AS obj_is_delete_marker,
                o.is_versioned AS obj_is_versioned,
                storage.get_common_prefix(o.name, $1, '/') AS common_prefix
            FROM storage.objects o
            WHERE o.bucket_id = $2
              AND o.name COLLATE "C" LIKE $10 || '%%'
              AND ($7 != 'exclude' OR o.archived_at IS NULL)
              AND ($7 != 'only' OR o.archived_at IS NOT NULL)
              AND ($8 != 'exclude' OR NOT o.is_delete_marker)
              AND ($8 != 'only' OR o.is_delete_marker)
        ),
        -- Aggregate common prefixes (folders)
        -- Both created_at and updated_at use MIN(obj_created_at) to match the old prefixes table behavior
        aggregated_prefixes AS (
            SELECT
                common_prefix AS name,
                NULL::uuid AS id,
                MIN(obj_created_at) AS updated_at,
                MIN(obj_created_at) AS created_at,
                NULL::timestamptz AS last_accessed_at,
                NULL::jsonb AS metadata,
                NULL::text AS version,
                NULL::timestamptz AS archived_at,
                NULL::boolean AS is_delete_marker,
                NULL::boolean AS is_versioned,
                TRUE AS is_prefix
            FROM raw_objects
            WHERE common_prefix IS NOT NULL
            GROUP BY common_prefix
        ),
        leaf_objects AS (
            SELECT
                obj_name AS name,
                obj_id AS id,
                obj_updated_at AS updated_at,
                obj_created_at AS created_at,
                obj_last_accessed_at AS last_accessed_at,
                obj_metadata AS metadata,
                obj_version AS version,
                obj_archived_at AS archived_at,
                obj_is_delete_marker AS is_delete_marker,
                obj_is_versioned AS is_versioned,
                FALSE AS is_prefix
            FROM raw_objects
            WHERE common_prefix IS NULL
        ),
        combined AS (
            SELECT * FROM aggregated_prefixes
            UNION ALL
            SELECT * FROM leaf_objects
        ),
        filtered AS (
            SELECT *
            FROM combined
            WHERE (
                $5 = ''
                OR ROW(
                    COALESCE(date_trunc('milliseconds', %I), 'epoch'::timestamptz),
                    name COLLATE "C",
                    %s
                ) %s ROW(
                    -- truncated the same way as the stored value above
                    date_trunc('milliseconds', COALESCE(NULLIF($6, '')::timestamptz, 'epoch'::timestamptz)),
                    $5,
                    $9
                )
            )
        )
        SELECT
            split_part(name, '/', $3) AS key,
            name,
            id,
            updated_at,
            created_at,
            last_accessed_at,
            metadata,
            version,
            archived_at,
            is_delete_marker,
            is_versioned
        FROM filtered
        ORDER BY
            COALESCE(date_trunc('milliseconds', %I), 'epoch'::timestamptz) %s,
            name COLLATE "C" %s,
            COALESCE(version, '') %s
        LIMIT $4
    $sql$,
        v_sort_column,
        v_version_tiebreak,
        v_cursor_op,
        v_sort_column,
        v_sort_order,
        v_sort_order,
        v_sort_order
    );

    -- version is the third tiebreak component for two versions of the same
    -- key tying on both timestamp and name (see filtered CTE / ORDER BY above)
    RETURN QUERY EXECUTE v_query
    USING v_prefix, p_bucket_id, p_level, p_limit, p_start_after, p_sort_column_after, noncurrent_versions, delete_markers, coalesce(p_start_after_version, ''), v_prefix_pattern;
END;
$_$;


--
-- Name: search_v2(text, text, integer, integer, text, text, text, text, text, text, timestamp with time zone, text, boolean); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.search_v2(prefix text, bucket_name text, limits integer DEFAULT 100, levels integer DEFAULT 1, start_after text DEFAULT ''::text, sort_order text DEFAULT 'asc'::text, sort_column text DEFAULT 'name'::text, sort_column_after text DEFAULT ''::text, noncurrent_versions text DEFAULT 'exclude'::text, delete_markers text DEFAULT 'exclude'::text, start_after_archived_at timestamp with time zone DEFAULT NULL::timestamp with time zone, start_after_version text DEFAULT ''::text, start_after_is_continuation boolean DEFAULT false) RETURNS TABLE(key text, name text, id uuid, updated_at timestamp with time zone, created_at timestamp with time zone, last_accessed_at timestamp with time zone, metadata jsonb, version text, archived_at timestamp with time zone, is_delete_marker boolean, is_versioned boolean)
    LANGUAGE plpgsql STABLE
    AS $$
DECLARE
    v_sort_col text;
    v_sort_ord text;
    v_limit int;
BEGIN
    -- Cap limit to maximum of 1500 records
    v_limit := LEAST(coalesce(limits, 100), 1500);

    -- Validate and normalize sort_order
    v_sort_ord := lower(coalesce(sort_order, 'asc'));
    IF v_sort_ord NOT IN ('asc', 'desc') THEN
        v_sort_ord := 'asc';
    END IF;

    -- Validate and normalize sort_column
    v_sort_col := lower(coalesce(sort_column, 'name'));
    IF v_sort_col NOT IN ('name', 'updated_at', 'created_at') THEN
        v_sort_col := 'name';
    END IF;

    -- Route to appropriate implementation
    IF v_sort_col = 'name' THEN
        -- Use list_objects_with_delimiter for name sorting (most efficient: O(k * log n))
        RETURN QUERY
        SELECT
            split_part(l.name, '/', levels) AS key,
            l.name AS name,
            l.id,
            l.updated_at,
            l.created_at,
            l.last_accessed_at,
            l.metadata,
            l.version,
            l.archived_at,
            l.is_delete_marker,
            l.is_versioned
        FROM storage.list_objects_with_delimiter(
            bucket_name,
            coalesce(prefix, ''),
            '/',
            v_limit,
            CASE WHEN start_after_is_continuation THEN '' ELSE start_after END,
            CASE WHEN start_after_is_continuation THEN start_after ELSE '' END,
            v_sort_ord,
            noncurrent_versions,
            delete_markers,
            start_after_archived_at,
            start_after_version
        ) l;
    ELSE
        -- Use aggregation approach for timestamp sorting
        -- Not efficient for large datasets but supports correct pagination
        RETURN QUERY SELECT * FROM storage.search_by_timestamp(
            prefix, bucket_name, v_limit, levels, start_after,
            v_sort_ord, v_sort_col, sort_column_after,
            noncurrent_versions, delete_markers, start_after_version
        );
    END IF;
END;
$$;


--
-- Name: update_updated_at_column(); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.update_updated_at_column() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW; 
END;
$$;


--
-- Name: wake_lifecycle_state(); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.wake_lifecycle_state() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
    IF TG_OP = 'INSERT' AND NEW.lifecycle_configuration IS NULL THEN
        RETURN NEW;
    END IF;

    PERFORM storage.reconcile_lifecycle_state(NEW.id, false);
    RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: audit_log_entries; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.audit_log_entries (
    instance_id uuid,
    id uuid NOT NULL,
    payload json,
    created_at timestamp with time zone,
    ip_address character varying(64) DEFAULT ''::character varying NOT NULL
);


--
-- Name: TABLE audit_log_entries; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON TABLE auth.audit_log_entries IS 'Auth: Audit trail for user actions.';


--
-- Name: custom_oauth_providers; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.custom_oauth_providers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    provider_type text NOT NULL,
    identifier text NOT NULL,
    name text NOT NULL,
    client_id text NOT NULL,
    client_secret text NOT NULL,
    acceptable_client_ids text[] DEFAULT '{}'::text[] NOT NULL,
    scopes text[] DEFAULT '{}'::text[] NOT NULL,
    pkce_enabled boolean DEFAULT true NOT NULL,
    attribute_mapping jsonb DEFAULT '{}'::jsonb NOT NULL,
    authorization_params jsonb DEFAULT '{}'::jsonb NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    email_optional boolean DEFAULT false NOT NULL,
    issuer text,
    discovery_url text,
    skip_nonce_check boolean DEFAULT false NOT NULL,
    cached_discovery jsonb,
    discovery_cached_at timestamp with time zone,
    authorization_url text,
    token_url text,
    userinfo_url text,
    jwks_uri text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    custom_claims_allowlist text[] DEFAULT '{}'::text[] NOT NULL,
    client_auth_method text DEFAULT 'client_secret'::text NOT NULL,
    client_assertion_audience text,
    CONSTRAINT custom_oauth_providers_authorization_url_https CHECK (((authorization_url IS NULL) OR (authorization_url ~~ 'https://%'::text))),
    CONSTRAINT custom_oauth_providers_authorization_url_length CHECK (((authorization_url IS NULL) OR (char_length(authorization_url) <= 2048))),
    CONSTRAINT custom_oauth_providers_client_id_length CHECK (((char_length(client_id) >= 1) AND (char_length(client_id) <= 512))),
    CONSTRAINT custom_oauth_providers_discovery_url_length CHECK (((discovery_url IS NULL) OR (char_length(discovery_url) <= 2048))),
    CONSTRAINT custom_oauth_providers_identifier_format CHECK ((identifier ~ '^[a-z0-9][a-z0-9:-]{0,48}[a-z0-9]$'::text)),
    CONSTRAINT custom_oauth_providers_issuer_length CHECK (((issuer IS NULL) OR ((char_length(issuer) >= 1) AND (char_length(issuer) <= 2048)))),
    CONSTRAINT custom_oauth_providers_jwks_uri_https CHECK (((jwks_uri IS NULL) OR (jwks_uri ~~ 'https://%'::text))),
    CONSTRAINT custom_oauth_providers_jwks_uri_length CHECK (((jwks_uri IS NULL) OR (char_length(jwks_uri) <= 2048))),
    CONSTRAINT custom_oauth_providers_name_length CHECK (((char_length(name) >= 1) AND (char_length(name) <= 100))),
    CONSTRAINT custom_oauth_providers_oauth2_requires_endpoints CHECK (((provider_type <> 'oauth2'::text) OR ((authorization_url IS NOT NULL) AND (token_url IS NOT NULL) AND (userinfo_url IS NOT NULL)))),
    CONSTRAINT custom_oauth_providers_oidc_discovery_url_https CHECK (((provider_type <> 'oidc'::text) OR (discovery_url IS NULL) OR (discovery_url ~~ 'https://%'::text))),
    CONSTRAINT custom_oauth_providers_oidc_issuer_https CHECK (((provider_type <> 'oidc'::text) OR (issuer IS NULL) OR (issuer ~~ 'https://%'::text))),
    CONSTRAINT custom_oauth_providers_oidc_requires_issuer CHECK (((provider_type <> 'oidc'::text) OR (issuer IS NOT NULL))),
    CONSTRAINT custom_oauth_providers_provider_type_check CHECK ((provider_type = ANY (ARRAY['oauth2'::text, 'oidc'::text]))),
    CONSTRAINT custom_oauth_providers_token_url_https CHECK (((token_url IS NULL) OR (token_url ~~ 'https://%'::text))),
    CONSTRAINT custom_oauth_providers_token_url_length CHECK (((token_url IS NULL) OR (char_length(token_url) <= 2048))),
    CONSTRAINT custom_oauth_providers_userinfo_url_https CHECK (((userinfo_url IS NULL) OR (userinfo_url ~~ 'https://%'::text))),
    CONSTRAINT custom_oauth_providers_userinfo_url_length CHECK (((userinfo_url IS NULL) OR (char_length(userinfo_url) <= 2048)))
);


--
-- Name: flow_state; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.flow_state (
    id uuid NOT NULL,
    user_id uuid,
    auth_code text,
    code_challenge_method auth.code_challenge_method,
    code_challenge text,
    provider_type text NOT NULL,
    provider_access_token text,
    provider_refresh_token text,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    authentication_method text NOT NULL,
    auth_code_issued_at timestamp with time zone,
    invite_token text,
    referrer text,
    oauth_client_state_id uuid,
    linking_target_id uuid,
    email_optional boolean DEFAULT false NOT NULL
);


--
-- Name: TABLE flow_state; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON TABLE auth.flow_state IS 'Stores metadata for all OAuth/SSO login flows';


--
-- Name: identities; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.identities (
    provider_id text NOT NULL,
    user_id uuid NOT NULL,
    identity_data jsonb NOT NULL,
    provider text NOT NULL,
    last_sign_in_at timestamp with time zone,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    email text GENERATED ALWAYS AS (lower((identity_data ->> 'email'::text))) STORED,
    id uuid DEFAULT gen_random_uuid() NOT NULL
);


--
-- Name: TABLE identities; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON TABLE auth.identities IS 'Auth: Stores identities associated to a user.';


--
-- Name: COLUMN identities.email; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON COLUMN auth.identities.email IS 'Auth: Email is a generated column that references the optional email property in the identity_data';


--
-- Name: instances; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.instances (
    id uuid NOT NULL,
    uuid uuid,
    raw_base_config text,
    created_at timestamp with time zone,
    updated_at timestamp with time zone
);


--
-- Name: TABLE instances; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON TABLE auth.instances IS 'Auth: Manages users across multiple sites.';


--
-- Name: mfa_amr_claims; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.mfa_amr_claims (
    session_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    authentication_method text NOT NULL,
    id uuid NOT NULL
);


--
-- Name: TABLE mfa_amr_claims; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON TABLE auth.mfa_amr_claims IS 'auth: stores authenticator method reference claims for multi factor authentication';


--
-- Name: mfa_challenges; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.mfa_challenges (
    id uuid NOT NULL,
    factor_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    verified_at timestamp with time zone,
    ip_address inet NOT NULL,
    otp_code text,
    web_authn_session_data jsonb
);


--
-- Name: TABLE mfa_challenges; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON TABLE auth.mfa_challenges IS 'auth: stores metadata about challenge requests made';


--
-- Name: mfa_factors; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.mfa_factors (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    friendly_name text,
    factor_type auth.factor_type NOT NULL,
    status auth.factor_status NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    secret text,
    phone text,
    last_challenged_at timestamp with time zone,
    web_authn_credential jsonb,
    web_authn_aaguid uuid,
    last_webauthn_challenge_data jsonb
);


--
-- Name: TABLE mfa_factors; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON TABLE auth.mfa_factors IS 'auth: stores metadata about factors';


--
-- Name: COLUMN mfa_factors.last_webauthn_challenge_data; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON COLUMN auth.mfa_factors.last_webauthn_challenge_data IS 'Stores the latest WebAuthn challenge data including attestation/assertion for customer verification';


--
-- Name: mfa_recovery_code_sets; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.mfa_recovery_code_sets (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    mfa_factor_id uuid NOT NULL,
    failed_verification_count integer DEFAULT 0 NOT NULL,
    verification_locked_until timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT mfa_recovery_code_sets_failed_verification_count_check CHECK ((failed_verification_count >= 0))
);


--
-- Name: mfa_recovery_codes; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.mfa_recovery_codes (
    id uuid NOT NULL,
    mfa_recovery_code_set_id uuid NOT NULL,
    code_hash text NOT NULL,
    consumed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: oauth_authorizations; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.oauth_authorizations (
    id uuid NOT NULL,
    authorization_id text NOT NULL,
    client_id uuid NOT NULL,
    user_id uuid,
    redirect_uri text NOT NULL,
    scope text NOT NULL,
    state text,
    resource text,
    code_challenge text,
    code_challenge_method auth.code_challenge_method,
    response_type auth.oauth_response_type DEFAULT 'code'::auth.oauth_response_type NOT NULL,
    status auth.oauth_authorization_status DEFAULT 'pending'::auth.oauth_authorization_status NOT NULL,
    authorization_code text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '00:03:00'::interval) NOT NULL,
    approved_at timestamp with time zone,
    nonce text,
    CONSTRAINT oauth_authorizations_authorization_code_length CHECK ((char_length(authorization_code) <= 255)),
    CONSTRAINT oauth_authorizations_code_challenge_length CHECK ((char_length(code_challenge) <= 128)),
    CONSTRAINT oauth_authorizations_expires_at_future CHECK ((expires_at > created_at)),
    CONSTRAINT oauth_authorizations_nonce_length CHECK ((char_length(nonce) <= 255)),
    CONSTRAINT oauth_authorizations_redirect_uri_length CHECK ((char_length(redirect_uri) <= 2048)),
    CONSTRAINT oauth_authorizations_resource_length CHECK ((char_length(resource) <= 2048)),
    CONSTRAINT oauth_authorizations_scope_length CHECK ((char_length(scope) <= 4096)),
    CONSTRAINT oauth_authorizations_state_length CHECK ((char_length(state) <= 4096))
);


--
-- Name: oauth_client_states; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.oauth_client_states (
    id uuid NOT NULL,
    provider_type text NOT NULL,
    code_verifier text,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: TABLE oauth_client_states; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON TABLE auth.oauth_client_states IS 'Stores OAuth states for third-party provider authentication flows where Supabase acts as the OAuth client.';


--
-- Name: oauth_clients; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.oauth_clients (
    id uuid NOT NULL,
    client_secret_hash text,
    registration_type auth.oauth_registration_type NOT NULL,
    redirect_uris text NOT NULL,
    grant_types text NOT NULL,
    client_name text,
    client_uri text,
    logo_uri text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    client_type auth.oauth_client_type DEFAULT 'confidential'::auth.oauth_client_type NOT NULL,
    token_endpoint_auth_method text NOT NULL,
    CONSTRAINT oauth_clients_client_name_length CHECK ((char_length(client_name) <= 1024)),
    CONSTRAINT oauth_clients_client_uri_length CHECK ((char_length(client_uri) <= 2048)),
    CONSTRAINT oauth_clients_logo_uri_length CHECK ((char_length(logo_uri) <= 2048)),
    CONSTRAINT oauth_clients_token_endpoint_auth_method_check CHECK ((token_endpoint_auth_method = ANY (ARRAY['client_secret_basic'::text, 'client_secret_post'::text, 'none'::text])))
);


--
-- Name: oauth_consents; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.oauth_consents (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    client_id uuid NOT NULL,
    scopes text NOT NULL,
    granted_at timestamp with time zone DEFAULT now() NOT NULL,
    revoked_at timestamp with time zone,
    CONSTRAINT oauth_consents_revoked_after_granted CHECK (((revoked_at IS NULL) OR (revoked_at >= granted_at))),
    CONSTRAINT oauth_consents_scopes_length CHECK ((char_length(scopes) <= 2048)),
    CONSTRAINT oauth_consents_scopes_not_empty CHECK ((char_length(TRIM(BOTH FROM scopes)) > 0))
);


--
-- Name: one_time_tokens; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.one_time_tokens (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    token_type auth.one_time_token_type NOT NULL,
    token_hash text NOT NULL,
    relates_to text NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone,
    link_token_hash text,
    CONSTRAINT one_time_tokens_token_hash_check CHECK ((char_length(token_hash) > 0))
);


--
-- Name: refresh_tokens; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.refresh_tokens (
    instance_id uuid,
    id bigint NOT NULL,
    token character varying(255),
    user_id character varying(255),
    revoked boolean,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    parent character varying(255),
    session_id uuid
);


--
-- Name: TABLE refresh_tokens; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON TABLE auth.refresh_tokens IS 'Auth: Store of tokens used to refresh JWT tokens once they expire.';


--
-- Name: refresh_tokens_id_seq; Type: SEQUENCE; Schema: auth; Owner: -
--

CREATE SEQUENCE auth.refresh_tokens_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: refresh_tokens_id_seq; Type: SEQUENCE OWNED BY; Schema: auth; Owner: -
--

ALTER SEQUENCE auth.refresh_tokens_id_seq OWNED BY auth.refresh_tokens.id;


--
-- Name: saml_providers; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.saml_providers (
    id uuid NOT NULL,
    sso_provider_id uuid NOT NULL,
    entity_id text NOT NULL,
    metadata_xml text NOT NULL,
    metadata_url text,
    attribute_mapping jsonb,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    name_id_format text,
    dedicated_scope boolean,
    CONSTRAINT "entity_id not empty" CHECK ((char_length(entity_id) > 0)),
    CONSTRAINT "metadata_url not empty" CHECK (((metadata_url = NULL::text) OR (char_length(metadata_url) > 0))),
    CONSTRAINT "metadata_xml not empty" CHECK ((char_length(metadata_xml) > 0))
);


--
-- Name: TABLE saml_providers; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON TABLE auth.saml_providers IS 'Auth: Manages SAML Identity Provider connections.';


--
-- Name: saml_relay_states; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.saml_relay_states (
    id uuid NOT NULL,
    sso_provider_id uuid NOT NULL,
    request_id text NOT NULL,
    for_email text,
    redirect_to text,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    flow_state_id uuid,
    CONSTRAINT "request_id not empty" CHECK ((char_length(request_id) > 0))
);


--
-- Name: TABLE saml_relay_states; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON TABLE auth.saml_relay_states IS 'Auth: Contains SAML Relay State information for each Service Provider initiated login.';


--
-- Name: schema_migrations; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.schema_migrations (
    version character varying(255) NOT NULL
);


--
-- Name: TABLE schema_migrations; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON TABLE auth.schema_migrations IS 'Auth: Manages updates to the auth system.';


--
-- Name: scim_tokens; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.scim_tokens (
    id uuid NOT NULL,
    sso_provider_id uuid NOT NULL,
    token_hash text NOT NULL,
    prefix text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone,
    revoked_at timestamp with time zone,
    last_used_at timestamp with time zone,
    CONSTRAINT scim_tokens_expires_at_future CHECK (((expires_at IS NULL) OR (expires_at > created_at))),
    CONSTRAINT scim_tokens_revoked_after_created CHECK (((revoked_at IS NULL) OR (revoked_at >= created_at))),
    CONSTRAINT scim_tokens_token_hash_check CHECK ((token_hash ~ '^[0-9a-f]{64}$'::text))
);


--
-- Name: scim_users; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.scim_users (
    id uuid NOT NULL,
    sso_provider_id uuid NOT NULL,
    user_id uuid,
    resource jsonb NOT NULL,
    user_name text GENERATED ALWAYS AS (lower((resource ->> 'userName'::text))) STORED NOT NULL,
    external_id text GENERATED ALWAYS AS ((resource ->> 'externalId'::text)) STORED,
    active boolean GENERATED ALWAYS AS (COALESCE(((resource ->> 'active'::text))::boolean, true)) STORED NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: sessions; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.sessions (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    factor_id uuid,
    aal auth.aal_level,
    not_after timestamp with time zone,
    refreshed_at timestamp without time zone,
    user_agent text,
    ip inet,
    tag text,
    oauth_client_id uuid,
    refresh_token_hmac_key text,
    refresh_token_counter bigint,
    scopes text,
    CONSTRAINT sessions_scopes_length CHECK ((char_length(scopes) <= 4096))
);


--
-- Name: TABLE sessions; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON TABLE auth.sessions IS 'Auth: Stores session data associated to a user.';


--
-- Name: COLUMN sessions.not_after; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON COLUMN auth.sessions.not_after IS 'Auth: Not after is a nullable column that contains a timestamp after which the session should be regarded as expired.';


--
-- Name: COLUMN sessions.refresh_token_hmac_key; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON COLUMN auth.sessions.refresh_token_hmac_key IS 'Holds a HMAC-SHA256 key used to sign refresh tokens for this session.';


--
-- Name: COLUMN sessions.refresh_token_counter; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON COLUMN auth.sessions.refresh_token_counter IS 'Holds the ID (counter) of the last issued refresh token.';


--
-- Name: sso_domains; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.sso_domains (
    id uuid NOT NULL,
    sso_provider_id uuid NOT NULL,
    domain text NOT NULL,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    CONSTRAINT "domain not empty" CHECK ((char_length(domain) > 0))
);


--
-- Name: TABLE sso_domains; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON TABLE auth.sso_domains IS 'Auth: Manages SSO email address domain mapping to an SSO Identity Provider.';


--
-- Name: sso_providers; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.sso_providers (
    id uuid NOT NULL,
    resource_id text,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    disabled boolean,
    CONSTRAINT "resource_id not empty" CHECK (((resource_id = NULL::text) OR (char_length(resource_id) > 0)))
);


--
-- Name: TABLE sso_providers; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON TABLE auth.sso_providers IS 'Auth: Manages SSO identity provider information; see saml_providers for SAML.';


--
-- Name: COLUMN sso_providers.resource_id; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON COLUMN auth.sso_providers.resource_id IS 'Auth: Uniquely identifies a SSO provider according to a user-chosen resource ID (case insensitive), useful in infrastructure as code.';


--
-- Name: users; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.users (
    instance_id uuid,
    id uuid NOT NULL,
    aud character varying(255),
    role character varying(255),
    email character varying(255),
    encrypted_password character varying(255),
    email_confirmed_at timestamp with time zone,
    invited_at timestamp with time zone,
    confirmation_token character varying(255),
    confirmation_sent_at timestamp with time zone,
    recovery_token character varying(255),
    recovery_sent_at timestamp with time zone,
    email_change_token_new character varying(255),
    email_change character varying(255),
    email_change_sent_at timestamp with time zone,
    last_sign_in_at timestamp with time zone,
    raw_app_meta_data jsonb,
    raw_user_meta_data jsonb,
    is_super_admin boolean,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    phone text DEFAULT NULL::character varying,
    phone_confirmed_at timestamp with time zone,
    phone_change text DEFAULT ''::character varying,
    phone_change_token character varying(255) DEFAULT ''::character varying,
    phone_change_sent_at timestamp with time zone,
    confirmed_at timestamp with time zone GENERATED ALWAYS AS (LEAST(email_confirmed_at, phone_confirmed_at)) STORED,
    email_change_token_current character varying(255) DEFAULT ''::character varying,
    email_change_confirm_status smallint DEFAULT 0,
    banned_until timestamp with time zone,
    reauthentication_token character varying(255) DEFAULT ''::character varying,
    reauthentication_sent_at timestamp with time zone,
    is_sso_user boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    is_anonymous boolean DEFAULT false NOT NULL,
    CONSTRAINT users_email_change_confirm_status_check CHECK (((email_change_confirm_status >= 0) AND (email_change_confirm_status <= 2)))
);


--
-- Name: TABLE users; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON TABLE auth.users IS 'Auth: Stores user login data within a secure schema.';


--
-- Name: COLUMN users.is_sso_user; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON COLUMN auth.users.is_sso_user IS 'Auth: Set this column to true when the account comes from SSO. These accounts can have duplicate emails.';


--
-- Name: webauthn_challenges; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.webauthn_challenges (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    challenge_type text NOT NULL,
    session_data jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT webauthn_challenges_challenge_type_check CHECK ((challenge_type = ANY (ARRAY['signup'::text, 'registration'::text, 'authentication'::text])))
);


--
-- Name: webauthn_credentials; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.webauthn_credentials (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    credential_id bytea NOT NULL,
    public_key bytea NOT NULL,
    attestation_type text DEFAULT ''::text NOT NULL,
    aaguid uuid,
    sign_count bigint DEFAULT 0 NOT NULL,
    transports jsonb DEFAULT '[]'::jsonb NOT NULL,
    backup_eligible boolean DEFAULT false NOT NULL,
    backed_up boolean DEFAULT false NOT NULL,
    friendly_name text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    last_used_at timestamp with time zone
);


--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    actor_id uuid,
    action text NOT NULL,
    entity_type text NOT NULL,
    entity_id uuid,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: cash_closures; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cash_closures (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    period_start timestamp with time zone NOT NULL,
    period_end timestamp with time zone DEFAULT now() NOT NULL,
    expected_summary jsonb DEFAULT '{}'::jsonb NOT NULL,
    counted_summary jsonb DEFAULT '{}'::jsonb NOT NULL,
    diff_summary jsonb DEFAULT '{}'::jsonb NOT NULL,
    total_expected_usd numeric(14,2) DEFAULT 0 NOT NULL,
    total_counted_usd numeric(14,2) DEFAULT 0 NOT NULL,
    total_diff_usd numeric(14,2) DEFAULT 0 NOT NULL,
    notes text,
    closed_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid,
    closing_rate_bcv_usd numeric(18,6),
    CONSTRAINT cash_closures_check CHECK ((period_end >= period_start)),
    CONSTRAINT cash_closures_closing_rate_bcv_usd_positive CHECK (((closing_rate_bcv_usd IS NULL) OR (closing_rate_bcv_usd > (0)::numeric)))
);


--
-- Name: cash_register_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cash_register_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    opened_by uuid NOT NULL,
    opened_at timestamp with time zone DEFAULT now() NOT NULL,
    opening_cash_usd numeric(14,2) DEFAULT 0 NOT NULL,
    opening_cash_bs numeric(14,2) DEFAULT 0 NOT NULL,
    status text DEFAULT 'open'::text NOT NULL,
    closed_by uuid,
    closed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    opening_rate_bcv_usd numeric(18,6) NOT NULL,
    CONSTRAINT cash_register_sessions_close_consistency CHECK ((((status = 'open'::text) AND (closed_at IS NULL)) OR ((status = 'closed'::text) AND (closed_at IS NOT NULL)))),
    CONSTRAINT cash_register_sessions_opening_cash_bs_check CHECK ((opening_cash_bs >= (0)::numeric)),
    CONSTRAINT cash_register_sessions_opening_cash_usd_check CHECK ((opening_cash_usd >= (0)::numeric)),
    CONSTRAINT cash_register_sessions_opening_rate_check CHECK ((opening_rate_bcv_usd > (0)::numeric)),
    CONSTRAINT cash_register_sessions_status_check CHECK ((status = ANY (ARRAY['open'::text, 'closed'::text])))
);


--
-- Name: exchange_rates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.exchange_rates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    currency_code text NOT NULL,
    rate_value numeric(18,6) NOT NULL,
    source_note text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT exchange_rates_currency_code_check CHECK ((currency_code = ANY (ARRAY['bcv_usd'::text, 'euro'::text, 'usdt'::text]))),
    CONSTRAINT exchange_rates_rate_value_check CHECK ((rate_value > (0)::numeric)),
    CONSTRAINT exchange_rates_rate_value_finite_check CHECK (((rate_value)::text <> ALL (ARRAY['NaN'::text, 'Infinity'::text, '-Infinity'::text])))
);


--
-- Name: current_exchange_rates; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.current_exchange_rates WITH (security_invoker='true') AS
 SELECT DISTINCT ON (tenant_id, currency_code) id,
    tenant_id,
    currency_code,
    rate_value,
    source_note,
    created_by,
    created_at
   FROM public.exchange_rates er
  ORDER BY tenant_id, currency_code, created_at DESC, id DESC;


--
-- Name: delivery_note_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.delivery_note_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    delivery_note_id uuid NOT NULL,
    product_id uuid NOT NULL,
    qty numeric(14,4) NOT NULL,
    unit_price_usd numeric(14,4) NOT NULL,
    line_total_usd numeric(14,2) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    product_name_snapshot text NOT NULL,
    unit_snapshot text NOT NULL,
    CONSTRAINT delivery_note_items_line_total_usd_check CHECK ((line_total_usd >= (0)::numeric)),
    CONSTRAINT delivery_note_items_product_name_snapshot_check CHECK ((btrim(product_name_snapshot) <> ''::text)),
    CONSTRAINT delivery_note_items_qty_check CHECK ((qty > (0)::numeric)),
    CONSTRAINT delivery_note_items_unit_price_usd_check CHECK ((unit_price_usd >= (0)::numeric)),
    CONSTRAINT delivery_note_items_unit_snapshot_check CHECK ((btrim(unit_snapshot) <> ''::text))
);


--
-- Name: delivery_notes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.delivery_notes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    correlative_number bigint NOT NULL,
    customer_id uuid,
    status text DEFAULT 'completed'::text NOT NULL,
    iva_rate numeric(5,2) DEFAULT 0.00 NOT NULL,
    subtotal_usd numeric(14,2) DEFAULT 0 NOT NULL,
    iva_usd numeric(14,2) DEFAULT 0 NOT NULL,
    total_usd numeric(14,2) DEFAULT 0 NOT NULL,
    paid_usd numeric(14,2) DEFAULT 0 NOT NULL,
    credit_added_usd numeric(14,2) DEFAULT 0 NOT NULL,
    overpayment_added_usd numeric(14,2) DEFAULT 0 NOT NULL,
    rate_bcv_usd numeric(18,6),
    rate_euro numeric(18,6),
    rate_usdt numeric(18,6),
    notes text,
    void_reason text,
    voided_by uuid,
    voided_at timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    change_usd numeric DEFAULT 0 NOT NULL,
    change_amount_original numeric DEFAULT 0 NOT NULL,
    change_currency text,
    change_exchange_rate_used numeric,
    session_id uuid,
    CONSTRAINT delivery_notes_change_consistency_check CHECK (((change_usd >= (0)::numeric) AND (change_amount_original >= (0)::numeric) AND (((change_usd = (0)::numeric) AND (change_amount_original = (0)::numeric) AND (change_currency IS NULL) AND (change_exchange_rate_used IS NULL)) OR ((change_usd > (0)::numeric) AND (change_amount_original > (0)::numeric) AND (change_currency = ANY (ARRAY['USD'::text, 'BS'::text])) AND (change_exchange_rate_used > (0)::numeric))))),
    CONSTRAINT delivery_notes_credit_added_usd_check CHECK ((credit_added_usd >= (0)::numeric)),
    CONSTRAINT delivery_notes_iva_rate_check CHECK (((iva_rate >= (0)::numeric) AND (iva_rate <= (100)::numeric))),
    CONSTRAINT delivery_notes_iva_usd_check CHECK ((iva_usd >= (0)::numeric)),
    CONSTRAINT delivery_notes_overpayment_added_usd_check CHECK ((overpayment_added_usd >= (0)::numeric)),
    CONSTRAINT delivery_notes_paid_usd_check CHECK ((paid_usd >= (0)::numeric)),
    CONSTRAINT delivery_notes_status_check CHECK ((status = ANY (ARRAY['completed'::text, 'voided'::text]))),
    CONSTRAINT delivery_notes_subtotal_usd_check CHECK ((subtotal_usd >= (0)::numeric)),
    CONSTRAINT delivery_notes_total_usd_check CHECK ((total_usd >= (0)::numeric))
);


--
-- Name: COLUMN delivery_notes.change_usd; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.delivery_notes.change_usd IS 'Equivalente en USD del cambio entregado al cliente.';


--
-- Name: COLUMN delivery_notes.change_amount_original; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.delivery_notes.change_amount_original IS 'Cantidad física de cambio entregada en su moneda original.';


--
-- Name: COLUMN delivery_notes.change_currency; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.delivery_notes.change_currency IS 'Moneda en la que se entregó el cambio: USD o BS.';


--
-- Name: COLUMN delivery_notes.change_exchange_rate_used; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.delivery_notes.change_exchange_rate_used IS 'Tasa utilizada para calcular el cambio en su moneda original.';


--
-- Name: customer_product_purchase_summary; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.customer_product_purchase_summary WITH (security_invoker='true') AS
 SELECT dn.customer_id,
    dn.tenant_id,
    dni.product_id,
    dni.product_name_snapshot AS product_name,
    dni.unit_snapshot AS unit,
    count(DISTINCT dn.id) AS purchase_count,
    sum(dni.qty) AS total_quantity,
    (sum(dni.line_total_usd))::numeric(14,2) AS total_spent_usd,
    min(dn.created_at) AS first_purchase_at,
    max(dn.created_at) AS last_purchase_at
   FROM (public.delivery_notes dn
     JOIN public.delivery_note_items dni ON (((dni.delivery_note_id = dn.id) AND (dni.tenant_id = dn.tenant_id))))
  WHERE ((dn.customer_id IS NOT NULL) AND (dn.status = 'completed'::text))
  GROUP BY dn.customer_id, dn.tenant_id, dni.product_id, dni.product_name_snapshot, dni.unit_snapshot;


--
-- Name: customers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    name text NOT NULL,
    document_id text,
    phone text,
    email text,
    address text,
    credit_limit_usd numeric(14,2) DEFAULT 0 NOT NULL,
    credit_balance_usd numeric(14,2) DEFAULT 0 NOT NULL,
    overpayment_balance_usd numeric(14,2) DEFAULT 0 NOT NULL,
    notes text,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT customers_credit_balance_usd_check CHECK ((credit_balance_usd >= (0)::numeric)),
    CONSTRAINT customers_credit_limit_usd_check CHECK ((credit_limit_usd >= (0)::numeric)),
    CONSTRAINT customers_name_not_blank_check CHECK ((btrim(name) <> ''::text)),
    CONSTRAINT customers_overpayment_balance_usd_check CHECK ((overpayment_balance_usd >= (0)::numeric))
);


--
-- Name: delivery_note_refunds; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.delivery_note_refunds (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    delivery_note_id uuid NOT NULL,
    method text NOT NULL,
    currency text NOT NULL,
    amount_original numeric(14,2) NOT NULL,
    exchange_rate_used numeric(18,6) NOT NULL,
    amount_usd_equivalent numeric(14,2) NOT NULL,
    reason text NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid,
    CONSTRAINT delivery_note_refunds_amount_original_check CHECK ((amount_original > (0)::numeric)),
    CONSTRAINT delivery_note_refunds_amount_usd_equivalent_check CHECK ((amount_usd_equivalent > (0)::numeric)),
    CONSTRAINT delivery_note_refunds_currency_check CHECK ((currency = ANY (ARRAY['USD'::text, 'BS'::text, 'USDT'::text]))),
    CONSTRAINT delivery_note_refunds_exchange_rate_used_check CHECK ((exchange_rate_used > (0)::numeric)),
    CONSTRAINT delivery_note_refunds_method_check CHECK ((method = ANY (ARRAY['cash_usd'::text, 'cash_bs'::text, 'pago_movil'::text, 'transfer_bs'::text, 'usdt'::text]))),
    CONSTRAINT delivery_note_refunds_method_currency_check CHECK ((((method = 'cash_usd'::text) AND (currency = 'USD'::text)) OR ((method = 'cash_bs'::text) AND (currency = 'BS'::text)) OR ((method = 'pago_movil'::text) AND (currency = 'BS'::text)) OR ((method = 'transfer_bs'::text) AND (currency = 'BS'::text)) OR ((method = 'usdt'::text) AND (currency = 'USDT'::text)))),
    CONSTRAINT delivery_note_refunds_reason_check CHECK ((char_length(TRIM(BOTH FROM reason)) >= 3))
);


--
-- Name: customer_purchase_history; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.customer_purchase_history WITH (security_invoker='true') AS
 SELECT c.id AS customer_id,
    c.tenant_id,
    c.name AS customer_name,
    dn.id AS delivery_note_id,
    dn.correlative_number,
    dn.status,
    dn.created_at,
    dn.subtotal_usd,
    dn.iva_rate,
    dn.iva_usd,
    dn.total_usd,
    dn.paid_usd,
    dn.change_usd,
    dn.notes,
    dn.void_reason,
    dn.voided_at,
    COALESCE(i.item_count, (0)::bigint) AS item_count,
    COALESCE(i.items, '[]'::jsonb) AS items,
    (COALESCE(r.total_refunded_usd, (0)::numeric))::numeric(14,2) AS total_refunded_usd,
    COALESCE(r.refunds, '[]'::jsonb) AS refunds
   FROM (((public.customers c
     JOIN public.delivery_notes dn ON (((dn.customer_id = c.id) AND (dn.tenant_id = c.tenant_id))))
     LEFT JOIN LATERAL ( SELECT count(*) AS item_count,
            jsonb_agg(jsonb_build_object('product_id', dni.product_id, 'product_name', dni.product_name_snapshot, 'unit', dni.unit_snapshot, 'quantity', dni.qty, 'unit_price_usd', dni.unit_price_usd, 'line_total_usd', dni.line_total_usd) ORDER BY dni.id) AS items
           FROM public.delivery_note_items dni
          WHERE ((dni.delivery_note_id = dn.id) AND (dni.tenant_id = dn.tenant_id))) i ON (true))
     LEFT JOIN LATERAL ( SELECT sum(rf.amount_usd_equivalent) AS total_refunded_usd,
            jsonb_agg(jsonb_build_object('refund_id', rf.id, 'method', rf.method, 'currency', rf.currency, 'amount_original', rf.amount_original, 'amount_usd_equivalent', rf.amount_usd_equivalent, 'reason', rf.reason, 'created_at', rf.created_at) ORDER BY rf.created_at) AS refunds
           FROM public.delivery_note_refunds rf
          WHERE ((rf.delivery_note_id = dn.id) AND (rf.tenant_id = dn.tenant_id))) r ON (true));


--
-- Name: customer_purchase_summary; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.customer_purchase_summary WITH (security_invoker='true') AS
 SELECT c.id AS customer_id,
    c.tenant_id,
    c.name AS customer_name,
    c.document_id,
    c.is_active,
    c.created_at AS customer_since,
    COALESCE(s.completed_purchases, (0)::bigint) AS completed_purchases,
    COALESCE(s.voided_purchases, (0)::bigint) AS voided_purchases,
    (COALESCE(s.total_spent_usd, (0)::numeric))::numeric(14,2) AS total_spent_usd,
    (COALESCE(s.voided_sales_total_usd, (0)::numeric))::numeric(14,2) AS voided_sales_total_usd,
    (COALESCE(r.total_refunded_usd, (0)::numeric))::numeric(14,2) AS total_refunded_usd,
    (COALESCE(s.average_ticket_usd, (0)::numeric))::numeric(14,2) AS average_ticket_usd,
    s.first_purchase_at,
    s.last_purchase_at
   FROM ((public.customers c
     LEFT JOIN LATERAL ( SELECT count(*) FILTER (WHERE (dn.status = 'completed'::text)) AS completed_purchases,
            count(*) FILTER (WHERE (dn.status = 'voided'::text)) AS voided_purchases,
            sum(dn.total_usd) FILTER (WHERE (dn.status = 'completed'::text)) AS total_spent_usd,
            sum(dn.total_usd) FILTER (WHERE (dn.status = 'voided'::text)) AS voided_sales_total_usd,
            avg(dn.total_usd) FILTER (WHERE (dn.status = 'completed'::text)) AS average_ticket_usd,
            min(dn.created_at) FILTER (WHERE (dn.status = 'completed'::text)) AS first_purchase_at,
            max(dn.created_at) FILTER (WHERE (dn.status = 'completed'::text)) AS last_purchase_at
           FROM public.delivery_notes dn
          WHERE ((dn.customer_id = c.id) AND (dn.tenant_id = c.tenant_id))) s ON (true))
     LEFT JOIN LATERAL ( SELECT sum(rf.amount_usd_equivalent) AS total_refunded_usd
           FROM (public.delivery_note_refunds rf
             JOIN public.delivery_notes dn ON (((dn.id = rf.delivery_note_id) AND (dn.tenant_id = rf.tenant_id))))
          WHERE ((dn.customer_id = c.id) AND (dn.tenant_id = c.tenant_id))) r ON (true));


--
-- Name: inventory_movements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_movements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    product_id uuid NOT NULL,
    supplier_id uuid,
    movement_type text NOT NULL,
    qty_delta numeric(14,4) NOT NULL,
    stock_before numeric(14,4) NOT NULL,
    stock_after numeric(14,4) NOT NULL,
    unit_cost_usd numeric(14,4),
    reference_type text,
    reference_id uuid,
    notes text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT inventory_movements_movement_type_check CHECK ((movement_type = ANY (ARRAY['purchase_in'::text, 'sale_out'::text, 'sale_void_in'::text, 'internal_use'::text, 'waste'::text, 'adjustment'::text]))),
    CONSTRAINT inventory_movements_qty_delta_check CHECK ((qty_delta <> (0)::numeric)),
    CONSTRAINT inventory_movements_stock_after_nonnegative_check CHECK ((stock_after >= (0)::numeric)),
    CONSTRAINT inventory_movements_stock_before_nonnegative_check CHECK ((stock_before >= (0)::numeric)),
    CONSTRAINT inventory_movements_stock_consistency_check CHECK (((stock_before + qty_delta) = stock_after)),
    CONSTRAINT inventory_movements_unit_cost_nonnegative_check CHECK (((unit_cost_usd IS NULL) OR (unit_cost_usd >= (0)::numeric)))
);


--
-- Name: payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    delivery_note_id uuid,
    customer_id uuid,
    payment_kind text DEFAULT 'sale_payment'::text NOT NULL,
    method text NOT NULL,
    currency text NOT NULL,
    amount_original numeric(14,4) NOT NULL,
    exchange_rate_used numeric(18,6) DEFAULT 1 NOT NULL,
    amount_usd_equivalent numeric(14,2) NOT NULL,
    reference_code text,
    is_voided boolean DEFAULT false NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid,
    CONSTRAINT payments_amount_original_check CHECK ((amount_original > (0)::numeric)),
    CONSTRAINT payments_amount_usd_equivalent_check CHECK ((amount_usd_equivalent > (0)::numeric)),
    CONSTRAINT payments_currency_check CHECK ((currency = ANY (ARRAY['USD'::text, 'BS'::text, 'USDT'::text]))),
    CONSTRAINT payments_exchange_rate_used_check CHECK ((exchange_rate_used > (0)::numeric)),
    CONSTRAINT payments_method_check CHECK ((method = ANY (ARRAY['cash_usd'::text, 'cash_bs'::text, 'pago_movil'::text, 'transfer_bs'::text, 'usdt'::text, 'customer_credit'::text]))),
    CONSTRAINT payments_payment_kind_check CHECK ((payment_kind = ANY (ARRAY['sale_payment'::text, 'customer_credit_payment'::text])))
);


--
-- Name: plan_billing_options; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.plan_billing_options (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    plan_id uuid NOT NULL,
    billing_period text NOT NULL,
    duration_months smallint NOT NULL,
    price_amount numeric(18,2) NOT NULL,
    currency_code text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT plan_billing_currency_check CHECK (((currency_code = upper(btrim(currency_code))) AND (currency_code ~ '^[A-Z0-9]{3,10}$'::text))),
    CONSTRAINT plan_billing_duration_check CHECK ((((billing_period = 'monthly'::text) AND (duration_months = 1)) OR ((billing_period = 'quarterly'::text) AND (duration_months = 3)) OR ((billing_period = 'semiannual'::text) AND (duration_months = 6)) OR ((billing_period = 'annual'::text) AND (duration_months = 12)))),
    CONSTRAINT plan_billing_period_check CHECK ((billing_period = ANY (ARRAY['monthly'::text, 'quarterly'::text, 'semiannual'::text, 'annual'::text]))),
    CONSTRAINT plan_billing_price_check CHECK (((price_amount >= (0)::numeric) AND ((price_amount)::text <> ALL (ARRAY['NaN'::text, 'Infinity'::text, '-Infinity'::text]))))
);


--
-- Name: plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.plans (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    description text,
    max_users integer NOT NULL,
    features jsonb DEFAULT '{}'::jsonb NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT plans_code_check CHECK (((code = lower(btrim(code))) AND (code ~ '^[a-z0-9][a-z0-9_-]*$'::text))),
    CONSTRAINT plans_features_check CHECK ((jsonb_typeof(features) = 'object'::text)),
    CONSTRAINT plans_max_users_check CHECK ((max_users > 0)),
    CONSTRAINT plans_name_check CHECK ((length(btrim(name)) > 0))
);


--
-- Name: platform_admins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.platform_admins (
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: platform_audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.platform_audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    admin_user_id uuid,
    tenant_id uuid,
    action text NOT NULL,
    entity_type text NOT NULL,
    entity_id uuid,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT platform_audit_action_check CHECK ((length(btrim(action)) > 0)),
    CONSTRAINT platform_audit_entity_check CHECK ((length(btrim(entity_type)) > 0)),
    CONSTRAINT platform_audit_metadata_check CHECK ((jsonb_typeof(metadata) = 'object'::text))
);


--
-- Name: products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    sku text,
    name text NOT NULL,
    unit text DEFAULT 'und'::text NOT NULL,
    cost_usd numeric(14,4) DEFAULT 0 NOT NULL,
    price_usd numeric(14,4) DEFAULT 0 NOT NULL,
    stock_qty numeric(14,4) DEFAULT 0 NOT NULL,
    min_stock_alert numeric(14,4) DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    quantity_decimals smallint DEFAULT 0 NOT NULL,
    CONSTRAINT products_cost_usd_check CHECK ((cost_usd >= (0)::numeric)),
    CONSTRAINT products_min_stock_alert_check CHECK ((min_stock_alert >= (0)::numeric)),
    CONSTRAINT products_min_stock_precision_check CHECK ((min_stock_alert = round(min_stock_alert, (quantity_decimals)::integer))),
    CONSTRAINT products_name_not_blank_check CHECK ((btrim(name) <> ''::text)),
    CONSTRAINT products_price_usd_check CHECK ((price_usd >= (0)::numeric)),
    CONSTRAINT products_quantity_decimals_check CHECK (((quantity_decimals >= 0) AND (quantity_decimals <= 4))),
    CONSTRAINT products_stock_precision_check CHECK ((stock_qty = round(stock_qty, (quantity_decimals)::integer))),
    CONSTRAINT products_stock_qty_nonnegative_check CHECK ((stock_qty >= (0)::numeric)),
    CONSTRAINT products_unit_not_blank_check CHECK ((btrim(unit) <> ''::text))
);


--
-- Name: product_stock_alerts; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.product_stock_alerts WITH (security_invoker='true') AS
 SELECT id AS product_id,
    tenant_id,
    sku,
    name,
    unit,
    stock_qty,
    min_stock_alert,
    quantity_decimals,
    round(GREATEST((min_stock_alert - stock_qty), (0)::numeric), (quantity_decimals)::integer) AS missing_quantity,
    updated_at
   FROM public.products p
  WHERE ((is_active = true) AND (min_stock_alert > (0)::numeric) AND (stock_qty <= min_stock_alert));


--
-- Name: profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    full_name text,
    email text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: suppliers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.suppliers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    name text NOT NULL,
    rif_or_id text,
    phone text,
    notes text,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT suppliers_name_not_blank_check CHECK ((btrim(name) <> ''::text))
);


--
-- Name: tenant_memberships; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tenant_memberships (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role text DEFAULT 'cajero'::text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT tenant_memberships_role_check CHECK ((role = ANY (ARRAY['owner'::text, 'admin'::text, 'cajero'::text, 'almacen'::text])))
);


--
-- Name: tenant_sequences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tenant_sequences (
    tenant_id uuid NOT NULL,
    last_delivery_note_number bigint DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: tenant_subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tenant_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    plan_id uuid NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    is_current boolean DEFAULT true NOT NULL,
    starts_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone,
    plan_code_snapshot text NOT NULL,
    plan_name_snapshot text NOT NULL,
    price_amount_snapshot numeric(18,2) NOT NULL,
    currency_code_snapshot text NOT NULL,
    billing_period_snapshot text NOT NULL,
    max_users_snapshot integer NOT NULL,
    features_snapshot jsonb NOT NULL,
    assigned_by uuid,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    billing_option_id uuid NOT NULL,
    billing_duration_months_snapshot smallint NOT NULL,
    CONSTRAINT tenant_subscription_billing_period_check CHECK ((((billing_period_snapshot = 'monthly'::text) AND (billing_duration_months_snapshot = 1)) OR ((billing_period_snapshot = 'quarterly'::text) AND (billing_duration_months_snapshot = 3)) OR ((billing_period_snapshot = 'semiannual'::text) AND (billing_duration_months_snapshot = 6)) OR ((billing_period_snapshot = 'annual'::text) AND (billing_duration_months_snapshot = 12)))),
    CONSTRAINT tenant_subscriptions_currency_check CHECK (((currency_code_snapshot = upper(btrim(currency_code_snapshot))) AND (currency_code_snapshot ~ '^[A-Z0-9]{3,10}$'::text))),
    CONSTRAINT tenant_subscriptions_dates_check CHECK (((expires_at IS NULL) OR (expires_at > starts_at))),
    CONSTRAINT tenant_subscriptions_features_check CHECK ((jsonb_typeof(features_snapshot) = 'object'::text)),
    CONSTRAINT tenant_subscriptions_max_users_check CHECK ((max_users_snapshot > 0)),
    CONSTRAINT tenant_subscriptions_period_check CHECK ((length(btrim(billing_period_snapshot)) > 0)),
    CONSTRAINT tenant_subscriptions_plan_code_check CHECK ((length(btrim(plan_code_snapshot)) > 0)),
    CONSTRAINT tenant_subscriptions_plan_name_check CHECK ((length(btrim(plan_name_snapshot)) > 0)),
    CONSTRAINT tenant_subscriptions_price_check CHECK (((price_amount_snapshot >= (0)::numeric) AND ((price_amount_snapshot)::text <> ALL (ARRAY['NaN'::text, 'Infinity'::text, '-Infinity'::text])))),
    CONSTRAINT tenant_subscriptions_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'suspended'::text, 'expired'::text, 'cancelled'::text])))
);


--
-- Name: tenants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tenants (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    rif text,
    default_iva numeric(5,2) DEFAULT 0.00 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT tenants_default_iva_check CHECK (((default_iva >= (0)::numeric) AND (default_iva <= (100)::numeric)))
);


--
-- Name: v_latest_exchange_rates; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_latest_exchange_rates WITH (security_invoker='true') AS
 SELECT DISTINCT ON (tenant_id, currency_code) id,
    tenant_id,
    currency_code,
    rate_value,
    source_note,
    created_by,
    created_at
   FROM public.exchange_rates
  ORDER BY tenant_id, currency_code, created_at DESC;


--
-- Name: messages; Type: TABLE; Schema: realtime; Owner: -
--

CREATE TABLE realtime.messages (
    topic text NOT NULL,
    extension text NOT NULL,
    payload jsonb,
    event text,
    private boolean DEFAULT false,
    updated_at timestamp without time zone DEFAULT timezone('utc'::text, clock_timestamp()) NOT NULL,
    inserted_at timestamp without time zone DEFAULT timezone('utc'::text, clock_timestamp()) NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    binary_payload bytea,
    skip_broadcast boolean DEFAULT false NOT NULL,
    expires_at timestamp without time zone
)
PARTITION BY RANGE (inserted_at);


--
-- Name: schema_migrations; Type: TABLE; Schema: realtime; Owner: -
--

CREATE TABLE realtime.schema_migrations (
    version bigint NOT NULL,
    inserted_at timestamp(0) without time zone DEFAULT now()
);


--
-- Name: subscription; Type: TABLE; Schema: realtime; Owner: -
--

CREATE TABLE realtime.subscription (
    id bigint NOT NULL,
    subscription_id uuid NOT NULL,
    entity regclass NOT NULL,
    filters realtime.user_defined_filter[] DEFAULT '{}'::realtime.user_defined_filter[] NOT NULL,
    claims jsonb NOT NULL,
    claims_role regrole GENERATED ALWAYS AS (realtime.to_regrole((claims ->> 'role'::text))) STORED NOT NULL,
    created_at timestamp without time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    action_filter text DEFAULT '*'::text,
    selected_columns text[],
    CONSTRAINT subscription_action_filter_check CHECK ((action_filter = ANY (ARRAY['*'::text, 'INSERT'::text, 'UPDATE'::text, 'DELETE'::text])))
);


--
-- Name: subscription_id_seq; Type: SEQUENCE; Schema: realtime; Owner: -
--

ALTER TABLE realtime.subscription ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME realtime.subscription_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: bucket_lifecycle_states; Type: TABLE; Schema: storage; Owner: -
--

CREATE TABLE storage.bucket_lifecycle_states (
    bucket_id text NOT NULL,
    generation uuid,
    next_run_at timestamp with time zone,
    claim_id uuid,
    claim_until timestamp with time zone,
    continuation jsonb,
    last_started_at timestamp with time zone,
    last_completed_at timestamp with time zone,
    last_success_at timestamp with time zone,
    last_result jsonb,
    failure_count integer DEFAULT 0 NOT NULL,
    last_error jsonb,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT bucket_lifecycle_continuation_object_check CHECK (((continuation IS NULL) OR (jsonb_typeof(continuation) = 'object'::text))),
    CONSTRAINT bucket_lifecycle_failure_count_check CHECK ((failure_count >= 0)),
    CONSTRAINT bucket_lifecycle_last_result_object_check CHECK (((last_result IS NULL) OR (jsonb_typeof(last_result) = 'object'::text))),
    CONSTRAINT bucket_lifecycle_recovery_due_check CHECK (((next_run_at IS NOT NULL) OR (NOT jsonb_path_exists(COALESCE(continuation, '{}'::jsonb), '$."batch"."inFlight"'::jsonpath))))
);


--
-- Name: buckets; Type: TABLE; Schema: storage; Owner: -
--

CREATE TABLE storage.buckets (
    id text NOT NULL,
    name text NOT NULL,
    owner uuid,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    public boolean DEFAULT false,
    avif_autodetection boolean DEFAULT false,
    file_size_limit bigint,
    allowed_mime_types text[],
    owner_id text,
    type storage.buckettype DEFAULT 'STANDARD'::storage.buckettype NOT NULL,
    versioning_status text DEFAULT 'DISABLED'::text NOT NULL,
    lifecycle_configuration jsonb,
    lifecycle_configuration_generation uuid,
    CONSTRAINT buckets_lifecycle_configuration_pair_check CHECK (((lifecycle_configuration IS NULL) = (lifecycle_configuration_generation IS NULL))),
    CONSTRAINT buckets_lifecycle_configuration_shape_check CHECK (((lifecycle_configuration IS NULL) OR ((jsonb_typeof(lifecycle_configuration) = 'object'::text) AND (lifecycle_configuration ? 'rules'::text) AND
CASE
    WHEN (jsonb_typeof((lifecycle_configuration -> 'rules'::text)) = 'array'::text) THEN ((jsonb_array_length((lifecycle_configuration -> 'rules'::text)) >= 1) AND (jsonb_array_length((lifecycle_configuration -> 'rules'::text)) <= 1000))
    ELSE false
END))),
    CONSTRAINT buckets_lifecycle_configuration_standard_only_check CHECK (((type = 'STANDARD'::storage.buckettype) OR ((lifecycle_configuration IS NULL) AND (lifecycle_configuration_generation IS NULL)))),
    CONSTRAINT buckets_versioning_standard_only_check CHECK (((type = 'STANDARD'::storage.buckettype) OR (versioning_status = 'DISABLED'::text))),
    CONSTRAINT buckets_versioning_status_check CHECK ((versioning_status = ANY (ARRAY['DISABLED'::text, 'ENABLED'::text, 'SUSPENDED'::text])))
);


--
-- Name: COLUMN buckets.owner; Type: COMMENT; Schema: storage; Owner: -
--

COMMENT ON COLUMN storage.buckets.owner IS 'Field is deprecated, use owner_id instead';


--
-- Name: buckets_analytics; Type: TABLE; Schema: storage; Owner: -
--

CREATE TABLE storage.buckets_analytics (
    name text NOT NULL,
    type storage.buckettype DEFAULT 'ANALYTICS'::storage.buckettype NOT NULL,
    format text DEFAULT 'ICEBERG'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: buckets_vectors; Type: TABLE; Schema: storage; Owner: -
--

CREATE TABLE storage.buckets_vectors (
    id text NOT NULL,
    type storage.buckettype DEFAULT 'VECTOR'::storage.buckettype NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: lifecycle_abandoned_artifacts; Type: TABLE; Schema: storage; Owner: -
--

CREATE TABLE storage.lifecycle_abandoned_artifacts (
    bucket_id text NOT NULL,
    key text NOT NULL,
    name text NOT NULL,
    version text,
    attempted_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: migrations; Type: TABLE; Schema: storage; Owner: -
--

CREATE TABLE storage.migrations (
    id integer NOT NULL,
    name character varying(100) NOT NULL,
    hash character varying(40) NOT NULL,
    executed_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: objects; Type: TABLE; Schema: storage; Owner: -
--

CREATE TABLE storage.objects (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    bucket_id text,
    name text,
    owner uuid,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    last_accessed_at timestamp with time zone DEFAULT now(),
    metadata jsonb,
    path_tokens text[] GENERATED ALWAYS AS (string_to_array(name, '/'::text)) STORED,
    version text,
    owner_id text,
    user_metadata jsonb,
    archived_at timestamp with time zone,
    is_delete_marker boolean DEFAULT false NOT NULL,
    is_versioned boolean DEFAULT false NOT NULL
);


--
-- Name: COLUMN objects.owner; Type: COMMENT; Schema: storage; Owner: -
--

COMMENT ON COLUMN storage.objects.owner IS 'Field is deprecated, use owner_id instead';


--
-- Name: s3_multipart_uploads; Type: TABLE; Schema: storage; Owner: -
--

CREATE TABLE storage.s3_multipart_uploads (
    id text NOT NULL,
    in_progress_size bigint DEFAULT 0 NOT NULL,
    upload_signature text NOT NULL,
    bucket_id text NOT NULL,
    key text NOT NULL COLLATE pg_catalog."C",
    version text NOT NULL,
    owner_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    user_metadata jsonb,
    metadata jsonb
);


--
-- Name: s3_multipart_uploads_parts; Type: TABLE; Schema: storage; Owner: -
--

CREATE TABLE storage.s3_multipart_uploads_parts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    upload_id text NOT NULL,
    size bigint DEFAULT 0 NOT NULL,
    part_number integer NOT NULL,
    bucket_id text NOT NULL,
    key text NOT NULL COLLATE pg_catalog."C",
    etag text NOT NULL,
    owner_id text,
    version text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: vector_indexes; Type: TABLE; Schema: storage; Owner: -
--

CREATE TABLE storage.vector_indexes (
    id text DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL COLLATE pg_catalog."C",
    bucket_id text NOT NULL,
    data_type text NOT NULL,
    dimension integer NOT NULL,
    distance_metric text NOT NULL,
    metadata_configuration jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: refresh_tokens id; Type: DEFAULT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.refresh_tokens ALTER COLUMN id SET DEFAULT nextval('auth.refresh_tokens_id_seq'::regclass);


--
-- Name: mfa_amr_claims amr_id_pk; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.mfa_amr_claims
    ADD CONSTRAINT amr_id_pk PRIMARY KEY (id);


--
-- Name: audit_log_entries audit_log_entries_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.audit_log_entries
    ADD CONSTRAINT audit_log_entries_pkey PRIMARY KEY (id);


--
-- Name: custom_oauth_providers custom_oauth_providers_identifier_key; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.custom_oauth_providers
    ADD CONSTRAINT custom_oauth_providers_identifier_key UNIQUE (identifier);


--
-- Name: custom_oauth_providers custom_oauth_providers_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.custom_oauth_providers
    ADD CONSTRAINT custom_oauth_providers_pkey PRIMARY KEY (id);


--
-- Name: flow_state flow_state_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.flow_state
    ADD CONSTRAINT flow_state_pkey PRIMARY KEY (id);


--
-- Name: identities identities_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.identities
    ADD CONSTRAINT identities_pkey PRIMARY KEY (id);


--
-- Name: identities identities_provider_id_provider_unique; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.identities
    ADD CONSTRAINT identities_provider_id_provider_unique UNIQUE (provider_id, provider);


--
-- Name: instances instances_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.instances
    ADD CONSTRAINT instances_pkey PRIMARY KEY (id);


--
-- Name: mfa_amr_claims mfa_amr_claims_session_id_authentication_method_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.mfa_amr_claims
    ADD CONSTRAINT mfa_amr_claims_session_id_authentication_method_pkey UNIQUE (session_id, authentication_method);


--
-- Name: mfa_challenges mfa_challenges_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.mfa_challenges
    ADD CONSTRAINT mfa_challenges_pkey PRIMARY KEY (id);


--
-- Name: mfa_factors mfa_factors_last_challenged_at_key; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.mfa_factors
    ADD CONSTRAINT mfa_factors_last_challenged_at_key UNIQUE (last_challenged_at);


--
-- Name: mfa_factors mfa_factors_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.mfa_factors
    ADD CONSTRAINT mfa_factors_pkey PRIMARY KEY (id);


--
-- Name: mfa_recovery_code_sets mfa_recovery_code_sets_mfa_factor_id_key; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.mfa_recovery_code_sets
    ADD CONSTRAINT mfa_recovery_code_sets_mfa_factor_id_key UNIQUE (mfa_factor_id);


--
-- Name: mfa_recovery_code_sets mfa_recovery_code_sets_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.mfa_recovery_code_sets
    ADD CONSTRAINT mfa_recovery_code_sets_pkey PRIMARY KEY (id);


--
-- Name: mfa_recovery_code_sets mfa_recovery_code_sets_user_id_key; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.mfa_recovery_code_sets
    ADD CONSTRAINT mfa_recovery_code_sets_user_id_key UNIQUE (user_id);


--
-- Name: mfa_recovery_codes mfa_recovery_codes_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.mfa_recovery_codes
    ADD CONSTRAINT mfa_recovery_codes_pkey PRIMARY KEY (id);


--
-- Name: oauth_authorizations oauth_authorizations_authorization_code_key; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.oauth_authorizations
    ADD CONSTRAINT oauth_authorizations_authorization_code_key UNIQUE (authorization_code);


--
-- Name: oauth_authorizations oauth_authorizations_authorization_id_key; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.oauth_authorizations
    ADD CONSTRAINT oauth_authorizations_authorization_id_key UNIQUE (authorization_id);


--
-- Name: oauth_authorizations oauth_authorizations_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.oauth_authorizations
    ADD CONSTRAINT oauth_authorizations_pkey PRIMARY KEY (id);


--
-- Name: oauth_client_states oauth_client_states_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.oauth_client_states
    ADD CONSTRAINT oauth_client_states_pkey PRIMARY KEY (id);


--
-- Name: oauth_clients oauth_clients_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.oauth_clients
    ADD CONSTRAINT oauth_clients_pkey PRIMARY KEY (id);


--
-- Name: oauth_consents oauth_consents_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.oauth_consents
    ADD CONSTRAINT oauth_consents_pkey PRIMARY KEY (id);


--
-- Name: oauth_consents oauth_consents_user_client_unique; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.oauth_consents
    ADD CONSTRAINT oauth_consents_user_client_unique UNIQUE (user_id, client_id);


--
-- Name: one_time_tokens one_time_tokens_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.one_time_tokens
    ADD CONSTRAINT one_time_tokens_pkey PRIMARY KEY (id);


--
-- Name: refresh_tokens refresh_tokens_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.refresh_tokens
    ADD CONSTRAINT refresh_tokens_pkey PRIMARY KEY (id);


--
-- Name: refresh_tokens refresh_tokens_token_unique; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.refresh_tokens
    ADD CONSTRAINT refresh_tokens_token_unique UNIQUE (token);


--
-- Name: saml_providers saml_providers_entity_id_key; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.saml_providers
    ADD CONSTRAINT saml_providers_entity_id_key UNIQUE (entity_id);


--
-- Name: saml_providers saml_providers_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.saml_providers
    ADD CONSTRAINT saml_providers_pkey PRIMARY KEY (id);


--
-- Name: saml_relay_states saml_relay_states_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.saml_relay_states
    ADD CONSTRAINT saml_relay_states_pkey PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: scim_tokens scim_tokens_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.scim_tokens
    ADD CONSTRAINT scim_tokens_pkey PRIMARY KEY (id);


--
-- Name: scim_users scim_users_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.scim_users
    ADD CONSTRAINT scim_users_pkey PRIMARY KEY (id);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);


--
-- Name: sso_domains sso_domains_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.sso_domains
    ADD CONSTRAINT sso_domains_pkey PRIMARY KEY (id);


--
-- Name: sso_providers sso_providers_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.sso_providers
    ADD CONSTRAINT sso_providers_pkey PRIMARY KEY (id);


--
-- Name: users users_phone_key; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.users
    ADD CONSTRAINT users_phone_key UNIQUE (phone);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: webauthn_challenges webauthn_challenges_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.webauthn_challenges
    ADD CONSTRAINT webauthn_challenges_pkey PRIMARY KEY (id);


--
-- Name: webauthn_credentials webauthn_credentials_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.webauthn_credentials
    ADD CONSTRAINT webauthn_credentials_pkey PRIMARY KEY (id);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: cash_closures cash_closures_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_closures
    ADD CONSTRAINT cash_closures_pkey PRIMARY KEY (id);


--
-- Name: cash_register_sessions cash_register_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_register_sessions
    ADD CONSTRAINT cash_register_sessions_pkey PRIMARY KEY (id);


--
-- Name: cash_register_sessions cash_register_sessions_tenant_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_register_sessions
    ADD CONSTRAINT cash_register_sessions_tenant_id_id_key UNIQUE (tenant_id, id);


--
-- Name: customers customers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (id);


--
-- Name: customers customers_tenant_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_tenant_id_id_key UNIQUE (tenant_id, id);


--
-- Name: delivery_note_items delivery_note_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_note_items
    ADD CONSTRAINT delivery_note_items_pkey PRIMARY KEY (id);


--
-- Name: delivery_note_refunds delivery_note_refunds_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_note_refunds
    ADD CONSTRAINT delivery_note_refunds_pkey PRIMARY KEY (id);


--
-- Name: delivery_notes delivery_notes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_notes
    ADD CONSTRAINT delivery_notes_pkey PRIMARY KEY (id);


--
-- Name: delivery_notes delivery_notes_tenant_id_correlative_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_notes
    ADD CONSTRAINT delivery_notes_tenant_id_correlative_number_key UNIQUE (tenant_id, correlative_number);


--
-- Name: delivery_notes delivery_notes_tenant_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_notes
    ADD CONSTRAINT delivery_notes_tenant_id_id_key UNIQUE (tenant_id, id);


--
-- Name: exchange_rates exchange_rates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.exchange_rates
    ADD CONSTRAINT exchange_rates_pkey PRIMARY KEY (id);


--
-- Name: inventory_movements inventory_movements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_pkey PRIMARY KEY (id);


--
-- Name: payments payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);


--
-- Name: plan_billing_options plan_billing_options_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_billing_options
    ADD CONSTRAINT plan_billing_options_pkey PRIMARY KEY (id);


--
-- Name: plan_billing_options plan_billing_plan_period_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_billing_options
    ADD CONSTRAINT plan_billing_plan_period_unique UNIQUE (plan_id, billing_period);


--
-- Name: plans plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plans
    ADD CONSTRAINT plans_pkey PRIMARY KEY (id);


--
-- Name: platform_admins platform_admins_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_admins
    ADD CONSTRAINT platform_admins_pkey PRIMARY KEY (user_id);


--
-- Name: platform_audit_logs platform_audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_audit_logs
    ADD CONSTRAINT platform_audit_logs_pkey PRIMARY KEY (id);


--
-- Name: products products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);


--
-- Name: products products_tenant_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_tenant_id_id_key UNIQUE (tenant_id, id);


--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);


--
-- Name: suppliers suppliers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT suppliers_pkey PRIMARY KEY (id);


--
-- Name: suppliers suppliers_tenant_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT suppliers_tenant_id_id_key UNIQUE (tenant_id, id);


--
-- Name: tenant_memberships tenant_memberships_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_memberships
    ADD CONSTRAINT tenant_memberships_pkey PRIMARY KEY (id);


--
-- Name: tenant_memberships tenant_memberships_tenant_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_memberships
    ADD CONSTRAINT tenant_memberships_tenant_id_user_id_key UNIQUE (tenant_id, user_id);


--
-- Name: tenant_sequences tenant_sequences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_sequences
    ADD CONSTRAINT tenant_sequences_pkey PRIMARY KEY (tenant_id);


--
-- Name: tenant_subscriptions tenant_subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_subscriptions
    ADD CONSTRAINT tenant_subscriptions_pkey PRIMARY KEY (id);


--
-- Name: tenants tenants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenants
    ADD CONSTRAINT tenants_pkey PRIMARY KEY (id);


--
-- Name: messages messages_payload_exclusive; Type: CHECK CONSTRAINT; Schema: realtime; Owner: -
--

ALTER TABLE realtime.messages
    ADD CONSTRAINT messages_payload_exclusive CHECK (((payload IS NULL) OR (binary_payload IS NULL))) NOT VALID;


--
-- Name: messages messages_pkey; Type: CONSTRAINT; Schema: realtime; Owner: -
--

ALTER TABLE ONLY realtime.messages
    ADD CONSTRAINT messages_pkey PRIMARY KEY (id, inserted_at);


--
-- Name: subscription pk_subscription; Type: CONSTRAINT; Schema: realtime; Owner: -
--

ALTER TABLE ONLY realtime.subscription
    ADD CONSTRAINT pk_subscription PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: realtime; Owner: -
--

ALTER TABLE ONLY realtime.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: bucket_lifecycle_states bucket_lifecycle_states_pkey; Type: CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.bucket_lifecycle_states
    ADD CONSTRAINT bucket_lifecycle_states_pkey PRIMARY KEY (bucket_id);


--
-- Name: buckets_analytics buckets_analytics_pkey; Type: CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.buckets_analytics
    ADD CONSTRAINT buckets_analytics_pkey PRIMARY KEY (id);


--
-- Name: buckets buckets_pkey; Type: CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.buckets
    ADD CONSTRAINT buckets_pkey PRIMARY KEY (id);


--
-- Name: buckets_vectors buckets_vectors_pkey; Type: CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.buckets_vectors
    ADD CONSTRAINT buckets_vectors_pkey PRIMARY KEY (id);


--
-- Name: lifecycle_abandoned_artifacts lifecycle_abandoned_artifacts_pkey; Type: CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.lifecycle_abandoned_artifacts
    ADD CONSTRAINT lifecycle_abandoned_artifacts_pkey PRIMARY KEY (bucket_id, key);


--
-- Name: migrations migrations_name_key; Type: CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.migrations
    ADD CONSTRAINT migrations_name_key UNIQUE (name);


--
-- Name: migrations migrations_pkey; Type: CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.migrations
    ADD CONSTRAINT migrations_pkey PRIMARY KEY (id);


--
-- Name: objects objects_pkey; Type: CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.objects
    ADD CONSTRAINT objects_pkey PRIMARY KEY (id);


--
-- Name: s3_multipart_uploads_parts s3_multipart_uploads_parts_pkey; Type: CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.s3_multipart_uploads_parts
    ADD CONSTRAINT s3_multipart_uploads_parts_pkey PRIMARY KEY (id);


--
-- Name: s3_multipart_uploads s3_multipart_uploads_pkey; Type: CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.s3_multipart_uploads
    ADD CONSTRAINT s3_multipart_uploads_pkey PRIMARY KEY (id);


--
-- Name: vector_indexes vector_indexes_pkey; Type: CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.vector_indexes
    ADD CONSTRAINT vector_indexes_pkey PRIMARY KEY (id);


--
-- Name: audit_logs_instance_id_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX audit_logs_instance_id_idx ON auth.audit_log_entries USING btree (instance_id);


--
-- Name: confirmation_token_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE UNIQUE INDEX confirmation_token_idx ON auth.users USING btree (confirmation_token) WHERE ((confirmation_token)::text !~ '^[0-9 ]*$'::text);


--
-- Name: custom_oauth_providers_created_at_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX custom_oauth_providers_created_at_idx ON auth.custom_oauth_providers USING btree (created_at);


--
-- Name: custom_oauth_providers_enabled_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX custom_oauth_providers_enabled_idx ON auth.custom_oauth_providers USING btree (enabled);


--
-- Name: custom_oauth_providers_identifier_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX custom_oauth_providers_identifier_idx ON auth.custom_oauth_providers USING btree (identifier);


--
-- Name: custom_oauth_providers_provider_type_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX custom_oauth_providers_provider_type_idx ON auth.custom_oauth_providers USING btree (provider_type);


--
-- Name: email_change_token_current_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE UNIQUE INDEX email_change_token_current_idx ON auth.users USING btree (email_change_token_current) WHERE ((email_change_token_current)::text !~ '^[0-9 ]*$'::text);


--
-- Name: email_change_token_new_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE UNIQUE INDEX email_change_token_new_idx ON auth.users USING btree (email_change_token_new) WHERE ((email_change_token_new)::text !~ '^[0-9 ]*$'::text);


--
-- Name: factor_id_created_at_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX factor_id_created_at_idx ON auth.mfa_factors USING btree (user_id, created_at);


--
-- Name: flow_state_created_at_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX flow_state_created_at_idx ON auth.flow_state USING btree (created_at DESC);


--
-- Name: identities_email_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX identities_email_idx ON auth.identities USING btree (email text_pattern_ops);


--
-- Name: INDEX identities_email_idx; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON INDEX auth.identities_email_idx IS 'Auth: Ensures indexed queries on the email column';


--
-- Name: identities_user_id_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX identities_user_id_idx ON auth.identities USING btree (user_id);


--
-- Name: idx_auth_code; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX idx_auth_code ON auth.flow_state USING btree (auth_code);


--
-- Name: idx_oauth_client_states_created_at; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX idx_oauth_client_states_created_at ON auth.oauth_client_states USING btree (created_at);


--
-- Name: idx_user_id_auth_method; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX idx_user_id_auth_method ON auth.flow_state USING btree (user_id, authentication_method);


--
-- Name: idx_users_created_at_desc; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX idx_users_created_at_desc ON auth.users USING btree (created_at DESC);


--
-- Name: idx_users_email; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX idx_users_email ON auth.users USING btree (email);


--
-- Name: idx_users_last_sign_in_at_desc; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX idx_users_last_sign_in_at_desc ON auth.users USING btree (last_sign_in_at DESC);


--
-- Name: idx_users_name; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX idx_users_name ON auth.users USING btree (((raw_user_meta_data ->> 'name'::text))) WHERE ((raw_user_meta_data ->> 'name'::text) IS NOT NULL);


--
-- Name: mfa_challenge_created_at_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX mfa_challenge_created_at_idx ON auth.mfa_challenges USING btree (created_at DESC);


--
-- Name: mfa_factors_user_friendly_name_unique; Type: INDEX; Schema: auth; Owner: -
--

CREATE UNIQUE INDEX mfa_factors_user_friendly_name_unique ON auth.mfa_factors USING btree (friendly_name, user_id) WHERE (TRIM(BOTH FROM friendly_name) <> ''::text);


--
-- Name: mfa_factors_user_id_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX mfa_factors_user_id_idx ON auth.mfa_factors USING btree (user_id);


--
-- Name: mfa_recovery_codes_set_id_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX mfa_recovery_codes_set_id_idx ON auth.mfa_recovery_codes USING btree (mfa_recovery_code_set_id);


--
-- Name: oauth_auth_pending_exp_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX oauth_auth_pending_exp_idx ON auth.oauth_authorizations USING btree (expires_at) WHERE (status = 'pending'::auth.oauth_authorization_status);


--
-- Name: oauth_clients_deleted_at_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX oauth_clients_deleted_at_idx ON auth.oauth_clients USING btree (deleted_at);


--
-- Name: oauth_consents_active_client_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX oauth_consents_active_client_idx ON auth.oauth_consents USING btree (client_id) WHERE (revoked_at IS NULL);


--
-- Name: oauth_consents_active_user_client_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX oauth_consents_active_user_client_idx ON auth.oauth_consents USING btree (user_id, client_id) WHERE (revoked_at IS NULL);


--
-- Name: oauth_consents_user_order_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX oauth_consents_user_order_idx ON auth.oauth_consents USING btree (user_id, granted_at DESC);


--
-- Name: one_time_tokens_link_token_hash_hash_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX one_time_tokens_link_token_hash_hash_idx ON auth.one_time_tokens USING hash (link_token_hash);


--
-- Name: one_time_tokens_relates_to_hash_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX one_time_tokens_relates_to_hash_idx ON auth.one_time_tokens USING hash (relates_to);


--
-- Name: one_time_tokens_token_hash_hash_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX one_time_tokens_token_hash_hash_idx ON auth.one_time_tokens USING hash (token_hash);


--
-- Name: one_time_tokens_user_id_token_type_key; Type: INDEX; Schema: auth; Owner: -
--

CREATE UNIQUE INDEX one_time_tokens_user_id_token_type_key ON auth.one_time_tokens USING btree (user_id, token_type);


--
-- Name: reauthentication_token_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE UNIQUE INDEX reauthentication_token_idx ON auth.users USING btree (reauthentication_token) WHERE ((reauthentication_token)::text !~ '^[0-9 ]*$'::text);


--
-- Name: recovery_token_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE UNIQUE INDEX recovery_token_idx ON auth.users USING btree (recovery_token) WHERE ((recovery_token)::text !~ '^[0-9 ]*$'::text);


--
-- Name: refresh_tokens_instance_id_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX refresh_tokens_instance_id_idx ON auth.refresh_tokens USING btree (instance_id);


--
-- Name: refresh_tokens_instance_id_user_id_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX refresh_tokens_instance_id_user_id_idx ON auth.refresh_tokens USING btree (instance_id, user_id);


--
-- Name: refresh_tokens_parent_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX refresh_tokens_parent_idx ON auth.refresh_tokens USING btree (parent);


--
-- Name: refresh_tokens_session_id_revoked_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX refresh_tokens_session_id_revoked_idx ON auth.refresh_tokens USING btree (session_id, revoked);


--
-- Name: refresh_tokens_updated_at_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX refresh_tokens_updated_at_idx ON auth.refresh_tokens USING btree (updated_at DESC);


--
-- Name: saml_providers_sso_provider_id_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX saml_providers_sso_provider_id_idx ON auth.saml_providers USING btree (sso_provider_id);


--
-- Name: saml_relay_states_created_at_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX saml_relay_states_created_at_idx ON auth.saml_relay_states USING btree (created_at DESC);


--
-- Name: saml_relay_states_for_email_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX saml_relay_states_for_email_idx ON auth.saml_relay_states USING btree (for_email);


--
-- Name: saml_relay_states_sso_provider_id_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX saml_relay_states_sso_provider_id_idx ON auth.saml_relay_states USING btree (sso_provider_id);


--
-- Name: scim_tokens_expires_at_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX scim_tokens_expires_at_idx ON auth.scim_tokens USING btree (expires_at);


--
-- Name: scim_tokens_revoked_at_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX scim_tokens_revoked_at_idx ON auth.scim_tokens USING btree (revoked_at);


--
-- Name: scim_tokens_sso_provider_id_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX scim_tokens_sso_provider_id_idx ON auth.scim_tokens USING btree (sso_provider_id);


--
-- Name: scim_tokens_token_hash_key; Type: INDEX; Schema: auth; Owner: -
--

CREATE UNIQUE INDEX scim_tokens_token_hash_key ON auth.scim_tokens USING btree (token_hash);


--
-- Name: scim_users_created_at_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX scim_users_created_at_idx ON auth.scim_users USING btree (sso_provider_id, created_at, id) WHERE (deleted_at IS NULL);


--
-- Name: scim_users_deleted_at_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX scim_users_deleted_at_idx ON auth.scim_users USING btree (deleted_at);


--
-- Name: scim_users_external_id_key; Type: INDEX; Schema: auth; Owner: -
--

CREATE UNIQUE INDEX scim_users_external_id_key ON auth.scim_users USING btree (sso_provider_id, external_id) WHERE ((external_id IS NOT NULL) AND (deleted_at IS NULL));


--
-- Name: scim_users_id_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX scim_users_id_idx ON auth.scim_users USING btree (sso_provider_id, id) WHERE (deleted_at IS NULL);


--
-- Name: scim_users_sso_provider_id_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX scim_users_sso_provider_id_idx ON auth.scim_users USING btree (sso_provider_id);


--
-- Name: scim_users_updated_at_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX scim_users_updated_at_idx ON auth.scim_users USING btree (sso_provider_id, updated_at, id) WHERE (deleted_at IS NULL);


--
-- Name: scim_users_user_id_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX scim_users_user_id_idx ON auth.scim_users USING btree (user_id);


--
-- Name: scim_users_user_name_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX scim_users_user_name_idx ON auth.scim_users USING btree (sso_provider_id, user_name COLLATE "C", id) WHERE (deleted_at IS NULL);


--
-- Name: scim_users_user_name_key; Type: INDEX; Schema: auth; Owner: -
--

CREATE UNIQUE INDEX scim_users_user_name_key ON auth.scim_users USING btree (sso_provider_id, user_name) WHERE (deleted_at IS NULL);


--
-- Name: sessions_not_after_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX sessions_not_after_idx ON auth.sessions USING btree (not_after DESC);


--
-- Name: sessions_oauth_client_id_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX sessions_oauth_client_id_idx ON auth.sessions USING btree (oauth_client_id);


--
-- Name: sessions_user_id_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX sessions_user_id_idx ON auth.sessions USING btree (user_id);


--
-- Name: sso_domains_domain_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE UNIQUE INDEX sso_domains_domain_idx ON auth.sso_domains USING btree (lower(domain));


--
-- Name: sso_domains_sso_provider_id_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX sso_domains_sso_provider_id_idx ON auth.sso_domains USING btree (sso_provider_id);


--
-- Name: sso_providers_resource_id_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE UNIQUE INDEX sso_providers_resource_id_idx ON auth.sso_providers USING btree (lower(resource_id));


--
-- Name: sso_providers_resource_id_pattern_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX sso_providers_resource_id_pattern_idx ON auth.sso_providers USING btree (resource_id text_pattern_ops);


--
-- Name: unique_phone_factor_per_user; Type: INDEX; Schema: auth; Owner: -
--

CREATE UNIQUE INDEX unique_phone_factor_per_user ON auth.mfa_factors USING btree (user_id, phone);


--
-- Name: user_id_created_at_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX user_id_created_at_idx ON auth.sessions USING btree (user_id, created_at);


--
-- Name: users_email_partial_key; Type: INDEX; Schema: auth; Owner: -
--

CREATE UNIQUE INDEX users_email_partial_key ON auth.users USING btree (email) WHERE (is_sso_user = false);


--
-- Name: INDEX users_email_partial_key; Type: COMMENT; Schema: auth; Owner: -
--

COMMENT ON INDEX auth.users_email_partial_key IS 'Auth: A partial unique index that applies only when is_sso_user is false';


--
-- Name: users_instance_id_email_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX users_instance_id_email_idx ON auth.users USING btree (instance_id, lower((email)::text));


--
-- Name: users_instance_id_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX users_instance_id_idx ON auth.users USING btree (instance_id);


--
-- Name: users_is_anonymous_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX users_is_anonymous_idx ON auth.users USING btree (is_anonymous);


--
-- Name: webauthn_challenges_expires_at_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX webauthn_challenges_expires_at_idx ON auth.webauthn_challenges USING btree (expires_at);


--
-- Name: webauthn_challenges_user_id_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX webauthn_challenges_user_id_idx ON auth.webauthn_challenges USING btree (user_id);


--
-- Name: webauthn_credentials_credential_id_key; Type: INDEX; Schema: auth; Owner: -
--

CREATE UNIQUE INDEX webauthn_credentials_credential_id_key ON auth.webauthn_credentials USING btree (credential_id);


--
-- Name: webauthn_credentials_user_id_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX webauthn_credentials_user_id_idx ON auth.webauthn_credentials USING btree (user_id);


--
-- Name: idx_audit_logs_tenant_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_logs_tenant_created ON public.audit_logs USING btree (tenant_id, created_at DESC);


--
-- Name: idx_cash_closures_one_per_session; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_cash_closures_one_per_session ON public.cash_closures USING btree (session_id) WHERE (session_id IS NOT NULL);


--
-- Name: idx_cash_closures_tenant_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cash_closures_tenant_created ON public.cash_closures USING btree (tenant_id, created_at DESC);


--
-- Name: idx_cash_closures_tenant_session_fk; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cash_closures_tenant_session_fk ON public.cash_closures USING btree (tenant_id, session_id) WHERE (session_id IS NOT NULL);


--
-- Name: idx_cash_register_sessions_one_open_per_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_cash_register_sessions_one_open_per_tenant ON public.cash_register_sessions USING btree (tenant_id) WHERE (status = 'open'::text);


--
-- Name: idx_cash_register_sessions_tenant_history; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cash_register_sessions_tenant_history ON public.cash_register_sessions USING btree (tenant_id, opened_at DESC);


--
-- Name: idx_customers_tenant_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customers_tenant_active ON public.customers USING btree (tenant_id, is_active);


--
-- Name: idx_delivery_note_items_note; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_delivery_note_items_note ON public.delivery_note_items USING btree (delivery_note_id);


--
-- Name: idx_delivery_note_items_tenant_note_fk; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_delivery_note_items_tenant_note_fk ON public.delivery_note_items USING btree (tenant_id, delivery_note_id);


--
-- Name: idx_delivery_note_items_tenant_product_fk; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_delivery_note_items_tenant_product_fk ON public.delivery_note_items USING btree (tenant_id, product_id);


--
-- Name: idx_delivery_note_refunds_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_delivery_note_refunds_created_at ON public.delivery_note_refunds USING btree (tenant_id, created_at);


--
-- Name: idx_delivery_note_refunds_note; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_delivery_note_refunds_note ON public.delivery_note_refunds USING btree (tenant_id, delivery_note_id);


--
-- Name: idx_delivery_note_refunds_session; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_delivery_note_refunds_session ON public.delivery_note_refunds USING btree (tenant_id, session_id);


--
-- Name: idx_delivery_note_refunds_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_delivery_note_refunds_tenant ON public.delivery_note_refunds USING btree (tenant_id);


--
-- Name: idx_delivery_notes_customer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_delivery_notes_customer ON public.delivery_notes USING btree (customer_id, created_at DESC);


--
-- Name: idx_delivery_notes_session; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_delivery_notes_session ON public.delivery_notes USING btree (tenant_id, session_id);


--
-- Name: idx_delivery_notes_tenant_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_delivery_notes_tenant_created ON public.delivery_notes USING btree (tenant_id, created_at DESC);


--
-- Name: idx_delivery_notes_tenant_customer_fk; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_delivery_notes_tenant_customer_fk ON public.delivery_notes USING btree (tenant_id, customer_id) WHERE (customer_id IS NOT NULL);


--
-- Name: idx_exchange_rates_tenant_currency_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_exchange_rates_tenant_currency_date ON public.exchange_rates USING btree (tenant_id, currency_code, created_at DESC);


--
-- Name: idx_inventory_movements_product; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_movements_product ON public.inventory_movements USING btree (product_id, created_at DESC);


--
-- Name: idx_inventory_movements_tenant_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_movements_tenant_date ON public.inventory_movements USING btree (tenant_id, created_at DESC);


--
-- Name: idx_inventory_movements_tenant_product_fk; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_movements_tenant_product_fk ON public.inventory_movements USING btree (tenant_id, product_id);


--
-- Name: idx_inventory_movements_tenant_supplier_fk; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_movements_tenant_supplier_fk ON public.inventory_movements USING btree (tenant_id, supplier_id) WHERE (supplier_id IS NOT NULL);


--
-- Name: idx_memberships_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_memberships_tenant ON public.tenant_memberships USING btree (tenant_id);


--
-- Name: idx_memberships_user_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_memberships_user_active ON public.tenant_memberships USING btree (user_id, is_active);


--
-- Name: idx_payments_delivery_note; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_delivery_note ON public.payments USING btree (delivery_note_id);


--
-- Name: idx_payments_session; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_session ON public.payments USING btree (tenant_id, session_id);


--
-- Name: idx_payments_tenant_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_tenant_created ON public.payments USING btree (tenant_id, created_at DESC);


--
-- Name: idx_payments_tenant_customer_fk; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_tenant_customer_fk ON public.payments USING btree (tenant_id, customer_id) WHERE (customer_id IS NOT NULL);


--
-- Name: idx_payments_tenant_delivery_note_fk; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_tenant_delivery_note_fk ON public.payments USING btree (tenant_id, delivery_note_id) WHERE (delivery_note_id IS NOT NULL);


--
-- Name: idx_products_tenant_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_tenant_active ON public.products USING btree (tenant_id, is_active);


--
-- Name: idx_suppliers_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_suppliers_tenant ON public.suppliers USING btree (tenant_id, is_active);


--
-- Name: plan_billing_options_plan_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX plan_billing_options_plan_active_idx ON public.plan_billing_options USING btree (plan_id, is_active);


--
-- Name: plans_code_unique_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX plans_code_unique_idx ON public.plans USING btree (lower(code));


--
-- Name: platform_audit_admin_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX platform_audit_admin_created_idx ON public.platform_audit_logs USING btree (admin_user_id, created_at DESC);


--
-- Name: platform_audit_tenant_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX platform_audit_tenant_created_idx ON public.platform_audit_logs USING btree (tenant_id, created_at DESC);


--
-- Name: tenant_memberships_one_owner_per_tenant_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX tenant_memberships_one_owner_per_tenant_idx ON public.tenant_memberships USING btree (tenant_id) WHERE (role = 'owner'::text);


--
-- Name: tenant_subscriptions_one_current_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX tenant_subscriptions_one_current_idx ON public.tenant_subscriptions USING btree (tenant_id) WHERE (is_current = true);


--
-- Name: tenant_subscriptions_plan_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tenant_subscriptions_plan_idx ON public.tenant_subscriptions USING btree (plan_id);


--
-- Name: tenant_subscriptions_status_expiration_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tenant_subscriptions_status_expiration_idx ON public.tenant_subscriptions USING btree (status, expires_at);


--
-- Name: tenant_subscriptions_tenant_history_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tenant_subscriptions_tenant_history_idx ON public.tenant_subscriptions USING btree (tenant_id, created_at DESC);


--
-- Name: uq_customers_tenant_document; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_customers_tenant_document ON public.customers USING btree (tenant_id, lower(btrim(document_id))) WHERE ((document_id IS NOT NULL) AND (btrim(document_id) <> ''::text));


--
-- Name: uq_products_tenant_sku; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_products_tenant_sku ON public.products USING btree (tenant_id, sku) WHERE ((sku IS NOT NULL) AND (sku <> ''::text));


--
-- Name: uq_suppliers_tenant_document; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_suppliers_tenant_document ON public.suppliers USING btree (tenant_id, lower(btrim(rif_or_id))) WHERE ((rif_or_id IS NOT NULL) AND (btrim(rif_or_id) <> ''::text));


--
-- Name: ix_realtime_subscription_entity; Type: INDEX; Schema: realtime; Owner: -
--

CREATE INDEX ix_realtime_subscription_entity ON realtime.subscription USING btree (entity);


--
-- Name: messages_replay_index; Type: INDEX; Schema: realtime; Owner: -
--

CREATE INDEX messages_replay_index ON ONLY realtime.messages USING btree (topic, inserted_at DESC, COALESCE(expires_at, 'infinity'::timestamp without time zone)) WHERE ((extension = 'broadcast'::text) AND (private = true));


--
-- Name: subscription_subscription_id_entity_filters_hash_key; Type: INDEX; Schema: realtime; Owner: -
--

CREATE UNIQUE INDEX subscription_subscription_id_entity_filters_hash_key ON realtime.subscription USING btree (subscription_id, entity, realtime.filters_hash(filters), action_filter, COALESCE(selected_columns, '{}'::text[]));


--
-- Name: bname; Type: INDEX; Schema: storage; Owner: -
--

CREATE UNIQUE INDEX bname ON storage.buckets USING btree (name);


--
-- Name: bucket_lifecycle_states_due_idx; Type: INDEX; Schema: storage; Owner: -
--

CREATE INDEX bucket_lifecycle_states_due_idx ON storage.bucket_lifecycle_states USING btree (next_run_at, bucket_id) WHERE (next_run_at IS NOT NULL);


--
-- Name: buckets_analytics_unique_name_idx; Type: INDEX; Schema: storage; Owner: -
--

CREATE UNIQUE INDEX buckets_analytics_unique_name_idx ON storage.buckets_analytics USING btree (name) WHERE (deleted_at IS NULL);


--
-- Name: idx_multipart_uploads_list; Type: INDEX; Schema: storage; Owner: -
--

CREATE INDEX idx_multipart_uploads_list ON storage.s3_multipart_uploads USING btree (bucket_id, key, created_at);


--
-- Name: idx_multipart_uploads_parts_upload_part; Type: INDEX; Schema: storage; Owner: -
--

CREATE INDEX idx_multipart_uploads_parts_upload_part ON storage.s3_multipart_uploads_parts USING btree (upload_id, part_number);


--
-- Name: idx_objects_bucket_id_name; Type: INDEX; Schema: storage; Owner: -
--

CREATE INDEX idx_objects_bucket_id_name ON storage.objects USING btree (bucket_id, name COLLATE "C");


--
-- Name: idx_objects_bucket_id_name_lower; Type: INDEX; Schema: storage; Owner: -
--

CREATE INDEX idx_objects_bucket_id_name_lower ON storage.objects USING btree (bucket_id, lower(name) COLLATE "C");


--
-- Name: idx_objects_current_version; Type: INDEX; Schema: storage; Owner: -
--

CREATE UNIQUE INDEX idx_objects_current_version ON storage.objects USING btree (bucket_id, name COLLATE "C") WHERE (archived_at IS NULL);


--
-- Name: idx_objects_delete_markers; Type: INDEX; Schema: storage; Owner: -
--

CREATE INDEX idx_objects_delete_markers ON storage.objects USING btree (bucket_id, name COLLATE "C") WHERE is_delete_marker;


--
-- Name: idx_objects_null_version; Type: INDEX; Schema: storage; Owner: -
--

CREATE UNIQUE INDEX idx_objects_null_version ON storage.objects USING btree (bucket_id, name COLLATE "C") WHERE (NOT is_versioned);


--
-- Name: lifecycle_abandoned_artifacts_attempted_at_idx; Type: INDEX; Schema: storage; Owner: -
--

CREATE INDEX lifecycle_abandoned_artifacts_attempted_at_idx ON storage.lifecycle_abandoned_artifacts USING btree (attempted_at);


--
-- Name: name_prefix_search; Type: INDEX; Schema: storage; Owner: -
--

CREATE INDEX name_prefix_search ON storage.objects USING btree (name text_pattern_ops);


--
-- Name: objects_archived_due_idx; Type: INDEX; Schema: storage; Owner: -
--

CREATE INDEX objects_archived_due_idx ON storage.objects USING btree (bucket_id, archived_at, name COLLATE "C") INCLUDE (id, version, is_delete_marker) WHERE (archived_at IS NOT NULL);


--
-- Name: objects_archived_order_uq; Type: INDEX; Schema: storage; Owner: -
--

CREATE UNIQUE INDEX objects_archived_order_uq ON storage.objects USING btree (bucket_id, name COLLATE "C", archived_at) WHERE (archived_at IS NOT NULL);


--
-- Name: objects_bucket_id_name_version_key; Type: INDEX; Schema: storage; Owner: -
--

CREATE UNIQUE INDEX objects_bucket_id_name_version_key ON storage.objects USING btree (bucket_id, name COLLATE "C", version) NULLS NOT DISTINCT;


--
-- Name: vector_indexes_name_bucket_id_idx; Type: INDEX; Schema: storage; Owner: -
--

CREATE UNIQUE INDEX vector_indexes_name_bucket_id_idx ON storage.vector_indexes USING btree (name, bucket_id);


--
-- Name: users on_auth_user_created; Type: TRIGGER; Schema: auth; Owner: -
--

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();


--
-- Name: delivery_notes delivery_notes_assign_cash_session; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER delivery_notes_assign_cash_session BEFORE INSERT ON public.delivery_notes FOR EACH ROW EXECUTE FUNCTION public.assign_delivery_note_session();


--
-- Name: payments payments_assign_cash_session; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payments_assign_cash_session BEFORE INSERT ON public.payments FOR EACH ROW EXECUTE FUNCTION public.assign_open_cash_session();


--
-- Name: delivery_note_refunds refunds_assign_cash_session; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER refunds_assign_cash_session BEFORE INSERT ON public.delivery_note_refunds FOR EACH ROW EXECUTE FUNCTION public.assign_open_cash_session();


--
-- Name: delivery_note_items trg_delivery_note_item_quantity_precision; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_delivery_note_item_quantity_precision BEFORE INSERT OR UPDATE ON public.delivery_note_items FOR EACH ROW EXECUTE FUNCTION public.enforce_delivery_note_item_quantity_precision();


--
-- Name: delivery_note_items trg_delivery_note_item_snapshots; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_delivery_note_item_snapshots BEFORE INSERT OR UPDATE OF product_id, tenant_id ON public.delivery_note_items FOR EACH ROW EXECUTE FUNCTION public.set_delivery_note_item_snapshots();


--
-- Name: inventory_movements trg_inventory_movement_quantity_precision; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory_movement_quantity_precision BEFORE INSERT OR UPDATE ON public.inventory_movements FOR EACH ROW EXECUTE FUNCTION public.enforce_inventory_movement_quantity_precision();


--
-- Name: products trg_product_precision_history; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_product_precision_history BEFORE UPDATE OF quantity_decimals ON public.products FOR EACH ROW EXECUTE FUNCTION public.prevent_incompatible_product_precision_change();


--
-- Name: subscription tr_check_filters; Type: TRIGGER; Schema: realtime; Owner: -
--

CREATE TRIGGER tr_check_filters BEFORE INSERT OR UPDATE ON realtime.subscription FOR EACH ROW EXECUTE FUNCTION realtime.subscription_check_filters();


--
-- Name: buckets enforce_bucket_name_length_trigger; Type: TRIGGER; Schema: storage; Owner: -
--

CREATE TRIGGER enforce_bucket_name_length_trigger BEFORE INSERT OR UPDATE OF name ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.enforce_bucket_name_length();


--
-- Name: buckets enforce_versioning_status_transition; Type: TRIGGER; Schema: storage; Owner: -
--

CREATE TRIGGER enforce_versioning_status_transition BEFORE UPDATE OF versioning_status ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.enforce_versioning_status_transition();


--
-- Name: buckets protect_active_lifecycle_states; Type: TRIGGER; Schema: storage; Owner: -
--

CREATE TRIGGER protect_active_lifecycle_states BEFORE DELETE ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.protect_active_lifecycle_states();


--
-- Name: buckets protect_bucket_control_insert; Type: TRIGGER; Schema: storage; Owner: -
--

CREATE TRIGGER protect_bucket_control_insert BEFORE INSERT ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.protect_bucket_control_columns('service_role');


--
-- Name: buckets protect_bucket_control_update; Type: TRIGGER; Schema: storage; Owner: -
--

CREATE TRIGGER protect_bucket_control_update BEFORE UPDATE OF lifecycle_configuration, lifecycle_configuration_generation ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.protect_bucket_control_columns();


--
-- Name: buckets protect_bucket_control_update_role; Type: TRIGGER; Schema: storage; Owner: -
--

CREATE TRIGGER protect_bucket_control_update_role AFTER UPDATE OF lifecycle_configuration, lifecycle_configuration_generation ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.enforce_bucket_lifecycle_service_role('service_role');


--
-- Name: buckets protect_buckets_delete; Type: TRIGGER; Schema: storage; Owner: -
--

CREATE TRIGGER protect_buckets_delete BEFORE DELETE ON storage.buckets FOR EACH STATEMENT EXECUTE FUNCTION storage.protect_delete();


--
-- Name: objects protect_objects_delete; Type: TRIGGER; Schema: storage; Owner: -
--

CREATE TRIGGER protect_objects_delete BEFORE DELETE ON storage.objects FOR EACH STATEMENT EXECUTE FUNCTION storage.protect_delete();


--
-- Name: objects update_objects_updated_at; Type: TRIGGER; Schema: storage; Owner: -
--

CREATE TRIGGER update_objects_updated_at BEFORE UPDATE ON storage.objects FOR EACH ROW EXECUTE FUNCTION storage.update_updated_at_column();


--
-- Name: buckets wake_lifecycle_on_policy_write; Type: TRIGGER; Schema: storage; Owner: -
--

CREATE TRIGGER wake_lifecycle_on_policy_write AFTER INSERT OR UPDATE OF lifecycle_configuration_generation ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.wake_lifecycle_state();


--
-- Name: buckets wake_lifecycle_on_versioning_enable; Type: TRIGGER; Schema: storage; Owner: -
--

CREATE TRIGGER wake_lifecycle_on_versioning_enable AFTER UPDATE OF versioning_status ON storage.buckets FOR EACH ROW WHEN ((new.lifecycle_configuration IS NOT NULL)) EXECUTE FUNCTION storage.wake_lifecycle_state();


--
-- Name: identities identities_user_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.identities
    ADD CONSTRAINT identities_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: mfa_amr_claims mfa_amr_claims_session_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.mfa_amr_claims
    ADD CONSTRAINT mfa_amr_claims_session_id_fkey FOREIGN KEY (session_id) REFERENCES auth.sessions(id) ON DELETE CASCADE;


--
-- Name: mfa_challenges mfa_challenges_auth_factor_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.mfa_challenges
    ADD CONSTRAINT mfa_challenges_auth_factor_id_fkey FOREIGN KEY (factor_id) REFERENCES auth.mfa_factors(id) ON DELETE CASCADE;


--
-- Name: mfa_factors mfa_factors_user_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.mfa_factors
    ADD CONSTRAINT mfa_factors_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: mfa_recovery_code_sets mfa_recovery_code_sets_mfa_factor_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.mfa_recovery_code_sets
    ADD CONSTRAINT mfa_recovery_code_sets_mfa_factor_id_fkey FOREIGN KEY (mfa_factor_id) REFERENCES auth.mfa_factors(id) ON DELETE CASCADE;


--
-- Name: mfa_recovery_code_sets mfa_recovery_code_sets_user_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.mfa_recovery_code_sets
    ADD CONSTRAINT mfa_recovery_code_sets_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: mfa_recovery_codes mfa_recovery_codes_mfa_recovery_code_set_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.mfa_recovery_codes
    ADD CONSTRAINT mfa_recovery_codes_mfa_recovery_code_set_id_fkey FOREIGN KEY (mfa_recovery_code_set_id) REFERENCES auth.mfa_recovery_code_sets(id) ON DELETE CASCADE;


--
-- Name: oauth_authorizations oauth_authorizations_client_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.oauth_authorizations
    ADD CONSTRAINT oauth_authorizations_client_id_fkey FOREIGN KEY (client_id) REFERENCES auth.oauth_clients(id) ON DELETE CASCADE;


--
-- Name: oauth_authorizations oauth_authorizations_user_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.oauth_authorizations
    ADD CONSTRAINT oauth_authorizations_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: oauth_consents oauth_consents_client_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.oauth_consents
    ADD CONSTRAINT oauth_consents_client_id_fkey FOREIGN KEY (client_id) REFERENCES auth.oauth_clients(id) ON DELETE CASCADE;


--
-- Name: oauth_consents oauth_consents_user_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.oauth_consents
    ADD CONSTRAINT oauth_consents_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: one_time_tokens one_time_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.one_time_tokens
    ADD CONSTRAINT one_time_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: refresh_tokens refresh_tokens_session_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.refresh_tokens
    ADD CONSTRAINT refresh_tokens_session_id_fkey FOREIGN KEY (session_id) REFERENCES auth.sessions(id) ON DELETE CASCADE;


--
-- Name: saml_providers saml_providers_sso_provider_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.saml_providers
    ADD CONSTRAINT saml_providers_sso_provider_id_fkey FOREIGN KEY (sso_provider_id) REFERENCES auth.sso_providers(id) ON DELETE CASCADE;


--
-- Name: saml_relay_states saml_relay_states_flow_state_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.saml_relay_states
    ADD CONSTRAINT saml_relay_states_flow_state_id_fkey FOREIGN KEY (flow_state_id) REFERENCES auth.flow_state(id) ON DELETE CASCADE;


--
-- Name: saml_relay_states saml_relay_states_sso_provider_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.saml_relay_states
    ADD CONSTRAINT saml_relay_states_sso_provider_id_fkey FOREIGN KEY (sso_provider_id) REFERENCES auth.sso_providers(id) ON DELETE CASCADE;


--
-- Name: scim_tokens scim_tokens_sso_provider_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.scim_tokens
    ADD CONSTRAINT scim_tokens_sso_provider_id_fkey FOREIGN KEY (sso_provider_id) REFERENCES auth.sso_providers(id) ON DELETE CASCADE;


--
-- Name: scim_users scim_users_sso_provider_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.scim_users
    ADD CONSTRAINT scim_users_sso_provider_id_fkey FOREIGN KEY (sso_provider_id) REFERENCES auth.sso_providers(id) ON DELETE CASCADE;


--
-- Name: scim_users scim_users_user_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.scim_users
    ADD CONSTRAINT scim_users_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: sessions sessions_oauth_client_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.sessions
    ADD CONSTRAINT sessions_oauth_client_id_fkey FOREIGN KEY (oauth_client_id) REFERENCES auth.oauth_clients(id) ON DELETE CASCADE;


--
-- Name: sessions sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.sessions
    ADD CONSTRAINT sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: sso_domains sso_domains_sso_provider_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.sso_domains
    ADD CONSTRAINT sso_domains_sso_provider_id_fkey FOREIGN KEY (sso_provider_id) REFERENCES auth.sso_providers(id) ON DELETE CASCADE;


--
-- Name: webauthn_challenges webauthn_challenges_user_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.webauthn_challenges
    ADD CONSTRAINT webauthn_challenges_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: webauthn_credentials webauthn_credentials_user_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.webauthn_credentials
    ADD CONSTRAINT webauthn_credentials_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: audit_logs audit_logs_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: audit_logs audit_logs_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: cash_closures cash_closures_closed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_closures
    ADD CONSTRAINT cash_closures_closed_by_fkey FOREIGN KEY (closed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: cash_closures cash_closures_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_closures
    ADD CONSTRAINT cash_closures_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: cash_register_sessions cash_register_sessions_closed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_register_sessions
    ADD CONSTRAINT cash_register_sessions_closed_by_fkey FOREIGN KEY (closed_by) REFERENCES public.profiles(id);


--
-- Name: cash_register_sessions cash_register_sessions_opened_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_register_sessions
    ADD CONSTRAINT cash_register_sessions_opened_by_fkey FOREIGN KEY (opened_by) REFERENCES public.profiles(id);


--
-- Name: cash_register_sessions cash_register_sessions_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_register_sessions
    ADD CONSTRAINT cash_register_sessions_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);


--
-- Name: customers customers_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: delivery_note_items delivery_note_items_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_note_items
    ADD CONSTRAINT delivery_note_items_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: delivery_note_refunds delivery_note_refunds_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_note_refunds
    ADD CONSTRAINT delivery_note_refunds_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id);


--
-- Name: delivery_note_refunds delivery_note_refunds_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_note_refunds
    ADD CONSTRAINT delivery_note_refunds_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);


--
-- Name: delivery_notes delivery_notes_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_notes
    ADD CONSTRAINT delivery_notes_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: delivery_notes delivery_notes_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_notes
    ADD CONSTRAINT delivery_notes_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: delivery_notes delivery_notes_voided_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_notes
    ADD CONSTRAINT delivery_notes_voided_by_fkey FOREIGN KEY (voided_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: exchange_rates exchange_rates_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.exchange_rates
    ADD CONSTRAINT exchange_rates_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: exchange_rates exchange_rates_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.exchange_rates
    ADD CONSTRAINT exchange_rates_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: cash_closures fk_cash_closures_tenant_session; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_closures
    ADD CONSTRAINT fk_cash_closures_tenant_session FOREIGN KEY (tenant_id, session_id) REFERENCES public.cash_register_sessions(tenant_id, id);


--
-- Name: delivery_note_items fk_delivery_note_items_tenant_note; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_note_items
    ADD CONSTRAINT fk_delivery_note_items_tenant_note FOREIGN KEY (tenant_id, delivery_note_id) REFERENCES public.delivery_notes(tenant_id, id) ON DELETE CASCADE;


--
-- Name: delivery_note_items fk_delivery_note_items_tenant_product; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_note_items
    ADD CONSTRAINT fk_delivery_note_items_tenant_product FOREIGN KEY (tenant_id, product_id) REFERENCES public.products(tenant_id, id) ON DELETE RESTRICT;


--
-- Name: delivery_note_refunds fk_delivery_note_refunds_tenant_note; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_note_refunds
    ADD CONSTRAINT fk_delivery_note_refunds_tenant_note FOREIGN KEY (tenant_id, delivery_note_id) REFERENCES public.delivery_notes(tenant_id, id);


--
-- Name: delivery_note_refunds fk_delivery_note_refunds_tenant_session; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_note_refunds
    ADD CONSTRAINT fk_delivery_note_refunds_tenant_session FOREIGN KEY (tenant_id, session_id) REFERENCES public.cash_register_sessions(tenant_id, id);


--
-- Name: delivery_notes fk_delivery_notes_tenant_customer; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_notes
    ADD CONSTRAINT fk_delivery_notes_tenant_customer FOREIGN KEY (tenant_id, customer_id) REFERENCES public.customers(tenant_id, id) ON DELETE SET NULL (customer_id);


--
-- Name: delivery_notes fk_delivery_notes_tenant_session; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_notes
    ADD CONSTRAINT fk_delivery_notes_tenant_session FOREIGN KEY (tenant_id, session_id) REFERENCES public.cash_register_sessions(tenant_id, id);


--
-- Name: inventory_movements fk_inventory_movements_tenant_product; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT fk_inventory_movements_tenant_product FOREIGN KEY (tenant_id, product_id) REFERENCES public.products(tenant_id, id) ON DELETE RESTRICT;


--
-- Name: inventory_movements fk_inventory_movements_tenant_supplier; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT fk_inventory_movements_tenant_supplier FOREIGN KEY (tenant_id, supplier_id) REFERENCES public.suppliers(tenant_id, id) ON DELETE SET NULL (supplier_id);


--
-- Name: payments fk_payments_tenant_customer; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT fk_payments_tenant_customer FOREIGN KEY (tenant_id, customer_id) REFERENCES public.customers(tenant_id, id) ON DELETE SET NULL (customer_id);


--
-- Name: payments fk_payments_tenant_delivery_note; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT fk_payments_tenant_delivery_note FOREIGN KEY (tenant_id, delivery_note_id) REFERENCES public.delivery_notes(tenant_id, id) ON DELETE RESTRICT;


--
-- Name: payments fk_payments_tenant_session; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT fk_payments_tenant_session FOREIGN KEY (tenant_id, session_id) REFERENCES public.cash_register_sessions(tenant_id, id);


--
-- Name: inventory_movements inventory_movements_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: inventory_movements inventory_movements_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: payments payments_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: payments payments_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: plan_billing_options plan_billing_options_plan_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_billing_options
    ADD CONSTRAINT plan_billing_options_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES public.plans(id) ON DELETE RESTRICT;


--
-- Name: platform_admins platform_admins_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_admins
    ADD CONSTRAINT platform_admins_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: platform_audit_logs platform_audit_logs_admin_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_audit_logs
    ADD CONSTRAINT platform_audit_logs_admin_user_id_fkey FOREIGN KEY (admin_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: platform_audit_logs platform_audit_logs_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_audit_logs
    ADD CONSTRAINT platform_audit_logs_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE SET NULL;


--
-- Name: products products_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: profiles profiles_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: suppliers suppliers_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT suppliers_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: tenant_memberships tenant_memberships_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_memberships
    ADD CONSTRAINT tenant_memberships_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: tenant_memberships tenant_memberships_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_memberships
    ADD CONSTRAINT tenant_memberships_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: tenant_sequences tenant_sequences_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_sequences
    ADD CONSTRAINT tenant_sequences_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: tenant_subscriptions tenant_subscriptions_assigned_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_subscriptions
    ADD CONSTRAINT tenant_subscriptions_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: tenant_subscriptions tenant_subscriptions_billing_option_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_subscriptions
    ADD CONSTRAINT tenant_subscriptions_billing_option_id_fkey FOREIGN KEY (billing_option_id) REFERENCES public.plan_billing_options(id) ON DELETE RESTRICT;


--
-- Name: tenant_subscriptions tenant_subscriptions_plan_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_subscriptions
    ADD CONSTRAINT tenant_subscriptions_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES public.plans(id) ON DELETE RESTRICT;


--
-- Name: tenant_subscriptions tenant_subscriptions_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_subscriptions
    ADD CONSTRAINT tenant_subscriptions_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: bucket_lifecycle_states bucket_lifecycle_states_bucket_id_fkey; Type: FK CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.bucket_lifecycle_states
    ADD CONSTRAINT bucket_lifecycle_states_bucket_id_fkey FOREIGN KEY (bucket_id) REFERENCES storage.buckets(id) ON DELETE CASCADE;


--
-- Name: objects objects_bucketId_fkey; Type: FK CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.objects
    ADD CONSTRAINT "objects_bucketId_fkey" FOREIGN KEY (bucket_id) REFERENCES storage.buckets(id);


--
-- Name: s3_multipart_uploads s3_multipart_uploads_bucket_id_fkey; Type: FK CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.s3_multipart_uploads
    ADD CONSTRAINT s3_multipart_uploads_bucket_id_fkey FOREIGN KEY (bucket_id) REFERENCES storage.buckets(id);


--
-- Name: s3_multipart_uploads_parts s3_multipart_uploads_parts_bucket_id_fkey; Type: FK CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.s3_multipart_uploads_parts
    ADD CONSTRAINT s3_multipart_uploads_parts_bucket_id_fkey FOREIGN KEY (bucket_id) REFERENCES storage.buckets(id);


--
-- Name: s3_multipart_uploads_parts s3_multipart_uploads_parts_upload_id_fkey; Type: FK CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.s3_multipart_uploads_parts
    ADD CONSTRAINT s3_multipart_uploads_parts_upload_id_fkey FOREIGN KEY (upload_id) REFERENCES storage.s3_multipart_uploads(id) ON DELETE CASCADE;


--
-- Name: vector_indexes vector_indexes_bucket_id_fkey; Type: FK CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.vector_indexes
    ADD CONSTRAINT vector_indexes_bucket_id_fkey FOREIGN KEY (bucket_id) REFERENCES storage.buckets_vectors(id);


--
-- Name: audit_log_entries; Type: ROW SECURITY; Schema: auth; Owner: -
--

ALTER TABLE auth.audit_log_entries ENABLE ROW LEVEL SECURITY;

--
-- Name: flow_state; Type: ROW SECURITY; Schema: auth; Owner: -
--

ALTER TABLE auth.flow_state ENABLE ROW LEVEL SECURITY;

--
-- Name: identities; Type: ROW SECURITY; Schema: auth; Owner: -
--

ALTER TABLE auth.identities ENABLE ROW LEVEL SECURITY;

--
-- Name: instances; Type: ROW SECURITY; Schema: auth; Owner: -
--

ALTER TABLE auth.instances ENABLE ROW LEVEL SECURITY;

--
-- Name: mfa_amr_claims; Type: ROW SECURITY; Schema: auth; Owner: -
--

ALTER TABLE auth.mfa_amr_claims ENABLE ROW LEVEL SECURITY;

--
-- Name: mfa_challenges; Type: ROW SECURITY; Schema: auth; Owner: -
--

ALTER TABLE auth.mfa_challenges ENABLE ROW LEVEL SECURITY;

--
-- Name: mfa_factors; Type: ROW SECURITY; Schema: auth; Owner: -
--

ALTER TABLE auth.mfa_factors ENABLE ROW LEVEL SECURITY;

--
-- Name: one_time_tokens; Type: ROW SECURITY; Schema: auth; Owner: -
--

ALTER TABLE auth.one_time_tokens ENABLE ROW LEVEL SECURITY;

--
-- Name: refresh_tokens; Type: ROW SECURITY; Schema: auth; Owner: -
--

ALTER TABLE auth.refresh_tokens ENABLE ROW LEVEL SECURITY;

--
-- Name: saml_providers; Type: ROW SECURITY; Schema: auth; Owner: -
--

ALTER TABLE auth.saml_providers ENABLE ROW LEVEL SECURITY;

--
-- Name: saml_relay_states; Type: ROW SECURITY; Schema: auth; Owner: -
--

ALTER TABLE auth.saml_relay_states ENABLE ROW LEVEL SECURITY;

--
-- Name: schema_migrations; Type: ROW SECURITY; Schema: auth; Owner: -
--

ALTER TABLE auth.schema_migrations ENABLE ROW LEVEL SECURITY;

--
-- Name: sessions; Type: ROW SECURITY; Schema: auth; Owner: -
--

ALTER TABLE auth.sessions ENABLE ROW LEVEL SECURITY;

--
-- Name: sso_domains; Type: ROW SECURITY; Schema: auth; Owner: -
--

ALTER TABLE auth.sso_domains ENABLE ROW LEVEL SECURITY;

--
-- Name: sso_providers; Type: ROW SECURITY; Schema: auth; Owner: -
--

ALTER TABLE auth.sso_providers ENABLE ROW LEVEL SECURITY;

--
-- Name: users; Type: ROW SECURITY; Schema: auth; Owner: -
--

ALTER TABLE auth.users ENABLE ROW LEVEL SECURITY;

--
-- Name: audit_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: audit_logs audit_logs_select_owner_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY audit_logs_select_owner_admin ON public.audit_logs FOR SELECT USING (public.has_tenant_role(tenant_id, ARRAY['owner'::text, 'admin'::text]));


--
-- Name: cash_closures; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cash_closures ENABLE ROW LEVEL SECURITY;

--
-- Name: cash_closures cash_closures_select_member; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY cash_closures_select_member ON public.cash_closures FOR SELECT USING (public.is_tenant_member(tenant_id));


--
-- Name: cash_register_sessions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cash_register_sessions ENABLE ROW LEVEL SECURITY;

--
-- Name: cash_register_sessions cash_register_sessions_select_member; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY cash_register_sessions_select_member ON public.cash_register_sessions FOR SELECT TO authenticated USING (public.is_tenant_member(tenant_id));


--
-- Name: customers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

--
-- Name: customers customers_select_member; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY customers_select_member ON public.customers FOR SELECT USING (public.is_tenant_member(tenant_id));


--
-- Name: delivery_note_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.delivery_note_items ENABLE ROW LEVEL SECURITY;

--
-- Name: delivery_note_items delivery_note_items_select_member; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY delivery_note_items_select_member ON public.delivery_note_items FOR SELECT USING (public.is_tenant_member(tenant_id));


--
-- Name: delivery_note_refunds; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.delivery_note_refunds ENABLE ROW LEVEL SECURITY;

--
-- Name: delivery_note_refunds delivery_note_refunds_select_member; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY delivery_note_refunds_select_member ON public.delivery_note_refunds FOR SELECT TO authenticated USING (public.is_tenant_member(tenant_id));


--
-- Name: delivery_notes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.delivery_notes ENABLE ROW LEVEL SECURITY;

--
-- Name: delivery_notes delivery_notes_select_member; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY delivery_notes_select_member ON public.delivery_notes FOR SELECT USING (public.is_tenant_member(tenant_id));


--
-- Name: exchange_rates; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.exchange_rates ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory_movements inv_movements_select_member; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY inv_movements_select_member ON public.inventory_movements FOR SELECT USING (public.is_tenant_member(tenant_id));


--
-- Name: inventory_movements; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;

--
-- Name: tenant_memberships memberships_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY memberships_select_own ON public.tenant_memberships FOR SELECT USING ((user_id = auth.uid()));


--
-- Name: tenant_memberships memberships_select_same_tenant; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY memberships_select_same_tenant ON public.tenant_memberships FOR SELECT USING (public.is_tenant_member(tenant_id));


--
-- Name: payments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

--
-- Name: payments payments_select_member; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY payments_select_member ON public.payments FOR SELECT USING (public.is_tenant_member(tenant_id));


--
-- Name: plan_billing_options; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.plan_billing_options ENABLE ROW LEVEL SECURITY;

--
-- Name: plan_billing_options plan_billing_options_select_platform_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY plan_billing_options_select_platform_admin ON public.plan_billing_options FOR SELECT TO authenticated USING (public.is_platform_admin());


--
-- Name: plans; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;

--
-- Name: plans plans_select_platform_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY plans_select_platform_admin ON public.plans FOR SELECT TO authenticated USING (public.is_platform_admin());


--
-- Name: platform_admins; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;

--
-- Name: platform_audit_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.platform_audit_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: platform_audit_logs platform_audit_select_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY platform_audit_select_admin ON public.platform_audit_logs FOR SELECT TO authenticated USING (public.is_platform_admin());


--
-- Name: products; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

--
-- Name: products products_select_member; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY products_select_member ON public.products FOR SELECT USING (public.is_tenant_member(tenant_id));


--
-- Name: profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles profiles_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY profiles_select_own ON public.profiles FOR SELECT USING ((id = auth.uid()));


--
-- Name: profiles profiles_update_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY profiles_update_own ON public.profiles FOR UPDATE USING ((id = auth.uid())) WITH CHECK ((id = auth.uid()));


--
-- Name: exchange_rates rates_select_member; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY rates_select_member ON public.exchange_rates FOR SELECT USING (public.is_tenant_member(tenant_id));


--
-- Name: tenant_sequences sequences_select_member; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY sequences_select_member ON public.tenant_sequences FOR SELECT USING (public.is_tenant_member(tenant_id));


--
-- Name: tenant_subscriptions subscriptions_select_authorized; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY subscriptions_select_authorized ON public.tenant_subscriptions FOR SELECT TO authenticated USING ((public.is_platform_admin() OR public.has_tenant_role(tenant_id, ARRAY['owner'::text, 'admin'::text])));


--
-- Name: suppliers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;

--
-- Name: suppliers suppliers_select_member; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY suppliers_select_member ON public.suppliers FOR SELECT USING (public.is_tenant_member(tenant_id));


--
-- Name: tenant_memberships; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tenant_memberships ENABLE ROW LEVEL SECURITY;

--
-- Name: tenant_sequences; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tenant_sequences ENABLE ROW LEVEL SECURITY;

--
-- Name: tenant_subscriptions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tenant_subscriptions ENABLE ROW LEVEL SECURITY;

--
-- Name: tenants; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;

--
-- Name: tenants tenants_select_member; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenants_select_member ON public.tenants FOR SELECT USING (public.is_tenant_member(id));


--
-- Name: messages; Type: ROW SECURITY; Schema: realtime; Owner: -
--

ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

--
-- Name: bucket_lifecycle_states; Type: ROW SECURITY; Schema: storage; Owner: -
--

ALTER TABLE storage.bucket_lifecycle_states ENABLE ROW LEVEL SECURITY;

--
-- Name: buckets; Type: ROW SECURITY; Schema: storage; Owner: -
--

ALTER TABLE storage.buckets ENABLE ROW LEVEL SECURITY;

--
-- Name: buckets_analytics; Type: ROW SECURITY; Schema: storage; Owner: -
--

ALTER TABLE storage.buckets_analytics ENABLE ROW LEVEL SECURITY;

--
-- Name: buckets_vectors; Type: ROW SECURITY; Schema: storage; Owner: -
--

ALTER TABLE storage.buckets_vectors ENABLE ROW LEVEL SECURITY;

--
-- Name: lifecycle_abandoned_artifacts; Type: ROW SECURITY; Schema: storage; Owner: -
--

ALTER TABLE storage.lifecycle_abandoned_artifacts ENABLE ROW LEVEL SECURITY;

--
-- Name: migrations; Type: ROW SECURITY; Schema: storage; Owner: -
--

ALTER TABLE storage.migrations ENABLE ROW LEVEL SECURITY;

--
-- Name: objects; Type: ROW SECURITY; Schema: storage; Owner: -
--

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

--
-- Name: s3_multipart_uploads; Type: ROW SECURITY; Schema: storage; Owner: -
--

ALTER TABLE storage.s3_multipart_uploads ENABLE ROW LEVEL SECURITY;

--
-- Name: s3_multipart_uploads_parts; Type: ROW SECURITY; Schema: storage; Owner: -
--

ALTER TABLE storage.s3_multipart_uploads_parts ENABLE ROW LEVEL SECURITY;

--
-- Name: vector_indexes; Type: ROW SECURITY; Schema: storage; Owner: -
--

ALTER TABLE storage.vector_indexes ENABLE ROW LEVEL SECURITY;

--
-- Name: supabase_realtime; Type: PUBLICATION; Schema: -; Owner: -
--

CREATE PUBLICATION supabase_realtime WITH (publish = 'insert, update, delete, truncate');


--
-- Name: issue_graphql_placeholder; Type: EVENT TRIGGER; Schema: -; Owner: -
--

CREATE EVENT TRIGGER issue_graphql_placeholder ON sql_drop
         WHEN TAG IN ('DROP EXTENSION')
   EXECUTE FUNCTION extensions.set_graphql_placeholder();


--
-- Name: issue_pg_cron_access; Type: EVENT TRIGGER; Schema: -; Owner: -
--

CREATE EVENT TRIGGER issue_pg_cron_access ON ddl_command_end
         WHEN TAG IN ('CREATE EXTENSION')
   EXECUTE FUNCTION extensions.grant_pg_cron_access();


--
-- Name: issue_pg_graphql_access; Type: EVENT TRIGGER; Schema: -; Owner: -
--

CREATE EVENT TRIGGER issue_pg_graphql_access ON ddl_command_end
         WHEN TAG IN ('CREATE EXTENSION')
   EXECUTE FUNCTION extensions.grant_pg_graphql_access();


--
-- Name: issue_pg_net_access; Type: EVENT TRIGGER; Schema: -; Owner: -
--

CREATE EVENT TRIGGER issue_pg_net_access ON ddl_command_end
         WHEN TAG IN ('CREATE EXTENSION')
   EXECUTE FUNCTION extensions.grant_pg_net_access();


--
-- Name: pgrst_ddl_watch; Type: EVENT TRIGGER; Schema: -; Owner: -
--

CREATE EVENT TRIGGER pgrst_ddl_watch ON ddl_command_end
   EXECUTE FUNCTION extensions.pgrst_ddl_watch();


--
-- Name: pgrst_drop_watch; Type: EVENT TRIGGER; Schema: -; Owner: -
--

CREATE EVENT TRIGGER pgrst_drop_watch ON sql_drop
   EXECUTE FUNCTION extensions.pgrst_drop_watch();


--
-- PostgreSQL database dump complete
--

\unrestrict WgEWuBmdpRebODQ3GBaATlgmgiNLulb3rcal0hdy9g8ifc9BpYxacsRFeDoKkRl

