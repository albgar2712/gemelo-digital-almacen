# Gemelo Digital de Almacén

Aplicación web para explorar y simular la operación de un centro de distribución. Incluye editor de layout 2D, visualización 3D, simulación de picking, análisis de capacidades y congestión, auditoría de stock, escenarios guardados y copiloto logístico local o conectado a proveedores de IA.

## Ejecutar localmente

Requisitos: Node.js 20 o superior.

```bash
npm ci
npm run dev
```

Vite muestra la URL local al iniciar. Para comprobar el build de producción:

```bash
npm run build
npm run preview
```

## Publicar en GitHub Pages

El workflow de GitHub Actions en `.github/workflows/deploy.yml` compila y publica la aplicación al hacer push a `main`. En el repositorio, configura **Settings → Pages → Build and deployment → Source: GitHub Actions**. La URL aparece en **Settings → Pages** cuando termina el primer despliegue.

GitHub Pages debe estar disponible para el plan de la cuenta y la configuración del repositorio. El sitio publicado es accesible para quienes tengan la URL; mantener el repositorio privado no convierte automáticamente el sitio en privado.

## Conectar un proveedor de IA

El modo local funciona sin claves. También se puede configurar un proveedor desde el panel del copiloto. Las claves ingresadas en la aplicación se guardan en el almacenamiento local del navegador.

Para desarrollo local, copia `.env.example` a `.env.local` y configura la variable del proveedor. **No uses claves privadas en un despliegue estático**: las variables `VITE_*` se incorporan al JavaScript que recibe el navegador. Para producción, usa un backend propio que proteja las credenciales.

## Archivos

- `src/`: aplicación principal React + TypeScript.
- `Gemelo Digital de Almacén.html`: versión autónoma alternativa del prototipo, que carga sus dependencias desde CDN.
