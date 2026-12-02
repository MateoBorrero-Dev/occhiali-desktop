# Instalador Windows

## Alcance y requisitos

Occhiali 1.3.0 está preparado para Windows 10 u 11 x64. La aplicación funciona sin conexión. La
instalación por usuario se realiza con el asistente de Windows.

## Instalación nueva

1. Usá el archivo aprobado Occhiali-Setup-1.3.0-x64.exe y verificá su SHA-256 antes de abrirlo.
2. Ejecutá el instalador desde la cuenta de Windows que va a usar Occhiali. Si el asistente ofrece
   elegir el alcance, seleccioná **Solo para mí** y usá el directorio de instalación de esa cuenta.
3. Abrí Occhiali desde el menú Inicio y configurá tu contraseña de acceso. El primer inicio prepara
   el almacenamiento local.

**SHA-256 del instalador aprobado**

    B6C0C6D27F7DE7B18694DBCE2D0B527F4CF131F95EB74687DB1A68DD7E7736BB

Para calcular el hash, ejecutá este comando en PowerShell desde la carpeta donde guardaste el archivo.

    Get-FileHash -Algorithm SHA256 -LiteralPath '.\Occhiali-Setup-1.3.0-x64.exe'

Si el hash es distinto, detené la instalación y verificá el origen del archivo.

## Generación del candidato

Desde un checkout confiable con las dependencias fijadas:

```powershell
npm ci --ignore-scripts
npm run package:candidate
npm run verify:candidate
```

`--ignore-scripts` evita una compilación local innecesaria de `better-sqlite3`. Las verificaciones
posteriores deben demostrar que Electron puede cargar realmente el binario Windows x64.

electron-builder 26.16.1 genera el candidato aislado en `release/candidates/1.3.0`:

- `Occhiali-Setup-1.3.0-x64.exe`: instalador NSIS asistido.
- `win-unpacked/Occhiali.exe`: aplicación desempaquetada para inspección.
- `Occhiali-Setup-1.3.0-x64.exe.blockmap`: mapa auxiliar del empaquetado.

El destino separado evita sobrescribir instaladores históricos o sus metadatos. `npm run package` conserva
el destino tradicional y se reserva para una promoción final explícita.

La identidad permanece estable:

- `appId`: `com.occhiali.desktop`;
- `productName` y ejecutable: `Occhiali`;
- instalación NSIS por usuario, sin elevación obligatoria;
- accesos directos en Escritorio y menú Inicio;
- desinstalador sin borrado automático de datos.

## Primera ejecución y datos

El primer inicio crea la base y solicita una contraseña de acceso. Los datos viven fuera del directorio de
instalación:

```text
%APPDATA%\optica-desktop\
  optica.sqlite3
  security.json
  backup-settings.json
  backups\
```

La carpeta histórica `optica-desktop` se conserva deliberadamente. El instalador no incluye una base de
usuario y nunca debe reemplazar una existente por una vacía.

## Actualización desde 1.2.0

1. Abrí **Occhiali 1.2.0** y creá un respaldo cifrado nuevo antes de instalar. Usá **Verificar** para
   confirmar que el archivo se puede abrir con su contraseña de recuperación.
2. Copiá el respaldo a una carpeta externa o un dispositivo separado. Guardá la contraseña de
   recuperación por separado y conservá esta copia como respaldo anterior a la migración 008.
3. Cerrá completamente Occhiali antes de iniciar la actualización.
4. Verificá el SHA-256 del instalador 1.3.0. Ejecutalo **sin desinstalar 1.2.0** desde la misma cuenta
   de Windows y sobre la instalación por usuario existente.
5. Abrí 1.3.0 con la contraseña de acceso anterior. En el primer inicio se aplica automáticamente la
   migración 008 una sola vez. Agrega la fecha de trabajo opcional a las fichas y permite guardar
   correcciones de graduación sin un motivo obligatorio.
6. Comprobá los clientes, las fichas, las graduaciones, los retiros, la configuración y los respaldos.
   Cerrá y volvé a abrir para confirmar la persistencia. Después, creá y verificá un respaldo nuevo
   con 1.3.0 y conservá también el de 1.2.0.

El identificador de la aplicación, la instalación por usuario y el directorio de datos se conservan.
La actualización directa por NSIS se validó en una cuenta Windows de prueba. Se conservaron los
registros, la numeración de retiros y la disponibilidad del respaldo anterior.

## Restauración y retorno a 1.2.0

