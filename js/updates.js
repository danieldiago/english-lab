// Instalación en el móvil y aviso de versión nueva. Tus datos no se tocan al actualizar.
import { toast } from './ui.js';

// En el ordenador (localhost) no hace falta: siempre se leen los archivos de la carpeta.
const available = 'serviceWorker' in navigator && !['localhost', '127.0.0.1'].includes(location.hostname);
export const updatesAvailable = () => available;
let registration = null, accepted = false;

function offer(worker) {
  toast('Hay una versión nueva de la app.', {
    action: 'Actualizar', sticky: true,
    onAction: () => { accepted = true; worker.postMessage('actualizar'); },
  });
}
export async function startUpdates() {
  if (!available) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (accepted) location.reload(); });
  try { registration = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }); } catch { return; }
  if (registration.waiting && navigator.serviceWorker.controller) offer(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) offer(worker);
    });
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) registration.update().catch(() => {}); });
}
export async function checkNow() {
  registration ??= await navigator.serviceWorker.getRegistration() || null;
  if (!registration) { toast('Las actualizaciones aún no están listas. Recarga la página.'); return; }
  try {
    await registration.update();
    if (registration.waiting) offer(registration.waiting);
    else if (!registration.installing) toast('Ya tienes la última versión.');
  } catch { toast('No se ha podido comprobar. ¿Tienes conexión?', { error: true }); }
}
