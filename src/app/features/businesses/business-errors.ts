import { ApiError } from '../../core/http/api-error';

export function businessErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.response.error?.code === 'business_slug_conflict' || error.kind === 'conflict') {
      return 'Ese identificador público ya está en uso. Prueba con otro.';
    }
    if (error.kind === 'network' || error.kind === 'server') {
      return 'No pudimos conectar con el servicio. Inténtalo de nuevo.';
    }
    if (error.kind === 'unauthorized') {
      return 'Tu sesión ya no está disponible. Inicia sesión para continuar.';
    }
    if (error.kind === 'forbidden') {
      return 'No tienes permiso para acceder a este negocio.';
    }
    if (error.kind === 'bad-request' || error.kind === 'unprocessable') {
      return 'Revisa la información ingresada e inténtalo de nuevo.';
    }
  }
  return 'No pudimos completar la solicitud. Inténtalo de nuevo.';
}
