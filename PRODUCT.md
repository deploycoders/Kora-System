# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

`platform_admin` administra la plataforma SaaS desde un panel global. Los usuarios de tenant trabajan desde el panel del negocio seleccionado; ambos contextos permanecen separados.

## Product Purpose

Kora POS es un SaaS multitenant para la gestión comercial. El panel global permite administrar los planes, la facturación, los negocios, sus suscripciones y la auditoría de la plataforma.

## Operating Context

El administrador global inicia sesión y puede entrar al panel global sin seleccionar primero un negocio. También puede cambiar de contexto para entrar a un negocio al que tenga acceso.

## Capabilities and Constraints

- La administración global comprende planes y opciones de facturación, negocios, asignación y estado de suscripciones, y auditoría global.
- El frontend usa Next.js, TypeScript, Supabase y pnpm workspaces.
- Las operaciones de escritura administrativas utilizan las RPC ya existentes y la sesión del usuario.
- La interfaz global no mezcla `platform_admin` con los roles de tenant.
- Esta etapa no modifica PostgreSQL, RLS, permisos ni los servicios backend existentes.

## Product Principles

- Mantener separados el control global de SaaS y la operación de cada negocio.
- Mostrar los registros y estados procedentes de la base de datos sin fabricar métricas o contenido.
- Conservar la sesión autenticada y validar el acceso en el servidor.
