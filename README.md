# Mis Cuentas Bancarias (PWA para Tablet Android)

Aplicación web instalable (**PWA**) diseñada específicamente para que una persona mayor consulte los cortes de sus **5 cuentas bancarias** (3 de ahorro y 2 corrientes) desde una **tablet Android en formato horizontal**, con letra grande, alto contraste, notas por movimiento y acceso por PIN de 4 dígitos.

Tú subes los archivos `.xlsx` directamente desde tu PC o celular (tal como salen del banco, sin editarlos), y el sistema los acopla automáticamente validando el orden real, el `NUMERO DE DOCUMENTO` y la continuidad matemática del `SALDO`.

---

## Características principales

- **Vista Tablet (horizontal, accesible)**:
  - Acceso por **PIN de 4 dígitos** con teclado numérico gigante.
  - Panel principal con las **5 cuentas** en tarjetas grandes diferenciadas por **apodo y color**.
  - Tabla horizontal con encabezados fijos: **Fecha | Descripción | Débito | Crédito | Saldo | Nota**.
  - **Sin símbolo de moneda**, **sin totales mensuales**, y **celdas vacías** cuando Débito o Crédito es `0`.
  - **Listado total** ordenado de **más reciente a más antiguo**.
  - **Filtro mensual** ordenado de **menor a mayor (del 1.º hasta fin de mes)** respetando siempre el orden cronológico exacto incluso con varias filas de la misma fecha.
  - Filtros por **nota** (texto o "Solo con nota") y por **monto**.
  - **Notas por fila** que jamás se pierden al cargar nuevos cortes.
  - **Caché offline**: permite consultar los últimos datos incluso si se cae el Wi-Fi.
- **Panel Administrador (`/admin`)**:
  - Protegido con contraseña (con opción de recordar sesión 30 días en tu PC/celular).
  - Subida múltiple de archivos `.xlsx` con **detección automática de cuenta por código en el nombre del archivo** (ej. `A33`).
  - **Acoplamiento inteligente**: soporta tanto archivos crudos del banco (más reciente arriba, `\r` en `SALDO`, `0.0`) como archivos históricos editados (más antiguo arriba, columna `Index`, celdas vacías).
  - **Vista previa antes de guardar** con alerta si hay huecos o si el archivo pertenece a otra cuenta.
  - Botón **Deshacer última carga** por cuenta (con aviso si la carga ya tiene notas).
  - Gestión de **apodos, colores y códigos** de las cuentas, cambio de PIN/contraseña y **descarga de respaldo completo (.json)**.

---

## 1. Probar en tu PC ahora mismo (sin configurar nada)

```bash
npm install
npm run dev
```

Abre en tu navegador:
- **Vista Tablet**: `http://localhost:3000` (PIN inicial: `1234`)
- **Panel Administrador**: `http://localhost:3000/admin` (Contraseña inicial: `admin1234`)

> En local (cuando `DATABASE_URL` está vacío) guarda todo automáticamente en `.data/cortesbv-db.json`.

---

## 2. Publicar gratis en internet (Vercel + Neon PostgreSQL)

Tanto **Vercel (Plan Hobby)** como **Neon (Free Tier)** son gratuitos de forma indefinida para uso personal y **no pausan ni bloquean la base de datos por inactividad**.

1. **Crear base de datos en Neon**:
   - Entra a [neon.tech](https://neon.tech), crea una cuenta gratis y un proyecto nuevo (ej. `cortes-bv`).
   - Copia el **Connection String** (`postgresql://...`).
2. **Subir el proyecto a GitHub** (en un repositorio privado).
3. **Desplegar en Vercel**:
   - Entra a [vercel.com](https://vercel.com), importa tu repositorio privado.
   - En **Environment Variables** agrega:
     - `DATABASE_URL`: el Connection String de Neon.
     - `SESSION_SECRET`: una frase larga y secreta aleatoria.
     - `DEFAULT_TABLET_PIN`: ej. `1234` (luego puedes cambiarlo desde `/admin`).
     - `DEFAULT_ADMIN_PASSWORD`: tu contraseña inicial (luego puedes cambiarla desde `/admin`).
   - Haz clic en **Deploy**. Las tablas y las 5 cuentas base se crean automáticamente en el primer ingreso.

---

## 3. Instalar en la tablet Android de ella

1. Abre **Google Chrome** en la tablet Android y entra a tu enlace de Vercel.
2. Toca el menú de los **3 puntos (⋮)** arriba a la derecha → **"Instalar aplicación"** (o *"Agregar a la pantalla principal"*).
3. Quedará un ícono **"Mis Cuentas"** en la pantalla de inicio de la tablet, que se abre a pantalla completa en formato horizontal como una app nativa.