> **Restaurar un respaldo reemplaza los datos activos por los de esa copia.** Verificá la fecha y la
> versión del archivo, y guardá un respaldo verificado de los datos actuales antes de confirmar.
> Para comprobar los datos de una copia, podés restaurarla primero en un perfil separado.

**Occhiali 1.2.0 no puede abrir directamente una base que ya aplicó la migración 008.** Reinstalar
1.2.0 sobre el ejecutable anterior deja esa base en el perfil y puede impedir el inicio.

1. Desde 1.3.0, creá y verificá un respaldo nuevo para preservar el trabajo posterior a la
   actualización. Cerrá Occhiali.
2. Prepará una instalación 1.2.0 en una cuenta de Windows separada con un perfil vacío o en una
   máquina virtual. Conservá el perfil de 1.3.0 para poder volver a consultarlo.
3. En **Configuración → Restauración**, elegí **Seleccionar respaldo** y seleccioná la copia
   compatible creada con 1.2.0 antes de actualizar. Ingresá la contraseña de recuperación, elegí
   **Verificar** y luego **Restaurar respaldo**. Confirmá que el destino es el perfil separado.
4. Después del reinicio, revisá los datos y la numeración de retiros. La copia de 1.2.0 contiene los
   registros guardados hasta su fecha de creación. Conservá el respaldo de 1.3.0 para el trabajo
   posterior.

## Desinstalación y reinstalación

`deleteAppDataOnUninstall` permanece desactivado. El desinstalador retira programa y accesos directos, pero
conserva el perfil. Las carpetas externas y los PDF exportados no forman parte de la desinstalación.

La eliminación definitiva de datos es una operación manual y separada. Solo debe realizarse por decisión
explícita, después de cerrar Occhiali y verificar un respaldo. Ninguna actualización debe borrar
`%APPDATA%\optica-desktop`.

## SQLite, ASAR y seguridad

Main externaliza `better-sqlite3 13.0.3`. El paquete debe incluir únicamente el prebuild Windows x64
necesario en `app.asar.unpacked`. El parche acotado del recolector comprueba explícitamente
`app-builder-lib 26.16.1`; si cambia la versión esperada o el archivo upstream, falla cerrado y exige
revisión.

El verificador debe ejecutar el binario empaquetado con Electron 44.10.2 y comprobar migraciones, escritura,
lectura y reapertura de SQLite. También debe comprobar autenticación, creación y verificación de un respaldo
AES-256-GCM, restauración segura y generación de PDF. Se mantienen sandbox, `contextIsolation`, CSP, IPC
específico y `nodeIntegration` deshabilitado.

ASAR debe inspeccionarse para descartar bases SQLite, `.ocbackup`, `.env`, contraseñas, configuraciones y
perfiles QA.

## Firma, icono y SmartScreen

`resources/branding/occhiali-windows.ico` es el icono oficial multirresolución. electron-builder lo utiliza
en ejecutable, instalador y desinstalador; los accesos directos apuntan al ejecutable.

El instalador no tiene firma Authenticode. Windows puede mostrar editor desconocido o advertencias de
SmartScreen. No se debe desactivar ninguna protección. Una entrega firmada requiere un certificado
confiable y una clave privada fuera de Git.

Explorer, menú Inicio y barra de tareas pueden conservar un icono anterior por caché. Si los recursos
extraídos del instalador y ejecutable son correctos, se puede cerrar Occhiali, desanclar y volver a anclar el
acceso o reiniciar Explorer. Nunca se deben borrar datos para resolver una caché visual.

## Evidencia histórica que se conserva

Las pruebas y los procedimientos de las versiones anteriores están documentados en
[release-1.0.0.md](release-1.0.0.md), [release-1.1.0.md](release-1.1.0.md) y
[release-1.2.0.md](release-1.2.0.md).

## Checklist del candidato 1.3.0

- Ejecutar las validaciones y `npm run verify:candidate`.
- Revisar versión 1.3.0, `appId`, SHA-256, firma e icono.
- Inspeccionar ASAR y el binario nativo x64.
- Probar instalación limpia con un perfil temporal.
- Probar actualización real desde 1.2.0 sin desinstalar y comprobar que 008 figure una sola vez.
- Confirmar contraseña, datos, configuración y respaldos anteriores.
- Probar fichas unificadas, retiros, PDF y WhatsApp asistido.
- Crear, verificar y restaurar un respaldo cifrado.
- Reiniciar el ejecutable instalado y confirmar persistencia.
- Probar desinstalación/reinstalación y conservación de `userData`.
- Documentar el SHA-256 final y la limitación de SmartScreen.
