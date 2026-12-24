# Dale Play 2.0 — actualización visual

Esta rama conserva la lógica de las partidas, la reproducción, el catálogo, la lógica de turnos, las reglas de puntuación, las rutas, los datos y las funciones de Supabase. No contiene migraciones.

- Modo individual: composición de partida y clasificación, diseño adaptable a móvil.
- Salas: selección de modo con botones independientes para crear y consultar ayuda, formulario con selección consistente y sala de espera.
- Multijugador clásico: actualización de estilo mediante CSS, sin editar el componente ni su lógica.
- En una nota: marcador compartido basado en los jugadores existentes, y animación −1 centrada, independiente del modal de respuesta. El resultado de acierto existente permanece.

## Pruebas antes de integrar
1. npm ci (si fuese necesario)
2. node --test tests/one-note-penalty.test.mjs
3. npm run build
4. Revisar a 320, 390 y 1440px:
   - modo individual: reproducción, buscador, dificultad, vidas, ayuda, ranking y resultados.
   - salas: ambos modos, configuración, géneros, código, entrada y participantes.
   - clásica: temporizador, clips, marcador, resultados.
   - En una nota: host y jugador, cola, respuesta, reintentos, fin de tiempo, escucha adicional y fin de partida. Confirmar penalización -1 grande en centro y marcador sincronizado, incluyendo valores negativos.
   - bloqueo de acciones y reproducción en iPhone.
   - administración: ruta y funciones existentes sin cambios.
5. Usar dos dispositivos en una sala real de pruebas dedicada con el preview de la rama. No se requiere migración SQL.
6. Integrar solo después de aprobar el nuevo diseño en escritorio y teléfono.
