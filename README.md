# Kora

**Sistema POS y gestión comercial para negocios.**

Kora es una plataforma SaaS multiempresa (multi-tenant) diseñada para facilitar la administración de negocios comerciales desde un único sistema. Centraliza las operaciones de ventas, inventario, caja, clientes, proveedores, equipo de trabajo y reportes, con una arquitectura preparada para gestionar múltiples negocios de forma aislada y segura.

El proyecto está desarrollado con Next.js, TypeScript y Supabase, utilizando una arquitectura monorepo para separar la aplicación, la lógica de negocio y el acceso a datos.

> **Estado del proyecto:** MVP en desarrollo activo.

---

## Características principales

### Gestión comercial

- **Ventas:** registro y administración de operaciones comerciales, notas de entrega, productos, clientes y pagos.
- **Inventario:** catálogo de productos, categorías, unidades de medida, existencias, movimientos y alertas de stock mínimo.
- **Caja:** apertura y cierre de cajas, control de efectivo, resumen de operaciones y manejo de diferentes monedas.
- **Clientes:** registro y administración de clientes.
- **Proveedores:** gestión de proveedores.
- **Equipo:** administración de usuarios, miembros y permisos dentro de cada negocio.
- **Reportes:** consulta de información comercial y exportación de reportes en PDF y XLSX.
- **Bitácora:** seguimiento de actividades relevantes realizadas dentro del negocio.
- **Configuración:** administración de las preferencias y parámetros del negocio.

### Gestión de la plataforma SaaS

- Administración global de negocios.
- Creación y gestión de planes comerciales.
- Asignación y administración de suscripciones.
- Control de funcionalidades habilitadas según el plan contratado.
- Límites de usuarios y funcionalidades por negocio.
- Administración global mediante el rol `platform_admin`.
- Auditoría de operaciones administrativas de la plataforma.

### Características técnicas

- Arquitectura multi-tenant.
- Aislamiento de datos entre negocios.
- Control de acceso mediante roles y permisos.
- Políticas de seguridad PostgreSQL RLS.
- Operaciones críticas centralizadas mediante funciones RPC.
- Manejo de múltiples monedas y tasas de referencia.
- Validaciones de funcionalidades según las suscripciones.
- Interfaz responsive para diferentes tamaños de pantalla.

---

## Stack tecnológico

| Tecnología | Uso |
|---|---|
| Next.js 15 | Aplicación web y lógica del servidor |
| TypeScript | Tipado estático |
| React | Interfaz de usuario |
| Supabase | Backend y servicios de infraestructura |
| PostgreSQL | Base de datos relacional |
| Supabase Auth | Autenticación |
| Row Level Security (RLS) | Seguridad y aislamiento de datos |
| Supabase RPC | Operaciones transaccionales y lógica en base de datos |
| pnpm | Gestión de paquetes |
| Turborepo | Orquestación del monorepo |

---

## Arquitectura del proyecto

Kora utiliza una estructura monorepo para mantener separadas las responsabilidades de cada componente.

```text
kora/
│
├── apps/
│   └── web/                  # Aplicación web Next.js
│
├── packages/
│   ├── db/                   # Acceso a datos y servicios Supabase
│   └── domain/               # Modelos y reglas de negocio
│
├── supabase/
│   ├── migrations/           # Migraciones SQL versionadas
│   └── database.types.generated.ts
│
├── package.json
├── pnpm-workspace.yaml
├── turbo.json
└── README.md
```

### Responsabilidades

**`apps/web`**

Contiene la aplicación Next.js: páginas, componentes, layouts, acciones del servidor, servicios de aplicación e integración con los paquetes internos.

**`packages/db`**

Centraliza el acceso a PostgreSQL y Supabase. Contiene servicios de persistencia, consultas, operaciones y conexión con las funciones RPC.

**`packages/domain`**

Contiene la lógica de dominio independiente de la interfaz: modelos, tipos, cálculos, validaciones y reglas de negocio.

**`supabase/migrations`**

Contiene el historial versionado de cambios de la base de datos. Las modificaciones estructurales y funcionales de PostgreSQL deben mantenerse sincronizadas con este historial.

---

## Modelo multi-tenant

Kora está diseñado para que diferentes negocios puedan utilizar la misma infraestructura sin compartir indebidamente sus datos.

Cada negocio posee su propio contexto de tenant y los accesos a los recursos deben respetar ese contexto.

### Roles por negocio

| Rol | Responsabilidad |
|---|---|
| `owner` | Propietario y administrador principal del negocio |
| `admin` | Administración operativa del negocio |
| `cajero` | Operaciones comerciales y de caja autorizadas |
| `almacen` | Gestión de productos e inventario autorizada |

### Rol global

`platform_admin` es un rol global independiente de los roles de cada negocio.

Permite administrar la plataforma SaaS, los negocios, los planes y las suscripciones sin depender de la selección de un tenant.

### Seguridad

La seguridad se implementa mediante varias capas:

- Supabase Auth para la identidad de los usuarios.
- PostgreSQL RLS para controlar el acceso a los datos.
- Validación de permisos en las operaciones del servidor.
- Funciones RPC para operaciones sensibles y transaccionales.
- Verificación de funcionalidades habilitadas según el plan.
- Separación entre privilegios administrativos globales y permisos de cada negocio.

No se debe confiar exclusivamente en las restricciones de la interfaz para proteger operaciones o información.

---

## Monedas y operaciones comerciales

Kora contempla operaciones comerciales con distintas monedas y tasas de referencia.

Las monedas contempladas incluyen:

- USD: dólar estadounidense.
- VES: bolívar venezolano.
- EUR: euro.
- USDT: Tether.

La aplicación contempla diferentes canales de pago, entre ellos efectivo, pago móvil, transferencia, USDT y pagos con tarjeta en USD o bolívares, según las funcionalidades habilitadas.

Las operaciones de caja, ventas e inventario deben preservar la integridad de sus registros y movimientos.

---

## Requisitos de desarrollo

Para trabajar con el proyecto se necesita:

- Node.js 24.x.
- pnpm 11.x.
- Git.
- Acceso a un proyecto Supabase.
- Variables de entorno de desarrollo configuradas.

Las versiones exactas y restricciones adicionales deben mantenerse alineadas con los archivos `package.json` y la configuración del repositorio.

---

## Instalación y ejecución local

### 1. Clonar el repositorio

```bash
git clone <URL_DEL_REPOSITORIO>
cd kora
```

### 2. Instalar dependencias

```bash
pnpm install
```

### 3. Configurar variables de entorno

Crear el archivo de variables de entorno en la ubicación esperada por la aplicación web.

Configurar las credenciales públicas de Supabase y las variables privadas requeridas por los servicios del servidor, utilizando las mismas que espera la aplicación.

**Importante:**

- No subir archivos `.env` al repositorio.
- No exponer claves `service_role` en el navegador.
- No utilizar credenciales de producción durante el desarrollo local.
- Mantener las variables de cada entorno separadas.

### 4. Ejecutar el proyecto

```bash
pnpm dev
```

La aplicación estará disponible en la dirección local indicada por Next.js.

---

## Comandos disponibles

Ejecutar desde la raíz del monorepo.

| Comando | Descripción |
|---|---|
| `pnpm dev` | Inicia el entorno de desarrollo |
| `pnpm build` | Construye las aplicaciones y paquetes |
| `pnpm lint` | Ejecuta las comprobaciones de lint |
| `pnpm check-types` | Comprueba los tipos de TypeScript |
| `pnpm clean` | Limpia los artefactos generados |

Para probar paquetes específicos:

```bash
pnpm --filter @kora/domain test
pnpm --filter @kora/db test
```

---

## Base de datos y migraciones

Kora utiliza Supabase PostgreSQL como base de datos.

Las migraciones se encuentran en:

```text
supabase/migrations/
```

### Reglas de trabajo

1. Todo cambio estructural de la base de datos debe contar con su migración SQL versionada.
2. Los cambios de esquema deben mantenerse sincronizados entre los entornos.
3. Los tipos de base de datos deben generarse y actualizarse cuando corresponda.
4. Las operaciones sensibles deben respetar RLS, permisos y contexto del tenant.
5. Las migraciones deben revisarse antes de aplicarse en producción.
6. No se deben modificar manualmente los esquemas de producción sin mantener su correspondiente historial de migraciones.

---

## Entornos

El proyecto utiliza entornos separados para evitar que el desarrollo afecte a los datos reales.

| Entorno | Propósito | Base de datos |
|---|---|---|
| Local | Desarrollo y depuración | Supabase Staging |
| Preview | Pruebas de despliegue | Supabase Staging |
| Production | Aplicación real | Supabase Producción |

La aplicación web se despliega en Vercel, mientras que Supabase proporciona la infraestructura de base de datos, autenticación y servicios asociados.

Las variables de entorno deben configurarse independientemente en cada entorno de despliegue.

---

## Consideraciones importantes

- Kora es un sistema POS y de gestión comercial; no debe considerarse un sistema de facturación fiscal ni contabilidad formal.
- Las operaciones comerciales deben mantener consistencia entre ventas, pagos, caja e inventario.
- Los datos de un negocio no deben ser accesibles desde otro tenant.
- Los permisos deben validarse tanto en el servidor como en la base de datos cuando corresponda.
- Las funcionalidades comerciales deben respetar los límites y permisos de la suscripción.
- Las integraciones externas deben manejar sus credenciales exclusivamente en el servidor.

---

## Filosofía de desarrollo

El objetivo de Kora es construir una plataforma comercial sólida, segura y escalable, priorizando la integridad de los datos y la funcionalidad antes que la incorporación indiscriminada de módulos.

Los nuevos desarrollos deben seguir estos principios:

- Código modular y reutilizable.
- Separación de responsabilidades.
- Tipado estricto.
- Validaciones consistentes.
- Seguridad desde la base de datos.
- Experiencia responsive.
- Pruebas para reglas de negocio y operaciones críticas.
- Compatibilidad con la arquitectura multi-tenant.
- Cambios incrementales y migraciones controladas.

---

**Kora — Gestión comercial, simplificada.**