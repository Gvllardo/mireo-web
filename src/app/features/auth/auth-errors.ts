import { ApiError } from '../../core/http/api-error';

export function authErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.response.error?.code === 'csrf_validation_failed') {
      return 'La verificación de seguridad ha caducado. Inténtalo de nuevo.';
    }
    if (error.kind === 'network' || error.kind === 'server') {
      return 'No pudimos conectar con el servicio. Inténtalo de nuevo.';
    }
    if (error.kind === 'rate-limited')
      return 'Demasiados intentos. Espera un momento y vuelve a intentar.';
  }
  return 'No pudimos completar la solicitud. Comprueba los datos e inténtalo de nuevo.';
}
