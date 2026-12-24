# BloxAtelier Studio — Creador de Ropa 2D para Roblox (App de PC)

**BloxAtelier Studio** es una aplicación de escritorio multiplataforma (Windows, Linux y macOS con Electron + React + Three.js) diseñada específicamente para crear ropa clásica 2D de Roblox (**Camisas y Pantalones 585×559 px**) con vista previa 3D en tiempo real.

## Funciones Principales y Especiales

- **Plantilla Oficial Exacta 585×559 px**: Mapa UV píxel por píxel (18 caras del Torso y Extremidades), nombres de zona al pasar el cursor, sombreado de zona muerta (*Dead Space*) y líneas punteadas de articulación **R15** (cintura, codos, rodillas, muñecas y tobillos).
- **Edición Simultánea de Outfit (Camisa + Pantalón)**: Cambia entre Camisa (*Shirt*) y Pantalón (*Pants*) dentro del mismo proyecto mientras el avatar 3D muestra el conjunto completo en tiempo real.
- **Vista Previa 3D Interactiva (R6 y R15)**: Avatar 3D con Three.js, rotación libre, zoom, animaciones (*Quieto*, *Caminar*, *Correr*, *Pose T*, *Giro 360°*), tonos de piel personalizables, presets de iluminación (*Estudio*, *Día*, *Neón*) y **captura de miniatura 3D en PNG**.
- **Sistema de Capas Profesional**: Capas ilimitadas, opacidad, modos de fusión (*Normal*, *Multiplicar*, *Trama*, *Superponer*, *Luz Suave*), máscara de recorte (*Clip to Below*), bloqueo y reordenamiento.
- **Pintura Inteligente**:
  - **Máscara UV Automática**: Bloquea el trazo a la cara UV donde inicias para no manchar caras vecinas.
  - **Espejo Horizontal en Torso** y **Sincronización Anatómica de Brazos/Piernas** (en vivo o con 1 clic `Der. → Izq.` / `Izq. → Der.`).
  - **Pinceles Especiales**: Redondo, Aerógrafo, Pixel Art exacto y **Pincel de Costura / Puntada Textil**.
- **Motor Procedural de Telas y Auto-Sombreado**:
  - **Auto-Sombreado y Pliegues (1 clic)**: Genera arrugas realistas en capa *Multiplicar* para Hoodie, Camiseta, Chaqueta, Jeans y Cargo.
  - **Telas Procedurales**: Algodón, Mezclilla (Denim), Cuadros Tartán, Rayas Beisbol, Camuflaje, Fibra de Carbono, Tablero y Degradado.
- **Estampas Anatómicas y Recortes de Silueta**:
  - Estampas en 1 clic: Capucha + Cordones, Bolsillo Canguro, Cremallera, Cuello Polo, Puños Elásticos, Rayas Varsity, Cinturón + Hebilla, Bolsillos Jeans, Bolsillos Cargo y **Zapatillas/Tenis**.
  - Recortes transparentes limpios: Cuello redondo, Cuello en V, Manga corta, Sin mangas (Tank Top), Crop Top, Shorts y Jeans rotos en rodillas.
- **Calcomanías con Removedor Mágico de Fondo + Texto Vectorial**: Importa logos PNG/JPG, muévelos/redimensiónalos sobre el lienzo y elimina fondos sólidos con 1 clic.
- **Estudio de Color y Recolor HSL**: Armonías complementarias/análogas y desplazamiento HSL para generar variantes de color de tu ropa manteniendo el sombreado.
- **Validador Pre-Subida de Roblox + Detector de Costuras**: Evalúa resolución, zona muerta, caras vacías, píxeles semitransparentes y detecta cortes de color entre costuras vecinas resaltándolos en rojo antes de gastar Robux.
- **Proyectos `.blox` y Exportación Nativa**: Guarda y abre proyectos completos con todas sus capas, y exporta PNG `585×559` transparente listo para Roblox Creator Hub.

## Cómo ejecutar en tu PC

```bash
# 1. Instalar dependencias
npm install

# 2. Abrir como app de escritorio (modo desarrollo)
npm run electron:dev

# 3. Compilar y abrir como app de escritorio
npm run electron:start
```

## Cómo empaquetar el instalador de PC (.exe / .AppImage / .dmg)

```bash
# Windows (.exe instalador NSIS + versión portable)
npm run dist:win

# Linux (.AppImage y .deb)
npm run dist:linux

# macOS (.dmg)
npm run dist:mac
```
